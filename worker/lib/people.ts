/**
 * Persone: ciò che di un account si può mostrare agli altri, e i rapporti tra due account (amicizia, blocco).
 * Agli altri escono solo username, nome scelto e avatar: mai email, mai identificativi interni.
 */
import type { Env } from '../env';
import { DEFAULT_AVATAR, USERNAME_RE, isAvatar, normalizeUsername, type Avatar } from '../../src/domain/social';
import { HttpError } from './http';
import { shownName } from './session';

export interface PersonRow {
  id: string;
  username: string | null;
  display_name: string | null;
  name: string | null;
  avatar: string | null;
}
export interface Person {
  username: string;
  displayName: string;
  avatar: Avatar;
}

/** Colonne di `users` che servono a descrivere una persona, con un prefisso per le join. */
export const personCols = (alias: string, prefix = '') =>
  `${alias}.id AS ${prefix}id, ${alias}.username AS ${prefix}username, ${alias}.display_name AS ${prefix}display_name, ${alias}.name AS ${prefix}name, ${alias}.avatar AS ${prefix}avatar`;

export const personOut = (r: PersonRow): Person => ({
  username: r.username ?? '',
  displayName: shownName(r.display_name, r.name),
  avatar: isAvatar(r.avatar) ? r.avatar : DEFAULT_AVATAR,
});

/** Coppia ordinata: la chiave di `friendships`. */
export const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

/** Condizione SQL: tra i due account c'è un blocco, in un verso o nell'altro. */
export const blockedSql = (x: string, y: string) =>
  `EXISTS (SELECT 1 FROM user_blocks WHERE (blocker_id = ${x} AND blocked_id = ${y}) OR (blocker_id = ${y} AND blocked_id = ${x}))`;

export const NOT_FOUND_PERSON = 'Nessun account con questo username.';

/** Cerca un account per username esatto (già scelto). Non dice nulla sui blocchi: lo decide chi chiama. */
export async function userByUsername(env: Env, raw: string): Promise<PersonRow | null> {
  const username = normalizeUsername(raw);
  if (!USERNAME_RE.test(username)) return null;
  return env.DB.prepare(`SELECT ${personCols('u')} FROM users u WHERE u.username = ?1`).bind(username).first<PersonRow>();
}

/**
 * La persona indicata, vista da `me`: se non esiste o mi ha bloccato la risposta è la stessa («nessuno»), così un
 * blocco non si può scoprire per tentativi.
 */
export async function visiblePerson(env: Env, me: string, raw: string): Promise<PersonRow> {
  const p = await userByUsername(env, raw);
  if (!p) throw new HttpError('not_found', NOT_FOUND_PERSON);
  if (p.id !== me) {
    const hidden = await env.DB.prepare('SELECT 1 FROM user_blocks WHERE blocker_id = ?1 AND blocked_id = ?2').bind(p.id, me).first();
    if (hidden) throw new HttpError('not_found', NOT_FOUND_PERSON);
  }
  return p;
}

export type NotificationKind = 'friend_request' | 'friend_accepted' | 'memory_invite' | 'memory_accepted' | 'memory_photo';

/** Un avviso per una persona (ne resta uno solo per tipo, mittente e ricordo: quello nuovo sostituisce il vecchio). */
export const notifyStmt = (env: Env, userId: string, kind: NotificationKind, actorId: string, entryId: string | null, now: string) =>
  env.DB.prepare('INSERT OR REPLACE INTO notifications (user_id, kind, actor_id, entry_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(userId, kind, actorId, entryId, now);

/** Toglie un avviso che non ha più senso (richiesta annullata, invito ritirato o già risolto). */
export const unnotifyStmt = (env: Env, userId: string, kind: NotificationKind, actorId: string, entryId: string | null) =>
  env.DB.prepare(`DELETE FROM notifications WHERE user_id = ?1 AND kind = ?2 AND actor_id = ?3 AND coalesce(entry_id, '') = coalesce(?4, '')`).bind(userId, kind, actorId, entryId);

/**
 * Ciò che una persona ha aggiunto ai ricordi di un'altra (foto, voti) sparisce quando non vi partecipa più:
 * ognuno resta padrone di ciò che ha messo. `entryId` limita a un solo ricordo; senza, vale per tutti i ricordi di `ownerId`.
 * Le foto tolte lasciano la loro chiave in photo_tombstones (trigger) e i byte vengono cancellati dall'archivio.
 */
export function dropContributionsStmts(env: Env, userId: string, where: { entryId: string } | { ownerId: string }): D1PreparedStatement[] {
  if ('entryId' in where) {
    // Mai le cose di chi ha scritto il ricordo: quelle restano con il ricordo.
    const notOwner = 'NOT EXISTS (SELECT 1 FROM diary_entries WHERE id = ?2 AND owner_id = ?1)';
    return [
      env.DB.prepare(`DELETE FROM diary_photos WHERE created_by = ?1 AND entry_id = ?2 AND ${notOwner}`).bind(userId, where.entryId),
      env.DB.prepare(`DELETE FROM diary_ratings WHERE created_by = ?1 AND entry_id = ?2 AND ${notOwner}`).bind(userId, where.entryId),
    ];
  }
  const mine = '(SELECT id FROM diary_entries WHERE owner_id = ?2)';
  return [
    env.DB.prepare(`DELETE FROM diary_photos WHERE created_by = ?1 AND entry_id IN ${mine}`).bind(userId, where.ownerId),
    env.DB.prepare(`DELETE FROM diary_ratings WHERE created_by = ?1 AND entry_id IN ${mine}`).bind(userId, where.ownerId),
  ];
}
