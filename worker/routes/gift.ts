import { audit, requireOwner, requireUser } from '../lib/authz';
import { GIFT_LIMITS, formatGiftCode, generateGiftCode, giftHmac, normalizeGiftCode } from '../lib/gift';
import { HttpError, json, nowIso, readJson } from '../lib/http';
import { GLOBAL, hit } from '../lib/rate';
import type { Ctx, Route } from '../lib/router';
import { currentUser } from '../lib/session';
import { GiftCreateBody, GiftRedeemBody, parse } from '../lib/validate';
import type { Env } from '../env';

interface GiftRow {
  id: string;
  created_at: string;
  created_by: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  redeemed_at: string | null;
  redeemed_by: string | null;
}

const configured = (env: Env) => Boolean(env.GIFT_PEPPER && env.GIFT_PEPPER.length >= 32);

/** Pubblico: solo due sì/no, niente che aiuti a indovinare il codice. */
const status = async (c: Ctx) => {
  const u = await currentUser(c.env, c.req);
  const now = nowIso();
  const row = await c.env.DB.prepare(
    `SELECT (SELECT count(*) FROM gift_codes WHERE redeemed_at IS NOT NULL) AS redeemed,
            (SELECT count(*) FROM gift_codes WHERE redeemed_at IS NULL AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?1)) AS available,
            (SELECT count(*) FROM gift_codes WHERE redeemed_by = ?2) AS mine,
            (SELECT count(*) FROM diary_entries e WHERE e.gift_share = 1 AND e.owner_id IN (SELECT created_by FROM gift_codes)) AS memory`,
  )
    .bind(now, u?.id ?? '')
    .first<{ redeemed: number; available: number; mine: number; memory: number }>();
  return json({ configured: configured(c.env), available: Boolean(row?.available), redeemed: Boolean(row?.redeemed), mine: Boolean(row?.mine), memory: Boolean(row?.memory) });
};

/**
 * Riscatto del regalo. Non serve essere stati invitati né avere già un account: basta l'accesso con Google.
 * Chi lo riscatta diventa proprietario del RICETTARIO; chi lo era diventa collaboratore. Passa di mano solo quello:
 * diario, foto, raccolte e liste di chi ha fatto il regalo restano suoi e privati.
 * Con il regalo arrivano due cose in più, dichiarate nella pagina prima di confermare: i ricordi che chi ha creato il
 * codice ha segnato come parte del regalo (la Pastata #001) diventano condivisi con chi lo riscatta, e i due diventano
 * amici. Nessun altro ricordo viene condiviso.
 * Tutto in un'unica transazione: il codice viene consumato con un UPDATE condizionale, e i ruoli cambiano solo se
 * quell'UPDATE ha preso il codice per questa persona. Due richieste simultanee: ne passa una sola.
 */
