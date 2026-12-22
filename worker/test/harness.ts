/**
 * Banco di prova dell'API: il Worker vero, con D1 e KV veri di miniflare (lo stesso motore di `wrangler dev`),
 * in memoria e nuovi per ogni file di test. Google è sostituito dal provider finto di scripts/dev/fake-oidc.ts.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { vi } from 'vitest';
import worker from '../index';
import type { Env } from '../env';
import { createFakeOidc, DEFAULT_ACCOUNTS, type FakeAccount, type FakeOidc } from '../../scripts/dev/fake-oidc';
import { resetJwksCache } from '../lib/oidc';
import { generateGiftCode } from '../../src/domain/gift-code';
import { registerSql } from '../../scripts/lib/gift-qr';

export const ORIGIN = 'https://prova.pastata.test';
const providers = new Map<string, FakeOidc>();
let stubbed = false;
let counter = 0;
const MIGRATIONS = join(import.meta.dirname, '..', 'migrations');

/** Divide un file di migrazione in istruzioni, tenendo interi i trigger (BEGIN … END;). */
export function splitSql(sql: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  let inTrigger = false;
  for (const raw of sql.split('\n')) {
    const line = raw.replace(/--.*$/, '').trimEnd();
    if (!line.trim()) continue;
    cur.push(line);
    if (/^\s*CREATE\s+TRIGGER/i.test(line)) inTrigger = true;
    const ends = inTrigger ? /\bEND;\s*$/i.test(line) : /;\s*$/.test(line);
    if (ends) {
      out.push(cur.join('\n'));
      cur = [];
      inTrigger = false;
    }
  }
  if (cur.length) out.push(cur.join('\n'));
  return out;
}

export interface Harness {
  env: Env;
  oidc: FakeOidc;
  /** Richiesta all'API con un "browser" (barattolo di cookie). */
  browser(): Browser;
  dispose(): Promise<void>;
}

export interface Browser {
  cookies: Map<string, string>;
  fetch(path: string, init?: RequestInit & { json?: unknown; origin?: string | null; csrf?: boolean }): Promise<Response>;
  json<T = unknown>(path: string, init?: RequestInit & { json?: unknown }): Promise<{ status: number; body: T }>;
  /** Accesso completo con il provider finto; restituisce la risposta finale (redirect verso l'app). */
  login(account: string | FakeAccount, next?: string): Promise<Response>;
}

export interface HarnessOptions {
  /** Dati da scrivere PRIMA di una certa migrazione (nome del file): serve a provare l'aggiornamento di un database già in uso. */
  before?: Record<string, (db: D1Database, photos: KVNamespace) => Promise<void>>;
}

