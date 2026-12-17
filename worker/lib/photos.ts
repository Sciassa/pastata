/**
 * Foto private: metadati in D1, byte in KV sotto una chiave unica mai riscritta.
 * D1 è la fonte di verità (permessi, spazio, esistenza); KV conserva solo i byte.
 */
import { type Env, isProduction } from '../env';

/** Quota gratuita di KV (1 GB). Le soglie sono percentuali di questa. */
export const KV_FREE_BYTES = 1_000_000_000;
export const DEFAULT_LIMIT_BYTES = 900_000_000;
export const MAX_PHOTOS_PER_ENTRY = 12;

/** Soglia di blocco dei nuovi caricamenti. Configurabile (PHOTO_LIMIT_BYTES), in produzione mai oltre 950 MB. */
export function limitBytes(env: Env): number {
  const n = Number(env.PHOTO_LIMIT_BYTES ?? '');
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT_BYTES;
  return isProduction(env) ? Math.min(n, 950_000_000) : n;
}

export type StorageLevel = 'ok' | 'notice' | 'warning' | 'blocked';

export interface StorageStats {
  usedBytes: number;
  limitBytes: number;
  quotaBytes: number;
  freeBytes: number;
  count: number;
  averageBytes: number;
  pending: number;
  toDelete: number;
  level: StorageLevel;
}

export function levelFor(used: number, limit: number): StorageLevel {
  if (used >= limit) return 'blocked';
  // 70% e 85% dello spazio gratuito; con una soglia di blocco più bassa (test) le percentuali seguono la soglia.
  const base = Math.min(KV_FREE_BYTES, limit / 0.9);
  if (used >= base * 0.85) return 'warning';
  if (used >= base * 0.7) return 'notice';
  return 'ok';
}

export async function storageStats(env: Env): Promise<StorageStats> {
  const [a, b] = await env.DB.batch<{ used?: number; n?: number; pending?: number }>([
    env.DB.prepare(`SELECT coalesce(sum(bytes), 0) AS used, count(*) AS n, coalesce(sum(status = 'pending'), 0) AS pending FROM diary_photos`),
    env.DB.prepare('SELECT count(*) AS n FROM photo_tombstones'),
  ]);
  const used = a?.results[0]?.used ?? 0;
  const count = a?.results[0]?.n ?? 0;
  const limit = limitBytes(env);
  return {
    usedBytes: used,
    limitBytes: limit,
    quotaBytes: KV_FREE_BYTES,
    freeBytes: Math.max(0, limit - used),
    count,
    averageBytes: count ? Math.round(used / count) : 0,
    pending: a?.results[0]?.pending ?? 0,
    toDelete: b?.results[0]?.n ?? 0,
    level: levelFor(used, limit),
  };
}

/** Cancella da KV le chiavi delle foto eliminate. Se KV fallisce la chiave resta in elenco e si riprova dopo. */
export async function purgeTombstones(env: Env, max = 20): Promise<number> {
  const res = await env.DB.prepare('SELECT storage_key FROM photo_tombstones ORDER BY deleted_at LIMIT ?1').bind(max).all<{ storage_key: string }>();
  const done: string[] = [];
  for (const t of res.results) {
    try {
      await env.PHOTOS.delete(t.storage_key);
      done.push(t.storage_key);
    } catch {
      break;
    }
  }
  // Una sola istruzione per giro: resta lontano dal tetto di interrogazioni per richiesta del piano gratuito.
  if (done.length)
    await env.DB.prepare(`DELETE FROM photo_tombstones WHERE storage_key IN (${done.map((_, i) => `?${i + 1}`).join(', ')})`)
      .bind(...done)
      .run();
  return done.length;
}

/** Prenotazioni mai completate (caricamento interrotto): dopo un'ora la riga si toglie e lo spazio torna libero. */
export async function dropStalePending(env: Env): Promise<number> {
  const before = new Date(Date.now() - 3_600_000).toISOString();
  // RETURNING e non meta.changes: quel contatore include anche le righe scritte dal trigger delle chiavi da cancellare.
  const res = await env.DB.prepare(`DELETE FROM diary_photos WHERE status = 'pending' AND created_at < ?1 RETURNING id`).bind(before).all();
  return res.results.length;
}
