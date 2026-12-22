/** Riscatto del codice QR (src/domain/gift-code.ts): limiti e contesto fra la scansione e la conferma. */
import type { Env } from '../env';
import { readGiftCode } from '../../src/domain/gift-code';
import { b64url, fromB64url } from './crypto';

export const GIFT_LIMITS = {
  /** Tentativi sbagliati per account in 15 minuti. */
  perUser: 5,
  perUserWindowMs: 15 * 60_000,
  /** Tentativi sbagliati in totale in un'ora (difesa se qualcuno usa molti account). */
  global: 40,
  globalWindowMs: 60 * 60_000,
};

// ---------------------------------------------------------------------------
// Tra la scansione e la conferma: un cookie HttpOnly cifrato, 30 minuti. Sopravvive all'accesso con Google.

export const CONTEXT_TTL_SEC = 30 * 60;

async function contextKey(env: Env): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pastata-gift-context:v1:${env.SESSION_SECRET}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function sealGiftContext(env: Env, code: string, now = Date.now()): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new TextEncoder().encode(JSON.stringify({ code, exp: now + CONTEXT_TTL_SEC * 1000 }));
  return `${b64url(iv)}.${b64url(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await contextKey(env), body))}`;
}

/** Il codice in attesa di conferma, o null se manca, è scaduto o è stato manomesso. */
export async function openGiftContext(env: Env, raw: string | undefined, now = Date.now()): Promise<string | null> {
  const [iv, body] = raw?.split('.') ?? [];
  if (!iv || !body) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await contextKey(env), fromB64url(body));
    const s = JSON.parse(new TextDecoder().decode(plain)) as { code?: unknown; exp?: unknown };
    return typeof s.code === 'string' && typeof s.exp === 'number' && s.exp > now ? readGiftCode(env, s.code) : null;
  } catch {
    return null;
  }
}
