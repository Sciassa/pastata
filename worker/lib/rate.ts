/**
 * Limiti giornalieri contro abusi e sprechi: quante volte al giorno un account (o tutto il sito, scope '*') fa una cosa.
 * Una sola istruzione, atomica: due richieste simultanee non superano il limite. Si contano solo numeri.
 * Il giorno è UTC, come le quote gratuite di Cloudflare.
 */
import type { Env } from '../env';
import { HttpError } from './http';

export const GLOBAL = '*';

/** Tetti per account al giorno, salvo dove indicato. Larghi per l'uso normale, stretti per uno script. */
export const LIMITS = {
  /** Ricerche di persone per username. */
  search: 120,
  friend_request: 30,
  /** Blocchi: un contatore a parte, così chi ha finito le ricerche può ancora bloccare qualcuno. */
  block: 60,
  memory_invite: 60,
  /** Ricordi nuovi: il numero tecnico delle pastate è uno solo per tutto il sito (1–9999), non va consumato in fretta. */
  memory_create: 30,
  photo_upload: 80,
  /** Caricamenti di tutto il sito: KV gratuito accetta 1.000 scritture al giorno. */
  photo_upload_all: 800,
  profile_change: 10,
  state_put: 600,
  proposal: 20,
  export: 20,
  /** Preferiti e raccolte: aggiunte e rimozioni. */
  collection_put: 600,
  /** Codici regalo sbagliati, per account e (scope '*') per tutto il sito: si aggiungono ai limiti a finestra di gift.ts. */
  gift_wrong: 20,
  gift_wrong_all: 200,
} as const;
export type RateKind = keyof typeof LIMITS;

const today = () => new Date().toISOString().slice(0, 10);

/** Conta un'azione; false se il limite del giorno è già raggiunto (e allora non la conta). */
export async function hit(env: Env, scope: string, kind: RateKind, limit: number = LIMITS[kind]): Promise<boolean> {
  const row = await env.DB.prepare(
    `INSERT INTO rate_counters (scope, kind, day, n) VALUES (?1, ?2, ?3, 1)
     ON CONFLICT (scope, kind, day) DO UPDATE SET n = n + 1 WHERE rate_counters.n < ?4
     RETURNING n`,
  )
    .bind(scope, kind, today(), limit)
    .first<{ n: number }>();
  return row !== null;
}

export async function hitOrThrow(env: Env, scope: string, kind: RateKind, message: string): Promise<void> {
  if (!(await hit(env, scope, kind))) throw new HttpError('rate_limited', message, { retryAfterSec: 3600 });
}

/** I contatori dei giorni passati non servono più. */
export async function purgeOldCounters(env: Env): Promise<void> {
  await env.DB.prepare('DELETE FROM rate_counters WHERE day < ?1').bind(new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10)).run();
}
