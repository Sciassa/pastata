/**
 * Accesso con Google: OAuth 2.0 Authorization Code Flow + OpenID Connect, tutto lato server.
 * - state (anti-CSRF), nonce (anti-replay dell'ID token) e PKCE S256 vivono in un cookie HttpOnly firmato, 10 minuti;
 * - l'ID token viene verificato qui: firma RS256 con le chiavi pubbliche di Google, iss, aud, exp, nonce,
 *   email verificata. L'identità è il "sub" di Google, non l'email;
 * - si chiedono solo openid, email, profile. Nessun token di Google viene conservato.
 */
import { type Env, isProduction } from '../env';
import { b64url, fromB64url, hmacHex, randomToken, safeEqual, sha256B64url } from './crypto';
import { HttpError } from './http';

interface Provider {
  issuers: string[];
  authorization: string;
  token: string;
  jwks: string;
}

const GOOGLE: Provider = {
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
  authorization: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  jwks: 'https://www.googleapis.com/oauth2/v3/certs',
};

/** In produzione il provider è sempre e solo Google. Il provider di prova esiste solo per test locali e automatici. */
export function provider(env: Env): Provider {
  if (env.OIDC_TEST_ISSUER) {
    if (isProduction(env)) throw new HttpError('not_configured', 'Configurazione di accesso non valida.');
    const base = env.OIDC_TEST_ISSUER.replace(/\/$/, '');
    return { issuers: [base], authorization: `${base}/auth`, token: `${base}/token`, jwks: `${base}/jwks` };
  }
  return GOOGLE;
}

export function authConfigured(env: Env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET && env.SESSION_SECRET.length >= 32);
}

export interface LoginState {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
  exp: number; // ms
}

const LOGIN_TTL_MS = 10 * 60 * 1000;

/** Solo percorsi interni: niente open redirect (stessa regola del frontend, ripetuta qui perché decide il server). */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  // I browser tolgono tabulazioni e a capo dagli indirizzi e leggono «\» come «/»: "/<tab>/sito.example" diventerebbe
  // "//sito.example", cioè un altro sito. Quindi: nessun carattere di controllo e nessuna barra rovesciata, ovunque.
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x5c) return '/';
  }
  if (raw.startsWith('/api/') || raw.startsWith('/auth/')) return '/';
  const path = raw.slice(0, 300);
  // Controprova con le stesse regole del browser: l'indirizzo deve restare sullo stesso sito.
  try {
    if (new URL(path, 'https://pastata.invalid').origin !== 'https://pastata.invalid') return '/';
  } catch {
    return '/';
  }
  return path;
}

export async function sealLoginState(env: Env, s: LoginState): Promise<string> {
  const body = b64url(new TextEncoder().encode(JSON.stringify(s)));
  return `${body}.${await hmacHex(env.SESSION_SECRET!, `login:${body}`)}`;
}

export async function openLoginState(env: Env, raw: string | undefined): Promise<LoginState | null> {
  if (!raw) return null;
  const i = raw.lastIndexOf('.');
  if (i < 1) return null;
  const body = raw.slice(0, i);
  if (!safeEqual(raw.slice(i + 1), await hmacHex(env.SESSION_SECRET!, `login:${body}`))) return null;
  try {
    const s = JSON.parse(new TextDecoder().decode(fromB64url(body))) as LoginState;
    if (typeof s.state !== 'string' || typeof s.nonce !== 'string' || typeof s.verifier !== 'string' || typeof s.exp !== 'number') return null;
    return s.exp > Date.now() ? s : null;
  } catch {
    return null;
  }
}

export async function beginLogin(env: Env, origin: string, next: string): Promise<{ url: string; state: LoginState }> {
  const p = provider(env);
  const state: LoginState = { state: randomToken(24), nonce: randomToken(24), verifier: randomToken(48), next: safeNext(next), exp: Date.now() + LOGIN_TTL_MS };
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${origin}/api/auth/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state: state.state,
    nonce: state.nonce,
    code_challenge: await sha256B64url(state.verifier),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return { url: `${p.authorization}?${q.toString()}`, state };
}

export interface Identity {
  sub: string;
  email: string;
  name: string | null;
  picture: string | null;
}

