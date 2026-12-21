import { isProduction } from '../env';
import { audit, isSeppia, requireUser } from '../lib/authz';
import { dropStalePending, purgeTombstones, userPhotoUsage, userLimitBytes } from '../lib/photos';
import { personCols, personOut, type PersonRow } from '../lib/people';
import { hitOrThrow, purgeOldCounters } from '../lib/rate';
import { GIFT_USERNAMES, USERNAME_HELP, normalizeUsername, usernameProblem } from '../../src/domain/social';
import { safeEqual } from '../lib/crypto';
import { HttpError, cookie, json, nowIso, parseCookies, redirect } from '../lib/http';
import { authConfigured, beginLogin, completeLogin, openLoginState, safeNext, sealLoginState } from '../lib/oidc';
import type { Ctx, Route } from '../lib/router';
import { clearSessionCookie, createSession, currentUser, destroySession, isSecure, loginCookieName, purgeExpiredSessions, type SessionUser } from '../lib/session';
import { ProfileBody, StateKeySchema, parse } from '../lib/validate';
import { readJson } from '../lib/http';
import { parkIdentityStmts, restoreIdentity } from '../lib/identity';
import type { Env } from '../env';

/** La pagina /auth/callback dell'app mostra l'errore con le sue parole e il suo stile. */
function loginFailed(c: Ctx, message: string, next = '/'): Response {
  const q = new URLSearchParams({ error_description: message, next });
  const headers = new Headers();
  headers.append('Set-Cookie', cookie(loginCookieName(c.req), '', { maxAge: 0, secure: isSecure(c.req) }));
  return redirect(`/auth/callback?${q.toString()}`, headers);
}

/**
 * Accetta l'invito a un ruolo nel ricettario, se ce n'è uno in attesa per l'email verificata dell'account.
 * Mai un ruolo più alto di quello dell'invito. Per avere un account personale non serve alcun invito.
 */