export async function createHarness(vars: Partial<Env> = {}, opts: HarnessOptions = {}): Promise<Harness> {
  const mf = await getPlatformProxy<{ DB: D1Database; PHOTOS: KVNamespace }>({ configPath: join(import.meta.dirname, 'wrangler.test.jsonc'), persist: false });
  const bindings = mf.env;
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await opts.before?.[file]?.(bindings.DB, bindings.PHOTOS);
    for (const stmt of splitSql(readFileSync(join(MIGRATIONS, file), 'utf8'))) await bindings.DB.prepare(stmt).run();
  }
  // Ogni banco ha il suo provider finto con il suo indirizzo: più banchi possono convivere nello stesso file di test.
  const issuer = `https://oidc-${++counter}.pastata.test`;
  const oidc = await createFakeOidc(issuer);
  providers.set(issuer, oidc);
  resetJwksCache();
  if (!stubbed) {
    stubbed = true;
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input as RequestInfo, init);
      const p = providers.get(new URL(req.url).origin);
      return p ? p.handle(req) : realFetch(req);
    });
  }
  const env: Env = {
    ASSETS: { fetch: async () => new Response('sito', { status: 200 }) } as unknown as Fetcher,
    DB: bindings.DB,
    PHOTOS: bindings.PHOTOS,
    ENVIRONMENT: 'local',
    GOOGLE_CLIENT_ID: 'client-di-prova.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'segreto-di-prova',
    SESSION_SECRET: 'x'.repeat(48),
    OIDC_TEST_ISSUER: issuer,
    ...vars,
  };
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException: () => undefined, props: {} } as unknown as ExecutionContext;

  const browser = (): Browser => {
    const cookies = new Map<string, string>();
    const b: Browser = {
      cookies,
      async fetch(path, init = {}) {
        const url = path.startsWith('http') ? path : `${ORIGIN}${path}`;
        const headers = new Headers(init.headers);
        const method = (init.method ?? 'GET').toUpperCase();
        if (cookies.size) headers.set('cookie', [...cookies].map(([k, v]) => `${k}=${v}`).join('; '));
        if (method !== 'GET' && method !== 'HEAD') {
          if (init.origin !== null) headers.set('origin', init.origin ?? ORIGIN);
          if (init.csrf !== false) headers.set('x-pastata', '1');
        }
        let body = init.body;
        if (init.json !== undefined) {
          headers.set('content-type', 'application/json');
          body = JSON.stringify(init.json);
        }
        const res = await worker.fetch(new Request(url, { method, headers, body, redirect: 'manual' }), env, ctx);
        await Promise.all(pending.splice(0));
        for (const c of res.headers.getSetCookie()) {
          const [pair, ...attrs] = c.split(';');
          const i = pair!.indexOf('=');
          const name = pair!.slice(0, i).trim();
          const value = pair!.slice(i + 1).trim();
          if (!value || attrs.some((a) => /^\s*max-age=0$/i.test(a))) cookies.delete(name);
          else cookies.set(name, value);
        }
        return res;
      },
      async json(path, init) {
        const res = await b.fetch(path, init);
        const text = await res.text();
        return { status: res.status, body: (text ? JSON.parse(text) : null) as never };
      },
      async login(account, next = '/') {
        const acc = typeof account === 'string' ? DEFAULT_ACCOUNTS.find((a) => a.sub === account || a.email === account)! : account;
        const start = await b.fetch(`/api/auth/login?next=${encodeURIComponent(next)}`);
        const auth = new URL(start.headers.get('location')!);
        const code = oidc.issueCode(acc, { nonce: auth.searchParams.get('nonce')!, challenge: auth.searchParams.get('code_challenge')!, clientId: auth.searchParams.get('client_id')!, redirectUri: auth.searchParams.get('redirect_uri')! });
        return b.fetch(`/api/auth/callback?${new URLSearchParams({ code, state: auth.searchParams.get('state')! }).toString()}`);
      },
    };
    return b;
  };

  return {
    env,
    oidc,
    browser,
    async dispose() {
      providers.delete(issuer);
      await mf.dispose();
    },
  };
}

/** Rende proprietario un account, come fa `npm run owner:bootstrap` (invito owner + primo accesso). */
export async function bootstrapOwner(h: Harness, account = 'prova-pietro'): Promise<Browser> {
  const acc = DEFAULT_ACCOUNTS.find((a) => a.sub === account)!;
  await h.env.DB.prepare(`INSERT INTO invites (email, role, created_at) VALUES (?1, 'owner', ?2) ON CONFLICT (email) DO UPDATE SET role = 'owner', accepted_at = NULL`).bind(acc.email, new Date().toISOString()).run();
  const b = h.browser();
  await b.login(account);
  return b;
}

/** Quello che fa `npm run gift:qr`: un codice nuovo, registrato a nome di chi gestisce il ricettario. Restituisce il codice. */
export async function newGift(h: Harness, createdBy: Browser | null = null): Promise<string> {
  const code = generateGiftCode(h.env);
  const by = createdBy ? (await createdBy.json<{ user: { id: string } }>('/api/me')).body.user.id : null;
  for (const sql of await registerSql({ env: h.env.ENVIRONMENT, code, createdBy: by, now: new Date().toISOString(), id: crypto.randomUUID() })) await h.env.DB.prepare(sql).run();
  return code;
}

export interface RedeemResult {
  ok?: boolean;
  already?: boolean;
  error?: { code: string; message: string; reason?: string; retryAfterSec?: number };
}
/** Quello che fa la pagina aperta dal QR: consegna il codice. */
export const holdGift = (b: Browser, code: string) => b.json<RedeemResult>('/api/gift/hold', { method: 'POST', json: { code } });
export const confirmGift = (b: Browser) => b.json<RedeemResult>('/api/gift/redeem', { method: 'POST' });
export async function redeemGift(b: Browser, code: string) {
  const held = await holdGift(b, code);
  return held.status === 200 ? confirmGift(b) : held;
}