const redeem = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  if (!configured(c.env)) throw new HttpError('not_configured', 'Il regalo non è ancora pronto.');
  const { code: raw } = parse(GiftRedeemBody, await readJson(c.req));
  const now = Date.now();

  const lim = await c.env.DB.prepare(
    `SELECT (SELECT count(*) FROM gift_attempts WHERE user_id = ?1 AND ok = 0 AND at > ?2) AS mine,
            (SELECT min(at) FROM gift_attempts WHERE user_id = ?1 AND ok = 0 AND at > ?2) AS first,
            (SELECT count(*) FROM gift_attempts WHERE ok = 0 AND at > ?3) AS everyone`,
  )
    .bind(u.id, new Date(now - GIFT_LIMITS.perUserWindowMs).toISOString(), new Date(now - GIFT_LIMITS.globalWindowMs).toISOString())
    .first<{ mine: number; first: string | null; everyone: number }>();
  const tooMany = (mine: boolean) => {
    const until = mine && lim?.first ? Date.parse(lim.first) + GIFT_LIMITS.perUserWindowMs : now + GIFT_LIMITS.perUserWindowMs;
    return new HttpError('rate_limited', 'Troppi tentativi. Aspetta un quarto d’ora e riprova con calma.', { retryAfterSec: Math.max(60, Math.ceil((until - now) / 1000)) });
  };
  // Il limite personale ferma chi ha sbagliato troppo, anche se poi scrive il codice giusto: riguarda solo lui.
  if ((lim?.mine ?? 0) >= GIFT_LIMITS.perUser) throw tooMany(true);

  /**
   * Codice sbagliato: il tentativo viene registrato solo se i due limiti lo permettono, con una sola istruzione
   * (richieste simultanee non li superano). Il limite globale ferma soltanto i codici sbagliati: chi ha quello giusto
   * passa sempre, così nessuno può impedire a chi riceve il regalo di scartarlo riempiendo il contatore.
   */
  const wrong = async (): Promise<never> => {
    // Contatori giornalieri che non si azzerano cancellando l'account e rientrando (worker/lib/identity.ts).
    if (!(await hit(c.env, u.id, 'gift_wrong')) || !(await hit(c.env, GLOBAL, 'gift_wrong_all'))) throw tooMany(false);
    const res = await c.env.DB.prepare(
      `INSERT INTO gift_attempts (user_id, at, ok)
       SELECT ?1, ?2, 0
        WHERE (SELECT count(*) FROM gift_attempts WHERE user_id = ?1 AND ok = 0 AND at > ?3) < ?5
          AND (SELECT count(*) FROM gift_attempts WHERE ok = 0 AND at > ?4) < ?6`,
    )
      .bind(u.id, new Date(now).toISOString(), new Date(now - GIFT_LIMITS.perUserWindowMs).toISOString(), new Date(now - GIFT_LIMITS.globalWindowMs).toISOString(), GIFT_LIMITS.perUser, GIFT_LIMITS.global)
      .run();
    if (!res.meta.changes) throw tooMany(false);
    throw new HttpError('invalid', 'Il codice non è giusto. Controlla la cartolina e riprova.', { reason: 'wrong', attemptsLeft: Math.max(0, GIFT_LIMITS.perUser - (lim?.mine ?? 0) - 1) });
  };

  const code = normalizeGiftCode(c.env, raw);
  if (!code) return wrong();
  const hmac = await giftHmac(c.env, code);
  const row = await c.env.DB.prepare('SELECT id, created_at, created_by, expires_at, revoked_at, redeemed_at, redeemed_by FROM gift_codes WHERE code_hmac = ?1').bind(hmac).first<GiftRow>();
  if (!row) return wrong();
  if (row.redeemed_by === u.id) return json({ ok: true, role: 'owner', already: true });
  if (row.redeemed_at) throw new HttpError('conflict', 'Questo regalo è già stato scartato.', { reason: 'used' });
  if (row.revoked_at) throw new HttpError('conflict', 'Questo codice non è più valido. Chiedi a chi ti ha fatto il regalo.', { reason: 'revoked' });
  if (row.expires_at && row.expires_at <= new Date(now).toISOString()) throw new HttpError('conflict', 'Questo codice è scaduto. Chiedi a chi ti ha fatto il regalo.', { reason: 'expired' });
  // Chi ha preparato il regalo non può consumarlo per sbaglio provando il codice vero.
  if (row.created_by === u.id) throw new HttpError('conflict', 'Questo codice l’hai creato tu: è per chi riceve il regalo. Per provare usa l’ambiente di prova.', { reason: 'creator' });

  const at = new Date(now).toISOString();
  const mine = 'EXISTS (SELECT 1 FROM gift_codes WHERE id = ?1 AND redeemed_by = ?2 AND redeemed_at = ?3)';
  const res = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE gift_codes SET redeemed_at = ?3, redeemed_by = ?2
        WHERE id = ?1 AND redeemed_at IS NULL AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?3)
          AND NOT EXISTS (SELECT 1 FROM gift_codes WHERE redeemed_at IS NOT NULL)`,
    ).bind(row.id, u.id, at),
    // Prima il nuovo proprietario, poi la retrocessione degli altri: così c'è sempre almeno un proprietario.
    c.env.DB.prepare(
      `INSERT INTO members (user_id, email, role, invited_by, created_at) SELECT ?2, ?4, 'owner', NULL, ?3 WHERE ${mine}
       ON CONFLICT (user_id) DO UPDATE SET role = 'owner'`,
    ).bind(row.id, u.id, at, u.email),
    c.env.DB.prepare(`UPDATE members SET role = 'collaborator' WHERE role = 'owner' AND user_id <> ?2 AND ${mine}`).bind(row.id, u.id, at),
    // Anche gli inviti da proprietario non ancora accettati: altrimenti chi li riceve diventerebbe un secondo proprietario.
    c.env.DB.prepare(`UPDATE invites SET role = 'collaborator' WHERE role = 'owner' AND accepted_at IS NULL AND ${mine}`).bind(row.id, u.id, at),
    // I ricordi segnati come parte del regalo da chi ha creato il codice: condivisi, già accettati (riscattare è accettare).
    c.env.DB.prepare(
      `INSERT INTO memory_participants (entry_id, user_id, status, invited_at, responded_at)
       SELECT e.id, ?2, 'accepted', ?3, ?3 FROM diary_entries e
        WHERE e.gift_share = 1 AND e.owner_id = (SELECT created_by FROM gift_codes WHERE id = ?1) AND e.owner_id <> ?2 AND ${mine}
       ON CONFLICT (entry_id, user_id) DO UPDATE SET status = 'accepted', responded_at = excluded.responded_at`,
    ).bind(row.id, u.id, at),
    // Chi ha fatto il regalo e chi lo riceve diventano amici (serve per invitarsi ai prossimi ricordi; non mostra nulla).
    c.env.DB.prepare(
      `INSERT INTO friendships (user_a, user_b, status, requested_by, created_at, responded_at)
       SELECT min(g.created_by, ?2), max(g.created_by, ?2), 'accepted', g.created_by, ?3, ?3 FROM gift_codes g
        WHERE g.id = ?1 AND g.created_by IS NOT NULL AND g.created_by <> ?2 AND g.redeemed_by = ?2 AND g.redeemed_at = ?3
          AND NOT EXISTS (SELECT 1 FROM user_blocks WHERE (blocker_id = g.created_by AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = g.created_by))
       ON CONFLICT (user_a, user_b) DO UPDATE SET status = 'accepted', responded_at = excluded.responded_at`,
    ).bind(row.id, u.id, at),
    c.env.DB.prepare(
      `INSERT OR REPLACE INTO notifications (user_id, kind, actor_id, entry_id, created_at)
       SELECT g.created_by, 'friend_accepted', ?2, NULL, ?3 FROM gift_codes g
        WHERE g.id = ?1 AND g.created_by IS NOT NULL AND g.created_by <> ?2 AND g.redeemed_by = ?2 AND g.redeemed_at = ?3
          AND EXISTS (SELECT 1 FROM friendships f WHERE f.user_a = min(g.created_by, ?2) AND f.user_b = max(g.created_by, ?2) AND f.status = 'accepted')`,
    ).bind(row.id, u.id, at),
    c.env.DB.prepare(`INSERT INTO audit_log (at, actor, action, detail) SELECT ?3, ?2, 'gift.redeemed', 'proprietà trasferita' WHERE ${mine}`).bind(row.id, u.id, at),
    c.env.DB.prepare(`INSERT INTO gift_attempts (user_id, at, ok) SELECT ?2, ?3, 1 WHERE ${mine}`).bind(row.id, u.id, at),
  ]);
  if (!res[0]?.meta.changes) {
    // Un'altra richiesta è arrivata prima: se era della stessa persona (doppio tocco) il regalo è comunque suo.
    const after = await c.env.DB.prepare('SELECT redeemed_by FROM gift_codes WHERE id = ?1').bind(row.id).first<{ redeemed_by: string | null }>();
    if (after?.redeemed_by === u.id) return json({ ok: true, role: 'owner', already: true });
    throw new HttpError('conflict', 'Questo regalo è già stato scartato.', { reason: 'used' });
  }
  return json({ ok: true, role: 'owner', already: false });
};

/** Stato per il pannello del proprietario. Il codice non è recuperabile: nel database non c'è. */
const adminGet = async (c: Ctx) => {
  await requireOwner(c.env, c.req);
  const res = await c.env.DB.prepare(
    `SELECT g.created_at, g.expires_at, g.revoked_at, g.redeemed_at FROM gift_codes g ORDER BY g.created_at DESC LIMIT 1`,
  ).first<{ created_at: string; expires_at: string | null; revoked_at: string | null; redeemed_at: string | null }>();
  const redeemed = await c.env.DB.prepare(
    `SELECT g.redeemed_at, coalesce(u.display_name, u.name) AS who FROM gift_codes g LEFT JOIN users u ON u.id = g.redeemed_by
      WHERE g.redeemed_at IS NOT NULL`,
  ).first<{ redeemed_at: string; who: string | null }>();
  const now = nowIso();
  let state: 'none' | 'active' | 'expired' | 'revoked' | 'redeemed' = 'none';
  if (redeemed) state = 'redeemed';
  else if (res) state = res.revoked_at ? 'revoked' : res.expires_at && res.expires_at <= now ? 'expired' : 'active';
  return json({
    configured: configured(c.env),
    state,
    createdAt: res?.created_at ?? null,
    expiresAt: res?.expires_at ?? null,
    redeemedAt: redeemed?.redeemed_at ?? null,
    redeemedBy: redeemed?.who ?? null,
  });
};

/** Crea un codice nuovo (annullando l'eventuale precedente non usato) e lo mostra una volta sola. */
const adminCreate = async (c: Ctx) => {
  const u = await requireOwner(c.env, c.req);
  const b = parse(GiftCreateBody, await readJson(c.req));
  const code = generateGiftCode(c.env);
  const hmac = await giftHmac(c.env, code);
  const now = nowIso();
  const expires = b.expiresInDays ? new Date(Date.now() + b.expiresInDays * 86_400_000).toISOString() : null;
  const res = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE gift_codes SET revoked_at = ?1 WHERE redeemed_at IS NULL AND revoked_at IS NULL').bind(now),
    c.env.DB.prepare(
      `INSERT INTO gift_codes (id, code_hmac, created_at, created_by, expires_at)
       SELECT ?1, ?2, ?3, ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM gift_codes WHERE redeemed_at IS NOT NULL)`,
    ).bind(crypto.randomUUID(), hmac, now, u.id, expires),
  ]);
  if (!res[1]?.meta.changes) throw new HttpError('conflict', 'Il regalo è già stato scartato: non si creano altri codici.');
  await audit(c.env, u.id, 'gift.created', expires ? `scade ${expires.slice(0, 10)}` : 'senza scadenza');
  return json({ code: formatGiftCode(code), expiresAt: expires }, { status: 201 });
};

const adminRevoke = async (c: Ctx) => {
  const u = await requireOwner(c.env, c.req);
  const res = await c.env.DB.prepare('UPDATE gift_codes SET revoked_at = ?1 WHERE redeemed_at IS NULL AND revoked_at IS NULL').bind(nowIso()).run();
  if (res.meta.changes) await audit(c.env, u.id, 'gift.revoked');
  return json({ ok: true, revoked: res.meta.changes ?? 0 });
};

export const giftRoutes: Route[] = [
  ['GET', '/api/gift/status', status],
  ['POST', '/api/gift/redeem', redeem],
  ['GET', '/api/admin/gift', adminGet],
  ['POST', '/api/admin/gift', adminCreate],
  ['DELETE', '/api/admin/gift', adminRevoke],
];
