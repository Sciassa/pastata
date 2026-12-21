import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { bootstrapOwner, createHarness, fakeWebp, joinAs, setUsername, type Browser, type Harness } from './harness';
import { GIFT_ALPHABET, formatGiftCode, generateGiftCode, giftHmac, normalizeGiftCode } from '../lib/gift';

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

const newCode = async (b: Browser = pietro, body: unknown = {}) => (await b.json<{ code: string }>('/api/admin/gift', { method: 'POST', json: body })).body.code;
const redeem = (b: Browser, code: string) => b.json<{ ok?: boolean; role?: string; already?: boolean; error?: { code: string; reason?: string; attemptsLeft?: number; retryAfterSec?: number } }>('/api/gift/redeem', { method: 'POST', json: { code } });
const role = async (b: Browser) => (await b.json<{ role: string | null }>('/api/me')).body.role;
const seppia = async () => {
  const b = h.browser();
  await b.login('prova-seppia');
  return b;
};

/** La Pastata #001 nel diario di Pietro, segnata come parte del regalo: lo fa `npm run import:pastata-001`, non l'app. */
const giftMemory = async (): Promise<string> => {
  const e = (await pietro.json<{ id: string }>('/api/diary', { method: 'POST', json: { number: 1, customTitle: 'Crema di peperoni, speck croccante e robiola', datePrecision: 'unknown', participants: [] } })).body;
  await h.env.DB.prepare('UPDATE diary_entries SET gift_share = 1 WHERE id = ?1').bind(e.id).run();
  return e.id;
};

describe('forma del codice', () => {
  it('20 caratteri da un alfabeto di 32 senza simboli ambigui: 100 bit', () => {
    expect(GIFT_ALPHABET).toHaveLength(32);
    expect(GIFT_ALPHABET).not.toMatch(/[01IO]/);
    const prod = { ...h.env, ENVIRONMENT: 'production' };
    const codes = new Set(Array.from({ length: 200 }, () => generateGiftCode(prod)));
    expect(codes.size).toBe(200);
    for (const c of codes) expect(c).toMatch(/^[2-9A-HJ-NP-Z]{20}$/);
    expect(formatGiftCode([...codes][0]!)).toMatch(/^(?:[2-9A-HJ-NP-Z]{5}-){3}[2-9A-HJ-NP-Z]{5}$/);
  });
  it('si digita come viene: minuscole, spazi e trattini non contano', () => {
    const prod = { ...h.env, ENVIRONMENT: 'production' };
    const c = generateGiftCode(prod);
    expect(normalizeGiftCode(prod, ` ${formatGiftCode(c).toLowerCase().replace(/-/g, ' - ')} `)).toBe(c);
    expect(normalizeGiftCode(prod, 'troppo-corto')).toBeNull();
    expect(normalizeGiftCode(prod, `${c.slice(0, 19)}0`)).toBeNull();
  });
  it('i codici di prova iniziano con TEST e la produzione li rifiuta sempre', async () => {
    const test = generateGiftCode(h.env);
    expect(test).toMatch(/^TEST/);
    expect(normalizeGiftCode(h.env, formatGiftCode(test))).toBe(test);
    expect(normalizeGiftCode({ ...h.env, ENVIRONMENT: 'production' }, test)).toBeNull();
    // Anche a parità di codice, l'impronta dipende dall'ambiente e dal segreto.
    const body = test.slice(4);
    expect(await giftHmac(h.env, body)).not.toBe(await giftHmac({ ...h.env, ENVIRONMENT: 'production' }, body));
    expect(await giftHmac(h.env, body)).not.toBe(await giftHmac({ ...h.env, GIFT_PEPPER: 'q'.repeat(48) }, body));
  });
});

