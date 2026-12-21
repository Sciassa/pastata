/**
 * Foto private: metadati in D1, byte in KV sotto una chiave unica mai riscritta.
 * D1 è la fonte di verità (permessi, spazio, esistenza); KV conserva solo i byte.
 */
import { type Env, isProduction } from '../env';

/**
 * Quota gratuita di KV: 1 GB per l'INTERO account Cloudflare, non per archivio. L'ambiente di prova e quello vero
 * dividono lo stesso gigabyte: dopo il collaudo le foto di prova vanno tolte (`npm run storage:clean-preview`).
 * Le soglie sono percentuali di questa quota.
 */
export const KV_FREE_BYTES = 1_000_000_000;
export const DEFAULT_LIMIT_BYTES = 900_000_000;
export const MAX_PHOTOS_PER_ENTRY = 12;

/** Soglia di blocco dei nuovi caricamenti. Configurabile (PHOTO_LIMIT_BYTES), in produzione mai oltre 950 MB. */
export function limitBytes(env: Env): number {
  const n = Number(env.PHOTO_LIMIT_BYTES ?? '');
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT_BYTES;
  return isProduction(env) ? Math.min(n, 950_000_000) : n;
}

/**
 * Spazio di ogni account: con le iscrizioni aperte una sola persona non deve poter riempire l'archivio di tutti.
 * 40 MB sono circa 200 foto compresse. Configurabile (PHOTO_USER_LIMIT_BYTES), mai oltre la soglia generale.
 */
export const DEFAULT_USER_LIMIT_BYTES = 40_000_000;
export function userLimitBytes(env: Env): number {
  const n = Number(env.PHOTO_USER_LIMIT_BYTES ?? '');
  return Math.min(Number.isFinite(n) && n > 0 ? n : DEFAULT_USER_LIMIT_BYTES, limitBytes(env));
}
/** Byte che un account occupa o ha prenotato: le foto che ha caricato lui, in qualunque ricordo. */
export const USER_BYTES_SQL = (user: string) => `(SELECT coalesce(sum(bytes), 0) FROM diary_photos WHERE created_by = ${user})`;

export async function userPhotoUsage(env: Env, userId: string): Promise<{ usedBytes: number; count: number }> {
  const row = await env.DB.prepare('SELECT coalesce(sum(bytes), 0) AS used, count(*) AS n FROM diary_photos WHERE created_by = ?1').bind(userId).first<{ used: number; n: number }>();
  return { usedBytes: row?.used ?? 0, count: row?.n ?? 0 };
}

export type StorageLevel = 'ok' | 'notice' | 'warning' | 'blocked';

/**
 * Lo spazio, voce per voce. D1 conosce tre cose che occupano (o stanno per occupare) byte in KV:
 * - foto attive (`ready`): quelle che si vedono nel diario;
 * - caricamenti in corso (`pending`): spazio prenotato, i byte possono essere già in KV;
 * - foto eliminate in attesa di pulizia: la riga non c'è più, i byte sono ancora in KV finché la pulizia non passa.
 * `usedBytes` è la somma delle tre: è il numero che fa scattare avvisi e blocco, così lo spazio dichiarato non è mai
 * inferiore a quello occupato da questo ambiente. Ciò che D1 NON può vedere (chiavi orfane in KV, e l'altro
 * ambiente che divide lo stesso gigabyte dell'account) lo misura `npm run storage:audit`.
 */
export interface StorageStats {
  usedBytes: number;
  limitBytes: number;
  quotaBytes: number;
  freeBytes: number;
  /** Foto attive. */
  count: number;
  activeBytes: number;
  averageBytes: number;
  /** Caricamenti in corso (prenotazioni). */
  pending: number;
  pendingBytes: number;
  /** Foto eliminate i cui byte sono ancora in KV. */
  toDelete: number;
  toDeleteBytes: number;
  level: StorageLevel;
}

/** Byte che questo ambiente occupa o ha prenotato in KV, secondo D1: foto attive + caricamenti in corso + eliminate da pulire. */
export const USED_BYTES_SQL = `((SELECT coalesce(sum(bytes), 0) FROM diary_photos) + (SELECT coalesce(sum(bytes), 0) FROM photo_tombstones))`;

export function levelFor(used: number, limit: number): StorageLevel {
  if (used >= limit) return 'blocked';
  // 70% e 85% dello spazio gratuito; con una soglia di blocco più bassa (test) le percentuali seguono la soglia.
  const base = Math.min(KV_FREE_BYTES, limit / 0.9);
  if (used >= base * 0.85) return 'warning';
  if (used >= base * 0.7) return 'notice';
  return 'ok';
}

export async function storageStats(env: Env): Promise<StorageStats> {
  const [a, b] = await env.DB.batch<{ n?: number; bytes?: number; status?: string }>([
    env.DB.prepare(`SELECT status, count(*) AS n, coalesce(sum(bytes), 0) AS bytes FROM diary_photos GROUP BY status`),
    env.DB.prepare('SELECT count(*) AS n, coalesce(sum(bytes), 0) AS bytes FROM photo_tombstones'),
  ]);
  const by = (status: string) => a?.results.find((r) => r.status === status) ?? { n: 0, bytes: 0 };
  const ready = by('ready');
  const pending = by('pending');
  const gone = b?.results[0] ?? { n: 0, bytes: 0 };
  const count = ready.n ?? 0;
  const activeBytes = ready.bytes ?? 0;
  const used = activeBytes + (pending.bytes ?? 0) + (gone.bytes ?? 0);
  const limit = limitBytes(env);
  return {
    usedBytes: used,
    limitBytes: limit,
    quotaBytes: KV_FREE_BYTES,
    freeBytes: Math.max(0, limit - used),
    count,
    activeBytes,
    averageBytes: count ? Math.round(activeBytes / count) : 0,
    pending: pending.n ?? 0,
    pendingBytes: pending.bytes ?? 0,
    toDelete: gone.n ?? 0,
    toDeleteBytes: gone.bytes ?? 0,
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
