import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { befriend, bootstrapOwner, confirmGift, createHarness, fakeWebp, holdGift, joinAs, newGift, redeemGift, setUsername, type Browser, type Harness } from './harness';
import { CODE_LEN, GIFT_ALPHABET, generateGiftCode, giftHash, readGiftCode } from '../../src/domain/gift-code';
import { openGiftContext, sealGiftContext } from '../lib/gift';

let h: Harness;
let pietro: Browser;
const all: Harness[] = [];
beforeEach(async () => {
  h = await createHarness();
  all.push(h);
  pietro = await bootstrapOwner(h);
});
afterAll(async () => {
  for (const x of all) await x.dispose();
});

const GIFT_COOKIE = '__Host-pastata_gift';
const WRONG = `TEST${'A'.repeat(CODE_LEN)}`;
const role = async (b: Browser) => (await b.json<{ role: string | null }>('/api/me')).body.role;
const count = async (sql: string) => (await h.env.DB.prepare(`SELECT count(*) AS n FROM ${sql}`).first<{ n: number }>())!.n;
const status = async (b: Browser) => (await b.json<{ available: boolean; redeemed: boolean; mine: boolean; pending: boolean }>('/api/gift/status')).body;
const seppia = async (account = 'prova-seppia') => {
  const b = h.browser();
  await b.login(account);
  return b;
};
const memory = async (b: Browser, title: string, number = 1) => (await b.json<{ id: string }>('/api/diary', { method: 'POST', json: { number, customTitle: title, notes: `note di ${title}`, datePrecision: 'unknown', participants: [] } })).body.id;

describe('forma del codice', () => {
  it('32 caratteri da un alfabeto di 32 simboli: 160 bit, mai due uguali', () => {
    expect(GIFT_ALPHABET).toHaveLength(32);
    const prod = { ENVIRONMENT: 'production' };
    const codes = new Set(Array.from({ length: 200 }, () => generateGiftCode(prod)));
    expect(codes.size).toBe(200);
    for (const c of codes) {
      expect(c).toMatch(/^[2-9A-HJ-NP-Z]{32}$/);
      expect(readGiftCode(prod, c)).toBe(c);
    }
    for (const bad of ['', 'corto', WRONG.toLowerCase(), `${'A'.repeat(31)}0`, 'A'.repeat(33)]) expect(readGiftCode(prod, bad)).toBeNull();
  });

  it('i codici di prova iniziano con TEST, la produzione li rifiuta e l’impronta cambia con l’ambiente', async () => {
    const test = generateGiftCode(h.env);
    expect(test).toMatch(/^TEST/);
    expect(readGiftCode(h.env, test)).toBe(test);
    expect(readGiftCode({ ENVIRONMENT: 'production' }, test)).toBeNull();
    expect(await giftHash(h.env, test)).not.toBe(await giftHash({ ENVIRONMENT: 'production' }, test));
  });
});

