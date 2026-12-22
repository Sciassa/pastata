import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { befriend, bootstrapOwner, createHarness, enter, fakeJpeg, fakeWebp, joinAs, setUsername, shareMemory, type Browser, type Harness } from './harness';
import sharp from 'sharp';
import { inspectImage } from '../lib/image';
import { levelFor } from '../lib/photos';

let h: Harness;
let owner: Browser;
let entry: string;
const all: Harness[] = [];
const setup = async (vars = {}) => {
  h = await createHarness(vars);
  all.push(h);
  owner = await bootstrapOwner(h);
  // (in «produzione» il provider di prova è vietato: lì non entra nessuno, e non c'è username da scegliere)
  if ((await owner.json<{ user: unknown }>('/api/me')).body.user) await setUsername(owner, 'pietro');
  entry = (await owner.json<{ id: string }>('/api/diary', { method: 'POST', json: { number: 1, participants: [] } })).body.id;
};
beforeEach(() => setup());
afterAll(async () => {
  for (const x of all) await x.dispose();
});

interface Up {
  photo?: { id: string; path: string; width: number; height: number; bytes: number; entryId: string };
  storage?: string;
  error?: { code: string; message: string; storage?: string };
}
const upload = (b: Browser, bytes: Uint8Array, id?: string, type = 'image/webp', to = entry) =>
  b.json<Up>(`/api/diary/${to}/photos${id ? `?id=${id}` : ''}`, { method: 'POST', body: bytes, headers: { 'content-type': type } });

