/**
 * PASTATA?! — Worker unico: serve il sito (asset statici) e l'API /api/* sullo stesso dominio.
 * Le pagine e i file statici non passano da qui (run_worker_first vale solo per /api/*): niente richieste contate,
 * niente database per aprire il ricettario.
 */
import { isProduction, type Env } from './env';
import { HttpError, errorResponse } from './lib/http';
import { compile, match } from './lib/router';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { catalogRoutes } from './routes/catalog';
import { diaryRoutes } from './routes/diary';
import { giftRoutes } from './routes/gift';
import { peopleRoutes } from './routes/people';
import { seppiaRoutes } from './routes/seppia';
import { socialRoutes } from './routes/social';

const routes = compile([...authRoutes, ...catalogRoutes, ...diaryRoutes, ...peopleRoutes, ...socialRoutes, ...giftRoutes, ...seppiaRoutes, ...adminRoutes]);

const allowedOrigins = (env: Env) => (env.APP_ORIGINS ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

/**
 * Difese sull'origine:
 * - se APP_ORIGINS è impostato (produzione: https://www.pastata.it) l'API risponde solo su quegli indirizzi;
 * - ogni richiesta che modifica qualcosa deve arrivare dalla stessa origine e portare l'intestazione X-Pastata,
 *   che un modulo o un link su un altro sito non possono aggiungere (anti-CSRF, in aggiunta a SameSite=Lax).
 * Nessuna intestazione CORS viene mai emessa: altri siti non possono leggere le risposte.
 */
function guard(req: Request, env: Env, url: URL) {
  // In produzione l'API risponde solo in HTTPS, anche prima che il dominio sia collegato (APP_ORIGINS vuoto).
  if (isProduction(env) && url.protocol !== 'https:') throw new HttpError('forbidden', 'Indirizzo non ammesso.');
  const allowed = allowedOrigins(env);
  if (allowed.length && !allowed.includes(url.origin)) throw new HttpError('forbidden', 'Indirizzo non ammesso.');
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const origin = req.headers.get('origin');
  if (origin !== url.origin || req.headers.get('x-pastata') !== '1') throw new HttpError('forbidden', 'Richiesta non ammessa.');
}

/** Errori del database noti → messaggi chiari. Tutto il resto: 500 generico, dettagli solo nei log del Worker. */
function toHttpError(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  if (/last_owner/.test(msg)) return new HttpError('invalid', 'Deve restare almeno una persona che gestisce il ricettario.');
  if (/proposal_immutable/.test(msg)) return new HttpError('forbidden', 'Il testo di una proposta non si modifica.');
  if (/CHECK constraint failed|NOT NULL constraint failed|FOREIGN KEY constraint failed/.test(msg)) return new HttpError('invalid', 'Dati non validi.');
  if (/UNIQUE constraint failed/.test(msg)) return new HttpError('conflict', 'Esiste già.');
  console.error('errore non previsto:', msg);
  return new HttpError('unknown', 'Qualcosa è andato storto. Riprova tra poco.');
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      guard(req, env, url);
      const m = match(routes, req.method === 'HEAD' ? 'GET' : req.method, url.pathname);
      if (m === 'method') throw new HttpError('invalid', 'Metodo non ammesso.');
      if (!m) throw new HttpError('not_found', 'Non trovato.');
      return await m.handler({ req, env, url, params: m.params, waitUntil: (p) => ctx.waitUntil(p.catch(() => undefined)) });
    } catch (e) {
      const err = toHttpError(e);
      const headers: Record<string, string> = {};
      const retry = err.extra.retryAfterSec;
      if (typeof retry === 'number') headers['Retry-After'] = String(retry);
      return errorResponse(err, headers);
    }
  },
} satisfies ExportedHandler<Env>;
