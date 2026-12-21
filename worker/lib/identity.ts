/**
 * Ciò che deve sopravvivere a «elimino l'account e rientro con lo stesso account Google»: i blocchi che altri hanno
 * messo su di me e i miei contatori di oggi. Altrimenti un blocco, o un limite giornaliero, si aggirerebbe in un minuto.
 * Dell'account eliminato resta solo un'impronta dell'identità Google (HMAC con un segreto del Worker: non reversibile,
 * inutile fuori da qui), per i blocchi finché chi ha bloccato non la toglie o non cancella il suo account, per i
 * contatori al massimo tre giorni (worker/lib/rate.ts).
 */
import type { Env } from '../env';
import { hmacHex } from './crypto';

const subHash = (env: Env, sub: string) => hmacHex(env.SESSION_SECRET ?? '', `pastata-sub:v1:${sub}`);
const parked = (hash: string) => `sub:${hash}`;

/** Da eseguire nella stessa transazione che elimina l'account, PRIMA della riga di `users`. */
export async function parkIdentityStmts(env: Env, userId: string): Promise<D1PreparedStatement[]> {
  const row = await env.DB.prepare('SELECT google_sub FROM users WHERE id = ?1').bind(userId).first<{ google_sub: string }>();
  if (!row) return [];
  const hash = await subHash(env, row.google_sub);
  return [
    env.DB.prepare('INSERT OR IGNORE INTO blocked_identities (blocker_id, sub_hash, created_at) SELECT blocker_id, ?2, created_at FROM user_blocks WHERE blocked_id = ?1').bind(userId, hash),
    env.DB.prepare('UPDATE OR REPLACE rate_counters SET scope = ?2 WHERE scope = ?1').bind(userId, parked(hash)),
  ];
}

/** Al primo accesso di un account nuovo: se quell'identità Google era già passata di qui, ritrova blocchi e contatori. */
export async function restoreIdentity(env: Env, userId: string, sub: string): Promise<void> {
  const hash = await subHash(env, sub);
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, created_at) SELECT blocker_id, ?1, created_at FROM blocked_identities WHERE sub_hash = ?2').bind(userId, hash),
    env.DB.prepare('DELETE FROM blocked_identities WHERE sub_hash = ?1').bind(hash),
    env.DB.prepare('UPDATE OR REPLACE rate_counters SET scope = ?1 WHERE scope = ?2').bind(userId, parked(hash)),
  ]);
}