export async function claimInvite(env: Env, userId: string, email: string): Promise<string | null> {
  const member = await env.DB.prepare('SELECT role FROM members WHERE user_id = ?1').bind(userId).first<{ role: string }>();
  if (member) return member.role;
  const now = nowIso();
  // Un'unica transazione: il ruolo viene letto dall'invito nello stesso passo in cui si crea il membro.
  const res = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO members (user_id, email, role, invited_by, created_at)
       SELECT ?1, ?2, i.role, i.invited_by, ?3 FROM invites i WHERE i.email = ?2 AND i.accepted_at IS NULL
       ON CONFLICT (user_id) DO NOTHING`,
    ).bind(userId, email, now),
    env.DB.prepare('UPDATE invites SET accepted_at = ?3, accepted_by = ?1 WHERE email = ?2 AND accepted_at IS NULL').bind(userId, email, now),
  ]);
  if (!res[0]?.meta.changes) return null;
  const row = await env.DB.prepare('SELECT role FROM members WHERE user_id = ?1').bind(userId).first<{ role: string }>();
  await audit(env, userId, 'invite.accepted', row?.role ?? null);
  return row?.role ?? null;
}

const login = async (c: Ctx) => {
  const next = safeNext(c.url.searchParams.get('next'));
  if (!authConfigured(c.env)) return loginFailed(c, 'L’accesso non è ancora configurato.', next);
  const { url, state } = await beginLogin(c.env, c.url.origin, next);
  const headers = new Headers();
  headers.append('Set-Cookie', cookie(loginCookieName(c.req), await sealLoginState(c.env, state), { maxAge: 600, secure: isSecure(c.req) }));
  return redirect(url, headers);
};

const callback = async (c: Ctx) => {
  if (!authConfigured(c.env)) return loginFailed(c, 'L’accesso non è ancora configurato.');
  const state = await openLoginState(c.env, parseCookies(c.req)[loginCookieName(c.req)]);
  const next = state?.next ?? '/';
  const q = c.url.searchParams;
  if (q.get('error')) return loginFailed(c, q.get('error') === 'access_denied' ? 'Accesso annullato.' : 'Accesso non completato. Riprova.', next);
  const code = q.get('code');
  const returned = q.get('state');
  if (!state || !code || !returned || !safeEqual(returned, state.state)) {
    return loginFailed(c, 'Accesso non completato: la richiesta è scaduta. Riprova.', next);
  }
  let identity;
  try {
    identity = await completeLogin(c.env, c.url.origin, code, state);
  } catch (e) {
    return loginFailed(c, e instanceof HttpError ? e.message : 'Accesso non completato. Riprova.', next);
  }
  const now = nowIso();
  const freshId = crypto.randomUUID();
  const user = await c.env.DB.prepare(
    // Primo accesso: nasce l'account personale (nome di Google come nome iniziale; lo username si sceglie subito dopo).
    // Accessi successivi: stessa riga, trovata con il "sub" di Google (stabile anche se l'email cambia); il nome scelto resta.
    `INSERT INTO users (id, google_sub, email, name, avatar_url, created_at, last_login_at, display_name)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, nullif(substr(trim(coalesce(?4, '')), 1, 40), ''))
     ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, name = excluded.name, avatar_url = excluded.avatar_url,
       last_login_at = excluded.last_login_at
     RETURNING id`,
  )
    .bind(freshId, identity.sub, identity.email, identity.name, identity.picture, now)
    .first<{ id: string }>();
  if (!user) return loginFailed(c, 'Accesso non completato. Riprova.', next);
  // Account appena nato: se questa identità Google aveva già un account (poi eliminato), ritrova blocchi e limiti di oggi.
  if (user.id === freshId) await restoreIdentity(c.env, user.id, identity.sub);
  await c.env.DB.prepare('UPDATE members SET email = ?2 WHERE user_id = ?1 AND email <> ?2').bind(user.id, identity.email).run();
  // Nuova sessione a ogni accesso (niente session fixation): l'eventuale sessione precedente di questo browser viene chiusa.
  await destroySession(c.env, c.req);
  const headers = new Headers();
  headers.append('Set-Cookie', await createSession(c.env, c.req, user.id));
  headers.append('Set-Cookie', cookie(loginCookieName(c.req), '', { maxAge: 0, secure: isSecure(c.req) }));
  await claimInvite(c.env, user.id, identity.email);
  c.waitUntil(purgeExpiredSessions(c.env));
  c.waitUntil(purgeOldCounters(c.env));
  return redirect(next, headers);
};

/**
 * Chi esce non lascia niente sul dispositivo: oltre al cookie, il browser svuota la sua cache HTTP di questo sito
 * (le foto private già viste, che altrimenti resterebbero su disco fino alla prossima riconvalida).
 */
const leaving = (c: Ctx) => ({ 'Set-Cookie': clearSessionCookie(c.req), 'Clear-Site-Data': '"cache"' });

const logout = async (c: Ctx) => {
  await destroySession(c.env, c.req);
  return json({ ok: true }, { headers: leaving(c) });
};

const logoutAll = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(u.id).run();
  return json({ ok: true }, { headers: leaving(c) });
};

const profileOut = (u: SessionUser) => ({ username: u.username, displayName: u.displayName, avatar: u.avatar, joinedAt: u.createdAt });

const me = async (c: Ctx) => {
  const u = await currentUser(c.env, c.req);
  // Una sola lettura in più per chi ha fatto l'accesso: è Seppia? quanti avvisi non letti?
  const extra = u
    ? await c.env.DB.prepare(
        `SELECT (SELECT redeemed_by FROM gift_codes WHERE redeemed_at IS NOT NULL AND redeemed_by IS NOT NULL) AS seppia,
                (SELECT count(*) FROM notifications WHERE user_id = ?1 AND read_at IS NULL) AS unread,
                EXISTS (SELECT 1 FROM photo_tombstones) AS leftovers`,
      )
        .bind(u.id)
        .first<{ seppia: string | null; unread: number; leftovers: number }>()
    : null;
  // Foto eliminate i cui byte sono ancora nell'archivio (un account cancellato con molte foto, un blocco): si finisce
  // di toglierle un po' alla volta, a ogni apertura dell'app di chiunque, senza aspettare un'altra eliminazione.
  if (extra?.leftovers) c.waitUntil(purgeTombstones(c.env));
  return json({
    configured: authConfigured(c.env),
    environment: isProduction(c.env) ? 'production' : c.env.ENVIRONMENT,
    // L'email esce solo qui, e solo per il suo titolare.
    user: u ? { id: u.id, email: u.email, name: u.name ?? undefined } : null,
    // Ruolo nel ricettario: non riguarda i dati personali.
    role: u?.role ?? null,
    // Solo un'indicazione per l'interfaccia (mostrare o no «Crea una ricetta»): i permessi veri li controlla ogni rotta.
    seppia: Boolean(u && extra?.seppia === u.id),
    profile: u ? profileOut(u) : null,
    unread: extra?.unread ?? 0,
  });
};

const claim = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  return json({ role: await claimInvite(c.env, u.id, u.email) });
};

/** Nome, username, avatar. Lo username è unico (lo garantisce il database) e si può cambiare poche volte al giorno. */
const patchProfile = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const b = parse(ProfileBody, await readJson(c.req));
  let username: string | undefined;
  if (b.username !== undefined) {
    username = normalizeUsername(b.username);
    const problem = usernameProblem(username);
    if (problem) throw new HttpError('invalid', USERNAME_HELP[problem], { field: 'username', reason: problem });
    if (GIFT_USERNAMES.has(username) && !(await isSeppia(c.env, u))) throw new HttpError('invalid', USERNAME_HELP.reserved, { field: 'username', reason: 'reserved' });
  }
  if (username !== undefined && username !== u.username) await hitOrThrow(c.env, u.id, 'profile_change', 'Hai cambiato username troppe volte oggi. Riprova domani.');
  try {
    await c.env.DB.prepare('UPDATE users SET display_name = coalesce(?2, display_name), username = coalesce(?3, username), avatar = coalesce(?4, avatar) WHERE id = ?1')
      .bind(u.id, b.displayName ?? null, username ?? null, b.avatar ?? null)
      .run();
  } catch (e) {
    if (e instanceof Error && /UNIQUE constraint failed: users\.username/.test(e.message)) throw new HttpError('conflict', 'Questo username è già preso.', { field: 'username', reason: 'taken' });
    throw e;
  }
  return json(profileOut({ ...u, username: username ?? u.username, displayName: b.displayName ?? u.displayName, avatar: b.avatar ?? u.avatar }));
};

const stateKey = (c: Ctx) => parse(StateKeySchema, c.params.key);

/** Stato personale (lista della spesa, «in casa»): un valore per chiave, per account. Vince l'ultima scrittura. */
const getState = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const row = await c.env.DB.prepare('SELECT value, updated_at FROM user_state WHERE user_id = ?1 AND key = ?2').bind(u.id, stateKey(c)).first<{ value: string; updated_at: string }>();
  return json({ value: row ? (JSON.parse(row.value) as unknown) : null, updatedAt: row?.updated_at ?? null });
};

const putState = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const key = stateKey(c);
  const body = (await readJson(c.req)) as { value?: unknown };
  if (body === null || typeof body !== 'object' || !('value' in body)) throw new HttpError('invalid', 'Manca il valore.');
  const value = JSON.stringify(body.value ?? null);
  if (value.length >= 32768) throw new HttpError('quota', 'Lista troppo lunga per essere sincronizzata.');
  await hitOrThrow(c.env, u.id, 'state_put', 'Troppe modifiche oggi: la sincronizzazione riprende domani.');
  await c.env.DB.prepare(
    `INSERT INTO user_state (user_id, key, value, updated_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(u.id, key, value, nowIso())
    .run();
  return json({ ok: true });
};

