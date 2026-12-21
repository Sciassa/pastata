/**
 * Account personali, amici, ricordi condivisi: le regole di riservatezza, provate contro il Worker vero.
 *
 *   A = Pietro   gestisce il ricettario (owner)
 *   B = Seppia   riceve il regalo
 *   C = Giorgio  una persona qualsiasi che si è registrata da sola
 *   D = estraneo un altro account, senza alcun rapporto con gli altri
 *
 * Ogni «non può» è provato sul server: il browser non decide niente.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { befriend, bootstrapOwner, createHarness, enter, fakeWebp, joinAs, setUsername, shareMemory, type Browser, type Harness } from './harness';
import { LIMITS } from '../lib/rate';

let h: Harness;
let A: Browser;
let B: Browser;
let C: Browser;
let D: Browser;
const all: Harness[] = [];
beforeEach(async () => {
  h = await createHarness();
  all.push(h);
  A = await bootstrapOwner(h);
  await setUsername(A, 'sciassa');
  B = await enter(h, 'prova-seppia', 'sep');
  C = await enter(h, 'prova-giorgio', 'giorgio');
  D = await enter(h, 'prova-estraneo', 'estraneo');
});
afterAll(async () => {
  for (const x of all) await x.dispose();
});

interface Person {
  username: string;
  displayName: string;
  avatar: string;
}
interface Entry {
  id: string;
  number: number;
  customTitle: string | null;
  notes: string | null;
  mine: boolean;
  owner: Person | null;
  people: Array<Person & { status: string }>;
  photos: Array<{ id: string; mine: boolean; by: string | null }>;
  ratings: Array<{ participant: string; score: number; mine?: boolean }>;
  gift?: boolean;
}
interface Me {
  user: { id: string; email: string } | null;
  role: string | null;
  seppia: boolean;
  profile: { username: string | null; displayName: string; avatar: string; joinedAt: string } | null;
  unread: number;
}
type Err = { error: { code: string; message: string } };

const me = async (b: Browser) => (await b.json<Me>('/api/me')).body;
const create = async (b: Browser, body: Record<string, unknown> = {}) => {
  const res = await b.json<Entry & Err>('/api/diary', { method: 'POST', json: { number: 1, participants: [], datePrecision: 'unknown', ...body } });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
};
const diary = async (b: Browser) => (await b.json<Entry[]>('/api/diary')).body;
const upload = (b: Browser, entry: string, seed = 1) => b.json<{ photo: { id: string; mine: boolean; by: string | null } } & Err>(`/api/diary/${entry}/photos`, { method: 'POST', body: fakeWebp(800, 600, 1500, seed), headers: { 'content-type': 'image/webp' } });
const notes = async (b: Browser) => (await b.json<Array<{ id: string; kind: string; read: boolean; from: Person | null; entryId: string | null }>>('/api/notifications')).body;
const friends = async (b: Browser) => (await b.json<{ friends: Person[]; received: Person[]; sent: Person[]; blocked: Person[] }>('/api/friends')).body;
const ask = (b: Browser, username: string) => b.json<{ relation: string } & Err>('/api/friends/requests', { method: 'POST', json: { username } });

describe('registrazione libera e profilo', () => {
  it('chiunque entra con Google ha subito il suo account, senza invito e senza ruolo nel ricettario', async () => {
    const m = await me(C);
    expect(m.user?.email).toBe('giorgio@example.test');
    expect(m.role).toBeNull();
    expect(m.seppia).toBe(false);
    expect(m.profile).toMatchObject({ username: 'giorgio', displayName: 'Giorgio (prova)', avatar: 'pastata' });
    // Le funzioni personali funzionano subito.
    expect((await C.json('/api/diary')).status).toBe(200);
    expect((await C.json('/api/collections')).status).toBe(200);
    expect((await C.json('/api/friends')).status).toBe(200);
    // Quelle del ricettario no.
    expect((await C.json('/api/members')).status).toBe(403);
    expect((await C.json('/api/admin/gift')).status).toBe(403);
    expect((await C.json('/api/admin/audit')).status).toBe(403);
  });

  it('entrare più volte, anche insieme, non crea account doppi', async () => {
    const again = [h.browser(), h.browser(), h.browser()];
    await Promise.all(again.map((b) => b.login('prova-giorgio')));
    const n = await h.env.DB.prepare(`SELECT count(*) AS n FROM users WHERE email = 'giorgio@example.test'`).first<{ n: number }>();
    expect(n?.n).toBe(1);
    // Il profilo scelto resta: un nuovo accesso non lo riporta al nome di Google.
    await C.json('/api/me/profile', { method: 'PATCH', json: { displayName: 'Giò' } });
    const b = h.browser();
    await b.login('prova-giorgio');
    expect((await me(b)).profile).toMatchObject({ username: 'giorgio', displayName: 'Giò' });
  });

  it('se Google cambia l’email dell’account, la persona resta la stessa (conta il sub)', async () => {
    const b = h.browser();
    await b.login({ sub: 'prova-giorgio', email: 'giorgio.nuova@example.test', name: 'Giorgio (prova)' });
    const m = await me(b);
    expect(m.user?.email).toBe('giorgio.nuova@example.test');
    expect(m.profile?.username).toBe('giorgio');
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM users').first<{ n: number }>())?.n).toBe(4);
  });

  it('profilo: nome, avatar tra quelli pronti, username con regole sul server', async () => {
    const patch = (b: Browser, json: Record<string, unknown>) => b.json<Me['profile'] & Err & { error: { field?: string; reason?: string } }>('/api/me/profile', { method: 'PATCH', json });
    expect((await patch(C, { displayName: 'Giorgio', avatar: 'peperone' })).body).toMatchObject({ displayName: 'Giorgio', avatar: 'peperone', username: 'giorgio' });
    expect((await patch(C, { avatar: 'https://esempio.test/foto.jpg' })).status).toBe(400);
    expect((await patch(C, { displayName: '' })).status).toBe(400);
    expect((await patch(C, { displayName: 'x'.repeat(41) })).status).toBe(400);
    for (const bad of ['ab', 'a'.repeat(21), 'con spazi', 'gio..rgio', '.giorgio', 'giorgio_', 'giò', 'admin', 'pastata', 'owner'])
      expect((await patch(C, { username: bad })).status, bad).toBe(400);
    // Maiuscole e chiocciola si normalizzano: «@Gio.Rossi» è «gio.rossi».
    expect((await patch(C, { username: '@Gio.Rossi' })).body).toMatchObject({ username: 'gio.rossi' });
  });

  it('username unico senza distinzione tra maiuscole e minuscole, anche in simultanea', async () => {
    const patch = (b: Browser, username: string) => b.json<Err>('/api/me/profile', { method: 'PATCH', json: { username } });
    const taken = await patch(D, 'GIORGIO');
    expect(taken.status).toBe(409);
    expect(taken.body.error.message).toMatch(/già preso/);
    const two = await Promise.all([patch(C, 'cuoco'), patch(D, 'Cuoco')]);
    expect(two.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await h.env.DB.prepare(`SELECT count(*) AS n FROM users WHERE username = 'cuoco'`).first<{ n: number }>())?.n).toBe(1);
  });

  it('«seppia» è riservato a chi riceve il regalo', async () => {
    expect((await C.json('/api/me/profile', { method: 'PATCH', json: { username: 'seppia' } })).status).toBe(400);
    expect((await A.json('/api/me/profile', { method: 'PATCH', json: { username: 'seppia' } })).status).toBe(400);
    const code = (await A.json<{ code: string }>('/api/admin/gift', { method: 'POST', json: {} })).body.code;
    expect((await B.json('/api/gift/redeem', { method: 'POST', json: { code } })).status).toBe(200);
    expect((await B.json('/api/me/profile', { method: 'PATCH', json: { username: 'seppia' } })).status).toBe(200);
  });

  it('senza username si usa il proprio diario, ma non si chiedono amicizie né si invita', async () => {
    const nuovo = h.browser();
    await nuovo.login('prova-amica');
    expect((await me(nuovo)).profile?.username).toBeNull();
    const e = await create(nuovo);
    expect(e.mine).toBe(true);
    const r = await ask(nuovo, 'giorgio');
    expect(r.status).toBe(403);
    expect((r.body.error as { reason?: string }).reason).toBe('onboarding');
    expect((await nuovo.json(`/api/diary/${e.id}/people`, { method: 'PUT', json: { usernames: ['giorgio'] } })).status).toBe(403);
    // Chi non ha ancora uno username non si trova.
    expect((await C.json('/api/people/amica')).status).toBe(404);
  });

  it('l’email non esce mai verso gli altri: né dalla ricerca, né dagli amici, né dai ricordi', async () => {
    await befriend(A, 'sciassa', C, 'giorgio');
    const e = await create(A, { customTitle: 'Insieme' });
    await shareMemory(A, e.id, ['giorgio'], [C]);
    const seen = JSON.stringify([
      (await C.json('/api/people/sciassa')).body,
      await friends(C),
      await diary(C),
      await notes(C),
      (await C.json('/api/diary/invites')).body,
    ]);
    const idA = (await me(A)).user!.id;
    expect(seen).not.toContain('example.test');
    expect(seen).not.toContain(idA);
    expect(seen).toContain('sciassa');
  });
});

describe('diario personale: privato per costruzione', () => {
  it('un ricordo nuovo è privato: non lo vede nessun altro, in nessun modo', async () => {
    const e = await create(A, { customTitle: 'Solo mia', notes: 'segreto di Pietro' });
    const photo = (await upload(A, e.id)).body.photo;
    await A.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings: [{ participant: 'Pietro', score: 9 }] } });
    for (const [name, other] of [['Seppia', B], ['Giorgio', C], ['estraneo', D]] as const) {
      expect(await diary(other), name).toEqual([]);
      expect((await other.fetch(`/api/photos/${photo.id}`)).status, name).toBe(404);
      expect((await other.json(`/api/diary/${e.id}`, { method: 'PUT', json: { number: 1, participants: [], datePrecision: 'unknown', customTitle: 'presa' } })).status, name).toBe(404);
      expect((await other.json(`/api/diary/${e.id}`, { method: 'DELETE' })).status, name).toBe(404);
      expect((await other.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings: [] } })).status, name).toBe(404);
      expect((await upload(other, e.id, 7)).status, name).toBe(404);
      expect((await other.json(`/api/photos/${photo.id}`, { method: 'DELETE' })).status, name).toBe(404);
      expect((await other.json(`/api/diary/${e.id}/people`, { method: 'PUT', json: { usernames: [] } })).status, name).toBe(404);
      expect((await other.json(`/api/diary/${e.id}/invite`, { method: 'POST' })).status, name).toBe(404);
      expect((await other.json(`/api/diary/${e.id}/people/me`, { method: 'DELETE' })).status, name).toBe(404);
    }
    const mine = (await diary(A))[0]!;
    expect(mine).toMatchObject({ customTitle: 'Solo mia', notes: 'segreto di Pietro', mine: true });
    expect(mine.photos).toHaveLength(1);
    expect(mine.ratings).toHaveLength(1);
  });

  it('chi gestisce il ricettario e chi collabora NON leggono i diari degli altri', async () => {
    const collab = await joinAs(h, A, 'prova-amica', 'collaborator');
    const e = await create(C, { customTitle: 'Di Giorgio', notes: 'solo per me' });
    const photo = (await upload(C, e.id)).body.photo;
    for (const [name, staff] of [['proprietario', A], ['collaboratore', collab]] as const) {
      expect(await diary(staff), name).toEqual([]);
      expect((await staff.fetch(`/api/photos/${photo.id}`)).status, name).toBe(404);
      expect((await staff.json(`/api/diary/${e.id}`, { method: 'DELETE' })).status, name).toBe(404);
      // Nemmeno i conteggi del pannello, il registro o l'esportazione parlano dei contenuti altrui.
      const leak = JSON.stringify([(await staff.json('/api/storage')).body, (await staff.json('/api/admin/audit')).body, (await staff.json('/api/me/export')).body, (await staff.json('/api/members')).body]);
      expect(leak, name).not.toContain('Di Giorgio');
      expect(leak, name).not.toContain('solo per me');
      expect(leak, name).not.toContain(e.id);
      expect(leak, name).not.toContain(photo.id);
      expect(leak, name).not.toContain('giorgio@example.test');
    }
    expect(await diary(C)).toHaveLength(1);
  });

  it('non esiste alcuna rotta che elenchi gli account o i dati di tutti', async () => {
    for (const path of ['/api/users', '/api/people', '/api/admin/users', '/api/admin/diary', '/api/admin/photos', '/api/admin/export', '/api/admin/backup', '/api/diary/all'])
      expect((await A.json<{ error?: { code: string } }>(path)).body.error?.code, path).toMatch(/^(not_found|invalid)$/);
    // L'elenco di chi ha un ruolo nel ricettario non contiene chi si è solo registrato.
    const members = (await A.json<Array<{ email: string }>>('/api/members')).body;
    expect(members.map((m) => m.email)).toEqual(['pietro@example.test']);
  });

  it('ognuno numera le sue pastate: la #1 di Pietro e la #1 di Giorgio convivono', async () => {
    expect((await A.json('/api/diary/next-number')).body).toEqual({ number: 1 });
    await create(A, { number: 1, customTitle: 'Prima di Pietro' });
    expect((await C.json('/api/diary/next-number')).body).toEqual({ number: 1 });
    await create(C, { number: 1, customTitle: 'Prima di Giorgio' });
    await create(C, { number: 2 });
    expect((await C.json('/api/diary/next-number')).body).toEqual({ number: 3 });
    expect((await A.json('/api/diary/next-number')).body).toEqual({ number: 2 });
    expect((await C.json('/api/diary', { method: 'POST', json: { number: 2, participants: [], datePrecision: 'unknown' } })).status).toBe(409);
    const two = await Promise.all([1, 2].map(() => A.json('/api/diary', { method: 'POST', json: { number: 5, participants: [], datePrecision: 'unknown' } })));
    expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await diary(A)).map((e) => e.number).sort()).toEqual([1, 5]);
    expect((await diary(C)).map((e) => e.number).sort()).toEqual([1, 2]);
  });

  it('tante persone scrivono insieme: ognuna ottiene i suoi ricordi, nessuno perde il proprio', async () => {
    const res = await Promise.all([A, B, C, D].flatMap((b) => [1, 2, 3].map((n) => b.json('/api/diary', { method: 'POST', json: { number: n, participants: [], datePrecision: 'unknown' } }))));
    expect(res.map((r) => r.status)).toEqual(Array.from({ length: 12 }, () => 201));
    for (const b of [A, B, C, D]) expect((await diary(b)).map((e) => e.number).sort()).toEqual([1, 2, 3]);
  });

  it('il proprietario di un ricordo viene dalla sessione: ciò che dice il browser non conta', async () => {
    const idA = (await me(A)).user!.id;
    const e = (await C.json<Entry>('/api/diary', { method: 'POST', json: { number: 1, participants: [], datePrecision: 'unknown', ownerId: idA, owner_id: idA, createdBy: idA, mine: false, gift: true, giftShare: 1 } })).body;
    expect(e.mine).toBe(true);
    expect(e.owner?.username).toBe('giorgio');
    expect(e.gift).toBe(false);
    expect(await diary(A)).toEqual([]);
  });

  it('raccolte, lista della spesa e «in casa» sono per account', async () => {
    await A.json('/api/collections', { method: 'PUT', json: { recipeId: 'carbonara', kind: 'favorite', on: true } });
    await C.json('/api/collections', { method: 'PUT', json: { recipeId: 'amatriciana', kind: 'favorite', on: true } });
    expect((await A.json<Array<{ recipeId: string }>>('/api/collections')).body.map((c) => c.recipeId)).toEqual(['carbonara']);
    expect((await C.json<Array<{ recipeId: string }>>('/api/collections')).body.map((c) => c.recipeId)).toEqual(['amatriciana']);
    expect((await A.json('/api/me/state/shopping', { method: 'PUT', json: { value: { items: ['speck'] } } })).status).toBe(200);
    expect((await C.json('/api/me/state/shopping', { method: 'PUT', json: { value: { items: ['robiola'] } } })).status).toBe(200);
    expect((await A.json<{ value: unknown }>('/api/me/state/shopping')).body.value).toEqual({ items: ['speck'] });
    expect((await C.json<{ value: unknown }>('/api/me/state/shopping')).body.value).toEqual({ items: ['robiola'] });
    expect((await D.json<{ value: unknown }>('/api/me/state/shopping')).body.value).toBeNull();
    expect((await A.json('/api/me/state/altro', { method: 'PUT', json: { value: 1 } })).status).toBe(400);
    expect((await A.json('/api/me/state/pantry', { method: 'PUT', json: { value: 'x'.repeat(40_000) } })).status).toBe(413);
    expect((await h.browser().json('/api/me/state/shopping')).status).toBe(401);
  });

  it('uscita e cambio di account sullo stesso dispositivo: il secondo non riceve niente del primo', async () => {
    const device = h.browser();
    await device.login('prova-pietro');
    const e = await create(device, { customTitle: 'Di Pietro' });
    const photo = (await upload(device, e.id)).body.photo;
    const first = await device.fetch(`/api/photos/${photo.id}`);
    const etag = first.headers.get('etag')!;
    expect(first.headers.get('cache-control')).toBe('private, no-cache');
    expect(first.headers.get('vary')).toBe('Cookie');
    await device.json('/api/auth/logout', { method: 'POST' });
    expect((await device.json('/api/diary')).status).toBe(401);
    // La copia rimasta nel browser deve essere riconvalidata: senza sessione la conferma è negata, non «304».
    expect((await device.fetch(`/api/photos/${photo.id}`, { headers: { 'if-none-match': etag } })).status).toBe(401);
    await device.login('prova-giorgio');
    expect((await me(device)).profile?.username).toBe('giorgio');
    expect(await diary(device)).toEqual([]);
    expect((await device.fetch(`/api/photos/${photo.id}`, { headers: { 'if-none-match': etag } })).status).toBe(404);
    expect((await device.json<{ diary: unknown[]; account: { email: string } }>('/api/me/export')).body).toMatchObject({ diary: [], account: { email: 'giorgio@example.test' } });
  });
});

describe('amicizie', () => {
  it('ricerca per username esatto: scheda minima, niente elenco, niente ricerca parziale', async () => {
    const found = await C.json<Person & { relation: string }>('/api/people/Sciassa');
    expect(found.status).toBe(200);
    expect(found.body).toEqual({ username: 'sciassa', displayName: 'Pietro (prova)', avatar: 'pastata', relation: 'none' });
    expect((await C.json<{ relation: string }>('/api/people/giorgio')).body.relation).toBe('self');
    for (const q of ['sci', 'sciass', 'nessuno', '%', '*', 'sciassa%', '_ciassa', "' OR 1=1 --", 'pietro@example.test'])
      expect((await C.json(`/api/people/${encodeURIComponent(q)}`)).status, q).toBe(404);
    expect((await h.browser().json('/api/people/sciassa')).status).toBe(401);
  });

  it('richiesta, ricevute e inviate, accettazione', async () => {
    expect((await ask(C, 'sciassa')).body).toEqual({ relation: 'sent' });
    expect((await friends(C)).sent.map((p) => p.username)).toEqual(['sciassa']);
    expect((await friends(A)).received.map((p) => p.username)).toEqual(['giorgio']);
    expect((await me(A)).unread).toBe(1);
    expect((await notes(A))[0]).toMatchObject({ kind: 'friend_request', read: false, from: { username: 'giorgio' }, entryId: null });
    // Solo chi ha ricevuto la richiesta può accettarla.
    expect((await C.json('/api/friends/requests/sciassa', { method: 'POST' })).status).toBe(404);
    expect((await D.json('/api/friends/requests/giorgio', { method: 'POST' })).status).toBe(404);
    expect((await A.json('/api/friends/requests/giorgio', { method: 'POST' })).status).toBe(200);
    expect((await friends(A)).friends.map((p) => p.username)).toEqual(['giorgio']);
    expect((await friends(C)).friends.map((p) => p.username)).toEqual(['sciassa']);
    expect((await C.json<{ relation: string }>('/api/people/sciassa')).body.relation).toBe('friends');
    // La richiesta risolta non resta tra gli avvisi di Pietro; Giorgio sa che è stata accettata.
    expect((await notes(A)).filter((n) => n.kind === 'friend_request')).toEqual([]);
    expect((await notes(C))[0]).toMatchObject({ kind: 'friend_accepted', from: { username: 'sciassa' } });
    // Accettare due volte non fa danni.
    expect((await A.json('/api/friends/requests/giorgio', { method: 'POST' })).status).toBe(404);
  });

  it('rifiuto e annullamento: la richiesta sparisce per entrambi, senza lasciare avvisi', async () => {
    await ask(C, 'sciassa');
    expect((await A.json('/api/friends/requests/giorgio', { method: 'DELETE' })).status).toBe(200);
    expect(await friends(A)).toEqual({ friends: [], received: [], sent: [], blocked: [] });
    expect(await friends(C)).toEqual({ friends: [], received: [], sent: [], blocked: [] });
    expect(await notes(A)).toEqual([]);
    await ask(C, 'estraneo');
    expect((await C.json('/api/friends/requests/estraneo', { method: 'DELETE' })).status).toBe(200);
    expect((await friends(D)).received).toEqual([]);
    expect(await notes(D)).toEqual([]);
    expect((await me(D)).unread).toBe(0);
    // Dopo un rifiuto si può chiedere di nuovo.
    expect((await ask(C, 'sciassa')).body.relation).toBe('sent');
  });

  it('niente doppioni, niente amicizia con se stessi; due richieste incrociate diventano amicizia', async () => {
    expect((await ask(C, 'giorgio')).status).toBe(400);
    await ask(C, 'sciassa');
    await ask(C, 'sciassa');
    await ask(C, '@SCIASSA');
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM friendships').first<{ n: number }>())?.n).toBe(1);
    expect((await notes(A)).filter((n) => n.kind === 'friend_request')).toHaveLength(1);
    // Pietro, invece di accettare, la chiede a sua volta: sono amici.
    expect((await ask(A, 'giorgio')).body.relation).toBe('friends');
    expect((await friends(C)).friends.map((p) => p.username)).toEqual(['sciassa']);
    expect((await ask(A, 'giorgio')).body.relation).toBe('friends');
    // In simultanea: una sola riga, comunque vada.
    const both = await Promise.all([ask(B, 'estraneo'), ask(D, 'sep')]);
    expect(both.every((r) => r.status === 200)).toBe(true);
    const row = await h.env.DB.prepare(
      `SELECT count(*) AS n, min(status) AS status FROM friendships f JOIN users a ON a.id = f.user_a JOIN users b ON b.id = f.user_b WHERE 'sep' IN (a.username, b.username) AND 'estraneo' IN (a.username, b.username)`,
    ).first<{ n: number; status: string }>();
    expect(row?.n).toBe(1);
    expect((await friends(B)).friends.length + (await friends(B)).sent.length + (await friends(B)).received.length).toBe(1);
  });

  it('essere amici non apre niente: né diario, né foto, né raccolte, né amici dell’altro', async () => {
    await befriend(A, 'sciassa', C, 'giorgio');
    await befriend(A, 'sciassa', B, 'sep');
    const e = await create(A, { customTitle: 'Privata', notes: 'non per gli amici' });
    const photo = (await upload(A, e.id)).body.photo;
    await A.json('/api/collections', { method: 'PUT', json: { recipeId: 'carbonara', kind: 'favorite', on: true } });
    expect(await diary(C)).toEqual([]);
    expect((await C.fetch(`/api/photos/${photo.id}`)).status).toBe(404);
    expect((await C.json('/api/collections')).body).toEqual([]);
    // La scheda di un amico resta minima, e i suoi amici non si vedono.
    expect((await C.json('/api/people/sciassa')).body).toEqual({ username: 'sciassa', displayName: 'Pietro (prova)', avatar: 'pastata', relation: 'friends' });
    expect(JSON.stringify(await friends(C))).not.toContain('sep');
  });

  it('togliere un amico: non lo è più per nessuno dei due, e si può richiedere', async () => {
    await befriend(A, 'sciassa', C, 'giorgio');
    expect((await C.json('/api/friends/sciassa', { method: 'DELETE' })).status).toBe(200);
    expect((await friends(A)).friends).toEqual([]);
    expect((await friends(C)).friends).toEqual([]);
    expect((await C.json('/api/friends/sciassa', { method: 'DELETE' })).status).toBe(200);
    expect((await ask(A, 'giorgio')).body.relation).toBe('sent');
  });

  it('blocco: sparisce tutto tra i due, l’altro non mi trova più e non può chiedere né invitare', async () => {
    await befriend(A, 'sciassa', C, 'giorgio');
    const e = await create(A, { customTitle: 'Con Giorgio' });
    await shareMemory(A, e.id, ['giorgio'], [C]);
    const photoC = (await upload(C, e.id, 5)).body.photo;
    const keyC = (await h.env.DB.prepare('SELECT storage_key FROM diary_photos WHERE id = ?1').bind(photoC.id).first<{ storage_key: string }>())!.storage_key;
    const mineC = await create(C, { customTitle: 'Di Giorgio con Pietro' });
    await shareMemory(C, mineC.id, ['sciassa'], [A]);
    expect(await diary(C)).toHaveLength(2);

    expect((await A.json('/api/blocks/giorgio', { method: 'PUT' })).status).toBe(200);
    // Per Giorgio: Pietro non esiste più, il ricordo di Pietro è sparito, le sue foto in quel ricordo anche.
    expect((await C.json('/api/people/sciassa')).status).toBe(404);
    expect((await ask(C, 'sciassa')).status).toBe(404);
    expect((await diary(C)).map((x) => x.customTitle)).toEqual(['Di Giorgio con Pietro']);
    expect((await diary(C))[0]!.people).toEqual([]);
    expect((await C.fetch(`/api/photos/${photoC.id}`)).status).toBe(404);
    expect(await h.env.PHOTOS.get(keyC)).toBeNull();
    expect((await friends(C)).friends).toEqual([]);
    expect(await notes(C)).toEqual([]);
    // Per Pietro: niente più Giorgio tra gli amici né nei ricordi, e compare tra i bloccati.
    expect((await diary(A)).map((x) => x.customTitle)).toEqual(['Con Giorgio']);
    expect((await diary(A))[0]!.people).toEqual([]);
    expect((await diary(A))[0]!.photos).toEqual([]);
    expect((await friends(A)).blocked.map((p) => p.username)).toEqual(['giorgio']);
    expect((await ask(A, 'giorgio')).status).toBe(409);
    expect((await C.json(`/api/diary/${mineC.id}/people`, { method: 'PUT', json: { usernames: ['sciassa'] } })).status).toBe(400);
    // Sbloccare non ripristina niente: si riparte da zero, con una nuova richiesta.
    expect((await A.json('/api/blocks/giorgio', { method: 'DELETE' })).status).toBe(200);
    expect((await friends(A)).friends).toEqual([]);
    expect((await C.json<{ relation: string }>('/api/people/sciassa')).body.relation).toBe('none');
    // Chi è bloccato non può sbloccarsi da solo.
    await A.json('/api/blocks/giorgio', { method: 'PUT' });
    await C.json('/api/blocks/sciassa', { method: 'DELETE' });
    expect((await C.json('/api/people/sciassa')).status).toBe(404);
  });

  it('account cancellato: sparisce da amici, richieste e ricerca', async () => {
    await befriend(A, 'sciassa', C, 'giorgio');
    await ask(D, 'sciassa');
    await C.json('/api/me', { method: 'DELETE' });
    await D.json('/api/me', { method: 'DELETE' });
    expect(await friends(A)).toEqual({ friends: [], received: [], sent: [], blocked: [] });
    expect(await notes(A)).toEqual([]);
    expect((await A.json('/api/people/giorgio')).status).toBe(404);
    expect((await ask(A, 'giorgio')).status).toBe(404);
  });

  it('limiti: ricerche e richieste al giorno, richieste in attesa', async () => {
    await h.env.DB.prepare(`INSERT INTO rate_counters (scope, kind, day, n) VALUES (?1, 'search', ?2, ?3)`).bind((await me(C)).user!.id, new Date().toISOString().slice(0, 10), LIMITS.search).run();
    const res = await C.fetch('/api/people/sciassa');
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBeTruthy();
    await h.env.DB.prepare(`INSERT INTO rate_counters (scope, kind, day, n) VALUES (?1, 'friend_request', ?2, ?3)`).bind((await me(D)).user!.id, new Date().toISOString().slice(0, 10), LIMITS.friend_request).run();
    expect((await ask(D, 'sciassa')).status).toBe(429);
    expect((await friends(A)).received).toEqual([]);
    // Gli altri account non ne risentono.
    expect((await ask(B, 'sciassa')).status).toBe(200);
  });
});

describe('ricordi condivisi', () => {
  let e: Entry;
  beforeEach(async () => {
    await befriend(A, 'sciassa', B, 'sep');
    await befriend(A, 'sciassa', C, 'giorgio');
    e = await create(A, { customTitle: 'Pastata dai nonni', notes: 'ricordo riservato', cookedOn: '2026-11-03', datePrecision: 'day' });
  });

  it('si invitano solo i propri amici, e solo chi ha scritto il ricordo invita', async () => {
    const invite = (b: Browser, usernames: string[]) => b.json<Entry & Err>(`/api/diary/${e.id}/people`, { method: 'PUT', json: { usernames } });
    expect((await invite(A, ['estraneo'])).status).toBe(400);
    expect((await invite(A, ['sciassa'])).status).toBe(400);
    expect((await invite(A, ['nessuno'])).status).toBe(400);
    const ok = await invite(A, ['sep']);
    expect(ok.status).toBe(200);
    expect(ok.body.people).toEqual([{ username: 'sep', displayName: 'Seppia (prova)', avatar: 'pastata', status: 'invited' }]);
    await B.json(`/api/diary/${e.id}/invite`, { method: 'POST' });
    // Un partecipante non invita altri e non toglie nessuno.
    expect((await invite(B, ['sep', 'giorgio'])).status).toBe(403);
    expect((await invite(B, [])).status).toBe(403);
    expect((await diary(A))[0]!.people.map((p) => p.username)).toEqual(['sep']);
  });

  it('prima di accettare l’invitato vede solo il minimo: niente note, niente foto, niente altri partecipanti', async () => {
    const photo = (await upload(A, e.id)).body.photo;
    await shareMemory(A, e.id, ['sep', 'giorgio'], [C]);
    const inv = (await B.json<Array<Record<string, unknown>>>('/api/diary/invites')).body;
    expect(inv).toHaveLength(1);
    expect(inv[0]).toMatchObject({ entryId: e.id, from: { username: 'sciassa' }, number: 1, customTitle: 'Pastata dai nonni', cookedOn: '2026-11-03' });
    expect(Object.keys(inv[0]!).sort()).toEqual(['cookedOn', 'customTitle', 'datePrecision', 'entryId', 'from', 'invitedAt', 'number', 'recipeId']);
    expect(JSON.stringify(inv)).not.toContain('ricordo riservato');
    expect(JSON.stringify(inv)).not.toContain('giorgio');
    expect(await diary(B)).toEqual([]);
    expect((await B.fetch(`/api/photos/${photo.id}`)).status).toBe(404);
    expect((await upload(B, e.id, 3)).status).toBe(404);
    expect((await me(B)).unread).toBe(1);
    expect((await notes(B))[0]).toMatchObject({ kind: 'memory_invite', from: { username: 'sciassa' }, entryId: e.id });
  });

  it('accettato: il ricordo compare nel diario del partecipante, uno solo per tutti, e non per gli altri', async () => {
    const photo = (await upload(A, e.id)).body.photo;
    await shareMemory(A, e.id, ['sep'], [B]);
    const seen = (await diary(B))[0]!;
    expect(seen).toMatchObject({ id: e.id, customTitle: 'Pastata dai nonni', notes: 'ricordo riservato', mine: false, owner: { username: 'sciassa' } });
    expect(seen.gift).toBeUndefined();
    expect(seen.photos.map((p) => p.id)).toEqual([photo.id]);
    expect((await B.fetch(`/api/photos/${photo.id}`)).status).toBe(200);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_entries').first<{ n: number }>())?.n).toBe(1);
    expect((await notes(A))[0]).toMatchObject({ kind: 'memory_accepted', from: { username: 'sep' }, entryId: e.id });
    expect((await B.json('/api/diary/invites')).body).toEqual([]);
    // Giorgio è amico di Pietro ma non di questo ricordo; l'estraneo non c'entra nulla.
    for (const other of [C, D]) {
      expect(await diary(other)).toEqual([]);
      expect((await other.fetch(`/api/photos/${photo.id}`)).status).toBe(404);
    }
    // Il partecipante non modifica e non elimina il ricordo.
    expect((await B.json(`/api/diary/${e.id}`, { method: 'PUT', json: { number: 1, participants: [], datePrecision: 'unknown', customTitle: 'Cambiato' } })).status).toBe(403);
    expect((await B.json(`/api/diary/${e.id}`, { method: 'DELETE' })).status).toBe(403);
    expect((await diary(A))[0]!.customTitle).toBe('Pastata dai nonni');
  });

  it('rifiutato: resta privato; chi ha scritto il ricordo vede il rifiuto e può invitare di nuovo', async () => {
    await shareMemory(A, e.id, ['sep']);
    expect((await B.json(`/api/diary/${e.id}/invite`, { method: 'DELETE' })).status).toBe(200);
    expect(await diary(B)).toEqual([]);
    expect((await B.json('/api/diary/invites')).body).toEqual([]);
    expect((await me(B)).unread).toBe(0);
    expect((await diary(A))[0]!.people).toMatchObject([{ username: 'sep', status: 'declined' }]);
    expect((await B.json(`/api/diary/${e.id}/invite`, { method: 'POST' })).status).toBe(404);
    await shareMemory(A, e.id, []);
    await shareMemory(A, e.id, ['sep'], [B]);
    expect(await diary(B)).toHaveLength(1);
  });

  it('il partecipante aggiunge foto e il suo voto; toglie solo ciò che è suo', async () => {
    const photoA = (await upload(A, e.id, 1)).body.photo;
    await shareMemory(A, e.id, ['sep', 'giorgio'], [B, C]);
    const up = await upload(B, e.id, 2);
    expect(up.status).toBe(201);
    expect(up.body.photo).toMatchObject({ mine: true, by: 'sep' });
    const seenByC = (await diary(C))[0]!;
    expect(seenByC.photos.map((p) => [p.by, p.mine])).toEqual([['sciassa', false], ['sep', false]]);
    expect(seenByC.people.map((p) => p.username).sort()).toEqual(['giorgio', 'sep']);
    // Pietro e Giorgio ricevono un solo avviso anche se Seppia carica più foto.
    await upload(B, e.id, 3);
    expect((await notes(A)).filter((n) => n.kind === 'memory_photo')).toHaveLength(1);
    expect((await notes(C)).filter((n) => n.kind === 'memory_photo')).toHaveLength(1);
    expect((await notes(B)).filter((n) => n.kind === 'memory_photo')).toEqual([]);
    // Foto: Seppia non elimina quelle di Pietro, Giorgio non elimina quelle di Seppia; Pietro (suo il ricordo) sì.
    expect((await B.json(`/api/photos/${photoA.id}`, { method: 'DELETE' })).status).toBe(403);
    expect((await C.json(`/api/photos/${up.body.photo.id}`, { method: 'DELETE' })).status).toBe(403);
    expect((await B.json(`/api/photos/${up.body.photo.id}`, { method: 'DELETE' })).status).toBe(200);
    // Voti: ognuno il suo.
    const rate = (b: Browser, ratings: Array<{ participant: string; score: number }>) => b.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings } });
    expect((await rate(B, [{ participant: 'Seppia', score: 8 }])).status).toBe(200);
    expect((await rate(C, [{ participant: 'Seppia', score: 8 }, { participant: 'Giorgio', score: 6 }])).status).toBe(200);
    expect((await rate(C, [{ participant: 'Seppia', score: 1 }, { participant: 'Giorgio', score: 6 }])).status).toBe(403);
    expect((await rate(C, [{ participant: 'Giorgio', score: 6 }])).status).toBe(403);
    expect((await diary(B))[0]!.ratings).toEqual([{ participant: 'Giorgio', score: 6, mine: false }, { participant: 'Seppia', score: 8, mine: true }]);
    expect((await rate(A, [{ participant: 'Giorgio', score: 6 }])).status).toBe(200);
  });

  it('uscire da un ricordo: sparisce dal mio diario con ciò che avevo aggiunto, e i vecchi indirizzi non funzionano più', async () => {
    await shareMemory(A, e.id, ['sep'], [B]);
    const photoA = (await upload(A, e.id, 1)).body.photo;
    const photoB = (await upload(B, e.id, 2)).body.photo;
    await B.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings: [{ participant: 'Seppia', score: 8 }] } });
    const key = (await h.env.DB.prepare('SELECT storage_key FROM diary_photos WHERE id = ?1').bind(photoB.id).first<{ storage_key: string }>())!.storage_key;
    const etag = (await B.fetch(`/api/photos/${photoA.id}`)).headers.get('etag')!;
    expect((await B.json(`/api/diary/${e.id}/people/me`, { method: 'DELETE' })).status).toBe(200);
    expect(await diary(B)).toEqual([]);
    for (const id of [photoA.id, photoB.id]) expect((await B.fetch(`/api/photos/${id}`)).status).toBe(404);
    // Nemmeno la copia già scaricata viene confermata.
    expect((await B.fetch(`/api/photos/${photoA.id}`, { headers: { 'if-none-match': etag } })).status).toBe(404);
    expect((await upload(B, e.id, 9)).status).toBe(404);
    const after = (await diary(A))[0]!;
    expect(after.people).toEqual([]);
    expect(after.photos.map((p) => p.id)).toEqual([photoA.id]);
    expect(after.ratings).toEqual([]);
    expect(await h.env.PHOTOS.get(key)).toBeNull();
    // Chi ha scritto il ricordo non può «uscirne»: lo elimina.
    expect((await A.json(`/api/diary/${e.id}/people/me`, { method: 'DELETE' })).status).toBe(404);
    expect(await diary(A)).toHaveLength(1);
  });

  it('revoca: chi viene tolto perde subito ricordo, foto e avvisi, anche con i vecchi link', async () => {
    const photoA = (await upload(A, e.id, 1)).body.photo;
    await shareMemory(A, e.id, ['sep', 'giorgio'], [B, C]);
    const photoB = (await upload(B, e.id, 2)).body.photo;
    expect((await B.fetch(`/api/photos/${photoA.id}`)).status).toBe(200);
    await shareMemory(A, e.id, ['giorgio']);
    expect(await diary(B)).toEqual([]);
    expect((await B.fetch(`/api/photos/${photoA.id}`)).status).toBe(404);
    expect((await B.fetch(`/api/photos/${photoB.id}`)).status).toBe(404);
    expect((await B.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings: [] } })).status).toBe(404);
    expect((await notes(B)).filter((n) => n.entryId === e.id)).toEqual([]);
    expect((await notes(B)).every((n) => n.entryId === null)).toBe(true);
    // Giorgio resta, e non vede più la foto che aveva aggiunto Seppia.
    expect((await diary(C))[0]!.photos.map((p) => p.id)).toEqual([photoA.id]);
    expect((await diary(C))[0]!.people.map((p) => p.username)).toEqual(['giorgio']);
  });

  it('revoca durante un caricamento: la foto di chi è stato tolto non entra', async () => {
    await shareMemory(A, e.id, ['sep'], [B]);
    const real = h.env.PHOTOS;
    h.env.PHOTOS = new Proxy(real, {
      get(target, prop) {
        if (prop === 'put')
          return async (...args: Parameters<KVNamespace['put']>) => {
            // Mentre i byte salgono, Pietro toglie Seppia dal ricordo.
            await shareMemory(A, e.id, []);
            return target.put(...args);
          };
        const v = Reflect.get(target, prop) as unknown;
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
    try {
      expect((await upload(B, e.id, 4)).status).toBe(404);
    } finally {
      h.env.PHOTOS = real;
    }
    expect((await diary(A))[0]!.photos).toEqual([]);
    expect((await real.list()).keys).toEqual([]);
  });

  it('fine dell’amicizia: gli inviti in sospeso cadono, i ricordi già accettati restano finché non si esce o si viene tolti', async () => {
    const second = await create(A, { number: 2, customTitle: 'Seconda' });
    await shareMemory(A, e.id, ['sep'], [B]);
    await shareMemory(A, second.id, ['sep']);
    await A.json('/api/friends/sep', { method: 'DELETE' });
    expect((await B.json('/api/diary/invites')).body).toEqual([]);
    expect((await diary(B)).map((x) => x.id)).toEqual([e.id]);
    // Non sono più amici: un nuovo invito non parte, ma togliere Seppia sì.
    expect((await A.json(`/api/diary/${second.id}/people`, { method: 'PUT', json: { usernames: ['sep'] } })).status).toBe(400);
    await shareMemory(A, e.id, []);
    expect(await diary(B)).toEqual([]);
  });

  it('eliminare il ricordo lo toglie a tutti, con foto e avvisi', async () => {
    await shareMemory(A, e.id, ['sep'], [B]);
    const photoB = (await upload(B, e.id, 2)).body.photo;
    expect((await A.json(`/api/diary/${e.id}`, { method: 'DELETE' })).status).toBe(200);
    expect(await diary(B)).toEqual([]);
    expect((await B.fetch(`/api/photos/${photoB.id}`)).status).toBe(404);
    for (const b of [A, B]) expect((await notes(b)).filter((n) => n.kind.startsWith('memory') || n.entryId !== null)).toEqual([]);
    expect((await h.env.PHOTOS.list()).keys).toEqual([]);
  });

  it('account cancellato: i suoi ricordi spariscono per tutti; da quelli altrui spariscono lui e ciò che aveva aggiunto', async () => {
    await shareMemory(A, e.id, ['sep', 'giorgio'], [B, C]);
    await upload(B, e.id, 2);
    await B.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings: [{ participant: 'Seppia', score: 8 }] } });
    const ofB = await create(B, { customTitle: 'Di Seppia' });
    await befriend(B, 'sep', C, 'giorgio');
    await shareMemory(B, ofB.id, ['giorgio'], [C]);
    await upload(B, ofB.id, 3);
    expect(await diary(C)).toHaveLength(2);

    expect((await B.json('/api/me', { method: 'DELETE' })).status).toBe(200);
    const left = await diary(C);
    expect(left.map((x) => x.id)).toEqual([e.id]);
    expect(left[0]!.people.map((p) => p.username)).toEqual(['giorgio']);
    expect(left[0]!.photos).toEqual([]);
    expect(left[0]!.ratings).toEqual([]);
    expect((await h.env.PHOTOS.list()).keys).toEqual([]);
    for (const table of ['diary_photos', 'diary_ratings', 'photo_tombstones'])
      expect((await h.env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())?.n, table).toBe(0);
    expect(JSON.stringify([await notes(A), await notes(C), await friends(A), await friends(C)])).not.toContain('sep');
    // Rientrando con lo stesso account Google si riparte da zero.
    const again = h.browser();
    await again.login('prova-seppia');
    expect((await me(again)).profile?.username).toBeNull();
    expect(await diary(again)).toEqual([]);
  });

  it('al massimo 12 persone per ricordo; limite giornaliero di inviti', async () => {
    const tooMany = Array.from({ length: 13 }, (_, i) => `amico${i}`);
    expect((await A.json(`/api/diary/${e.id}/people`, { method: 'PUT', json: { usernames: tooMany } })).status).toBe(400);
    await h.env.DB.prepare(`INSERT INTO rate_counters (scope, kind, day, n) VALUES (?1, 'memory_invite', ?2, ?3)`).bind((await me(A)).user!.id, new Date().toISOString().slice(0, 10), LIMITS.memory_invite).run();
    expect((await A.json(`/api/diary/${e.id}/people`, { method: 'PUT', json: { usernames: ['sep'] } })).status).toBe(429);
    expect((await B.json('/api/diary/invites')).body).toEqual([]);
  });
});

describe('notifiche', () => {
  it('ognuno vede e segna come lette solo le sue', async () => {
    await ask(C, 'sciassa');
    await ask(D, 'sciassa');
    const mine = await notes(A);
    expect(mine).toHaveLength(2);
    expect((await me(A)).unread).toBe(2);
    // Giorgio prova a segnare come letto un avviso di Pietro: non succede nulla.
    expect((await C.json('/api/notifications/read', { method: 'POST', json: { ids: [mine[0]!.id] } })).status).toBe(200);
    expect((await me(A)).unread).toBe(2);
    expect((await A.json('/api/notifications/read', { method: 'POST', json: { ids: [mine[0]!.id] } })).status).toBe(200);
    expect((await me(A)).unread).toBe(1);
    expect((await A.json('/api/notifications/read', { method: 'POST', json: {} })).status).toBe(200);
    expect((await me(A)).unread).toBe(0);
    expect((await notes(A)).every((n) => n.read)).toBe(true);
    expect((await A.json('/api/notifications/read', { method: 'POST', json: { ids: ['1; DROP TABLE users'] } })).status).toBe(400);
    expect((await h.browser().json('/api/notifications')).status).toBe(401);
  });
});

describe('i miei dati: esportazione e cancellazione', () => {
  it('l’esportazione contiene solo i miei dati, e dei ricordi altrui solo il riferimento', async () => {
    await befriend(A, 'sciassa', C, 'giorgio');
    const mine = await create(C, { customTitle: 'Mio ricordo', notes: 'nota mia' });
    const photo = (await upload(C, mine.id, 1)).body.photo;
    const ofA = await create(A, { customTitle: 'Ricordo di Pietro', notes: 'nota di Pietro' });
    await upload(A, ofA.id, 2);
    await shareMemory(A, ofA.id, ['giorgio'], [C]);
    const added = (await upload(C, ofA.id, 3)).body.photo;
    await create(D, { customTitle: 'Di un estraneo', notes: 'mai vista' });
    await C.json('/api/collections', { method: 'PUT', json: { recipeId: 'carbonara', kind: 'favorite', on: true } });
    await C.json('/api/me/state/shopping', { method: 'PUT', json: { value: ['robiola'] } });

    const res = await C.json<Record<string, unknown> & { diary: Array<{ custom_title: string }>; photos: Array<{ id: string; download: string }>; sharedWithMe: Array<{ entry_id: string; owner: string }> }>('/api/me/export');
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(res.body.diary.map((d) => d.custom_title)).toEqual(['Mio ricordo']);
    expect(res.body.photos.map((p) => p.id).sort()).toEqual([photo.id, added.id].sort());
    expect(res.body.photos[0]!.download).toMatch(/^\/api\/photos\//);
    expect(res.body.sharedWithMe).toEqual([expect.objectContaining({ entry_id: ofA.id, owner: 'sciassa', status: 'accepted' })]);
    expect(text).toContain('giorgio@example.test');
    expect(text).toContain('robiola');
    expect(text).not.toContain('nota di Pietro');
    expect(text).not.toContain('Ricordo di Pietro');
    expect(text).not.toContain('pietro@example.test');
    expect(text).not.toContain('mai vista');
    expect(text).not.toContain('storage_key');
    expect((await h.browser().json('/api/me/export')).status).toBe(401);
  });
});

describe('foto: spazio per account', () => {
  it('ognuno ha il suo spazio: riempire il proprio non tocca gli altri', async () => {
    const small = await createHarness({ PHOTO_USER_LIMIT_BYTES: '3200' });
    all.push(small);
    const a = await enter(small, 'prova-pietro', 'uno');
    const b = await enter(small, 'prova-giorgio', 'due');
    const ea = await create(a);
    const eb = await create(b);
    expect((await upload(a, ea.id, 1)).status).toBe(201);
    expect((await upload(a, ea.id, 2)).status).toBe(201);
    const full = await upload(a, ea.id, 3);
    expect(full.status).toBe(413);
    expect(full.body.error.message).toMatch(/tuo spazio/);
    expect((await upload(b, eb.id, 4)).status).toBe(201);
    const sa = (await a.json<{ level: string; mine: { usedBytes: number; limitBytes: number; count: number }; activeBytes?: number }>('/api/storage')).body;
    expect(sa.mine).toEqual({ usedBytes: 3000, limitBytes: 3200, count: 2 });
    expect(sa.activeBytes).toBeUndefined();
    // Liberando spazio si può caricare di nuovo.
    const first = (await diary(a))[0]!.photos[0]!;
    await a.json(`/api/photos/${first.id}`, { method: 'DELETE' });
    expect((await upload(a, ea.id, 3)).status).toBe(201);
    // In simultanea il tetto personale non si supera.
    const many = await Promise.all([5, 6, 7, 8].map((s) => upload(b, eb.id, s)));
    expect(many.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await b.json<{ mine: { usedBytes: number } }>('/api/storage')).body.mine.usedBytes).toBe(3000);
  });

  it('le foto aggiunte al ricordo di un altro contano nello spazio di chi le carica', async () => {
    await befriend(A, 'sciassa', C, 'giorgio');
    const e = await create(A);
    await shareMemory(A, e.id, ['giorgio'], [C]);
    await upload(C, e.id, 1);
    expect((await C.json<{ mine: { usedBytes: number; count: number } }>('/api/storage')).body.mine).toMatchObject({ usedBytes: 1500, count: 1 });
    expect((await A.json<{ mine: { usedBytes: number; count: number } }>('/api/storage')).body.mine).toMatchObject({ usedBytes: 0, count: 0 });
  });

  it('limite giornaliero di caricamenti, per account e per tutto il sito', async () => {
    const e = await create(C);
    const day = new Date().toISOString().slice(0, 10);
    await h.env.DB.prepare(`INSERT INTO rate_counters (scope, kind, day, n) VALUES (?1, 'photo_upload', ?2, ?3)`).bind((await me(C)).user!.id, day, LIMITS.photo_upload).run();
    expect((await upload(C, e.id, 1)).status).toBe(429);
    const ea = await create(A);
    expect((await upload(A, ea.id, 2)).status).toBe(201);
    await h.env.DB.prepare(`INSERT INTO rate_counters (scope, kind, day, n) VALUES ('*', 'photo_upload_all', ?1, ?2) ON CONFLICT (scope, kind, day) DO UPDATE SET n = excluded.n`).bind(day, LIMITS.photo_upload_all).run();
    const stopped = await upload(A, ea.id, 3);
    expect(stopped.status).toBe(503);
    // Solo i caricamenti si fermano: diario e foto già salvate restano.
    expect((await diary(A))[0]!.photos).toHaveLength(1);
  });
});
