/**
 * Le prove nate dalla revisione indipendente di sicurezza (docs/SOCIAL_SECURITY_REVIEW.md): ognuna afferma il
 * comportamento sicuro e, prima della correzione, falliva. Restano qui perché il difetto non torni.
 *   A = sciassa (owner del ricettario), B = sep, C = giorgio, D = estraneo
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { befriend, bootstrapOwner, createHarness, enter, fakeWebp, setUsername, shareMemory, type Browser, type Harness } from './harness';
import { LIMITS } from '../lib/rate';
import { MAX_COLLECTION_ROWS } from '../routes/catalog';
import { FREE_NUMBER, MAX_ENTRIES_PER_USER } from '../routes/diary';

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
  customTitle: string | null;
  people: Array<Person & { status: string }>;
  photos: Array<{ id: string; mine: boolean; by: string | null }>;
}
type Err = { error: { code: string; message: string } };
const uid = async (b: Browser) => (await b.json<{ user: { id: string } }>('/api/me')).body.user.id;
const create = async (b: Browser, body: Record<string, unknown> = {}) => {
  const res = await b.json<Entry & Err>('/api/diary', { method: 'POST', json: { number: 1, participants: [], datePrecision: 'unknown', ...body } });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
};
const diary = async (b: Browser) => (await b.json<Entry[]>('/api/diary')).body;
const upload = (b: Browser, entry: string, seed = 1) => b.json<{ photo: { id: string } } & Err>(`/api/diary/${entry}/photos`, { method: 'POST', body: fakeWebp(800, 600, 1500, seed), headers: { 'content-type': 'image/webp' } });
const notes = async (b: Browser) => (await b.json<Array<{ kind: string; from: Person | null; entryId: string | null }>>('/api/notifications')).body;
const friends = async (b: Browser) => (await b.json<{ friends: Person[]; received: Person[]; sent: Person[]; blocked: Person[] }>('/api/friends')).body;
const ask = (b: Browser, username: string) => b.json<{ relation: string } & Err>('/api/friends/requests', { method: 'POST', json: { username } });
const today = () => new Date().toISOString().slice(0, 10);

describe('F1 — chi è bloccato non deve poter distinguere il blocco da «account inesistente»', () => {
  it('PUT /api/blocks/:username risponde allo stesso modo per un account che mi ha bloccato e per uno che non esiste', async () => {
    await A.json('/api/me/profile', { method: 'PATCH', json: { displayName: 'Pietro Segreto' } });
    await A.json('/api/blocks/giorgio', { method: 'PUT' });
    // La ricerca nasconde bene il blocco…
    expect((await C.json('/api/people/sciassa')).status).toBe(404);
    expect((await C.json('/api/people/nessuno.qui')).status).toBe(404);
    // …ma «blocca» no: 200 se l'account esiste (anche se mi ha bloccato), 404 se non esiste.
    const blockedMe = await C.json('/api/blocks/sciassa', { method: 'PUT' });
    const ghost = await C.json('/api/blocks/nessuno.qui', { method: 'PUT' });
    expect(blockedMe.status, 'oracolo di esistenza che ignora il blocco').toBe(ghost.status);
  });

  it('dopo essere stato bloccato non leggo più il profilo (nome scelto, avatar) di chi mi ha bloccato', async () => {
    await A.json('/api/me/profile', { method: 'PATCH', json: { displayName: 'Pietro Segreto' } });
    await A.json('/api/blocks/giorgio', { method: 'PUT' });
    await C.json('/api/blocks/sciassa', { method: 'PUT' });
    // Il nome è stato anche cambiato DOPO il blocco: Giorgio lo legge lo stesso, aggiornato.
    await A.json('/api/me/profile', { method: 'PATCH', json: { displayName: 'Nome Nuovo Dopo Il Blocco' } });
    expect(JSON.stringify(await friends(C))).not.toContain('Nome Nuovo Dopo Il Blocco');
    expect(JSON.stringify((await C.json('/api/me/export')).body)).not.toContain('Nome Nuovo Dopo Il Blocco');
  });

  it('PUT /api/diary/:id/people: stesso errore per chi mi ha bloccato e per chi non esiste', async () => {
    await A.json('/api/blocks/giorgio', { method: 'PUT' });
    const e = await create(C);
    const blockedMe = await C.json<Err>(`/api/diary/${e.id}/people`, { method: 'PUT', json: { usernames: ['sciassa'] } });
    const ghost = await C.json<Err>(`/api/diary/${e.id}/people`, { method: 'PUT', json: { usernames: ['nessuno.qui'] } });
    expect(blockedMe.body.error.message.replace('sciassa', 'X')).toBe(ghost.body.error.message.replace('nessuno.qui', 'X'));
  });
});

describe('F2 — il limite giornaliero delle ricerche non deve essere aggirabile da altre rotte', () => {
  it('con le ricerche esaurite non scopro più se uno username esiste, né il suo nome', async () => {
    await h.env.DB.prepare(`INSERT INTO rate_counters (scope, kind, day, n) VALUES (?1, 'search', ?2, ?3)`).bind(await uid(D), today(), LIMITS.search).run();
    expect((await D.fetch('/api/people/giorgio')).status).toBe(429);
    // 1. «accetta richiesta»: conta come una ricerca, e in ogni caso risponde allo stesso modo se la persona esiste o no.
    const acc1 = await D.json<Err>('/api/friends/requests/giorgio', { method: 'POST' });
    const acc2 = await D.json<Err>('/api/friends/requests/nessuno.qui', { method: 'POST' });
    expect([acc1.status, acc2.status]).toEqual([429, 429]);
    // 2. «blocca» ha un contatore suo (chi ha finito le ricerche deve poter ancora bloccare): risponde allo stesso modo
    //    se l'account esiste o no, e si ferma anche lui.
    expect((await D.json('/api/blocks/giorgio', { method: 'PUT' })).status).toBe((await D.json('/api/blocks/nessuno.qui', { method: 'PUT' })).status);
    await h.env.DB.prepare(`UPDATE rate_counters SET n = ?3 WHERE scope = ?1 AND kind = 'block' AND day = ?2`).bind(await uid(D), today(), LIMITS.block).run();
    expect((await D.json('/api/blocks/sep', { method: 'PUT' })).status).toBe(429);
    expect((await friends(D)).blocked.map((p) => p.username)).toEqual(['giorgio']);
    // Sbloccare resta sempre possibile.
    expect((await D.json('/api/blocks/giorgio', { method: 'DELETE' })).status).toBe(200);
  });

  it('«accetta richiesta» risponde con le stesse parole se la persona non esiste, non mi ha chiesto niente o mi ha bloccato', async () => {
    await A.json('/api/blocks/estraneo', { method: 'PUT' });
    const messages = new Set<string>();
    for (const name of ['giorgio', 'nessuno.qui', 'sciassa', 'estraneo']) {
      const res = await D.json<Err>(`/api/friends/requests/${name}`, { method: 'POST' });
      expect(res.status).toBe(404);
      messages.add(res.body.error.message);
    }
    expect([...messages]).toHaveLength(1);
  });

  it('nessun limite al numero di tentativi: 300 username provati in fila senza un 429', async () => {
    const statuses = new Set<number>();
    for (let i = 0; i < 300; i++) statuses.add((await D.json(`/api/friends/requests/utente${i}`, { method: 'POST' })).status);
    expect([...statuses]).toContain(429);
  });
});

describe('F3 — cancellare l’account e rientrare con lo stesso Google non deve azzerare blocchi e limiti', () => {
  it('il blocco sopravvive alla cancellazione e nuova iscrizione di chi è stato bloccato', async () => {
    await A.json('/api/blocks/giorgio', { method: 'PUT' });
    expect((await C.json('/api/people/sciassa')).status).toBe(404);
    await C.json('/api/me', { method: 'DELETE' });
    const again = await enter(h, 'prova-giorgio', 'giorgio');
    const seen = await again.json('/api/people/sciassa');
    const req = await ask(again, 'sciassa');
    const received = (await friends(A)).received.map((p) => p.username);
    expect({ search: seen.status, request: req.status, received }).toEqual({ search: 404, request: 404, received: [] });
  });

  it('i limiti (ricerche, tentativi sul codice regalo) non ripartono da zero', async () => {
    const code = (await A.json<{ code: string }>('/api/admin/gift', { method: 'POST', json: {} })).body.code;
    expect(code).toBeTruthy();
    const wrong = 'TEST-22222-22222-22222-22222';
    const redeem = (b: Browser) => b.json('/api/gift/redeem', { method: 'POST', json: { code: wrong } });
    await h.env.DB.prepare(`INSERT INTO rate_counters (scope, kind, day, n) VALUES (?1, 'search', ?2, ?3)`).bind(await uid(D), today(), LIMITS.search).run();
    expect((await D.fetch('/api/people/giorgio')).status).toBe(429);

    // Sbaglia fino al blocco, cancella l'account, rientra, ricomincia: i tentativi di un giorno restano contati.
    let who = D;
    let wrongs = 0;
    for (let round = 0; round < 8; round++) {
      for (;;) {
        const status = (await redeem(who)).status;
        if (status === 429) break;
        expect(status).toBe(400);
        wrongs++;
      }
      expect((await who.json('/api/me', { method: 'DELETE' })).status).toBe(200);
      who = await enter(h, 'prova-estraneo', 'estraneo');
    }
    expect(wrongs).toBe(LIMITS.gift_wrong);
    expect((await who.fetch('/api/people/giorgio')).status).toBe(429);
    // Anche il conto di tutto il sito resta: non si svuota con l'account.
    const all = await h.env.DB.prepare(`SELECT n FROM rate_counters WHERE scope = '*' AND kind = 'gift_wrong_all' AND day = ?1`).bind(today()).first<{ n: number }>();
    expect(all!.n).toBeGreaterThanOrEqual(LIMITS.gift_wrong);
    // Chi ha il codice giusto passa comunque (i limiti fermano solo i codici sbagliati di chi ha già sbagliato troppo).
    expect((await C.json('/api/gift/redeem', { method: 'POST', json: { code } })).status).toBe(200);
  });

  it('dell’account eliminato non resta né l’email né l’identità Google in chiaro', async () => {
    // Un collaboratore entrato con un invito (che porta la sua email), poi bloccato da qualcuno.
    expect((await A.json('/api/invites', { method: 'PUT', json: { email: 'amica@example.test', role: 'collaborator' } })).status).toBeLessThan(300);
    const N = await enter(h, 'prova-amica', 'nuova');
    expect((await N.json<{ role: string }>('/api/me')).body.role).toBe('collaborator');
    // Un cambio di ruolo lascia nel registro il suo identificativo.
    expect((await A.json(`/api/members/${await uid(N)}`, { method: 'PATCH', json: { role: 'member' } })).status).toBe(200);
    await A.json('/api/blocks/nuova', { method: 'PUT' });
    const dump = async () => {
      const out: string[] = [];
      for (const t of ['users', 'members', 'invites', 'blocked_identities', 'rate_counters', 'audit_log', 'user_blocks']) out.push(JSON.stringify((await h.env.DB.prepare(`SELECT * FROM ${t}`).all()).results));
      return out.join('\n');
    };
    const sub = (await h.env.DB.prepare('SELECT id, google_sub, email FROM users WHERE id = ?1').bind(await uid(N)).first<{ id: string; google_sub: string; email: string }>())!;
    expect(await dump()).toContain(sub.google_sub);
    expect(await dump()).toContain(sub.email);
    expect((await N.json('/api/me', { method: 'DELETE' })).status).toBe(200);
    const after = await dump();
    expect(after).not.toContain(sub.google_sub);
    expect(after).not.toContain(sub.email);
    expect(after).not.toContain(sub.id);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM blocked_identities').first<{ n: number }>())!.n).toBe(1);
  });
});

describe('F4 — il blocco non vale dentro il ricordo di una terza persona', () => {
  it('B blocca C: nel ricordo di A che condividono, C non vede più B e B non riceve avvisi da C', async () => {
    await befriend(A, 'sciassa', B, 'sep');
    await befriend(A, 'sciassa', C, 'giorgio');
    const e = await create(A, { customTitle: 'Tutti insieme' });
    await shareMemory(A, e.id, ['sep', 'giorgio'], [B, C]);
    await upload(B, e.id, 1);
    await B.json('/api/notifications/read', { method: 'POST', json: {} });
    expect((await B.json('/api/blocks/giorgio', { method: 'PUT' })).status).toBe(200);
    // Per Giorgio «sep» non esiste più…
    expect((await C.json('/api/people/sep')).status).toBe(404);
    // …eppure lo vede ancora nel ricordo, con le sue foto, e può fargli arrivare avvisi.
    const seenByC = (await diary(C))[0]!;
    await upload(C, e.id, 2);
    const fromC = (await notes(B)).filter((n) => n.from?.username === 'giorgio');
    expect({ people: seenByC.people.map((p) => p.username).includes('sep'), photosBySep: seenByC.photos.filter((p) => p.by === 'sep').length, notificationsFromBlocked: fromC.length }).toEqual({
      people: false,
      photosBySep: 0,
      notificationsFromBlocked: 0,
    });
  });
});

describe('F5 — il numero tecnico dei ricordi (1–9999 per tutto il sito) non si consuma in fretta', () => {
  it('tetti per account e per giorno stretti, e il conto dei ricordi di un account non dipende dagli altri', async () => {
    // Residuo dichiarato (docs/SOCIAL_COSTS_AND_LIMITS.md): servono almeno 17 account al loro tetto, e almeno 20 giorni ciascuno.
    expect(MAX_ENTRIES_PER_USER).toBeLessThanOrEqual(600);
    expect(LIMITS.memory_create).toBeLessThanOrEqual(30);
    expect(Math.ceil(9999 / MAX_ENTRIES_PER_USER)).toBeGreaterThanOrEqual(17);
    await h.env.DB.prepare(`INSERT INTO rate_counters (scope, kind, day, n) VALUES (?1, 'memory_create', ?2, ?3)`).bind(await uid(D), today(), LIMITS.memory_create).run();
    expect((await D.json('/api/diary', { method: 'POST', json: { number: 1, participants: [], datePrecision: 'unknown' } })).status).toBe(429);
    expect((await C.json('/api/diary', { method: 'POST', json: { number: 1, participants: [], datePrecision: 'unknown' } })).status).toBe(201);
  });
});

describe('F6 — GET /api/diary legge le tabelle di tutti (righe lette ∝ dimensione del sito, non del mio diario)', () => {
  it('con 3.000 ricordi altrui e il mio diario vuoto, aprire il diario legge poche righe', async () => {
    const now = new Date().toISOString();
    const other = '00000000-0000-4000-8000-0000000000aa';
    const other2 = '00000000-0000-4000-8000-0000000000ab';
    for (const [id, sub] of [[other, 'big-1'], [other2, 'big-2']] as const)
      await h.env.DB.prepare(`INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) VALUES (?1, ?2, ?3, 'x', ?4, ?4)`).bind(id, sub, `${sub}@example.test`, now).run();
    for (const [id, from] of [[other, 1], [other2, 1501]] as const)
      await h.env.DB.prepare(
        `WITH RECURSIVE n(i) AS (SELECT ?2 UNION ALL SELECT i + 1 FROM n WHERE i < ?2 + 1499)
         INSERT INTO diary_entries (id, number, seq, owner_id, created_by, created_at, updated_at)
         SELECT printf('%08d-0000-4000-8000-000000000000', i), i, i - ?2 + 1, ?1, ?1, ?3, ?3 FROM n`,
      )
        .bind(id, from, now)
        .run();
    await h.env.DB.prepare(`INSERT INTO diary_ratings (entry_id, participant, score, created_by, updated_at) SELECT id, 'x', 7, owner_id, ?1 FROM diary_entries`).bind(now).run();
    await h.env.DB.prepare(
      `INSERT INTO diary_photos (id, entry_id, storage_key, mime, width, height, bytes, sha256, status, created_by, created_at)
       SELECT id, id, 'photo/' || id, 'image/webp', 10, 10, 1000, printf('%064d', number), 'ready', owner_id, ?1 FROM diary_entries`,
    )
      .bind(now)
      .run();

    // Le letture vere di GET /api/diary, contate sul database: D non ha nessun ricordo.
    const real = h.env.DB;
    let rowsRead = 0;
    h.env.DB = new Proxy(real, {
      get(target, prop) {
        if (prop === 'batch')
          return async (stmts: D1PreparedStatement[]) => {
            const out = await target.batch(stmts);
            rowsRead += out.reduce((s2, r) => s2 + (r.meta.rows_read ?? 0), 0);
            return out;
          };
        const v = Reflect.get(target, prop) as unknown;
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
    try {
      expect((await diary(D)).length).toBe(0);
      const mine = await create(D, { customTitle: 'Il mio' });
      await upload(D, mine.id, 1);
      rowsRead = 0;
      expect((await diary(D)).map((e) => e.customTitle)).toEqual(['Il mio']);
    } finally {
      h.env.DB = real;
    }
    expect(rowsRead).toBeGreaterThan(0);
    expect(rowsRead).toBeLessThan(100);
  });
});

describe('F7 — raccolte: un tetto per account e un limite giornaliero di scritture', () => {
  it('un account non può scrivere un numero illimitato di righe nelle raccolte', async () => {
    const statuses = new Set<number>();
    for (let i = 0; i < 700; i++) statuses.add((await D.json('/api/collections', { method: 'PUT', json: { recipeId: `ricetta-inventata-${i}`, kind: 'favorite', on: true } })).status);
    const n = (await h.env.DB.prepare('SELECT count(*) AS n FROM collections WHERE user_id = ?1').bind(await uid(D)).first<{ n: number }>())!.n;
    expect(statuses.has(429)).toBe(true);
    expect(n).toBeLessThanOrEqual(LIMITS.collection_put);
  });

  it('oltre il tetto di righe per account si può ancora togliere, non aggiungere', async () => {
    const me = await uid(D);
    await h.env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2)
       INSERT INTO collections (user_id, recipe_id, kind, created_at) SELECT ?1, 'ricetta-' || i, 'favorite', '2026-01-01T00:00:00.000Z' FROM n`,
    )
      .bind(me, MAX_COLLECTION_ROWS)
      .run();
    const put = (recipeId: string, on: boolean) => D.json('/api/collections', { method: 'PUT', json: { recipeId, kind: 'favorite', on } });
    expect((await put('una-di-troppo', true)).status).toBe(413);
    expect((await put('ricetta-1', true)).status).toBe(200);
    expect((await put('ricetta-1', false)).status).toBe(200);
    expect((await put('una-di-troppo', true)).status).toBe(200);
  });
});

/* ---------- Controlli che mi aspetto passino (isolamento e gare): se falliscono sono difetti gravi ---------- */
describe('R — isolamento sotto gara', () => {
  const duringPut = async (act: () => Promise<unknown>, run: () => Promise<void>) => {
    const real = h.env.PHOTOS;
    let fired = false;
    h.env.PHOTOS = new Proxy(real, {
      get(target, prop) {
        if (prop === 'put')
          return async (...args: Parameters<KVNamespace['put']>) => {
            if (!fired) {
              fired = true;
              await act();
            }
            return target.put(...args);
          };
        const v = Reflect.get(target, prop) as unknown;
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
    try {
      await run();
    } finally {
      h.env.PHOTOS = real;
    }
    return real;
  };

  it('R1 blocco durante il caricamento del partecipante: la foto non entra e non resta in KV', async () => {
    await befriend(A, 'sciassa', B, 'sep');
    const e = await create(A);
    await shareMemory(A, e.id, ['sep'], [B]);
    const real = await duringPut(
      () => A.json('/api/blocks/sep', { method: 'PUT' }),
      async () => {
        expect((await upload(B, e.id, 4)).status).toBe(404);
      },
    );
    expect((await diary(A))[0]!.photos).toEqual([]);
    expect((await real.list()).keys).toEqual([]);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_photos').first<{ n: number }>())!.n).toBe(0);
  });

  it('R2 account del partecipante cancellato durante il caricamento: niente righe, niente byte', async () => {
    await befriend(A, 'sciassa', B, 'sep');
    const e = await create(A);
    await shareMemory(A, e.id, ['sep'], [B]);
    const B2 = h.browser();
    await B2.login('prova-seppia');
    const real = await duringPut(
      () => B2.json('/api/me', { method: 'DELETE' }),
      async () => {
        expect((await upload(B, e.id, 4)).status).toBe(404);
      },
    );
    expect((await diary(A))[0]!.photos).toEqual([]);
    expect((await real.list()).keys).toEqual([]);
  });

  it('R3 accettazione e revoca nello stesso istante: alla fine chi è stato tolto non legge nulla', async () => {
    await befriend(A, 'sciassa', B, 'sep');
    for (let i = 0; i < 5; i++) {
      const e = await create(A, { number: i + 1, notes: 'segreto' });
      const p = (await upload(A, e.id, i + 1)).body.photo;
      await shareMemory(A, e.id, ['sep']);
      await Promise.all([B.json(`/api/diary/${e.id}/invite`, { method: 'POST' }), A.json(`/api/diary/${e.id}/people`, { method: 'PUT', json: { usernames: [] } })]);
      const mp = await h.env.DB.prepare('SELECT count(*) AS n FROM memory_participants WHERE entry_id = ?1').bind(e.id).first<{ n: number }>();
      expect(mp!.n).toBe(0);
      expect((await diary(B)).map((x) => x.id)).not.toContain(e.id);
      expect((await B.fetch(`/api/photos/${p.id}`)).status).toBe(404);
    }
    expect((await notes(B)).every((n) => n.entryId === null)).toBe(true);
  });

  it('R4 dopo la revoca: stesso id di caricamento, ETag in cache, HEAD — niente funziona più', async () => {
    await befriend(A, 'sciassa', B, 'sep');
    const e = await create(A);
    const pa = (await upload(A, e.id, 1)).body.photo;
    await shareMemory(A, e.id, ['sep'], [B]);
    const pid = crypto.randomUUID();
    const up = () => B.fetch(`/api/diary/${e.id}/photos?id=${pid}`, { method: 'POST', body: fakeWebp(800, 600, 1500, 9), headers: { 'content-type': 'image/webp' } });
    expect((await up()).status).toBe(201);
    const seen = await B.fetch(`/api/photos/${pa.id}`);
    const etag = seen.headers.get('etag')!;
    expect(seen.headers.get('cache-control')).toBe('private, no-cache');
    expect((await B.fetch(`/api/photos/${pa.id}`, { headers: { 'if-none-match': etag } })).status).toBe(304);
    await shareMemory(A, e.id, []);
    expect((await up()).status).toBe(404);
    expect((await B.fetch(`/api/photos/${pa.id}`, { headers: { 'if-none-match': etag } })).status).toBe(404);
    expect((await B.fetch(`/api/photos/${pa.id}`, { method: 'HEAD' })).status).toBe(404);
    expect((await B.fetch(`/api/photos/${pid}`)).status).toBe(404);
    // Chi gestisce il ricettario, senza essere nel ricordo di un altro, non legge niente.
    const eb = await create(B, { notes: 'di Seppia' });
    const pb = (await upload(B, eb.id, 3)).body.photo;
    expect((await A.fetch(`/api/photos/${pb.id}`)).status).toBe(404);
    expect(JSON.stringify((await A.json('/api/me/export')).body)).not.toContain(eb.id);
    expect(JSON.stringify((await A.json('/api/admin/audit')).body)).not.toContain('di Seppia');
  });

  it('R5 F3bis — il limite giornaliero di caricamenti per account riparte cancellando l’account', async () => {
    await h.env.DB.prepare(`INSERT INTO rate_counters (scope, kind, day, n) VALUES (?1, 'photo_upload', ?2, ?3)`).bind(await uid(D), today(), LIMITS.photo_upload).run();
    const e = await create(D);
    expect((await upload(D, e.id, 1)).status).toBe(429);
    await D.json('/api/me', { method: 'DELETE' });
    const again = await enter(h, 'prova-estraneo', 'estraneo');
    const e2 = await create(again);
    expect((await upload(again, e2.id, 1)).status, 'stesso account Google, contatore azzerato').toBe(429);
  });
});

describe('F8 — cancellazione dell’account: i byte delle foto devono sparire dall’archivio', () => {
  it('con più di 20 foto, dopo DELETE /api/me in KV non resta niente', async () => {
    const entries = [await create(D, { number: 1 }), await create(D, { number: 2 }), await create(D, { number: 3 })];
    let seed = 1;
    for (const e of entries) for (let i = 0; i < 9; i++) expect((await upload(D, e.id, seed++)).status).toBe(201);
    expect((await h.env.PHOTOS.list()).keys).toHaveLength(27);
    expect((await D.json('/api/me', { method: 'DELETE' })).status).toBe(200);
    // L'eliminazione ne toglie subito una parte; il resto se ne va alle prossime aperture dell'app, di chiunque.
    for (let i = 0; i < 3; i++) await A.json('/api/me');
    const tomb = (await h.env.DB.prepare('SELECT count(*) AS n FROM photo_tombstones').first<{ n: number }>())!.n;
    expect({ kvKeysLeft: (await h.env.PHOTOS.list()).keys.length, tomb }).toEqual({ kvKeysLeft: 0, tomb: 0 });
  });
});

describe('F6bis — righe lette da altre rotte comuni quando il sito cresce', () => {
  it('il numero tecnico di un ricordo nuovo si trova senza leggere i ricordi di tutti', async () => {
    const now = new Date().toISOString();
    const other = '00000000-0000-4000-8000-0000000000aa';
    const other2 = '00000000-0000-4000-8000-0000000000ab';
    for (const [id, sub] of [[other, 'big-1'], [other2, 'big-2']] as const)
      await h.env.DB.prepare(`INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) VALUES (?1, ?2, ?3, 'x', ?4, ?4)`).bind(id, sub, `${sub}@example.test`, now).run();
    for (const [id, from] of [[other, 1], [other2, 1501]] as const)
      await h.env.DB.prepare(
        `WITH RECURSIVE n(i) AS (SELECT ?2 UNION ALL SELECT i + 1 FROM n WHERE i < ?2 + 1499)
         INSERT INTO diary_entries (id, number, seq, owner_id, created_by, created_at, updated_at)
         SELECT printf('%08d-0000-4000-8000-000000000000', i), i, i - ?2 + 1, ?1, ?1, ?3, ?3 FROM n`,
      )
        .bind(id, from, now)
        .run();
    await h.env.DB.prepare(
      `INSERT INTO diary_photos (id, entry_id, storage_key, mime, width, height, bytes, sha256, status, created_by, created_at)
       SELECT id, id, 'photo/' || id, 'image/webp', 10, 10, 1000, printf('%064d', number), 'ready', owner_id, ?1 FROM diary_entries`,
    )
      .bind(now)
      .run();
    const free = await h.env.DB.prepare(`SELECT ${FREE_NUMBER} AS n`).run();
    expect((free.results[0] as { n: number }).n).toBe(3001);
    expect(free.meta.rows_read!).toBeLessThan(20);
    // Residuo dichiarato: lo spazio usato da tutto il sito si somma a ogni caricamento (una riga per foto esistente).
    // I caricamenti sono limitati per account e per tutto il sito: vedi docs/SOCIAL_COSTS_AND_LIMITS.md.
  });

  it('quando i numeri sono arrivati in fondo si riusano i buchi lasciati dai ricordi eliminati', async () => {
    const now = new Date().toISOString();
    const me = await uid(D);
    await h.env.DB.prepare(`INSERT INTO diary_entries (id, number, seq, owner_id, created_by, created_at, updated_at) VALUES ('00000000-0000-4000-8000-00000000ffff', 9999, 1, ?1, ?1, ?2, ?2)`).bind(me, now).run();
    const made = await create(C);
    expect((await h.env.DB.prepare('SELECT number FROM diary_entries WHERE id = ?1').bind(made.id).first<{ number: number }>())!.number).toBe(1);
    const next = await create(C, { number: 2 });
    expect((await h.env.DB.prepare('SELECT number FROM diary_entries WHERE id = ?1').bind(next.id).first<{ number: number }>())!.number).toBe(2);
  });
});

describe('Uscita e limiti minori', () => {
  it('uscire, uscire da tutti i dispositivi ed eliminare l’account svuotano la cache del browser per questo sito', async () => {
    expect((await B.fetch('/api/auth/logout', { method: 'POST' })).headers.get('clear-site-data')).toBe('"cache"');
    expect((await C.fetch('/api/auth/logout-all', { method: 'POST' })).headers.get('clear-site-data')).toBe('"cache"');
    expect((await D.fetch('/api/me', { method: 'DELETE' })).headers.get('clear-site-data')).toBe('"cache"');
  });

  it('chi è l’unica persona a gestire il ricettario non può eliminare il proprio account: niente va perso', async () => {
    const e = await create(A, { customTitle: 'Resta qui' });
    const res = await A.json<Err>('/api/me', { method: 'DELETE' });
    expect(res.status).toBe(400);
    expect((await A.json<{ role: string }>('/api/me')).body.role).toBe('owner');
    expect((await diary(A)).map((x) => x.id)).toEqual([e.id]);
  });

  it('il numero massimo di amici vale anche quando l’amicizia nasce accettando', async () => {
    const me = await uid(B);
    const now = new Date().toISOString();
    await h.env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
       INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) SELECT printf('%08d-1111-4111-8111-111111111111', i), 'tanti-' || i, 'tanti' || i || '@example.test', 'x', ?1, ?1 FROM n`,
    )
      .bind(now)
      .run();
    await h.env.DB.prepare(`INSERT INTO friendships (user_a, user_b, status, requested_by, created_at) SELECT min(?1, id), max(?1, id), 'accepted', id, ?2 FROM users WHERE google_sub LIKE 'tanti-%'`).bind(me, now).run();
    expect((await ask(C, 'sep')).body.relation).toBe('sent');
    expect((await B.json('/api/friends/requests/giorgio', { method: 'POST' })).status).toBe(404);
    expect((await ask(B, 'giorgio')).status).toBe(413);
    expect((await h.env.DB.prepare(`SELECT count(*) AS n FROM friendships WHERE (user_a = ?1 OR user_b = ?1) AND status = 'accepted'`).bind(me).first<{ n: number }>())!.n).toBe(500);
  });
});
