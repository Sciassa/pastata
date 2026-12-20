/**
 * Codice regalo monouso.
 * - 20 caratteri da un alfabeto di 32 simboli senza ambiguità (niente 0/O, 1/I): 100 bit di entropia.
 * - Nel database c'è solo HMAC-SHA256(GIFT_PEPPER, ambiente + codice): chi leggesse D1 non risale al codice,
 *   e senza il segreto del Worker non può nemmeno provarne uno fuori linea.
 * - L'impronta include l'ambiente e ogni ambiente ha il suo segreto: un codice di prova non vale mai in produzione.
 *   In più i codici di prova iniziano con TEST e la produzione li rifiuta prima ancora di calcolare l'impronta.
 */
import { type Env, isProduction } from '../env';
import { hmacHex } from './crypto';
import { HttpError } from './http';

export const GIFT_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LEN = 20;
const TEST_PREFIX = 'TEST';

export function generateGiftCode(env: Env): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  // 256 è multiplo di 32: nessuna distorsione nel prendere 5 bit per byte.
  const raw = [...bytes].map((b) => GIFT_ALPHABET[b & 31]).join('');
  return (isProduction(env) ? '' : TEST_PREFIX) + raw;
}

/** XXXXX-XXXXX-XXXXX-XXXXX (con TEST- davanti fuori dalla produzione). */
export function formatGiftCode(code: string): string {
  const test = code.startsWith(TEST_PREFIX) && code.length === TEST_PREFIX.length + CODE_LEN;
  const body = test ? code.slice(TEST_PREFIX.length) : code;
  const groups = body.match(/.{1,5}/g) ?? [];
  return (test ? `${TEST_PREFIX}-` : '') + groups.join('-');
}

/** Toglie spazi e trattini, mette in maiuscolo. Restituisce null se la forma non è quella di un codice. */
export function normalizeGiftCode(env: Env, input: string): string | null {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const test = s.startsWith(TEST_PREFIX) && s.length === TEST_PREFIX.length + CODE_LEN;
  if (test && isProduction(env)) return null;
  const body = test ? s.slice(TEST_PREFIX.length) : s;
  if (body.length !== CODE_LEN || [...body].some((c) => !GIFT_ALPHABET.includes(c))) return null;
  return s;
}

export async function giftHmac(env: Env, code: string): Promise<string> {
  if (!env.GIFT_PEPPER || env.GIFT_PEPPER.length < 32) throw new HttpError('not_configured', 'Il regalo non è ancora configurato.');
  return hmacHex(env.GIFT_PEPPER, `pastata-gift:v1:${env.ENVIRONMENT}:${code}`);
}

export const GIFT_LIMITS = {
  /** Tentativi sbagliati per account in 15 minuti. */
  perUser: 5,
  perUserWindowMs: 15 * 60_000,
  /** Tentativi sbagliati in totale in un'ora (difesa se qualcuno usa molti account). */
  global: 40,
  globalWindowMs: 60 * 60_000,
};
