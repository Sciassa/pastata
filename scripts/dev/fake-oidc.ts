/**
 * Provider OpenID Connect finto, SOLO per sviluppo locale e test automatici.
 * Fa quello che fa Google nel flusso Authorization Code + PKCE: pagina di scelta account, scambio del codice,
 * ID token firmato RS256 con una chiave generata all'avvio, chiavi pubbliche su /jwks.
 * Il Worker lo accetta solo se OIDC_TEST_ISSUER è impostato e ENVIRONMENT non è "production".
 *
 *   npx tsx scripts/dev/fake-oidc.ts            → http://localhost:8790
 */
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export interface FakeAccount {
  sub: string;
  email: string;
  name: string;
  email_verified?: boolean;
}

export const DEFAULT_ACCOUNTS: FakeAccount[] = [
  { sub: 'prova-pietro', email: 'pietro@example.test', name: 'Pietro (prova)' },
  { sub: 'prova-seppia', email: 'seppia@example.test', name: 'Seppia (prova)' },
  { sub: 'prova-amica', email: 'amica@example.test', name: 'Amica (prova)' },
  { sub: 'prova-giorgio', email: 'giorgio@example.test', name: 'Giorgio (prova)' },
  { sub: 'prova-estraneo', email: 'estraneo@example.test', name: 'Estraneo (prova)' },
  { sub: 'prova-non-verificata', email: 'nonverificata@example.test', name: 'Email non verificata', email_verified: false },
];

const b64url = (b: ArrayBuffer | Uint8Array | string) => Buffer.from(typeof b === 'string' ? b : b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64url');

export interface FakeOidc {
  issuer: string;
  handle(req: Request): Promise<Response>;
  /** Per i test: firma un ID token con campi a scelta (anche sbagliati). */
  signIdToken(claims: Record<string, unknown>, opts?: { kid?: string; alg?: string; key?: CryptoKey }): Promise<string>;
  /** Per i test: codice di autorizzazione già pronto per un account. */
  issueCode(account: FakeAccount, params: { nonce: string; challenge: string; clientId: string; redirectUri: string }): string;
  /** Per i test: modifica i campi dell'ID token emesso da /token. */
  tamper: ((claims: Record<string, unknown>) => Record<string, unknown>) | null;
}

export async function createFakeOidc(issuer: string, accounts: FakeAccount[] = DEFAULT_ACCOUNTS): Promise<FakeOidc> {
  const keys = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', keys.publicKey)) as { n: string; e: string };
  const kid = 'chiave-di-prova-1';
  const codes = new Map<string, { account: FakeAccount; nonce: string; challenge: string; clientId: string; redirectUri: string }>();

  const self: FakeOidc = {
    issuer,
    tamper: null,
    async signIdToken(claims, opts = {}) {
      const header = b64url(JSON.stringify({ alg: opts.alg ?? 'RS256', kid: opts.kid ?? kid, typ: 'JWT' }));
      const body = b64url(JSON.stringify(claims));
      const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', opts.key ?? keys.privateKey, new TextEncoder().encode(`${header}.${body}`));
      return `${header}.${body}.${b64url(sig)}`;
    },
    issueCode(account, params) {
      const code = b64url(crypto.getRandomValues(new Uint8Array(18)));
      codes.set(code, { account, ...params });
      return code;
    },
    async handle(req) {
      const url = new URL(req.url);
      const path = url.pathname.replace(/\/$/, '');
      if (path.endsWith('/jwks')) return Response.json({ keys: [{ kty: 'RSA', kid, alg: 'RS256', use: 'sig', n: jwk.n, e: jwk.e }] });
      if (path.endsWith('/auth')) {
        const q = url.searchParams;
        const redirectUri = q.get('redirect_uri') ?? '';
        const back = (account: FakeAccount) => {
          const code = self.issueCode(account, { nonce: q.get('nonce') ?? '', challenge: q.get('code_challenge') ?? '', clientId: q.get('client_id') ?? '', redirectUri });
          return `${redirectUri}?${new URLSearchParams({ code, state: q.get('state') ?? '' }).toString()}`;
        };
        const hint = q.get('login_hint') ?? url.searchParams.get('account');
        const chosen = accounts.find((a) => a.sub === hint || a.email === hint);
        if (chosen) return Response.redirect(back(chosen), 302);
        const cancel = `${redirectUri}?${new URLSearchParams({ error: 'access_denied', state: q.get('state') ?? '' }).toString()}`;
        const html = `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Accesso di prova</title>
<body style="font-family:system-ui;max-width:28rem;margin:3rem auto;padding:0 1rem"><h1>Accesso di prova</h1>
<p>Questo non è Google: è il provider finto per lo sviluppo locale.</p><ul style="list-style:none;padding:0">
${accounts.map((a) => `<li style="margin:.5rem 0"><a data-account="${a.sub}" href="${back(a).replace(/&/g, '&amp;')}">${a.name} — ${a.email}</a></li>`).join('\n')}
</ul><p><a data-account="annulla" href="${cancel.replace(/&/g, '&amp;')}">Annulla</a></p></body></html>`;
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      if (path.endsWith('/token') && req.method === 'POST') {
        const form = new URLSearchParams(await req.text());
        const entry = codes.get(form.get('code') ?? '');
        codes.delete(form.get('code') ?? '');
        if (!entry || entry.clientId !== form.get('client_id') || entry.redirectUri !== form.get('redirect_uri') || !form.get('client_secret')) {
          return Response.json({ error: 'invalid_grant' }, { status: 400 });
        }
        // PKCE: l'impronta del verifier deve essere la challenge mandata all'inizio.
        const digest = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(form.get('code_verifier') ?? '')));
        if (digest !== entry.challenge) return Response.json({ error: 'invalid_grant', error_description: 'pkce' }, { status: 400 });
        const now = Math.floor(Date.now() / 1000);
        let claims: Record<string, unknown> = {
          iss: issuer,
          aud: entry.clientId,
          azp: entry.clientId,
          sub: entry.account.sub,
          email: entry.account.email,
          email_verified: entry.account.email_verified ?? true,
          name: entry.account.name,
          nonce: entry.nonce,
          iat: now,
          exp: now + 3600,
        };
        if (self.tamper) claims = self.tamper(claims);
        return Response.json({ access_token: 'non-usato', token_type: 'Bearer', expires_in: 3600, id_token: await self.signIdToken(claims) });
      }
      return new Response('non trovato', { status: 404 });
    },
  };
  return self;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.FAKE_OIDC_PORT ?? 8790);
  const oidc = await createFakeOidc(`http://localhost:${port}`);
  createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const request = new Request(`http://localhost:${port}${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
    });
    const out = await oidc.handle(request);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  }).listen(port, () => console.log(`Provider di prova (non è Google): http://localhost:${port}`));
}