/**
 * Tutti i dati dell'account, e solo quelli: profilo, raccolte, liste, i propri ricordi, ciò che si è aggiunto ai ricordi
 * altrui, amici, proposte. Dei ricordi condivisi da altri c'è solo il riferimento. Le foto sono elencate: i byte si
 * scaricano una alla volta da /api/photos/<id>, con la propria sessione.
 */
const exportMe = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  await hitOrThrow(c.env, u.id, 'export', 'Hai già scaricato i tuoi dati molte volte oggi. Riprova domani.');
  const db = c.env.DB;
  const [collections, state, entries, ratings, photos, people, shared, friends, blocks, proposals] = await db.batch([
    db.prepare('SELECT recipe_id, kind, created_at FROM collections WHERE user_id = ?1 ORDER BY created_at').bind(u.id),
    db.prepare('SELECT key, value, updated_at FROM user_state WHERE user_id = ?1').bind(u.id),
    db.prepare('SELECT id, seq, recipe_id, custom_title, cooked_on, date_precision, participants, servings, notes, changes, would_redo, created_at, updated_at FROM diary_entries WHERE owner_id = ?1 ORDER BY seq').bind(u.id),
    db.prepare(`SELECT r.entry_id, r.participant, r.score, r.updated_at FROM diary_ratings r JOIN diary_entries e ON e.id = r.entry_id WHERE e.owner_id = ?1 OR r.created_by = ?1`).bind(u.id),
    db.prepare(`SELECT ph.id, ph.entry_id, ph.mime, ph.width, ph.height, ph.bytes, ph.caption, ph.created_at FROM diary_photos ph JOIN diary_entries e ON e.id = ph.entry_id
                 WHERE ph.status = 'ready' AND (ph.created_by = ?1 OR (e.owner_id = ?1 AND ph.created_by IS NULL))`).bind(u.id),
    db.prepare(`SELECT p.entry_id, p.status, p.invited_at, x.username FROM memory_participants p JOIN diary_entries e ON e.id = p.entry_id JOIN users x ON x.id = p.user_id WHERE e.owner_id = ?1`).bind(u.id),
    db.prepare(`SELECT p.entry_id, p.status, p.invited_at, o.username AS owner FROM memory_participants p JOIN diary_entries e ON e.id = p.entry_id LEFT JOIN users o ON o.id = e.owner_id WHERE p.user_id = ?1`).bind(u.id),
    db.prepare(`SELECT f.status, f.requested_by = ?1 AS by_me, f.created_at, ${personCols('x')} FROM friendships f JOIN users x ON x.id = CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END WHERE f.user_a = ?1 OR f.user_b = ?1`).bind(u.id),
    // Come nell'elenco degli amici: chi a sua volta mi ha bloccato non compare.
    db.prepare(`SELECT b.created_at, ${personCols('x')} FROM user_blocks b JOIN users x ON x.id = b.blocked_id WHERE b.blocker_id = ?1 AND NOT EXISTS (SELECT 1 FROM user_blocks r WHERE r.blocker_id = x.id AND r.blocked_id = ?1)`).bind(u.id),
    db.prepare('SELECT title, source_url, note, status, owner_note, created_at FROM recipe_proposals WHERE created_by = ?1 ORDER BY created_at').bind(u.id),
  ]);
  const rows = <T>(r: D1Result | undefined) => (r?.results ?? []) as T[];
  return json({
    exportedAt: nowIso(),
    account: { email: u.email, googleName: u.name, role: u.role, joinedAt: u.createdAt },
    profile: profileOut(u),
    collections: rows(collections),
    state: Object.fromEntries(rows<{ key: string; value: string; updated_at: string }>(state).map((s) => [s.key, { value: JSON.parse(s.value) as unknown, updatedAt: s.updated_at }])),
    diary: rows<Record<string, unknown>>(entries).map((e) => ({ ...e, participants: JSON.parse(String(e.participants)) as unknown })),
    ratings: rows(ratings),
    photos: rows<{ id: string }>(photos).map((p) => ({ ...p, download: `/api/photos/${p.id}` })),
    sharedByMe: rows(people),
    sharedWithMe: rows(shared),
    friends: rows<PersonRow & { status: string; by_me: number; created_at: string }>(friends).map((f) => ({ ...personOut(f), status: f.status, requestedByMe: Boolean(f.by_me), since: f.created_at })),
    blocked: rows<PersonRow & { created_at: string }>(blocks).map((b) => ({ ...personOut(b), since: b.created_at })),
    proposals: rows(proposals),
    photoSpace: { ...(await userPhotoUsage(c.env, u.id)), limitBytes: userLimitBytes(c.env) },
  });
};

