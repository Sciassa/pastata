import { requireUser } from '../lib/authz';
import { giftHash, readGiftCode } from '../../src/domain/gift-code';
import { CONTEXT_TTL_SEC, GIFT_LIMITS, openGiftContext, sealGiftContext } from '../lib/gift';
import { HttpError, cookie, errorResponse, json, nowIso, parseCookies, readJson } from '../lib/http';
import { authConfigured } from '../lib/oidc';
import { GLOBAL, hit } from '../lib/rate';
import type { Ctx, Route } from '../lib/router';
import { currentUser, giftCookieName, isSecure } from '../lib/session';
import { GiftHoldBody, parse } from '../lib/validate';

interface GiftRow {
  id: string;
  created_by: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  redeemed_at: string | null;
  redeemed_by: string | null;
}

const pendingCode = (c: Ctx) => openGiftContext(c.env, parseCookies(c.req)[giftCookieName(c.req)]);
const forget = (c: Ctx) => ({ 'Set-Cookie': cookie(giftCookieName(c.req), '', { maxAge: 0, secure: isSecure(c.req) }) });

/** Pubblico: solo sì/no. `pending`: questo browser ha un QR in attesa di conferma (non dice se è valido). */
const status = async (c: Ctx) => {
  const u = await currentUser(c.env, c.req);
  const row = await c.env.DB.prepare(
    `SELECT (SELECT count(*) FROM gift_codes WHERE redeemed_at IS NOT NULL) AS redeemed,
            (SELECT count(*) FROM gift_codes WHERE redeemed_at IS NULL AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?1)) AS available,
            (SELECT count(*) FROM gift_codes WHERE redeemed_by = ?2) AS mine`,
  )
    .bind(nowIso(), u?.id ?? '')
    .first<{ redeemed: number; available: number; mine: number }>();
  return json({ available: Boolean(row?.available), redeemed: Boolean(row?.redeemed), mine: Boolean(row?.mine), pending: (await pendingCode(c)) !== null });
};

/**
 * La pagina aperta dal QR consegna il codice, che resta in un cookie HttpOnly cifrato finché non si conferma (30 minuti,
 * accesso con Google compreso). Non consuma nulla, non tocca il database e non dice se il codice è giusto: altrimenti
 * si potrebbero provare codici senza accesso e senza limiti.
 */
const hold = async (c: Ctx) => {
  if (!authConfigured(c.env)) throw new HttpError('not_configured', 'L’accesso non è ancora configurato.');
  const code = readGiftCode(c.env, parse(GiftHoldBody, await readJson(c.req)).code);
  if (!code) throw new HttpError('invalid', 'QR non valido.', { reason: 'wrong' });
  const value = await sealGiftContext(c.env, code);
  return json({ ok: true }, { headers: { 'Set-Cookie': cookie(giftCookieName(c.req), value, { maxAge: CONTEXT_TTL_SEC, secure: isSecure(c.req) }) } });
};

/**
 * Conferma: solo con l'accesso fatto e con una POST dal sito. Non serve essere stati invitati.
 * Passa di mano soltanto il ruolo nel ricettario: chi conferma diventa proprietario, chi lo era diventa collaboratore.
 * Nessun collegamento fra i due account: né amicizia, né richieste, né avvisi, né ricordi condivisi.
 * Tutto in un'unica transazione: il codice viene consumato con un UPDATE condizionale, e i ruoli cambiano solo se
 * quell'UPDATE ha preso il codice per questa persona. Due richieste simultanee: ne passa una sola.
 */
const redeem = async (c: Ctx) => {
  try {
    return await transfer(c);
  } catch (e) {
    // Un codice che non può più servire non resta sul dispositivo. Chi l'ha creato può invece cambiare account e confermare.
    if (e instanceof HttpError && ['wrong', 'used', 'revoked', 'expired'].includes(String(e.extra.reason))) return errorResponse(e, forget(c));
    throw e;
  }
};

const transfer = async (c: Ctx): Promise<Response> => {
  const u = await requireUser(c.env, c.req);
  const code = await pendingCode(c);
  if (!code) throw new HttpError('invalid', 'La richiesta è scaduta. Inquadra di nuovo il QR.', { reason: 'missing' });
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
    return new HttpError('rate_limited', 'Troppi tentativi. Riprova tra un quarto d’ora.', { retryAfterSec: Math.max(60, Math.ceil((until - now) / 1000)) });
  };
  // Il limite personale ferma chi ha sbagliato troppo, anche se poi ha il codice giusto: riguarda solo lui.
  if ((lim?.mine ?? 0) >= GIFT_LIMITS.perUser) throw tooMany(true);

  /**
   * Codice sbagliato: il tentativo viene registrato solo se i due limiti lo permettono, con una sola istruzione
   * (richieste simultanee non li superano). Il limite globale ferma soltanto i codici sbagliati: chi ha quello giusto
   * passa sempre, così nessuno può bloccare il trasferimento riempiendo il contatore.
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
    throw new HttpError('invalid', 'QR non valido.', { reason: 'wrong' });
  };

  const row = await c.env.DB.prepare('SELECT id, created_by, expires_at, revoked_at, redeemed_at, redeemed_by FROM gift_codes WHERE code_hmac = ?1').bind(await giftHash(c.env, code)).first<GiftRow>();
  if (!row) return wrong();
  if (row.redeemed_by === u.id) return json({ ok: true, already: true }, { headers: forget(c) });
  if (row.redeemed_at) throw new HttpError('conflict', 'Questo QR è già stato usato.', { reason: 'used' });
  if (row.revoked_at) throw new HttpError('conflict', 'Questo QR non è più valido.', { reason: 'revoked' });
  if (row.expires_at && row.expires_at <= new Date(now).toISOString()) throw new HttpError('conflict', 'Questo QR è scaduto.', { reason: 'expired' });
  // Chi ha creato il QR, o gestisce già il ricettario, non può consumarlo per sbaglio.
  if (row.created_by === u.id || u.role === 'owner') throw new HttpError('conflict', 'Questo account gestisce già il ricettario.', { reason: 'creator' });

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
    c.env.DB.prepare(`INSERT INTO audit_log (at, actor, action, detail) SELECT ?3, ?2, 'gift.redeemed', 'proprietà trasferita' WHERE ${mine}`).bind(row.id, u.id, at),
    c.env.DB.prepare(`INSERT INTO gift_attempts (user_id, at, ok) SELECT ?2, ?3, 1 WHERE ${mine}`).bind(row.id, u.id, at),
  ]);
  if (!res[0]?.meta.changes) {
    // Un'altra richiesta è arrivata prima: se era della stessa persona (doppio tocco) il trasferimento è comunque suo.
    const after = await c.env.DB.prepare('SELECT redeemed_by FROM gift_codes WHERE id = ?1').bind(row.id).first<{ redeemed_by: string | null }>();
    if (after?.redeemed_by === u.id) return json({ ok: true, already: true }, { headers: forget(c) });
    throw new HttpError('conflict', 'Questo QR è già stato usato.', { reason: 'used' });
  }
  return json({ ok: true, already: false }, { headers: forget(c) });
};

export const giftRoutes: Route[] = [
  ['GET', '/api/gift/status', status],
  ['POST', '/api/gift/hold', hold],
  ['POST', '/api/gift/redeem', redeem],
];