describe('controllo dei byte', () => {
  it('legge formato e dimensioni dai byte, non dal tipo dichiarato', () => {
    expect(inspectImage(fakeWebp(1600, 1200))).toEqual({ mime: 'image/webp', width: 1600, height: 1200 });
    expect(inspectImage(fakeJpeg(1280, 960))).toEqual({ mime: 'image/jpeg', width: 1280, height: 960 });
  });
  it('rifiuta ciò che non è una foto WebP o JPEG', () => {
    const png = new Uint8Array(64);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(() => inspectImage(png)).toThrow(/Formato non ammesso/);
    expect(() => inspectImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toThrow(/Formato/);
    expect(() => inspectImage(new Uint8Array(10))).toThrow();
  });
  it('JPEG veri, anche progressivi: accettati senza metadati, rifiutati con EXIF', async () => {
    const base = sharp({ create: { width: 320, height: 240, channels: 3, background: { r: 200, g: 90, b: 40 } } });
    for (const progressive of [false, true]) {
      const clean = new Uint8Array(await base.clone().jpeg({ progressive }).toBuffer());
      expect(inspectImage(clean)).toEqual({ mime: 'image/jpeg', width: 320, height: 240 });
      const withExif = new Uint8Array(await base.clone().withExif({ IFD0: { Copyright: 'prova' } }).jpeg({ progressive }).toBuffer());
      expect(() => inspectImage(withExif)).toThrow(/dati della fotocamera/);
    }
  });
  it('EXIF nascosto dopo le dimensioni o dopo i dati dell’immagine: rifiutato lo stesso', () => {
    expect(() => inspectImage(fakeJpeg(800, 600, 'after-header'))).toThrow(/dati della fotocamera/);
    expect(() => inspectImage(fakeJpeg(800, 600, 'after-scan'))).toThrow(/dati della fotocamera/);
  });
  it('rifiuta le foto con metadati della fotocamera (EXIF)', () => {
    expect(() => inspectImage(fakeJpeg(800, 600, true))).toThrow(/dati della fotocamera/);
    const w = fakeWebp(800, 600, 200);
    w.set(new TextEncoder().encode('EXIF'), 40);
    // il chunk EXIF deve essere un chunk vero: costruisco RIFF + VP8 corto + EXIF
    const riff = new Uint8Array(60);
    const v = new DataView(riff.buffer);
    riff.set(new TextEncoder().encode('RIFF'), 0);
    v.setUint32(4, 52, true);
    riff.set(new TextEncoder().encode('WEBPVP8 '), 8);
    v.setUint32(16, 10, true);
    riff.set([0x10, 0, 0, 0x9d, 0x01, 0x2a, 0x20, 0x03, 0x58, 0x02], 20);
    riff.set(new TextEncoder().encode('EXIF'), 30);
    v.setUint32(34, 22, true);
    expect(() => inspectImage(riff)).toThrow(/dati della fotocamera/);
  });
  it('rifiuta oltre 500 KB e oltre 4096 px', () => {
    expect(() => inspectImage(fakeWebp(1600, 1200, 512_001))).toThrow(/500 KB/);
    expect(() => inspectImage(fakeWebp(5000, 1200))).toThrow(/pixel/);
  });
});

describe('caricamento', () => {
  it('foto valida: salvata, privata, riletta identica', async () => {
    const bytes = fakeWebp(1600, 1200, 180_000);
    const res = await upload(owner, bytes);
    expect(res.status).toBe(201);
    expect(res.body.photo).toMatchObject({ entryId: entry, width: 1600, height: 1200, bytes: 180_000 });
    expect(res.body.storage).toBe('ok');
    const got = await owner.fetch(`/api/photos/${res.body.photo!.path}`);
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/webp');
    expect(got.headers.get('cache-control')).toBe('private, no-cache');
    expect(got.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes);
    // il diario la elenca
    const diary = (await owner.json<Array<{ photos: Array<{ id: string }> }>>('/api/diary')).body;
    expect(diary[0]!.photos.map((p) => p.id)).toEqual([res.body.photo!.id]);
    // la chiave in KV è casuale e non riscritta
    const row = await h.env.DB.prepare('SELECT storage_key, status FROM diary_photos').first<{ storage_key: string; status: string }>();
    expect(row!.storage_key).toMatch(/^photo\/[0-9a-f-]{36}$/);
    expect(row!.status).toBe('ready');
  });

  it('il tipo dichiarato dal browser non conta', async () => {
    const res = await upload(owner, new TextEncoder().encode('<html><script>alert(1)</script></html>'.padEnd(100, ' ')), undefined, 'image/webp');
    expect(res.status).toBe(400);
    const ok = await upload(owner, fakeJpeg(800, 600), undefined, 'text/html');
    expect(ok.status).toBe(201);
    const got = await owner.fetch(`/api/photos/${ok.body.photo!.id}`);
    expect(got.headers.get('content-type')).toBe('image/jpeg');
  });

  it('oltre il limite di 500 KB: rifiutata', async () => {
    expect((await upload(owner, fakeWebp(1600, 1200, 600_000))).status).toBe(413);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_photos').first<{ n: number }>())!.n).toBe(0);
  });

  it('senza accesso, o senza essere nel ricordo, non si carica e non si legge', async () => {
    const up = await upload(owner, fakeWebp());
    const anon = h.browser();
    expect((await anon.fetch(`/api/photos/${up.body.photo!.id}`)).status).toBe(401);
    expect((await upload(anon, fakeWebp())).status).toBe(401);
    // Un altro account, anche con un ruolo nel ricettario: per lui la foto e il ricordo non esistono.
    const outsider = h.browser();
    await outsider.login('prova-estraneo');
    const collab = await joinAs(h, owner, 'prova-seppia', 'collaborator');
    for (const other of [outsider, collab]) {
      expect((await other.fetch(`/api/photos/${up.body.photo!.id}`)).status).toBe(404);
      expect((await other.fetch(`/api/photos/${up.body.photo!.id}`, { headers: { 'if-none-match': `"${'0'.repeat(64)}"` } })).status).toBe(404);
      expect((await upload(other, fakeWebp())).status).toBe(404);
      expect((await other.json(`/api/photos/${up.body.photo!.id}`, { method: 'DELETE' })).status).toBe(404);
    }
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_photos').first<{ n: number }>())!.n).toBe(1);
    // dopo l'uscita la copia in cache non si rivalida
    const etag = (await owner.fetch(`/api/photos/${up.body.photo!.id}`)).headers.get('etag')!;
    expect((await owner.fetch(`/api/photos/${up.body.photo!.id}`, { headers: { 'if-none-match': etag } })).status).toBe(304);
    await owner.json('/api/auth/logout', { method: 'POST' });
    expect((await owner.fetch(`/api/photos/${up.body.photo!.id}`, { headers: { 'if-none-match': etag } })).status).toBe(401);
  });

  it('riprovare lo stesso caricamento non crea doppioni; un id già usato per altro è un conflitto', async () => {
    const id = crypto.randomUUID();
    const bytes = fakeWebp(1600, 1200, 5000, 7);
    expect((await upload(owner, bytes, id)).status).toBe(201);
    expect((await upload(owner, bytes, id)).status).toBe(200);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_photos').first<{ n: number }>())!.n).toBe(1);
    expect((await upload(owner, fakeWebp(1600, 1200, 5000, 8), id)).status).toBe(409);
    // Un'altra persona che partecipa al ricordo e riusa lo stesso identificativo: conflitto, la foto resta di chi l'ha caricata.
    const amica = await enter(h, 'prova-amica', 'amica');
    await befriend(owner, 'pietro', amica, 'amica');
    await shareMemory(owner, entry, ['amica'], [amica]);
    expect((await upload(amica, bytes, id)).status).toBe(409);
    // E chi non partecipa non scopre nemmeno che l'identificativo esiste.
    const outsider = h.browser();
    await outsider.login('prova-estraneo');
    expect((await upload(outsider, bytes, id)).status).toBe(404);
  });

  it('voce inesistente', async () => {
    expect((await upload(owner, fakeWebp(), undefined, 'image/webp', '00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('al massimo 12 foto per pastata', async () => {
    for (let i = 0; i < 12; i++) expect((await upload(owner, fakeWebp(800, 600, 1000, i))).status).toBe(201);
    const res = await upload(owner, fakeWebp(800, 600, 1000, 99));
    expect(res.status).toBe(413);
    expect(res.body.error!.message).toMatch(/12 foto/);
  });
});

describe('se KV non conferma o non ha ancora propagato', () => {
  it('scrittura fallita: la prenotazione sparisce, lo spazio torna libero, si può riprovare', async () => {
    const real = h.env.PHOTOS;
    h.env.PHOTOS = { ...real, put: async () => Promise.reject(new Error('KV non disponibile')), get: real.get.bind(real), delete: real.delete.bind(real) } as unknown as KVNamespace;
    const id = crypto.randomUUID();
    const bytes = fakeWebp(1600, 1200, 4000);
    const res = await upload(owner, bytes, id);
    expect(res.status).toBe(503);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_photos').first<{ n: number }>())!.n).toBe(0);
    h.env.PHOTOS = real;
    expect((await upload(owner, bytes, id)).status).toBe(201);
  });

  it('pastata eliminata mentre la foto sale: nessun byte resta in KV senza riga, e la risposta non dice «salvata»', async () => {
    const real = h.env.PHOTOS;
    // Mentre i byte salgono qualcuno elimina la pastata: la prenotazione sparisce a cascata e la pulizia passa subito.
    h.env.PHOTOS = {
      ...real,
      get: real.get.bind(real),
      delete: real.delete.bind(real),
      list: real.list.bind(real),
      put: async (...args: Parameters<KVNamespace['put']>) => {
        await h.env.DB.prepare('DELETE FROM diary_entries WHERE id = ?1').bind(entry).run();
        await h.env.DB.prepare('DELETE FROM photo_tombstones').run();
        return real.put(...args);
      },
    } as unknown as KVNamespace;
    const res = await upload(owner, fakeWebp(1600, 1200, 4000));
    h.env.PHOTOS = real;
    expect(res.status).toBe(404);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_photos').first<{ n: number }>())!.n).toBe(0);
    expect((await real.list()).keys).toEqual([]);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM photo_tombstones').first<{ n: number }>())!.n).toBe(0);
  });
  it('foto registrata ma non ancora leggibile da KV: 503 con Retry-After, mai un’immagine rotta', async () => {
    const up = await upload(owner, fakeWebp());
    const real = h.env.PHOTOS;
    let calls = 0;
    h.env.PHOTOS = { put: real.put.bind(real), delete: real.delete.bind(real), get: async (...a: unknown[]) => (calls++ === 0 ? null : (real.get as (...x: unknown[]) => unknown)(...a)) } as unknown as KVNamespace;
    const first = await owner.fetch(`/api/photos/${up.body.photo!.id}`);
    expect(first.status).toBe(503);
    expect(first.headers.get('retry-after')).toBe('3');
    expect((await owner.fetch(`/api/photos/${up.body.photo!.id}`)).status).toBe(200);
    h.env.PHOTOS = real;
  });

  it('una prenotazione rimasta a metà non compare nel diario e non si serve', async () => {
    const id = crypto.randomUUID();
    await h.env.DB.prepare(
      `INSERT INTO diary_photos (id, entry_id, storage_key, mime, width, height, bytes, sha256, status, created_at)
       VALUES (?1, ?2, ?3, 'image/webp', 10, 10, 1000, ?4, 'pending', '2020-01-01T00:00:00.000Z')`,
    ).bind(id, entry, `photo/${crypto.randomUUID()}`, 'a'.repeat(64)).run();
    expect((await owner.json<Array<{ photos: unknown[] }>>('/api/diary')).body[0]!.photos).toHaveLength(0);
    expect((await owner.fetch(`/api/photos/${id}`)).status).toBe(404);
    const res = await owner.json<{ stale: number }>('/api/admin/storage/cleanup', { method: 'POST' });
    expect(res.body.stale).toBe(1);
  });
});

describe('eliminazione', () => {
  it('elimina chi ha caricato la foto o chi ha scritto il ricordo; i byte spariscono da KV', async () => {
    const amica = await enter(h, 'prova-amica', 'amica');
    await befriend(owner, 'pietro', amica, 'amica');
    await shareMemory(owner, entry, ['amica'], [amica]);
    const mine = await upload(owner, fakeWebp(800, 600, 1000, 1));
    const hers = await upload(amica, fakeWebp(800, 600, 1000, 2));
    expect((await amica.json(`/api/photos/${mine.body.photo!.id}`, { method: 'DELETE' })).status).toBe(403);
    // Un ruolo nel ricettario non basta: chi non è nel ricordo non elimina (e non vede) niente.
    const collab = await joinAs(h, owner, 'prova-seppia', 'collaborator');
    expect((await collab.json(`/api/photos/${hers.body.photo!.id}`, { method: 'DELETE' })).status).toBe(404);
    const key = (await h.env.DB.prepare('SELECT storage_key FROM diary_photos WHERE id = ?1').bind(hers.body.photo!.id).first<{ storage_key: string }>())!.storage_key;
    expect(await h.env.PHOTOS.get(key, 'arrayBuffer')).not.toBeNull();
    expect((await amica.json(`/api/photos/${hers.body.photo!.id}`, { method: 'DELETE' })).status).toBe(200);
    expect(await h.env.PHOTOS.get(key, 'arrayBuffer')).toBeNull();
    expect((await owner.fetch(`/api/photos/${hers.body.photo!.id}`)).status).toBe(404);
    expect((await owner.json(`/api/photos/${mine.body.photo!.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM photo_tombstones').first<{ n: number }>())!.n).toBe(0);
  });

  it('eliminare una pastata elimina anche le sue foto da KV', async () => {
    const a = await upload(owner, fakeWebp(800, 600, 1000, 1));
    await upload(owner, fakeWebp(800, 600, 1000, 2));
    const keys = (await h.env.DB.prepare('SELECT storage_key FROM diary_photos').all<{ storage_key: string }>()).results.map((r) => r.storage_key);
    expect(keys).toHaveLength(2);
    expect((await owner.json(`/api/diary/${entry}`, { method: 'DELETE' })).status).toBe(200);
    for (const k of keys) expect(await h.env.PHOTOS.get(k, 'arrayBuffer')).toBeNull();
    expect((await owner.fetch(`/api/photos/${a.body.photo!.id}`)).status).toBe(404);
  });

  it('se KV non cancella subito, la chiave resta in elenco e la pulizia la riprende', async () => {
    const up = await upload(owner, fakeWebp());
    const key = (await h.env.DB.prepare('SELECT storage_key FROM diary_photos').first<{ storage_key: string }>())!.storage_key;
    const real = h.env.PHOTOS;
    h.env.PHOTOS = { put: real.put.bind(real), get: real.get.bind(real), delete: async () => Promise.reject(new Error('KV giù')) } as unknown as KVNamespace;
    expect((await owner.json(`/api/photos/${up.body.photo!.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM photo_tombstones').first<{ n: number }>())!.n).toBe(1);
    h.env.PHOTOS = real;
    const res = await owner.json<{ removed: number }>('/api/admin/storage/cleanup', { method: 'POST' });
    expect(res.body.removed).toBe(1);
    expect(await real.get(key, 'arrayBuffer')).toBeNull();
  });
});

describe('spazio', () => {
  it('soglie: 70% avviso, 85% avviso evidente, 900 MB blocco', () => {
    const limit = 900_000_000;
    expect(levelFor(0, limit)).toBe('ok');
    expect(levelFor(699_999_999, limit)).toBe('ok');
    expect(levelFor(700_000_000, limit)).toBe('notice');
    expect(levelFor(850_000_000, limit)).toBe('warning');
    expect(levelFor(900_000_000, limit)).toBe('blocked');
  });

  it('il pannello vede i totali del sito; gli altri solo il livello e il proprio spazio', async () => {
    await upload(owner, fakeWebp(800, 600, 3000, 1));
    await upload(owner, fakeWebp(800, 600, 5000, 2));
    const s = (await owner.json<Record<string, unknown>>('/api/storage')).body;
    expect(s).toMatchObject({ usedBytes: 8000, activeBytes: 8000, count: 2, averageBytes: 4000, limitBytes: 900_000_000, quotaBytes: 1_000_000_000, level: 'ok', pending: 0, pendingBytes: 0, toDelete: 0, toDeleteBytes: 0 });
    expect(s.mine).toEqual({ usedBytes: 8000, count: 2, limitBytes: 40_000_000 });
    // Nei totali ci sono solo numeri: nessun nome, nessun identificativo, nessun elenco per persona.
    expect(JSON.stringify(s)).not.toMatch(/example\.test|pietro|[0-9a-f]{8}-[0-9a-f]{4}-/i);
    for (const other of [await joinAs(h, owner, 'prova-amica', 'collaborator'), await enter(h, 'prova-estraneo', 'estraneo')])
      expect((await other.json('/api/storage')).body).toEqual({ level: 'ok', mine: { usedBytes: 0, count: 0, limitBytes: 40_000_000 } });
  });

  it('M09.1 — foto attive, caricamenti in corso e foto eliminate ancora in KV sono voci distinte, e tutte contano', async () => {
    await setup({ PHOTO_LIMIT_BYTES: '20000' });
    const kept = await upload(owner, fakeWebp(800, 600, 3000, 1));
    const gone = await upload(owner, fakeWebp(800, 600, 5000, 2));
    expect(kept.status).toBe(201);
    // un caricamento rimasto a metà: spazio prenotato
    await h.env.DB.prepare(
      `INSERT INTO diary_photos (id, entry_id, storage_key, mime, width, height, bytes, sha256, status, created_at)
       VALUES (?1, ?2, ?3, 'image/webp', 10, 10, 4000, ?4, 'pending', ?5)`,
    )
      .bind(crypto.randomUUID(), entry, `photo/${crypto.randomUUID()}`, 'a'.repeat(64), new Date().toISOString())
      .run();
    // una foto eliminata mentre KV non risponde: la riga sparisce, i byte restano nell'archivio
    const real = h.env.PHOTOS;
    h.env.PHOTOS = { put: real.put.bind(real), get: real.get.bind(real), delete: async () => Promise.reject(new Error('KV giù')) } as unknown as KVNamespace;
    expect((await owner.json(`/api/photos/${gone.body.photo!.id}`, { method: 'DELETE' })).status).toBe(200);
    const s = (await owner.json<Record<string, unknown>>('/api/storage')).body;
    expect(s).toMatchObject({ count: 1, activeBytes: 3000, averageBytes: 3000, pending: 1, pendingBytes: 4000, toDelete: 1, toDeleteBytes: 5000, usedBytes: 12000, freeBytes: 8000 });
    // la soglia conta anche ciò che è ancora in KV: 12.000 + 9.000 supera 20.000
    const blocked = await upload(owner, fakeWebp(800, 600, 9000, 3));
    expect(blocked.status).toBe(413);
    expect(blocked.body.error!.storage).toBe('blocked');
    // la pulizia toglie davvero i byte da KV e libera lo spazio; la foto attiva non viene toccata
    h.env.PHOTOS = real;
    const clean = await owner.json<{ removed: number; storage: Record<string, number> }>('/api/admin/storage/cleanup', { method: 'POST' });
    expect(clean.body.removed).toBe(1);
    expect(clean.body.storage).toMatchObject({ toDelete: 0, toDeleteBytes: 0, usedBytes: 7000 });
    expect((await upload(owner, fakeWebp(800, 600, 9000, 3))).status).toBe(201);
    expect((await owner.fetch(`/api/photos/${kept.body.photo!.id}`)).status).toBe(200);
  });

  it('M09.1 — i byte salvati in KV portano con sé la dimensione (serve al controllo dello spazio)', async () => {
    await upload(owner, fakeWebp(800, 600, 3000, 1));
    const key = (await h.env.DB.prepare('SELECT storage_key FROM diary_photos').first<{ storage_key: string }>())!.storage_key;
    const listed = await h.env.PHOTOS.list<{ bytes: string; mime: string; sha256: string }>({ prefix: 'photo/' });
    expect(listed.keys).toHaveLength(1);
    expect(listed.keys[0]).toMatchObject({ name: key, metadata: { bytes: '3000', mime: 'image/webp' } });
  });

  it('oltre la soglia i nuovi caricamenti si fermano; le foto vecchie restano', async () => {
    await setup({ PHOTO_LIMIT_BYTES: '10000' });
    const first = await upload(owner, fakeWebp(800, 600, 6000, 1));
    expect(first.status).toBe(201);
    const second = await upload(owner, fakeWebp(800, 600, 6000, 2));
    expect(second.status).toBe(413);
    expect(second.body.error!.storage).toBe('blocked');
    expect((await owner.fetch(`/api/photos/${first.body.photo!.id}`)).status).toBe(200);
    // liberando spazio si torna a caricare
    await owner.json(`/api/photos/${first.body.photo!.id}`, { method: 'DELETE' });
    expect((await upload(owner, fakeWebp(800, 600, 6000, 2))).status).toBe(201);
  });

  it('caricamenti simultanei non superano la soglia', async () => {
    await setup({ PHOTO_LIMIT_BYTES: '10000' });
    const results = await Promise.all([1, 2, 3, 4].map((i) => upload(owner, fakeWebp(800, 600, 4000, i))));
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
    expect(results.filter((r) => r.status === 413)).toHaveLength(2);
    const used = await h.env.DB.prepare('SELECT sum(bytes) AS n FROM diary_photos').first<{ n: number }>();
    expect(used!.n).toBe(8000);
  });

  it('in produzione la soglia non può superare 950 MB', async () => {
    await setup({ ENVIRONMENT: 'production', PHOTO_LIMIT_BYTES: '5000000000', OIDC_TEST_ISSUER: undefined });
    const { limitBytes } = await import('../lib/photos');
    expect(limitBytes(h.env)).toBe(950_000_000);
  });
});