describe('dalla scansione alla conferma', () => {
  it('il contesto è cifrato, scade dopo 30 minuti e non si può manomettere', async () => {
    const code = generateGiftCode(h.env);
    const now = Date.now();
    const sealed = await sealGiftContext(h.env, code, now);
    expect(sealed).not.toContain(code);
    expect(Buffer.from(sealed.replace('.', ''), 'base64url').toString('latin1')).not.toContain(code);
    expect(await openGiftContext(h.env, sealed, now + 29 * 60_000)).toBe(code);
    expect(await openGiftContext(h.env, sealed, now + 31 * 60_000)).toBeNull();
    expect(await openGiftContext({ ...h.env, SESSION_SECRET: 'y'.repeat(48) }, sealed, now)).toBeNull();
    expect(await openGiftContext(h.env, `${sealed.slice(0, -2)}AA`, now)).toBeNull();
    for (const junk of [undefined, '', '.', 'a.b', 'solo-testo']) expect(await openGiftContext(h.env, junk, now)).toBeNull();
  });

  it('la consegna del codice mette un cookie HttpOnly, senza dire se il codice è giusto e senza toccare il database', async () => {
    const code = await newGift(h, pietro);
    const b = h.browser();
    const res = await b.fetch('/api/gift/hold', { method: 'POST', json: { code } });
    const cookie = res.headers.getSetCookie()[0]!;
    expect(cookie).toMatch(new RegExp(`^${GIFT_COOKIE}=`));
    for (const attr of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=1800']) expect(cookie).toContain(attr);
    expect(cookie).not.toContain(code);
    const other = h.browser();
    const wrong = await other.fetch('/api/gift/hold', { method: 'POST', json: { code: WRONG } });
    expect([wrong.status, await wrong.text()]).toEqual([res.status, await res.text()]);
    expect((await holdGift(h.browser(), 'pippo')).status).toBe(400);
    expect(await status(b)).toEqual({ available: true, redeemed: false, mine: false, pending: true });
    expect(await status(h.browser())).toEqual({ available: true, redeemed: false, mine: false, pending: false });
    expect(await count('gift_codes WHERE redeemed_at IS NOT NULL')).toBe(0);
    expect(await count('gift_attempts')).toBe(0);
  });

  it('account nuovo: scansione da fuori, accesso con Google, conferma. Il contesto sopravvive all’accesso', async () => {
    const code = await newGift(h, pietro);
    const s = h.browser();
    expect((await holdGift(s, code)).status).toBe(200);
    expect((await confirmGift(s)).status).toBe(401);
    const back = await s.login('prova-seppia', '/regalo');
    expect(back.headers.get('location')).toBe('/regalo');
    expect((await status(s)).pending).toBe(true);
    expect(await role(s)).toBeNull();
    const res = await confirmGift(s);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, already: false });
    expect(await role(s)).toBe('owner');
    expect(await role(pietro)).toBe('collaborator');
    expect(s.cookies.has(GIFT_COOKIE)).toBe(false);
    expect(await status(s)).toEqual({ available: false, redeemed: true, mine: true, pending: false });
    // Il profilo si completa dopo, come per chiunque.
    expect((await s.json<{ profile: { username: string | null } }>('/api/me')).body.profile.username).toBeNull();
  });

  it('entrare con Google non basta: senza conferma non cambia niente', async () => {
    const code = await newGift(h, pietro);
    const s = h.browser();
    await holdGift(s, code);
    await s.login('prova-seppia', '/regalo');
    for (const path of ['/api/me', '/api/gift/status', '/regalo', '/']) await s.fetch(path);
    expect(await role(s)).toBeNull();
    expect(await role(pietro)).toBe('owner');
    expect(await count('gift_codes WHERE redeemed_at IS NOT NULL')).toBe(0);
  });

  it('cambiare account prima di confermare: vale l’account scelto alla fine', async () => {
    const code = await newGift(h, pietro);
    const b = h.browser();
    await holdGift(b, code);
    await b.login('prova-estraneo', '/regalo');
    await b.login('prova-seppia', '/regalo');
    expect((await confirmGift(b)).status).toBe(200);
    expect(await count(`users u JOIN gift_codes g ON g.redeemed_by = u.id WHERE u.google_sub = 'prova-seppia'`)).toBe(1);
    expect(await role(await seppia('prova-estraneo'))).toBeNull();
  });

  it('senza QR in attesa la conferma non fa nulla', async () => {
    await newGift(h, pietro);
    const s = await seppia();
    const res = await confirmGift(s);
    expect(res.status).toBe(400);
    expect(res.body.error?.reason).toBe('missing');
    expect(await count('gift_attempts')).toBe(0);
  });

  it('aprire il link, un’anteprima, un crawler o una richiesta da un altro sito non consumano il codice', async () => {
    const code = await newGift(h, pietro);
    const s = await seppia();
    await holdGift(s, code);
    for (const b of [h.browser(), s])
      for (const path of ['/regalo', `/regalo?code=${code}`, '/api/gift/status', '/api/gift/hold', `/api/gift/hold?code=${code}`, '/api/gift/redeem', `/api/gift/redeem?code=${code}`]) {
        await b.fetch(path);
        await b.fetch(path, { method: 'HEAD' });
      }
    expect((await s.fetch('/api/gift/redeem', { method: 'POST', origin: 'https://altro.example' })).status).toBe(403);
    expect((await s.fetch('/api/gift/redeem', { method: 'POST', csrf: false })).status).toBe(403);
    expect((await h.browser().fetch('/api/gift/hold', { method: 'POST', json: { code }, origin: 'https://altro.example' })).status).toBe(403);
    expect(await count('gift_codes WHERE redeemed_at IS NOT NULL')).toBe(0);
    expect(await role(s)).toBeNull();
    expect((await confirmGift(s)).status).toBe(200);
  });

  it('il codice non finisce mai nel database, nelle risposte o nei registri', async () => {
    const logs: string[] = [];
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(' '))));
    try {
      const code = await newGift(h, pietro);
      const s = await seppia();
      const bodies = [JSON.stringify(await holdGift(s, code)), JSON.stringify(await confirmGift(s)), JSON.stringify(await status(s)), JSON.stringify((await s.json('/api/me/export')).body), JSON.stringify((await s.json('/api/admin/audit')).body)];
      const tables = (await h.env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`).all<{ name: string }>()).results;
      for (const t of tables) bodies.push(JSON.stringify((await h.env.DB.prepare(`SELECT * FROM "${t.name}"`).all()).results));
      const everything = [...bodies, ...logs].join('\n');
      expect(everything).toContain('gift.redeemed');
      expect(everything).not.toContain(code);
      expect(everything).not.toContain(code.slice(4, 20));
    } finally {
      for (const x of spies) x.mockRestore();
    }
  });
});

describe('che cosa passa di mano', () => {
  it('solo il ruolo: nessuna amicizia, richiesta, avviso, ricordo, foto, preferito o lista', async () => {
    await setUsername(pietro, 'sciassa');
    const own = await memory(pietro, 'Solo di Pietro');
    const legacy = await memory(pietro, 'Segnato da una versione precedente', 2);
    // Una voce contrassegnata dalla versione precedente resta dov'è e non ha più alcun effetto.
    await h.env.DB.prepare('UPDATE diary_entries SET gift_share = 1 WHERE id = ?1').bind(legacy).run();
    const photo = (await pietro.json<{ photo: { id: string } }>(`/api/diary/${legacy}/photos`, { method: 'POST', body: fakeWebp(800, 600, 1200, 3), headers: { 'content-type': 'image/webp' } })).body.photo.id;
    await pietro.json('/api/collections', { method: 'PUT', json: { recipeId: 'preferita-di-pietro', kind: 'favorite', on: true } });
    await pietro.json('/api/me/state/shopping', { method: 'PUT', json: { value: ['spesa di Pietro'] } });
    const s = await seppia();
    expect((await redeemGift(s, await newGift(h, pietro))).status).toBe(200);

    for (const t of ['friendships', 'notifications', 'memory_participants', 'user_blocks']) expect(await count(t), t).toBe(0);
    for (const b of [s, pietro]) {
      const f = (await b.json<{ friends: unknown[]; received: unknown[]; sent: unknown[] }>('/api/friends')).body;
      expect([f.friends, f.received, f.sent]).toEqual([[], [], []]);
      expect((await b.json('/api/notifications')).body).toEqual([]);
      expect((await b.json('/api/diary/invites')).body).toEqual([]);
    }
    // Seppia parte con un diario vuoto; Pietro ha ancora tutto il suo.
    expect((await s.json('/api/diary')).body).toEqual([]);
    expect(await count(`diary_entries e JOIN users u ON u.id = e.owner_id WHERE u.google_sub = 'prova-seppia'`)).toBe(0);
    expect((await s.fetch(`/api/photos/${photo}`)).status).toBe(404);
    expect((await s.json(`/api/diary/${own}`, { method: 'DELETE' })).status).toBe(404);
    expect((await s.json('/api/collections')).body).toEqual([]);
    expect((await s.json<{ value: unknown }>('/api/me/state/shopping')).body.value).toBeNull();
    expect((await pietro.json<Array<{ id: string }>>('/api/diary')).body.map((d) => d.id).sort()).toEqual([own, legacy].sort());
    expect((await pietro.fetch(`/api/photos/${photo}`)).status).toBe(200);
    const exported = JSON.stringify((await s.json('/api/me/export')).body);
    for (const secret of ['Solo di Pietro', 'versione precedente', 'spesa di Pietro', 'preferita-di-pietro', 'pietro@example.test', 'sciassa']) expect(exported).not.toContain(secret);
  });

  it('i ruoli: chi conferma gestisce il ricettario, chi lo gestiva diventa collaboratore', async () => {
    const s = await seppia();
    await redeemGift(s, await newGift(h, pietro));
    expect((await pietro.fetch('/api/invites')).status).toBe(403);
    const members = (await s.json<Array<{ userId: string; role: string }>>('/api/members')).body;
    expect(members.map((m) => m.role).sort()).toEqual(['collaborator', 'owner']);
    const pid = members.find((m) => m.role === 'collaborator')!.userId;
    expect((await s.json(`/api/members/${pid}`, { method: 'PATCH', json: { role: 'member' } })).status).toBe(200);
  });

  it('chi ha già un account e un suo diario conferma senza perdere né ricevere nulla', async () => {
    await memory(pietro, 'Di Pietro');
    const s = await seppia();
    await setUsername(s, 'sep.prova');
    const mine = await memory(s, 'La mia prima');
    await s.json('/api/collections', { method: 'PUT', json: { recipeId: 'preferita-di-seppia', kind: 'favorite', on: true } });
    expect((await redeemGift(s, await newGift(h, pietro))).status).toBe(200);
    expect((await s.json<Array<{ id: string; number: number }>>('/api/diary')).body.map((d) => [d.id, d.number])).toEqual([[mine, 1]]);
    expect((await s.json<Array<{ recipeId: string }>>('/api/collections')).body.map((c) => c.recipeId)).toEqual(['preferita-di-seppia']);
    expect((await s.json<{ profile: { username: string } }>('/api/me')).body.profile.username).toBe('sep.prova');
    expect((await pietro.json<Array<{ id: string }>>('/api/diary')).body.map((d) => d.id)).not.toContain(mine);
  });

  it('un’amicizia che c’era già, nata da una richiesta accettata, resta com’era', async () => {
    await setUsername(pietro, 'sciassa');
    const s = await seppia();
    await setUsername(s, 'sep.prova');
    await befriend(pietro, 'sciassa', s, 'sep.prova');
    const before = JSON.stringify((await h.env.DB.prepare('SELECT * FROM friendships').all()).results);
    await redeemGift(s, await newGift(h, pietro));
    expect(JSON.stringify((await h.env.DB.prepare('SELECT * FROM friendships').all()).results)).toBe(before);
  });

  it('un collaboratore già presente che conferma diventa proprietario senza doppioni', async () => {
    const amica = await joinAs(h, pietro, 'prova-amica', 'collaborator');
    expect((await redeemGift(amica, await newGift(h, pietro))).status).toBe(200);
    expect(await role(amica)).toBe('owner');
    expect(await role(pietro)).toBe('collaborator');
    expect(await count('members')).toBe(2);
  });

  it('un invito da proprietario non ancora accettato non crea un secondo proprietario', async () => {
    await pietro.json('/api/invites', { method: 'PUT', json: { email: 'amica@example.test', role: 'owner' } });
    const s = await seppia();
    await redeemGift(s, await newGift(h, pietro));
    expect(await role(await seppia('prova-amica'))).toBe('collaborator');
    expect(await count(`members WHERE role = 'owner'`)).toBe(1);
  });
});

describe('una volta sola', () => {
  it('un codice usato non serve più, e il QR resta senza effetto anche per chi l’ha usato', async () => {
    const code = await newGift(h, pietro);
    const s = await seppia();
    await redeemGift(s, code);
    const other = await seppia('prova-estraneo');
    const res = await redeemGift(other, code);
    expect(res.status).toBe(409);
    expect(res.body.error?.reason).toBe('used');
    expect(other.cookies.has(GIFT_COOKIE)).toBe(false);
    expect(await role(other)).toBeNull();
    expect((await redeemGift(s, code)).body).toEqual({ ok: true, already: true });
    expect(await count(`members WHERE role = 'owner'`)).toBe(1);
  });

  it('dopo il trasferimento non si registrano altri codici', async () => {
    await redeemGift(await seppia(), await newGift(h, pietro));
    const late = await newGift(h, pietro);
    expect(await count('gift_codes')).toBe(1);
    expect((await redeemGift(await seppia('prova-estraneo'), late)).body.error?.reason).toBe('wrong');
  });

  it('due conferme nello stesso istante: ne passa una sola', async () => {
    const code = await newGift(h, pietro);
    const [a, b] = [await seppia(), await seppia('prova-estraneo')];
    await holdGift(a, code);
    await holdGift(b, code);
    const results = await Promise.all([confirmGift(a), confirmGift(b)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await count(`members WHERE role = 'owner'`)).toBe(1);
    expect(await count('gift_codes WHERE redeemed_at IS NOT NULL')).toBe(1);
  });

  it('un doppio tocco dello stesso account va a buon fine una volta', async () => {
    const s = await seppia();
    await holdGift(s, await newGift(h, pietro));
    expect((await Promise.all([confirmGift(s), confirmGift(s)])).every((r) => r.status === 200)).toBe(true);
    expect(await role(s)).toBe('owner');
    expect(await role(pietro)).toBe('collaborator');
  });

  it('un QR nuovo annulla il precedente; un QR annullato o scaduto non vale', async () => {
    const first = await newGift(h, pietro);
    const second = await newGift(h, pietro);
    const s = await seppia();
    expect((await redeemGift(s, first)).body.error?.reason).toBe('revoked');
    await h.env.DB.prepare(`UPDATE gift_codes SET expires_at = '2020-01-01T00:00:00.000Z' WHERE revoked_at IS NULL`).run();
    expect((await status(s)).available).toBe(false);
    expect((await redeemGift(s, second)).body.error?.reason).toBe('expired');
    expect(await role(s)).toBeNull();
    expect(await role(pietro)).toBe('owner');
    expect((await redeemGift(s, await newGift(h, pietro))).status).toBe(200);
  });

  it('chi ha creato il QR, o gestisce già il ricettario, non può consumarlo; cambiando account si prosegue', async () => {
    for (const by of [pietro, null]) {
      const res = await redeemGift(pietro, await newGift(h, by));
      expect(res.status).toBe(409);
      expect(res.body.error?.reason).toBe('creator');
    }
    expect((await status(pietro)).available).toBe(true);
    // Lo stesso telefono, dopo «Cambia account».
    await pietro.login('prova-seppia', '/regalo');
    expect((await confirmGift(pietro)).status).toBe(200);
  });
});

describe('tentativi', () => {
  it('codice sbagliato: errore, tentativo contato, nessun ruolo', async () => {
    await newGift(h, pietro);
    const s = await seppia();
    const res = await redeemGift(s, WRONG);
    expect(res.status).toBe(400);
    expect(res.body.error?.reason).toBe('wrong');
    expect(await count('gift_attempts WHERE ok = 0')).toBe(1);
    expect(await role(s)).toBeNull();
  });

  it('troppi tentativi: blocco temporaneo, anche con il codice giusto', async () => {
    const code = await newGift(h, pietro);
    const s = await seppia();
    for (let i = 0; i < 5; i++) expect((await redeemGift(s, WRONG)).status).toBe(400);
    const blocked = await redeemGift(s, code);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error?.retryAfterSec).toBeGreaterThanOrEqual(60);
    expect(await role(s)).toBeNull();
    await h.env.DB.prepare(`UPDATE gift_attempts SET at = '2020-01-01T00:00:00.000Z'`).run();
    expect((await redeemGift(s, code)).body.ok).toBe(true);
  });

  it('limite globale: ferma chi prova a caso, non chi ha il codice giusto', async () => {
    const code = await newGift(h, pietro);
    const s = await seppia();
    const pid = (await pietro.json<{ user: { id: string } }>('/api/me')).body.user.id;
    for (let i = 0; i < 40; i++) await h.env.DB.prepare('INSERT INTO gift_attempts (user_id, at, ok) VALUES (?1, ?2, 0)').bind(pid, new Date().toISOString()).run();
    expect((await redeemGift(s, WRONG)).status).toBe(429);
    expect(await count('gift_attempts WHERE ok = 0')).toBe(40);
    expect((await redeemGift(s, code)).status).toBe(200);
  });

  it('tanti codici sbagliati nello stesso istante: il limite personale non si supera', async () => {
    await newGift(h, pietro);
    const s = await seppia();
    await holdGift(s, WRONG);
    const res = await Promise.all(Array.from({ length: 12 }, () => confirmGift(s)));
    const n = await count('gift_attempts WHERE ok = 0');
    expect(n).toBeLessThanOrEqual(5);
    expect(res.filter((r) => r.status === 400).length).toBe(n);
    expect(res.filter((r) => r.status === 429).length).toBe(12 - n);
  });
});