describe('creazione del codice', () => {
  it('solo il proprietario; il codice si vede una volta e nel database non c’è', async () => {
    const amica = await joinAs(h, pietro, 'prova-amica', 'collaborator');
    expect((await amica.json('/api/admin/gift', { method: 'POST', json: {} })).status).toBe(403);
    const code = await newCode();
    expect(code).toMatch(/^TEST-(?:[2-9A-HJ-NP-Z]{5}-){3}[2-9A-HJ-NP-Z]{5}$/);
    const dump = JSON.stringify((await h.env.DB.prepare('SELECT * FROM gift_codes').all()).results) + JSON.stringify((await h.env.DB.prepare('SELECT * FROM audit_log').all()).results);
    expect(dump).not.toContain(code);
    expect(dump).not.toContain(code.replace(/-/g, ''));
    const state = (await pietro.json<Record<string, unknown>>('/api/admin/gift')).body;
    expect(state).toMatchObject({ state: 'active' });
    expect(JSON.stringify(state)).not.toContain(code.slice(5, 10));
  });
  it('lo stato pubblico dice solo se c’è un regalo da scartare', async () => {
    const anon = h.browser();
    expect((await anon.json('/api/gift/status')).body).toEqual({ configured: true, available: false, redeemed: false, mine: false, memory: false });
    await newCode();
    expect((await anon.json('/api/gift/status')).body).toEqual({ configured: true, available: true, redeemed: false, mine: false, memory: false });
  });
  it('rigenerare annulla il codice precedente', async () => {
    const first = await newCode();
    const second = await newCode();
    const s = await seppia();
    expect((await redeem(s, first)).body.error?.reason).toBe('revoked');
    expect((await redeem(s, second)).body.ok).toBe(true);
  });
});

