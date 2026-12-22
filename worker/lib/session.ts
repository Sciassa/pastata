/**
 * Sessioni lato server. Il browser riceve un token casuale (256 bit) in un cookie HttpOnly; D1 ne conserva solo
 * l'impronta SHA-256: chi leggesse il database non potrebbe usare le sessioni. Uscire cancella la riga.
 */
import type { Env } from '../env';
import { randomToken, sha256Hex } from './crypto';
import { cookie, parseCookies, nowIso } from './http';
import { DEFAULT_AVATAR, isAvatar, type Avatar } from '../../src/domain/social';

export type Role = 'member' | 'collaborator' | 'owner';

export interface SessionUser {
  id: string;
  email: string;
  /** Nome dell'account Google. */
  name: string | null;
  /** Ruolo nel ricettario (catalogo, pannello). Non dà alcun accesso ai dati personali di altri. */
  role: Role | null;
  /** Null finché la persona non ha scelto come farsi chiamare (onboarding). */
  username: string | null;
  /** Nome mostrato: quello scelto, altrimenti quello di Google. */
  displayName: string;
  avatar: Avatar;
  createdAt: string;
}

export const NO_NAME = 'Senza nome';
export const shownName = (displayName: string | null, name: string | null): string => (displayName?.trim() || name?.trim() || NO_NAME).slice(0, 40);

/**
 * Durata fissa, non scorrevole: dopo 90 giorni si rientra con Google (un tocco). È voluto: Google elimina i client
 * OAuth che non ricevono richieste per 6 mesi, e un accesso periodico di chi usa l'app lo tiene vivo senza trucchi.
 */
export const SESSION_DAYS = 90;
const DAY_MS = 86_400_000;

export const isSecure = (req: Request) => new URL(req.url).protocol === 'https:';
/** Con HTTPS il prefisso __Host- vincola il cookie a questo host, a Path=/ e a Secure. */
export const sessionCookieName = (req: Request) => (isSecure(req) ? '__Host-pastata_session' : 'pastata_session');
export const loginCookieName = (req: Request) => (isSecure(req) ? '__Host-pastata_login' : 'pastata_login');
export const giftCookieName = (req: Request) => (isSecure(req) ? '__Host-pastata_gift' : 'pastata_gift');

export async function createSession(env: Env, req: Request, userId: string): Promise<string> {
  const token = randomToken(32);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (id_hash, user_id, created_at, last_seen_at, expires_at) VALUES (?1, ?2, ?3, ?3, ?4)')
    .bind(await sha256Hex(token), userId, new Date(now).toISOString(), new Date(now + SESSION_DAYS * DAY_MS).toISOString())
    .run();
  return cookie(sessionCookieName(req), token, { maxAge: SESSION_DAYS * 86400, secure: isSecure(req) });
}

export const clearSessionCookie = (req: Request) => cookie(sessionCookieName(req), '', { maxAge: 0, secure: isSecure(req) });

export async function destroySession(env: Env, req: Request): Promise<void> {
  const token = parseCookies(req)[sessionCookieName(req)];
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?1').bind(await sha256Hex(token)).run();
}

interface Row {
  id: string;
  email: string;
  name: string | null;
  role: Role | null;
  username: string | null;
  display_name: string | null;
  avatar: string | null;
  created_at: string;
  last_seen_at: string;
  id_hash: string;
}

/**
 * Utente della richiesta, con il ruolo letto dal database a ogni chiamata (mai dal browser, mai dal cookie):
 * un ruolo revocato smette di valere alla richiesta successiva.
 */
export async function currentUser(env: Env, req: Request): Promise<SessionUser | null> {
  const token = parseCookies(req)[sessionCookieName(req)];
  if (!token || token.length < 40 || token.length > 64) return null;
  const now = nowIso();
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.username, u.display_name, u.avatar, u.created_at, m.role, s.last_seen_at, s.id_hash
       FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN members m ON m.user_id = u.id
      WHERE s.id_hash = ?1 AND s.expires_at > ?2`,
  )
    .bind(await sha256Hex(token), now)
    .first<Row>();
  if (!row) return null;
  // Solo informativo (ultimo utilizzo), al massimo una scrittura al giorno per sessione. La scadenza non si sposta.
  if (Date.now() - Date.parse(row.last_seen_at) > DAY_MS) {
    await env.DB.prepare('UPDATE sessions SET last_seen_at = ?2 WHERE id_hash = ?1').bind(row.id_hash, now).run();
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    username: row.username,
    displayName: shownName(row.display_name, row.name),
    avatar: isAvatar(row.avatar) ? row.avatar : DEFAULT_AVATAR,
    createdAt: row.created_at,
  };
}

/** Pulizia delle sessioni scadute: chiamata a ogni accesso, non serve alcun processo pianificato. */
export async function purgeExpiredSessions(env: Env): Promise<void> {
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?1').bind(nowIso()).run();
}
