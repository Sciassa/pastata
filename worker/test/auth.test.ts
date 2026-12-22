import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, bootstrapOwner, createHarness, joinAs, type Harness } from './harness';
import { DEFAULT_ACCOUNTS } from '../../scripts/dev/fake-oidc';
import { safeNext, verifyIdToken } from '../lib/oidc';
import { candidatesSql, planRelink, relinkSql, type Candidate } from '../../scripts/lib/relink';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.dispose());

const me = async (b: ReturnType<Harness['browser']>) => (await b.json<{ user: { email: string } | null; role: string | null }>('/api/me')).body;

describe('accesso con Google (provider di prova)', () => {
  it('senza sessione /api/me dice che non c’è nessuno', async () => {
    const b = h.browser();
    expect(await me(b)).toMatchObject({ user: null, role: null, configured: true });
  });

  it('l’avvio manda al provider con state, nonce, PKCE S256 e i soli scope openid email profile', async () => {
    const b = h.browser();
    const res = await b.fetch('/api/auth/login?next=/diario');
    expect(res.status).toBe(302);
    const url = new URL(res.headers.get('location')!);
    expect(url.origin).toBe(h.oidc.issuer);
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback`);
    expect(url.searchParams.get('state')!.length).toBeGreaterThan(20);
    expect(url.searchParams.get('nonce')!.length).toBeGreaterThan(20);
    const set = res.headers.getSetCookie()[0]!;
    expect(set).toMatch(/^__Host-pastata_login=/);
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/Secure/);
    expect(set).toMatch(/SameSite=Lax/);
  });

  it('accesso valido: sessione in cookie HttpOnly, nel database solo l’impronta, ritorno alla pagina chiesta', async () => {
    const b = h.browser();
    const res = await b.login('prova-estraneo', '/ricette?x=1');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/ricette?x=1');
    const session = res.headers.getSetCookie().find((c) => c.startsWith('__Host-pastata_session='))!;
    expect(session).toMatch(/HttpOnly/);
    expect(session).toMatch(/Secure/);
    expect(session).toMatch(/Path=\//);
    const token = b.cookies.get('__Host-pastata_session')!;
    const rows = await h.env.DB.prepare('SELECT id_hash FROM sessions').all<{ id_hash: string }>();
    expect(rows.results.some((r) => r.id_hash === token)).toBe(false);
    expect(await me(b)).toMatchObject({ user: { email: 'estraneo@example.test' }, role: null });
  });

  it('chi entra senza invito ha il suo spazio personale, vuoto, e nessun potere sul ricettario', async () => {
    const owner = await bootstrapOwner(h);
    await owner.json('/api/diary', { method: 'POST', json: { number: 1, customTitle: 'Privata di Pietro', participants: [], datePrecision: 'unknown' } });
    await owner.json('/api/collections', { method: 'PUT', json: { recipeId: 'una-ricetta', kind: 'favorite', on: true } });
    await h.env.DB.prepare(`INSERT INTO site_settings (key, value, updated_at) VALUES ('dedication', '{"text":"dedica riservata"}', ?1) ON CONFLICT (key) DO NOTHING`).bind(new Date().toISOString()).run();
    const b = h.browser();
    await b.login('prova-estraneo');
    // Le sue cose: ci sono, e sono vuote. Niente di ciò che appartiene ad altri.
    for (const path of ['/api/diary', '/api/collections', '/api/proposals', '/api/notifications']) {
      const res = await b.json(path);
      expect(res.status, path).toBe(200);
      expect(res.body, path).toEqual([]);
    }
    expect((await b.json('/api/storage')).body).toEqual({ level: 'ok', mine: { usedBytes: 0, count: 0, limitBytes: 40_000_000 } });
    // Una dedica rimasta da una versione precedente non esce per nessuno.
    expect(JSON.stringify((await b.json('/api/settings')).body)).not.toContain('dedica riservata');
    // Il ricettario lo gestisce chi ha un ruolo.
    for (const path of ['/api/members', '/api/invites', '/api/admin/audit']) expect((await b.fetch(path)).status, path).toBe(403);
    expect((await b.json('/api/catalog/recipes/nuova-ricetta', { method: 'PUT', json: { status: 'archived', origin: 'custom', data: null } })).status).toBe(403);
    // (questo file usa un solo database per tutte le prove: si rimette com'era)
    await owner.json('/api/collections', { method: 'PUT', json: { recipeId: 'una-ricetta', kind: 'favorite', on: false } });
    await h.env.DB.batch([h.env.DB.prepare('DELETE FROM diary_entries'), h.env.DB.prepare(`DELETE FROM site_settings WHERE key = 'dedication'`)]);
  });

  it('il primo che entra NON diventa proprietario', async () => {
    const fresh = await createHarness();
    const b = fresh.browser();
    await b.login('prova-estraneo');
    expect((await b.json<{ role: string | null }>('/api/me')).body.role).toBeNull();
    expect((await fresh.env.DB.prepare('SELECT count(*) AS n FROM members').first<{ n: number }>())!.n).toBe(0);
    await fresh.dispose();
  });

  it('accesso annullato: nessuna sessione, messaggio sulla pagina dell’app', async () => {
    const b = h.browser();
    const start = await b.fetch('/api/auth/login?next=/diario');
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const res = await b.fetch(`/api/auth/callback?error=access_denied&state=${state}`);
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get('location')!, ORIGIN);
    expect(loc.pathname).toBe('/auth/callback');
    expect(loc.searchParams.get('error_description')).toBe('Accesso annullato.');
    expect(loc.searchParams.get('next')).toBe('/diario');
    expect(b.cookies.has('__Host-pastata_session')).toBe(false);
  });

  it('state sbagliato o cookie di accesso mancante: rifiutato', async () => {
    const b = h.browser();
    await b.fetch('/api/auth/login');
    const bad = await b.fetch('/api/auth/callback?code=x&state=sbagliato');
    expect(new URL(bad.headers.get('location')!, ORIGIN).searchParams.get('error_description')).toMatch(/scaduta/);
    const other = h.browser();
    const res = await other.fetch('/api/auth/callback?code=x&state=y');
    expect(new URL(res.headers.get('location')!, ORIGIN).pathname).toBe('/auth/callback');
    expect(other.cookies.size).toBe(0);
  });

  it('un codice di autorizzazione rubato non basta: senza il verifier PKCE di questo browser lo scambio fallisce', async () => {
    const victim = h.browser();
    const start = await victim.fetch('/api/auth/login');
    const auth = new URL(start.headers.get('location')!);
    const code = h.oidc.issueCode(DEFAULT_ACCOUNTS[0]!, { nonce: auth.searchParams.get('nonce')!, challenge: auth.searchParams.get('code_challenge')!, clientId: auth.searchParams.get('client_id')!, redirectUri: auth.searchParams.get('redirect_uri')! });
    const attacker = h.browser();
    const s2 = await attacker.fetch('/api/auth/login');
    const state2 = new URL(s2.headers.get('location')!).searchParams.get('state')!;
    const res = await attacker.fetch(`/api/auth/callback?code=${code}&state=${state2}`);
    expect(new URL(res.headers.get('location')!, ORIGIN).pathname).toBe('/auth/callback');
    expect(attacker.cookies.has('__Host-pastata_session')).toBe(false);
  });

  it('ritorno solo verso pagine interne (niente open redirect)', async () => {
    // Tabulazioni e a capo: il browser li toglie, quindi "/<tab>/evil.test" verrebbe letto come "//evil.test".
    const hostile = ['https://evil.test/', '//evil.test', '/\\evil.test', '/\t/evil.test', '/\n/evil.test', '/\r/evil.test', '/a/..\\evil.test', '/\u0000/evil.test', '/api/me', '/auth/callback'];
    for (const next of hostile) {
      const b = h.browser();
      const res = await b.login('prova-estraneo', next);
      expect(res.headers.get('location'), JSON.stringify(next)).toBe('/');
      expect(safeNext(next), JSON.stringify(next)).toBe('/');
    }
    for (const next of ['/', '/diario', '/ricette?q=pesto#top', '/regalo']) {
      expect(safeNext(next)).toBe(next);
      expect(new URL(safeNext(next), ORIGIN).origin).toBe(ORIGIN);
    }
  });

  it('email non verificata: accesso rifiutato', async () => {
    const b = h.browser();
    const res = await b.login('prova-non-verificata');
    expect(new URL(res.headers.get('location')!, ORIGIN).searchParams.get('error_description')).toMatch(/verificato/);
    expect(b.cookies.has('__Host-pastata_session')).toBe(false);
  });

  it('uscita vera: la sessione sparisce dal database e il vecchio cookie non vale più', async () => {
    const b = h.browser();
    await b.login('prova-estraneo');
    const old = b.cookies.get('__Host-pastata_session')!;
    expect((await b.json('/api/auth/logout', { method: 'POST' })).status).toBe(200);
    expect(b.cookies.has('__Host-pastata_session')).toBe(false);
    b.cookies.set('__Host-pastata_session', old);
    expect((await me(b)).user).toBeNull();
  });

  it('uscita da tutti i dispositivi', async () => {
    const a = h.browser();
    const b = h.browser();
    await a.login('prova-estraneo');
    await b.login('prova-estraneo');
    await a.json('/api/auth/logout-all', { method: 'POST' });
    expect((await me(b)).user).toBeNull();
  });

  it('sessione scaduta: trattata come assente', async () => {
    const b = h.browser();
    await b.login('prova-estraneo');
    await h.env.DB.prepare(`UPDATE sessions SET expires_at = '2020-01-01T00:00:00.000Z'`).run();
    expect((await me(b)).user).toBeNull();
    expect((await b.fetch('/api/collections')).status).toBe(401);
  });

  it('cookie di sessione inventato: nessun accesso', async () => {
    const b = h.browser();
    b.cookies.set('__Host-pastata_session', 'A'.repeat(43));
    expect((await me(b)).user).toBeNull();
  });

  it('a ogni accesso la sessione è nuova (niente session fixation)', async () => {
    const b = h.browser();
    await b.login('prova-estraneo');
    const first = b.cookies.get('__Host-pastata_session');
    await b.login('prova-estraneo');
    expect(b.cookies.get('__Host-pastata_session')).not.toBe(first);
    b.cookies.set('__Host-pastata_session', first!);
    expect((await me(b)).user).toBeNull();
  });

  it('modifiche senza Origin corretto o senza intestazione X-Pastata: rifiutate (anti-CSRF)', async () => {
    const b = h.browser();
    await b.login('prova-estraneo');
    expect((await b.fetch('/api/auth/logout', { method: 'POST', origin: 'https://evil.test' })).status).toBe(403);
    expect((await b.fetch('/api/auth/logout', { method: 'POST', origin: null })).status).toBe(403);
    expect((await b.fetch('/api/auth/logout', { method: 'POST', csrf: false })).status).toBe(403);
    expect((await me(b)).user).not.toBeNull();
  });

  it('le risposte dell’API non vanno in cache e non espongono CORS', async () => {
    const res = await h.browser().fetch('/api/me');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('verifica dell’ID token', () => {
  const base = () => {
    const now = Math.floor(Date.now() / 1000);
    return { iss: h.oidc.issuer, aud: 'client-di-prova.apps.googleusercontent.com', sub: 's1', email: 'A@Example.Test', email_verified: true, nonce: 'n1', iat: now, exp: now + 600 };
  };
  const check = async (claims: Record<string, unknown>, opts = {}) => verifyIdToken(h.env, await h.oidc.signIdToken(claims, opts), 'n1');

  it('token valido: identità dal sub, email in minuscolo', async () => {
    expect(await check(base())).toMatchObject({ sub: 's1', email: 'a@example.test' });
  });
  it.each([
    ['emittente sbagliato', { iss: 'https://evil.test' }],
    ['destinatario sbagliato', { aud: 'altro-client' }],
    ['azp di un altro client', { azp: 'altro-client' }],
    ['scaduto', { exp: Math.floor(Date.now() / 1000) - 3600 }],
    ['emesso nel futuro', { iat: Math.floor(Date.now() / 1000) + 3600 }],
    ['nonce sbagliato', { nonce: 'altro' }],
    ['senza sub', { sub: '' }],
    ['email non verificata', { email_verified: false }],
  ])('rifiuta: %s', async (_name, patch) => {
    await expect(check({ ...base(), ...patch })).rejects.toThrow();
  });
  it('rifiuta una firma fatta con un’altra chiave', async () => {
    const other = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    await expect(check(base(), { key: other.privateKey })).rejects.toThrow(/firma/);
  });
  it('rifiuta alg "none" e chiavi sconosciute', async () => {
    await expect(check(base(), { alg: 'none' })).rejects.toThrow();
    await expect(check(base(), { kid: 'sconosciuta' })).rejects.toThrow();
  });
  it('rifiuta un token manomesso dopo la firma', async () => {
    const t = (await h.oidc.signIdToken(base())).split('.');
    const forged = Buffer.from(JSON.stringify({ ...base(), email: 'owner@example.test' })).toString('base64url');
    await expect(verifyIdToken(h.env, `${t[0]}.${forged}.${t[2]}`, 'n1')).rejects.toThrow(/firma/);
  });
  it('in produzione il provider di prova è vietato', async () => {
    await expect(verifyIdToken({ ...h.env, ENVIRONMENT: 'production' }, await h.oidc.signIdToken(base()), 'n1')).rejects.toThrow();
    const prod = await createHarness({ ENVIRONMENT: 'production' });
    const res = await prod.browser().fetch('/api/auth/login');
    expect(res.status).toBe(503);
    await prod.dispose();
  });
});

describe('inviti e ruoli', () => {
  it('l’invito dà il ruolo dell’invito all’email verificata, una volta sola', async () => {
    const owner = await bootstrapOwner(h);
    expect((await me(owner)).role).toBe('owner');
    const amica = await joinAs(h, owner, 'prova-amica', 'member');
    expect((await me(amica)).role).toBe('member');
    const inv = await owner.json<Array<{ email: string; acceptedAt: string | null }>>('/api/invites');
    expect(inv.body.find((i) => i.email === 'amica@example.test')!.acceptedAt).not.toBeNull();
  });

  it('un membro non gestisce accessi, ricette, né impostazioni', async () => {
    const owner = await bootstrapOwner(h);
    const amica = await joinAs(h, owner, 'prova-amica', 'member');
    const tries: Array<[string, string, unknown?]> = [
      ['PUT', '/api/invites', { email: 'x@example.test', role: 'owner' }],
      ['PATCH', '/api/members/00000000-0000-4000-8000-000000000000', { role: 'owner' }],
      ['DELETE', '/api/members/00000000-0000-4000-8000-000000000000'],
      ['PUT', '/api/settings/profile', { value: {} }],
      ['PUT', '/api/catalog/recipes/nuova-ricetta', { status: 'archived', origin: 'custom', data: null }],
      ['PUT', '/api/catalog/decisions', { candidateId: 'C1', hash: 'abcd1234', decision: 'approve', note: null }],
      ['POST', '/api/admin/storage/cleanup'],
    ];
    for (const [method, path, body] of tries) expect((await amica.fetch(path, { method, json: body })).status, `${method} ${path}`).toBe(403);
  });

  it('il ruolo mandato dal browser non conta: lo decide il database a ogni richiesta', async () => {
    const owner = await bootstrapOwner(h);
    const amica = await joinAs(h, owner, 'prova-amica', 'member');
    const res = await amica.fetch('/api/invites', { headers: { 'x-role': 'owner', 'x-user-id': 'chiunque' } });
    expect(res.status).toBe(403);
    const members = (await owner.json<Array<{ userId: string; email: string }>>('/api/members')).body;
    const id = members.find((m) => m.email === 'amica@example.test')!.userId;
    // Togliere il ruolo toglie solo il ruolo, e subito: l'account personale e il suo diario restano della persona.
    await owner.json(`/api/members/${id}`, { method: 'DELETE' });
    expect((await me(amica)).role).toBeNull();
    expect((await amica.fetch('/api/diary')).status).toBe(200);
    await h.env.DB.prepare(`INSERT INTO site_settings (key, value, updated_at) VALUES ('dedication', '{"text":"dedica riservata"}', ?1) ON CONFLICT (key) DO NOTHING`).bind(new Date().toISOString()).run();
    expect(JSON.stringify((await amica.json('/api/settings')).body)).not.toContain('dedica riservata');
  });

  it('l’ultimo proprietario non si può retrocedere, rimuovere o cancellare', async () => {
    const owner = await bootstrapOwner(h);
    const members = (await owner.json<Array<{ userId: string; role: string }>>('/api/members')).body;
    const id = members.find((m) => m.role === 'owner')!.userId;
    expect((await owner.json(`/api/members/${id}`, { method: 'PATCH', json: { role: 'member' } })).status).toBe(400);
    expect((await owner.json(`/api/members/${id}`, { method: 'DELETE' })).status).toBe(400);
    expect((await owner.json('/api/me', { method: 'DELETE' })).status).toBe(400);
    expect((await me(owner)).role).toBe('owner');
  });

  it('cancellare il proprio account toglie profilo, ruolo, sessioni e raccolte', async () => {
    const owner = await bootstrapOwner(h);
    const amica = await joinAs(h, owner, 'prova-amica', 'member');
    await amica.json('/api/collections', { method: 'PUT', json: { recipeId: 'una-ricetta', kind: 'favorite', on: true } });
    expect((await amica.json('/api/me', { method: 'DELETE' })).status).toBe(200);
    expect((await me(amica)).user).toBeNull();
    const n = await h.env.DB.prepare(`SELECT (SELECT count(*) FROM users WHERE email = 'amica@example.test') + (SELECT count(*) FROM collections) + (SELECT count(*) FROM members WHERE email = 'amica@example.test') AS n`).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
});

/**
 * M09.1 — Credenziali Google sostituite. L'identità è il «sub»: finché Google restituisce lo stesso, nulla cambia.
 * Se restituisse un sub diverso, il sito creerebbe un profilo vuoto: `npm run account:relink` rimette le cose a posto.
 */
describe('credenziali Google sostituite: identità delle persone', () => {
  const data = async (hh: Harness) =>
    hh.env.DB.prepare(`SELECT (SELECT count(*) FROM diary_entries) AS entries, (SELECT count(*) FROM collections) AS favs, (SELECT count(*) FROM members WHERE role = 'owner') AS owners, (SELECT count(*) FROM users) AS users`).first<Record<string, number>>();
  const setup = async () => {
    const hh = await createHarness();
    const owner = await bootstrapOwner(hh, 'prova-seppia');
    expect((await owner.json('/api/diary', { method: 'POST', json: { participants: [], datePrecision: 'unknown', number: 1, customTitle: 'Pastata di prova' } })).status).toBeLessThan(300);
    await owner.json('/api/collections', { method: 'PUT', json: { recipeId: 'una-ricetta', kind: 'favorite', on: true } });
    return { hh, owner };
  };
  const run = async (hh: Harness, sql: string[]) => {
    for (const q of sql) await hh.env.DB.prepare(q).run();
  };
  const candidates = async (hh: Harness) => (await hh.env.DB.prepare(candidatesSql('seppia@example.test')).all<Candidate>()).results;

  it('stesso sub con credenziali nuove (client diverso, stesso account Google): la persona è riconosciuta, nulla cambia', async () => {
    const { hh } = await setup();
    const before = await data(hh);
    // nuove credenziali = nuovo client id e nuovo segreto nel Worker; il provider restituisce lo stesso sub
    hh.env.GOOGLE_CLIENT_ID = 'client-nuovo';
    hh.env.GOOGLE_CLIENT_SECRET = 'segreto-nuovo';
    const again = hh.browser();
    await again.login('prova-seppia');
    expect(await me(again)).toMatchObject({ role: 'owner', user: { email: 'seppia@example.test' } });
    expect(await data(hh)).toEqual(before);
    await hh.dispose();
  });

  it('sub diverso: nasce un profilo vuoto senza ruolo; i dati restano al profilo di prima e il ricollegamento li restituisce', async () => {
    const { hh } = await setup();
    const before = await data(hh);
    const lost = hh.browser();
    await lost.login({ sub: 'sub-completamente-nuovo', email: 'seppia@example.test', name: 'Seppia (prova)' });
    // stessa email, ma l'email non è l'identità: nessun ruolo ereditato in automatico
    expect(await me(lost)).toMatchObject({ role: null });
    // …e nessun dato: il diario del profilo nuovo è vuoto, quello di prima resta al profilo di prima.
    expect((await lost.json('/api/diary')).body).toEqual([]);
    expect((await lost.json('/api/collections')).body).toEqual([]);
    expect((await data(hh))!.users).toBe(before!.users + 1);

    const plan = planRelink(await candidates(hh));
    if (!plan.ok) throw new Error(plan.reason);
    expect(plan.old.role).toBe('owner');
    expect(plan.fresh).toMatchObject({ google_sub: 'sub-completamente-nuovo', role: null, data: 0 });
    await run(hh, relinkSql(plan.old, plan.fresh, new Date().toISOString()));

    expect(await data(hh)).toEqual(before); // stesso numero di utenti, pastate, preferiti, proprietari
    expect((await lost.json('/api/diary')).status).toBe(401); // gli accessi aperti sono stati chiusi
    const back = hh.browser();
    await back.login({ sub: 'sub-completamente-nuovo', email: 'seppia@example.test', name: 'Seppia (prova)' });
    expect(await me(back)).toMatchObject({ role: 'owner' });
    const entries = (await back.json<Array<{ customTitle: string }>>('/api/diary')).body;
    expect(entries.map((e) => e.customTitle)).toContain('Pastata di prova');
    expect((await back.json<Array<{ recipeId: string }>>('/api/collections')).body).toEqual([{ recipeId: 'una-ricetta', kind: 'favorite' }]);
    // il vecchio sub non apre più quel profilo; rilanciare il comando non trova più nulla da fare
    expect(planRelink(await candidates(hh))).toMatchObject({ ok: false });
    expect((await hh.env.DB.prepare(`SELECT count(*) AS n FROM audit_log WHERE action = 'account.relink.cli'`).first<{ n: number }>())!.n).toBe(1);
    await hh.dispose();
  });

  it('si ricollega solo nel caso inequivocabile', () => {
    const base = { google_sub: 's', email: 'x@example.test', last_login_at: '2026-01-02T00:00:00.000Z' };
    const full = { ...base, id: 'a', created_at: '2026-01-01T00:00:00.000Z', role: 'owner', data: 5 };
    const empty = { ...base, id: 'b', created_at: '2026-07-01T00:00:00.000Z', role: null, data: 0 };
    expect(planRelink([])).toMatchObject({ ok: false });
    expect(planRelink([full])).toMatchObject({ ok: false });
    expect(planRelink([full, { ...empty, role: 'member' }])).toMatchObject({ ok: false }); // due profili «veri»
    expect(planRelink([{ ...empty, created_at: '2025-01-01T00:00:00.000Z' }, { ...empty, id: 'c' }])).toMatchObject({ ok: false });
    expect(planRelink([{ ...empty, created_at: '2025-01-01T00:00:00.000Z' }, full])).toMatchObject({ ok: false }); // il vuoto è il più vecchio
    expect(planRelink([full, empty, { ...empty, id: 'c' }])).toMatchObject({ ok: false });
    expect(planRelink([full, empty])).toMatchObject({ ok: true, old: { id: 'a' }, fresh: { id: 'b' } });
  });
});