describe('riscatto', () => {
  it('serve essere entrati con Google', async () => {
    const code = await newCode();
    expect((await redeem(h.browser(), code)).status).toBe(401);
  });

  it('codice giusto: Seppia diventa proprietario del ricettario, Pietro collaboratore; il diario di Pietro NON passa di mano', async () => {
    // Il diario di Pietro: la Pastata #001 (parte del regalo) e un ricordo soltanto suo, con una foto.
    await setUsername(pietro, 'sciassa');
    const gift = await giftMemory();
    const own = (await pietro.json<{ id: string }>('/api/diary', { method: 'POST', json: { number: 2, customTitle: 'Solo di Pietro', notes: 'non fa parte del regalo', datePrecision: 'unknown', participants: [] } })).body;
    const photo = (await pietro.json<{ photo: { id: string } }>(`/api/diary/${own.id}/photos`, { method: 'POST', body: fakeWebp(800, 600, 1200, 3), headers: { 'content-type': 'image/webp' } })).body.photo;
    await pietro.json('/api/collections', { method: 'PUT', json: { recipeId: 'preferita-di-pietro', kind: 'favorite', on: true } });
    await pietro.json('/api/me/state/shopping', { method: 'PUT', json: { value: ['spesa di Pietro'] } });
    await pietro.json('/api/settings/dedication', { method: 'PUT', json: { value: { text: 'dedica di prova' } } });
    const code = await newCode();
    expect((await h.browser().json('/api/gift/status')).body).toMatchObject({ available: true, memory: true });
    const s = await seppia();
    expect(await role(s)).toBeNull();
    // Prima del riscatto Seppia è una persona qualsiasi: non vede nulla di Pietro.
    expect((await s.json('/api/diary')).body).toEqual([]);
    const res = await redeem(s, code.toLowerCase().replace(/-/g, ' '));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, role: 'owner', already: false });
    expect(await role(s)).toBe('owner');
    expect(await role(pietro)).toBe('collaborator');
    // Pietro non ha più poteri da proprietario…
    expect((await pietro.fetch('/api/invites')).status).toBe(403);
    expect((await pietro.json('/api/admin/gift', { method: 'POST', json: {} })).status).toBe(403);
    // …ma resta nel progetto, e Seppia può cambiargli il ruolo o toglierlo.
    const members = (await s.json<Array<{ userId: string; email: string; role: string }>>('/api/members')).body;
    expect(members.map((m) => m.role).sort()).toEqual(['collaborator', 'owner']);
    const pid = members.find((m) => m.role === 'collaborator')!.userId;
    expect((await s.json(`/api/members/${pid}`, { method: 'PATCH', json: { role: 'member' } })).status).toBe(200);
    // Del diario di Pietro, Seppia riceve soltanto la Pastata #001, come ricordo condiviso (resta di Pietro).
    const diary = (await s.json<Array<{ id: string; number: number; mine: boolean; owner: { displayName: string } | null; people: Array<{ status: string }> }>>('/api/diary')).body;
    expect(diary.map((d) => d.id)).toEqual([gift]);
    expect(diary[0]).toMatchObject({ number: 1, mine: false, people: [{ status: 'accepted' }] });
    // Il ricordo privato di Pietro, la sua foto, i suoi preferiti e la sua lista restano soltanto suoi.
    expect((await s.fetch(`/api/photos/${photo.id}`)).status).toBe(404);
    expect((await s.json(`/api/diary/${own.id}`, { method: 'DELETE' })).status).toBe(404);
    expect((await s.json('/api/collections')).body).toEqual([]);
    expect((await s.json<{ value: unknown }>('/api/me/state/shopping')).body.value).toBeNull();
    const exported = JSON.stringify((await s.json('/api/me/export')).body);
    expect(exported).not.toContain('Solo di Pietro');
    expect(exported).not.toContain('spesa di Pietro');
    expect(exported).not.toContain('pietro@example.test');
    expect((await pietro.json<Array<{ id: string }>>('/api/diary')).body.map((d) => d.id).sort()).toEqual([gift, own.id].sort());
    // I due diventano amici (serve per invitarsi alle prossime pastate) e Pietro riceve un avviso.
    expect((await s.json<{ friends: Array<{ username: string }> }>('/api/friends')).body.friends.map((f) => f.username)).toEqual(['sciassa']);
    expect((await pietro.json<Array<{ kind: string }>>('/api/notifications')).body.map((n) => n.kind)).toEqual(['friend_accepted']);
    expect((await h.env.DB.prepare(`SELECT count(*) AS n FROM friendships WHERE status = 'accepted'`).first<{ n: number }>())!.n).toBe(1);
    // La dedica e la storia del regalo sono di chi ha un ruolo nel ricettario.
    expect((await s.json<{ dedication: unknown }>('/api/settings')).body.dedication).toEqual({ text: 'dedica di prova' });
    expect((await s.json<{ state: string; redeemedAt: string | null }>('/api/admin/gift')).body).toMatchObject({ state: 'redeemed' });
    expect((await s.json('/api/gift/status')).body).toMatchObject({ available: false, redeemed: true, mine: true });
  });

  it('il ricordo del regalo si comporta come ogni ricordo condiviso: Seppia può uscirne, Pietro può toglierla, un altro account non lo riceve', async () => {
    const gift = await giftMemory();
    const code = await newCode();
    // Un ricordo segnato «regalo» da un account che non ha creato il codice non viene condiviso con nessuno.
    const other = h.browser();
    await other.login('prova-estraneo');
    const fake = (await other.json<{ id: string }>('/api/diary', { method: 'POST', json: { number: 1, customTitle: 'Finto regalo', datePrecision: 'unknown', participants: [] } })).body;
    await h.env.DB.prepare('UPDATE diary_entries SET gift_share = 1 WHERE id = ?1').bind(fake.id).run();
    const s = await seppia();
    await redeem(s, code);
    expect((await s.json<Array<{ id: string }>>('/api/diary')).body.map((d) => d.id)).toEqual([gift]);
    // Riscattare due volte non duplica niente.
    await redeem(s, code);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM memory_participants').first<{ n: number }>())!.n).toBe(1);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM friendships').first<{ n: number }>())!.n).toBe(1);
    // Chi non ha riscattato non riceve niente, nemmeno provando il codice ormai usato.
    expect((await redeem(other, code)).status).toBe(409);
    expect((await other.json<Array<{ id: string }>>('/api/diary')).body.map((d) => d.id)).toEqual([fake.id]);
    // Seppia esce: il ricordo torna soltanto di Pietro.
    expect((await s.json(`/api/diary/${gift}/people/me`, { method: 'DELETE' })).status).toBe(200);
    expect((await s.json('/api/diary')).body).toEqual([]);
    expect((await pietro.json<Array<{ id: string }>>('/api/diary')).body.map((d) => d.id)).toEqual([gift]);
  });

  it('chi ha già un account e un suo diario riscatta senza perdere nulla; chi non l’ha mai avuto lo ottiene entrando', async () => {
    await giftMemory();
    const code = await newCode();
    const s = await seppia();
    await s.json('/api/me/profile', { method: 'PATCH', json: { username: 'sep.prova' } });
    const mine = (await s.json<{ id: string }>('/api/diary', { method: 'POST', json: { number: 1, customTitle: 'La mia prima', datePrecision: 'unknown', participants: [] } })).body;
    await s.json('/api/collections', { method: 'PUT', json: { recipeId: 'preferita-di-seppia', kind: 'favorite', on: true } });
    expect((await redeem(s, code)).status).toBe(200);
    const after = (await s.json<Array<{ id: string; mine: boolean }>>('/api/diary')).body;
    expect(after).toHaveLength(2);
    expect(after.find((d) => d.id === mine.id)!.mine).toBe(true);
    expect((await s.json<Array<{ recipeId: string }>>('/api/collections')).body.map((c) => c.recipeId)).toEqual(['preferita-di-seppia']);
    expect((await s.json<{ profile: { username: string } }>('/api/me')).body.profile.username).toBe('sep.prova');
    // E il ricordo di Seppia non è diventato visibile a Pietro.
    expect((await pietro.json<Array<{ id: string }>>('/api/diary')).body.map((d) => d.id)).not.toContain(mine.id);
  });

  it('aprire la pagina, chiedere lo stato o seguire un link non consuma il regalo', async () => {
    const code = await newCode();
    const s = await seppia();
    for (const path of ['/api/gift/status', '/api/gift/redeem', `/api/gift/redeem?code=${code}`, `/regalo?code=${code}`, '/regalo']) {
      await h.browser().fetch(path);
      await s.fetch(path);
      await s.fetch(path, { method: 'HEAD' });
    }
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM gift_codes WHERE redeemed_at IS NOT NULL').first<{ n: number }>())!.n).toBe(0);
    expect(await role(s)).toBeNull();
    expect((await h.browser().json('/api/gift/status')).body).toMatchObject({ available: true, redeemed: false });
    // Un POST da un altro sito (senza Origin giusto o senza intestazione) non riscatta.
    expect((await s.fetch('/api/gift/redeem', { method: 'POST', json: { code }, origin: 'https://altro.example' })).status).toBe(403);
    expect((await s.fetch('/api/gift/redeem', { method: 'POST', json: { code }, csrf: false })).status).toBe(403);
    expect(await role(s)).toBeNull();
    expect((await redeem(s, code)).status).toBe(200);
  });

  it('il codice vale una volta sola e non crea un secondo proprietario', async () => {
    const code = await newCode();
    const s = await seppia();
    expect((await redeem(s, code)).body.ok).toBe(true);
    const other = h.browser();
    await other.login('prova-estraneo');
    const res = await redeem(other, code);
    expect(res.status).toBe(409);
    expect(res.body.error?.reason).toBe('used');
    expect(await role(other)).toBeNull();
    // chi l'ha già scartato e riprova non rompe nulla
    expect((await redeem(s, code)).body).toMatchObject({ ok: true, already: true });
    expect((await h.env.DB.prepare(`SELECT count(*) AS n FROM members WHERE role = 'owner'`).first<{ n: number }>())!.n).toBe(1);
    // e dopo il riscatto non si creano altri codici
    expect((await s.json('/api/admin/gift', { method: 'POST', json: {} })).status).toBe(409);
  });

  it('due riscatti nello stesso istante: ne passa uno solo', async () => {
    const code = await newCode();
    const a = await seppia();
    const b = h.browser();
    await b.login('prova-estraneo');
    const results = await Promise.all([redeem(a, code), redeem(b, code)]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(1);
    const owners = await h.env.DB.prepare(`SELECT count(*) AS n FROM members WHERE role = 'owner'`).first<{ n: number }>();
    expect(owners!.n).toBe(1);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM gift_codes WHERE redeemed_at IS NOT NULL').first<{ n: number }>())!.n).toBe(1);
  });

  it('lo stesso account che invia due volte insieme resta un solo proprietario', async () => {
    const code = await newCode();
    const s = await seppia();
    const results = await Promise.all([redeem(s, code), redeem(s, code)]);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(await role(s)).toBe('owner');
    expect(await role(pietro)).toBe('collaborator');
  });

  it('codice sbagliato: errore chiaro, tentativi contati, nessun ruolo', async () => {
    await newCode();
    const s = await seppia();
    const res = await redeem(s, 'TEST-AAAAA-BBBBB-CCCCC-DDDDD');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'invalid', reason: 'wrong', attemptsLeft: 4 });
    expect((await redeem(s, 'pippo')).body.error).toMatchObject({ reason: 'wrong', attemptsLeft: 3 });
    expect(await role(s)).toBeNull();
    expect(await role(pietro)).toBe('owner');
  });

  it('troppi tentativi: blocco temporaneo, anche con il codice giusto', async () => {
    const code = await newCode();
    const s = await seppia();
    for (let i = 0; i < 5; i++) expect((await redeem(s, 'TEST-AAAAA-BBBBB-CCCCC-DDDDD')).status).toBe(400);
    const blocked = await redeem(s, code);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error?.retryAfterSec).toBeGreaterThanOrEqual(60);
    expect(await role(s)).toBeNull();
    // passato il quarto d'ora si può riprovare
    await h.env.DB.prepare(`UPDATE gift_attempts SET at = '2020-01-01T00:00:00.000Z'`).run();
    expect((await redeem(s, code)).body.ok).toBe(true);
  });

  it('limite globale: ferma chi prova a caso, ma non impedisce a chi ha il codice giusto di scartare il regalo', async () => {
    const code = await newCode();
    const s = await seppia();
    const pid = (await pietro.json<{ user: { id: string } }>('/api/me')).body.user.id;
    const now = new Date().toISOString();
    // altri account hanno riempito il contatore di tutti
    for (let i = 0; i < 40; i++) await h.env.DB.prepare('INSERT INTO gift_attempts (user_id, at, ok) VALUES (?1, ?2, 0)').bind(pid, now).run();
    const failures = async () => (await h.env.DB.prepare('SELECT count(*) AS n FROM gift_attempts WHERE ok = 0').first<{ n: number }>())!.n;
    // un codice sbagliato viene fermato e non allunga il registro
    const wrong = await redeem(s, 'TEST-AAAAA-BBBBB-CCCCC-DDDDD');
    expect(wrong.status).toBe(429);
    expect(wrong.body.error?.retryAfterSec).toBeGreaterThanOrEqual(60);
    expect(await failures()).toBe(40);
    // il codice giusto passa comunque
    const ok = await redeem(s, code);
    expect(ok.status).toBe(200);
    expect(await role(s)).toBe('owner');
  });

  it('tanti codici sbagliati nello stesso istante: il limite personale non si supera', async () => {
    await newCode();
    const s = await seppia();
    const res = await Promise.all(Array.from({ length: 12 }, () => redeem(s, 'TEST-AAAAA-BBBBB-CCCCC-DDDDD')));
    const n = (await h.env.DB.prepare('SELECT count(*) AS n FROM gift_attempts WHERE ok = 0').first<{ n: number }>())!.n;
    expect(n).toBeLessThanOrEqual(5);
    expect(res.filter((r) => r.status === 400).length).toBe(n);
    expect(res.filter((r) => r.status === 429).length).toBe(12 - n);
    expect((await redeem(s, 'TEST-AAAAA-BBBBB-CCCCC-DDDDD')).status).toBe(429);
  });

  it('un invito da proprietario non ancora accettato non crea un secondo proprietario dopo il regalo', async () => {
    const code = await newCode();
    await pietro.json('/api/invites', { method: 'PUT', json: { email: 'amica@example.test', role: 'owner' } });
    const s = await seppia();
    expect((await redeem(s, code)).status).toBe(200);
    const invite = await h.env.DB.prepare(`SELECT role FROM invites WHERE email = 'amica@example.test'`).first<{ role: string }>();
    expect(invite?.role).toBe('collaborator');
    const amica = h.browser();
    await amica.login('prova-amica');
    expect(await role(amica)).toBe('collaborator');
    const owners = await h.env.DB.prepare(`SELECT count(*) AS n FROM members WHERE role = 'owner'`).first<{ n: number }>();
    expect(owners?.n).toBe(1);
    expect(await role(s)).toBe('owner');
  });

  it('codice scaduto', async () => {
    const code = await newCode(pietro, { expiresInDays: 7 });
    await h.env.DB.prepare(`UPDATE gift_codes SET expires_at = '2020-01-01T00:00:00.000Z'`).run();
    const s = await seppia();
    const res = await redeem(s, code);
    expect(res.status).toBe(409);
    expect(res.body.error?.reason).toBe('expired');
    expect((await h.browser().json<{ available: boolean }>('/api/gift/status')).body.available).toBe(false);
    expect((await pietro.json<{ state: string }>('/api/admin/gift')).body.state).toBe('expired');
  });

  it('codice revocato', async () => {
    const code = await newCode();
    expect((await pietro.json<{ revoked: number }>('/api/admin/gift', { method: 'DELETE' })).body.revoked).toBe(1);
    const s = await seppia();
    expect((await redeem(s, code)).body.error?.reason).toBe('revoked');
    expect(await role(pietro)).toBe('owner');
  });

  it('chi ha creato il codice non può consumarlo per sbaglio', async () => {
    const code = await newCode();
    const res = await redeem(pietro, code);
    expect(res.status).toBe(409);
    expect(res.body.error?.reason).toBe('creator');
    expect((await h.browser().json<{ available: boolean }>('/api/gift/status')).body.available).toBe(true);
  });

  it('un collaboratore già presente che riscatta diventa proprietario senza doppioni', async () => {
    const amica = await joinAs(h, pietro, 'prova-amica', 'collaborator');
    const code = await newCode();
    expect((await redeem(amica, code)).body.ok).toBe(true);
    expect(await role(amica)).toBe('owner');
    expect(await role(pietro)).toBe('collaborator');
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM members').first<{ n: number }>())!.n).toBe(2);
  });

  it('un codice di prova non vale in produzione, nemmeno con lo stesso database', async () => {
    const code = await newCode();
    const prod = { ...h.env, ENVIRONMENT: 'production' };
    expect(normalizeGiftCode(prod, code)).toBeNull();
    const row = await h.env.DB.prepare('SELECT code_hmac FROM gift_codes').first<{ code_hmac: string }>();
    expect(await giftHmac(prod, code.replace(/-/g, '').slice(4))).not.toBe(row!.code_hmac);
  });

  it('senza segreto configurato il regalo non è attivo', async () => {
    const x = await createHarness({ GIFT_PEPPER: undefined });
    all.push(x);
    const owner = await bootstrapOwner(x);
    expect((await owner.json('/api/admin/gift', { method: 'POST', json: {} })).status).toBe(503);
    expect((await x.browser().json<{ configured: boolean }>('/api/gift/status')).body.configured).toBe(false);
  });
});
