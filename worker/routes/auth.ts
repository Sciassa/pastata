import { isProduction } from '../env';
import { audit, isSeppia, requireUser } from '../lib/authz';
import { safeEqual } from '../lib/crypto';
import { HttpError, cookie, json, nowIso, parseCookies, redirect } from '../lib/http';
import { authConfigured, beginLogin, completeLogin, openLoginState, safeNext, sealLoginState } from '../lib/oidc';
import type { Ctx, Route } from '../lib/router';
import { clearSessionCookie, createSession, currentUser, destroySession, isSecure, loginCookieName, purgeExpiredSessions } from '../lib/session';
import { NameBody, parse } from '../lib/validate';
import { readJson } from '../lib/http';
import type { Env } from '../env';

/** La pagina /auth/callback dell'app mostra l'errore con le sue parole e il suo stile. */
function loginFailed(c: Ctx, message: string, next = '/'): Response {
  const q = new URLSearchParams({ error_description: message, next });
  const headers = new Headers();
  headers.append('Set-Cookie', cookie(loginCookieName(c.req), '', { maxAge: 0, secure: isSecure(c.req) }));
  return redirect(`/auth/callback?${q.toString()}`, headers);
}

/** Accetta l'invito in attesa per l'email verificata dell'account. Mai un ruolo più alto di quello dell'invito. */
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
  const user = await c.env.DB.prepare(
    `INSERT INTO users (id, google_sub, email, name, avatar_url, created_at, last_login_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
     ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, name = excluded.name, avatar_url = excluded.avatar_url,
       last_login_at = excluded.last_login_at
     RETURNING id`,
  )
    .bind(crypto.randomUUID(), identity.sub, identity.email, identity.name, identity.picture, now)
    .first<{ id: string }>();
  if (!user) return loginFailed(c, 'Accesso non completato. Riprova.', next);
  await c.env.DB.prepare('UPDATE members SET email = ?2 WHERE user_id = ?1 AND email <> ?2').bind(user.id, identity.email).run();
  // Nuova sessione a ogni accesso (niente session fixation): l'eventuale sessione precedente di questo browser viene chiusa.
  await destroySession(c.env, c.req);
  const headers = new Headers();
  headers.append('Set-Cookie', await createSession(c.env, c.req, user.id));
  headers.append('Set-Cookie', cookie(loginCookieName(c.req), '', { maxAge: 0, secure: isSecure(c.req) }));
  await claimInvite(c.env, user.id, identity.email);
  c.waitUntil(purgeExpiredSessions(c.env));
  return redirect(next, headers);
};

const logout = async (c: Ctx) => {
  await destroySession(c.env, c.req);
  return json({ ok: true }, { headers: { 'Set-Cookie': clearSessionCookie(c.req) } });
};

const logoutAll = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(u.id).run();
  return json({ ok: true }, { headers: { 'Set-Cookie': clearSessionCookie(c.req) } });
};

const me = async (c: Ctx) => {
  const u = await currentUser(c.env, c.req);
  return json({
    configured: authConfigured(c.env),
    environment: isProduction(c.env) ? 'production' : c.env.ENVIRONMENT,
    user: u ? { id: u.id, email: u.email, name: u.name ?? undefined, avatarUrl: u.avatarUrl ?? undefined } : null,
    role: u?.role ?? null,
    displayName: u?.displayName ?? null,
    // Solo un'indicazione per l'interfaccia (mostrare o no «Crea una ricetta»): i permessi veri li controlla ogni rotta.
    seppia: await isSeppia(c.env, u),
  });
};

const claim = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  return json({ role: await claimInvite(c.env, u.id, u.email) });
};

const rename = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  if (!u.role) throw new HttpError('forbidden', 'Questo account non è invitato.');
  const { displayName } = parse(NameBody, await readJson(c.req));
  await c.env.DB.prepare('UPDATE members SET display_name = ?2 WHERE user_id = ?1').bind(u.id, displayName || null).run();
  return json({ ok: true });
};

/**
 * Cancellazione del proprio account: profilo, ruolo, sessioni e raccolte spariscono. Le voci del diario sono ricordi
 * condivisi e restano, senza più riferimento all'account. L'ultimo proprietario deve prima nominarne un altro.
 */
const deleteMe = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO audit_log (at, actor, action, detail) VALUES (?1, NULL, ?2, ?3)').bind(nowIso(), 'account.deleted', u.role ?? 'nessun ruolo'),
    c.env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(u.id),
  ]);
  return json({ ok: true }, { headers: { 'Set-Cookie': clearSessionCookie(c.req) } });
};

export const authRoutes: Route[] = [
  ['GET', '/api/auth/login', login],
  ['GET', '/api/auth/callback', callback],
  ['POST', '/api/auth/logout', logout],
  ['POST', '/api/auth/logout-all', logoutAll],
  ['GET', '/api/me', me],
  ['PATCH', '/api/me', rename],
  ['DELETE', '/api/me', deleteMe],
  ['POST', '/api/me/claim-invite', claim],
];