interface Jwk {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
}
let jwksCache: { url: string; at: number; keys: Jwk[] } | null = null;
const JWKS_TTL_MS = 60 * 60 * 1000;

async function signingKey(p: Provider, kid: string): Promise<CryptoKey> {
  for (const fresh of [false, true]) {
    if (fresh || !jwksCache || jwksCache.url !== p.jwks || Date.now() - jwksCache.at > JWKS_TTL_MS) {
      const res = await fetch(p.jwks, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new HttpError('unavailable', 'Il servizio di accesso non risponde. Riprova tra poco.');
      jwksCache = { url: p.jwks, at: Date.now(), keys: ((await res.json()) as { keys: Jwk[] }).keys ?? [] };
    }
    const jwk = jwksCache.keys.find((k) => k.kid === kid && k.kty === 'RSA');
    if (jwk) return crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  }
  throw new HttpError('auth', 'Accesso non valido: chiave di firma sconosciuta.');
}

/** Verifica completa dell'ID token. Qualsiasi difetto è un rifiuto: nessun campo viene creduto senza firma valida. */
export async function verifyIdToken(env: Env, idToken: string, expectedNonce: string, now = Date.now()): Promise<Identity> {
  const bad = (why: string) => new HttpError('auth', `Accesso non valido: ${why}.`);
  const parts = idToken.split('.');
  if (parts.length !== 3) throw bad('token malformato');
  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(new TextDecoder().decode(fromB64url(parts[0]!))) as typeof header;
    claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1]!))) as typeof claims;
  } catch {
    throw bad('token illeggibile');
  }
  if (header.alg !== 'RS256' || !header.kid) throw bad('algoritmo di firma non ammesso');
  const p = provider(env);
  const key = await signingKey(p, header.kid);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64url(parts[2]!), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw bad('firma non valida');
  if (typeof claims.iss !== 'string' || !p.issuers.includes(claims.iss)) throw bad('emittente inatteso');
  const aud = Array.isArray(claims.aud) ? (claims.aud as unknown[]) : [claims.aud];
  if (!aud.includes(env.GOOGLE_CLIENT_ID)) throw bad('destinatario inatteso');
  if (aud.length > 1 && claims.azp !== env.GOOGLE_CLIENT_ID) throw bad('destinatario inatteso');
  if (claims.azp !== undefined && claims.azp !== env.GOOGLE_CLIENT_ID) throw bad('destinatario inatteso');
  const skew = 60_000;
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < now - skew) throw bad('token scaduto');
  if (typeof claims.iat !== 'number' || claims.iat * 1000 > now + skew) throw bad('data del token non valida');
  if (typeof claims.nonce !== 'string' || !safeEqual(claims.nonce, expectedNonce)) throw bad('nonce inatteso');
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw bad('utente mancante');
  if (typeof claims.email !== 'string' || !claims.email.includes('@')) throw bad('email mancante');
  if (claims.email_verified !== true && claims.email_verified !== 'true') throw new HttpError('auth', 'Questo account Google non ha un indirizzo email verificato.');
  const picture = typeof claims.picture === 'string' && claims.picture.startsWith('https://') && claims.picture.length <= 600 ? claims.picture : null;
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase().slice(0, 320),
    name: typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim().slice(0, 120) : null,
    picture,
  };
}

/** Scambia il codice di autorizzazione con l'ID token (client secret + PKCE) e lo verifica. */
export async function completeLogin(env: Env, origin: string, code: string, s: LoginState): Promise<Identity> {
  const p = provider(env);
  const res = await fetch(p.token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: `${origin}/api/auth/callback`,
      code_verifier: s.verifier,
    }),
  });
  if (res.status >= 500) throw new HttpError('unavailable', 'Il servizio di accesso non risponde. Riprova tra poco.');
  if (!res.ok) throw new HttpError('auth', 'Accesso non completato: il codice di Google non è più valido. Riprova.');
  const body = (await res.json()) as { id_token?: string };
  if (!body.id_token) throw new HttpError('auth', 'Accesso non completato: risposta incompleta.');
  return verifyIdToken(env, body.id_token, s.nonce);
}

/** Solo per i test: svuota la cache delle chiavi. */
export function resetJwksCache() {
  jwksCache = null;
}
