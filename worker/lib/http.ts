/** Risposte, errori e lettura degli input: un solo formato per tutta l'API. */

export type ErrorCode =
  | 'auth' // sessione assente o scaduta
  | 'forbidden' // ruolo insufficiente
  | 'invalid' // input non valido
  | 'not_found'
  | 'conflict'
  | 'quota' // spazio o limiti
  | 'rate_limited'
  | 'not_configured'
  | 'unavailable'
  | 'unknown';

const STATUS: Record<ErrorCode, number> = {
  auth: 401,
  forbidden: 403,
  invalid: 400,
  not_found: 404,
  conflict: 409,
  quota: 413,
  rate_limited: 429,
  not_configured: 503,
  unavailable: 503,
  unknown: 500,
};

/** Errore previsto: arriva al client con un messaggio in italiano e un codice stabile. Mai stack trace. */
export class HttpError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
  get status() {
    return STATUS[this.code];
  }
}

/** Le risposte dell'API non vanno mai in cache (browser, service worker, proxy) e non si incorniciano. */
export const API_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'X-Robots-Tag': 'noindex, nofollow',
};

export function json(data: unknown, init: { status?: number; headers?: HeadersInit } = {}): Response {
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(API_HEADERS)) if (!headers.has(k)) headers.set(k, v);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status: init.status ?? 200, headers });
}

export function errorResponse(e: HttpError, headers?: HeadersInit): Response {
  return json({ error: { code: e.code, message: e.message, ...e.extra } }, { status: e.status, headers });
}

export function redirect(location: string, headers: Headers = new Headers()): Response {
  headers.set('Location', location);
  for (const [k, v] of Object.entries(API_HEADERS)) if (!headers.has(k)) headers.set(k, v);
  return new Response(null, { status: 302, headers });
}

const MAX_JSON_BYTES = 100_000;

/**
 * Legge il corpo fermandosi al tetto. Content-Length è solo un primo filtro: una richiesta "a pezzi" non lo dichiara,
 * quindi i byte si contano mentre arrivano e oltre il limite la lettura si interrompe.
 */
export async function readBytes(req: Request, max: number, tooBig: string): Promise<Uint8Array> {
  if (Number(req.headers.get('content-length') ?? '0') > max) throw new HttpError('quota', tooBig);
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new HttpError('quota', tooBig);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/** Corpo JSON con limite di dimensione: niente payload enormi, niente JSON malformato che arriva alle query. */
export async function readJson(req: Request): Promise<unknown> {
  const type = req.headers.get('content-type') ?? '';
  if (!type.toLowerCase().startsWith('application/json')) throw new HttpError('invalid', 'Serve un corpo JSON.');
  const text = new TextDecoder().decode(await readBytes(req, MAX_JSON_BYTES, 'Richiesta troppo grande.'));
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError('invalid', 'JSON non valido.');
  }
}

export function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export interface CookieOptions {
  maxAge: number; // secondi; 0 = cancella
  secure: boolean;
  path?: string;
}

/** Cookie HttpOnly, SameSite=Lax (serve Lax perché il ritorno da Google è una navigazione da un altro sito). */
export function cookie(name: string, value: string, o: CookieOptions): string {
  return [`${name}=${value}`, `Path=${o.path ?? '/'}`, `Max-Age=${o.maxAge}`, 'HttpOnly', 'SameSite=Lax', o.secure ? 'Secure' : ''].filter(Boolean).join('; ');
}

export const nowIso = () => new Date().toISOString();
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const RECIPE_ID_RE = /^[a-z0-9-]{1,80}$/;