/**
 * Cancellazione del proprio account, in un'unica transazione. Sparisce tutto ciò che è suo: profilo, sessioni, ruolo,
 * raccolte, liste, amicizie, blocchi, avvisi, i suoi ricordi (per chiunque li vedesse) con voti e foto, e ciò che
 * aveva aggiunto ai ricordi altrui. I byte delle foto vengono tolti dall'archivio subito dopo.
 * Chi è l'unico a gestire il ricettario deve prima nominare qualcun altro (lo impone il database).
 */
const deleteMe = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const park = await parkIdentityStmts(c.env, u.id);
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO audit_log (at, actor, action, detail) VALUES (?1, NULL, ?2, ?3)').bind(nowIso(), 'account.deleted', u.role ?? 'nessun ruolo'),
    // Ciò che ha aggiunto ai ricordi degli altri («IS NOT» perché una voce senza proprietario ha owner_id nullo).
    c.env.DB.prepare('DELETE FROM diary_photos WHERE created_by = ?1 AND entry_id IN (SELECT id FROM diary_entries WHERE owner_id IS NOT ?1)').bind(u.id),
    c.env.DB.prepare('DELETE FROM diary_ratings WHERE created_by = ?1 AND entry_id IN (SELECT id FROM diary_entries WHERE owner_id IS NOT ?1)').bind(u.id),
    // Voci scritte da lui e rimaste senza proprietario (scritte con una versione precedente dell'app).
    c.env.DB.prepare('DELETE FROM diary_entries WHERE owner_id IS NULL AND created_by = ?1').bind(u.id),
    c.env.DB.prepare('DELETE FROM recipe_proposals WHERE created_by = ?1').bind(u.id),
    // L'invito con cui era entrato nel ricettario porta la sua email: se ne va con lui.
    c.env.DB.prepare('DELETE FROM invites WHERE accepted_by = ?1').bind(u.id),
    // Nel registro delle azioni sul ricettario il suo identificativo non serve più a nessuno.
    c.env.DB.prepare(`UPDATE audit_log SET detail = replace(detail, ?1, 'account eliminato') WHERE instr(coalesce(detail, ''), ?1) > 0`).bind(u.id),
    // I blocchi ricevuti e i contatori di oggi non si azzerano cancellando l'account (worker/lib/identity.ts).
    ...park,
    // Tutto il resto segue l'account (ON DELETE CASCADE): i suoi ricordi, e con loro foto, voti, inviti, avvisi.
    c.env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(u.id),
  ]);
  c.waitUntil(purgeTombstones(c.env).then(() => dropStalePending(c.env)));
  return json({ ok: true }, { headers: leaving(c) });
};

export const authRoutes: Route[] = [
  ['GET', '/api/auth/login', login],
  ['GET', '/api/auth/callback', callback],
  ['POST', '/api/auth/logout', logout],
  ['POST', '/api/auth/logout-all', logoutAll],
  ['GET', '/api/me', me],
  ['DELETE', '/api/me', deleteMe],
  ['PATCH', '/api/me/profile', patchProfile],
  ['GET', '/api/me/export', exportMe],
  ['GET', '/api/me/state/:key', getState],
  ['PUT', '/api/me/state/:key', putState],
  ['POST', '/api/me/claim-invite', claim],
];