/** Invita un account con un ruolo e lo fa entrare. */
export async function joinAs(h: Harness, owner: Browser, account: string, role: 'member' | 'collaborator' | 'owner' = 'member'): Promise<Browser> {
  const acc = DEFAULT_ACCOUNTS.find((a) => a.sub === account)!;
  await owner.json('/api/invites', { method: 'PUT', json: { email: acc.email, role } });
  const b = h.browser();
  await b.login(account);
  return b;
}

/** Entra con Google senza alcun invito (come chiunque) e sceglie il proprio username. */
export async function enter(h: Harness, account: string, username: string): Promise<Browser> {
  const b = h.browser();
  await b.login(account);
  await setUsername(b, username);
  return b;
}

export async function setUsername(b: Browser, username: string): Promise<void> {
  const res = await b.json('/api/me/profile', { method: 'PATCH', json: { username } });
  if (res.status !== 200) throw new Error(`username «${username}» rifiutato: ${res.status} ${JSON.stringify(res.body)}`);
}

/** `a` chiede l'amicizia a `b`, che accetta. */
export async function befriend(a: Browser, aName: string, b: Browser, bName: string): Promise<void> {
  const req = await a.json('/api/friends/requests', { method: 'POST', json: { username: bName } });
  if (req.status !== 200) throw new Error(`richiesta a ${bName}: ${req.status}`);
  const ok = await b.json(`/api/friends/requests/${aName}`, { method: 'POST' });
  if (ok.status !== 200) throw new Error(`accettazione di ${aName}: ${ok.status}`);
}

/** Chi ha scritto il ricordo invita gli amici indicati (elenco completo); quelli passati come browser accettano. */
export async function shareMemory(owner: Browser, entryId: string, usernames: string[], accepting: Browser[] = []): Promise<void> {
  const res = await owner.json(`/api/diary/${entryId}/people`, { method: 'PUT', json: { usernames } });
  if (res.status !== 200) throw new Error(`invito: ${res.status} ${JSON.stringify(res.body)}`);
  for (const b of accepting) {
    const ok = await b.json(`/api/diary/${entryId}/invite`, { method: 'POST' });
    if (ok.status !== 200) throw new Error(`accettazione dell'invito: ${ok.status}`);
  }
}

/** WebP minimo valido (VP8 lossy, 1 KB circa) con dimensioni a scelta: basta per i controlli del server. */
export function fakeWebp(width = 1600, height = 1200, size = 2000, seed = 1): Uint8Array {
  const b = new Uint8Array(size);
  const v = new DataView(b.buffer);
  b.set(new TextEncoder().encode('RIFF'), 0);
  v.setUint32(4, size - 8, true);
  b.set(new TextEncoder().encode('WEBPVP8 '), 8);
  v.setUint32(16, size - 20, true);
  b.set([0x10, 0x00, 0x00, 0x9d, 0x01, 0x2a], 20);
  v.setUint16(26, width, true);
  v.setUint16(28, height, true);
  for (let i = 30; i < size; i++) b[i] = (i * 31 + seed * 17) & 0xff;
  return b;
}

/** JPEG minimo ma con la struttura vera: SOI, SOF0 con le dimensioni, passata, EOI; segmento EXIF a scelta. */
export function fakeJpeg(width = 1600, height = 1200, withExif: boolean | 'after-header' | 'after-scan' = false): Uint8Array {
  const exif = [0xff, 0xe1, 0x00, 0x0a, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d];
  const parts: number[] = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  if (withExif === true) parts.push(...exif);
  parts.push(0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1);
  if (withExif === 'after-header') parts.push(...exif);
  // Inizio della passata, poi dati compressi (con un FF00 e un marcatore di ripresa, che sono dati e non segmenti).
  parts.push(0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00);
  for (let i = 0; i < 20; i++) parts.push(0);
  parts.push(0xff, 0x00, 0xff, 0xd0);
  for (let i = 0; i < 20; i++) parts.push(0);
  if (withExif === 'after-scan') parts.push(...exif);
  parts.push(0xff, 0xd9);
  return new Uint8Array(parts);
}
