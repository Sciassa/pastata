import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { befriend, bootstrapOwner, createHarness, enter, fakeWebp, joinAs, setUsername, shareMemory, splitSql, type Browser, type Harness } from './harness';
import { MAX_ENTRIES_PER_USER } from '../routes/diary';
import { readBytes } from '../lib/http';

let h: Harness;
let owner: Browser;
let amica: Browser;
const all: Harness[] = [];
beforeEach(async () => {
  h = await createHarness();
  all.push(h);
  owner = await bootstrapOwner(h);
  await setUsername(owner, 'pietro');
  // «amica» è una persona qualsiasi: si è registrata da sola, senza invito e senza ruolo nel ricettario.
  amica = await enter(h, 'prova-amica', 'amica');
});
afterAll(async () => {
  for (const x of all) await x.dispose();
});

interface Entry {
  id: string;
  number: number;
  recipeId: string | null;
  customTitle: string | null;
  cookedOn: string | null;
  participants: string[];
  ratings: Array<{ participant: string; score: number; mine?: boolean }>;
  photos: Array<{ id: string }>;
  mine: boolean;
  servings: number | null;
}
const create = (b: Browser, body: Record<string, unknown>) => b.json<Entry & { error?: { code: string } }>('/api/diary', { method: 'POST', json: { participants: [], datePrecision: 'unknown', ...body } });
const list = async (b: Browser) => (await b.json<Entry[]>('/api/diary')).body;

describe('diario', () => {
  it('numerazione: la prossima è la più alta + 1 del PROPRIO diario; un numero già usato da me è un conflitto', async () => {
    expect((await owner.json('/api/diary/next-number')).body).toEqual({ number: 1 });
    expect((await create(owner, { number: 1, customTitle: 'Prima' })).status).toBe(201);
    expect((await owner.json('/api/diary/next-number')).body).toEqual({ number: 2 });
    expect((await create(owner, { number: 1, customTitle: 'Doppia' })).status).toBe(409);
    // Il diario di un'altra persona ha la sua numerazione: la sua #1 non è in conflitto con la mia.
    expect((await amica.json('/api/diary/next-number')).body).toEqual({ number: 1 });
    expect((await create(amica, { number: 1, customTitle: 'La prima di amica' })).status).toBe(201);
    const two = await Promise.all([create(owner, { number: 2 }), create(owner, { number: 2 })]);
    expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('una voce può riferirsi a una ricetta che non è più nel catalogo, o a nessuna (Pastata #001)', async () => {
    const res = await create(owner, { number: 1, recipeId: null, customTitle: 'Crema di peperoni, speck croccante e robiola', cookedOn: null, datePrecision: 'unknown' });
    expect(res.body).toMatchObject({ number: 1, recipeId: null, cookedOn: null });
    expect((await create(owner, { number: 2, recipeId: 'ricetta-poi-eliminata', cookedOn: '2026-11-03', datePrecision: 'day', participants: ['Pietro', 'Seppia'] })).status).toBe(201);
    expect((await list(owner)).map((e) => e.number)).toEqual([2, 1]);
    // Nessun altro le vede: un ricordo nasce privato.
    expect(await list(amica)).toEqual([]);
  });

  it('dati non validi rifiutati dal server', async () => {
    for (const body of [{ number: 0 }, { number: 1, cookedOn: '2026-13-40' }, { number: 1, participants: Array.from({ length: 13 }, (_, i) => `p${i}`) }, { number: 1, notes: 'x'.repeat(4001) }, { number: 1, wouldRedo: 'boh' }, { number: 1, servings: 0 }, { number: 1, servings: 25 }]) {
      expect((await create(owner, body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
    expect((await create(owner, { number: 1, servings: 4 })).body).toMatchObject({ servings: 4 });
  });

  it('chi ha scritto la voce la modifica e la elimina; nessun altro, nemmeno collaboratore o proprietario del ricettario', async () => {
    const mine = (await create(amica, { number: 1, customTitle: 'Di amica' })).body;
    const edit = (b: Browser, title: string) => b.json(`/api/diary/${mine.id}`, { method: 'PUT', json: { number: 1, customTitle: title, participants: [], datePrecision: 'unknown' } });
    expect((await edit(amica, 'Corretta da lei')).status).toBe(200);
    const collab = await joinAs(h, owner, 'prova-seppia', 'collaborator');
    for (const other of [collab, owner]) {
      // «Non trovata»: chi non può leggere un ricordo non deve nemmeno sapere che esiste.
      expect((await edit(other, 'Corretta da un altro')).status).toBe(404);
      expect((await other.json(`/api/diary/${mine.id}`, { method: 'DELETE' })).status).toBe(404);
    }
    // Un partecipante invitato la legge ma non la modifica né la elimina.
    await setUsername(collab, 'collab');
    await befriend(amica, 'amica', collab, 'collab');
    await shareMemory(amica, mine.id, ['collab'], [collab]);
    expect((await edit(collab, 'Corretta da un partecipante')).status).toBe(403);
    expect((await collab.json(`/api/diary/${mine.id}`, { method: 'DELETE' })).status).toBe(403);
    const after = (await list(amica))[0]!;
    expect(after.customTitle).toBe('Corretta da lei');
    expect(after.mine).toBe(true);
    expect((await owner.json('/api/diary/00000000-0000-4000-8000-000000000000', { method: 'DELETE' })).status).toBe(404);
    expect((await amica.json(`/api/diary/${mine.id}`, { method: 'DELETE' })).status).toBe(200);
    expect(await list(collab)).toEqual([]);
  });

  it('voti: chi ha scritto il ricordo li gestisce tutti; un partecipante solo i suoi; chi non partecipa nessuno', async () => {
    const e = (await create(owner, { number: 1, participants: ['Pietro', 'Seppia'] })).body;
    const rate = (b: Browser, ratings: Array<{ participant: string; score: number }>) => b.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings } });
    expect((await rate(amica, [{ participant: 'Seppia', score: 8 }])).status).toBe(404);
    await befriend(owner, 'pietro', amica, 'amica');
    await shareMemory(owner, e.id, ['amica'], [amica]);
    expect((await rate(amica, [{ participant: 'Seppia', score: 8 }])).status).toBe(200);
    expect((await rate(owner, [{ participant: 'Seppia', score: 8 }, { participant: 'Pietro', score: 9 }])).status).toBe(200);
    // amica rimanda tutto invariato tranne il voto che non è suo
    expect((await rate(amica, [{ participant: 'Seppia', score: 8 }, { participant: 'Pietro', score: 2 }])).status).toBe(403);
    expect((await rate(amica, [{ participant: 'Seppia', score: 7 }, { participant: 'Pietro', score: 9 }])).status).toBe(200);
    expect((await rate(amica, [{ participant: 'Seppia', score: 7 }])).status).toBe(403); // toglierebbe il voto di un altro
    expect((await list(owner))[0]!.ratings).toEqual([{ participant: 'Pietro', score: 9, mine: true }, { participant: 'Seppia', score: 7, mine: false }]);
    expect((await rate(owner, [])).status).toBe(200);
    expect((await list(owner))[0]!.ratings).toEqual([]);
    expect((await rate(owner, [{ participant: 'X', score: 11 }])).status).toBe(400);
  });

  it('voti: se un altro mette lo stesso voto un attimo prima, non viene sovrascritto né cancellato', async () => {
    const e = (await create(owner, { number: 1, participants: ['Pietro', 'Seppia'] })).body;
    await befriend(owner, 'pietro', amica, 'amica');
    await shareMemory(owner, e.id, ['amica'], [amica]);
    const rate = (b: Browser, ratings: Array<{ participant: string; score: number }>) => b.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings } });
    const ownerId = (await owner.json<{ user: { id: string } }>('/api/me')).body.user.id;
    const real = h.env.DB;
    // Tra la lettura dei voti e la scrittura di amica, chi ha scritto il ricordo inserisce il voto di Seppia.
    const interleave = (hook: () => Promise<unknown>) => {
      let fired = false;
      h.env.DB = new Proxy(real, {
        get(target, prop) {
          if (prop === 'batch')
            return async (stmts: D1PreparedStatement[]) => {
              if (!fired) {
                fired = true;
                await hook();
              }
              return target.batch(stmts);
            };
          const v = Reflect.get(target, prop) as unknown;
          return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
        },
      });
    };
    try {
      interleave(() => real.prepare(`INSERT INTO diary_ratings (entry_id, participant, score, created_by, updated_at) VALUES (?1, 'Seppia', 9, ?2, ?3)`).bind(e.id, ownerId, new Date().toISOString()).run());
      await rate(amica, [{ participant: 'Seppia', score: 1 }]);
    } finally {
      h.env.DB = real;
    }
    expect((await list(owner))[0]!.ratings).toEqual([{ participant: 'Seppia', score: 9, mine: true }]);
    // Stessa cosa per la cancellazione: amica toglie il suo voto mentre l'altro lo sostituisce con il proprio.
    await real.prepare('DELETE FROM diary_ratings').run();
    expect((await rate(amica, [{ participant: 'Pietro', score: 6 }])).status).toBe(200);
    try {
      interleave(() => real.prepare(`UPDATE diary_ratings SET created_by = ?1, score = 10 WHERE participant = 'Pietro'`).bind(ownerId).run());
      await rate(amica, []);
    } finally {
      h.env.DB = real;
    }
    expect((await list(owner))[0]!.ratings).toEqual([{ participant: 'Pietro', score: 10, mine: true }]);
    // E se nel frattempo amica viene tolta dal ricordo, il suo voto non entra.
    try {
      interleave(() => shareMemory(owner, e.id, []));
      await rate(amica, [{ participant: 'Pietro', score: 10 }, { participant: 'Amica', score: 3 }]);
    } finally {
      h.env.DB = real;
    }
    expect((await list(owner))[0]!.ratings).toEqual([{ participant: 'Pietro', score: 10, mine: true }]);
  });

  it('il diario si legge in quattro query in tutto, qualunque sia il numero di voci', async () => {
    for (let i = 1; i <= 6; i++) {
      const e = (await create(owner, { number: i })).body;
      await owner.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings: [{ participant: 'Pietro', score: 7 }] } });
      await owner.json(`/api/diary/${e.id}/photos`, { method: 'POST', body: fakeWebp(800, 600, 1000, i), headers: { 'content-type': 'image/webp' } });
    }
    const real = h.env.DB;
    let statements = 0;
    let batches = 0;
    h.env.DB = new Proxy(real, {
      get(target, prop) {
        if (prop === 'batch')
          return (stmts: D1PreparedStatement[]) => {
            batches++;
            statements += stmts.length;
            return target.batch(stmts);
          };
        const v = Reflect.get(target, prop) as unknown;
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
    let entries: Entry[];
    try {
      entries = await list(owner);
    } finally {
      h.env.DB = real;
    }
    expect([batches, statements]).toEqual([1, 4]);
    expect(entries).toHaveLength(6);
    expect(entries.every((e) => e.ratings.length === 1 && e.photos.length === 1)).toBe(true);
  });

  it('un account ha un tetto di ricordi, e il server lo applica anche in simultanea', async () => {
    const id = (await amica.json<{ user: { id: string } }>('/api/me')).body.user.id;
    const now = new Date().toISOString();
    // 1.498 ricordi già presenti (scritti direttamente: dall'app servirebbero giorni).
    const stmts: D1PreparedStatement[] = [];
    for (let i = 1; i <= MAX_ENTRIES_PER_USER - 2; i++)
      stmts.push(h.env.DB.prepare(`INSERT INTO diary_entries (id, number, seq, owner_id, date_precision, participants, created_by, created_at, updated_at) VALUES (?1, ?2, ?2, ?3, 'unknown', '[]', ?3, ?4, ?4)`).bind(crypto.randomUUID(), i, id, now));
    for (let i = 0; i < stmts.length; i += 100) await h.env.DB.batch(stmts.slice(i, i + 100));
    const res = await Promise.all([2000, 2001, 2002, 2003].map((n) => create(amica, { number: n })));
    expect(res.map((r) => r.status).sort()).toEqual([201, 201, 413, 413]);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_entries WHERE owner_id = ?1').bind(id).first<{ n: number }>())!.n).toBe(MAX_ENTRIES_PER_USER);
    // Il tetto è per account: gli altri continuano a scrivere.
    expect((await create(owner, { number: 1 })).status).toBe(201);
  });

  it('cancellando l’account di chi ha scritto, i suoi ricordi spariscono per tutti; quelli degli altri restano', async () => {
    const e = (await create(amica, { number: 1, customTitle: 'Ricordo di amica' })).body;
    await befriend(owner, 'pietro', amica, 'amica');
    await shareMemory(amica, e.id, ['pietro'], [owner]);
    await create(owner, { number: 1, customTitle: 'Ricordo mio' });
    expect(await list(owner)).toHaveLength(2);
    await amica.json('/api/me', { method: 'DELETE' });
    const entries = await list(owner);
    expect(entries.map((x) => x.customTitle)).toEqual(['Ricordo mio']);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_entries').first<{ n: number }>())!.n).toBe(1);
  });

  it('voci di prima degli account personali: restano di chi le ha scritte; quelle senza autore non le vede nessuno', async () => {
    const id = (await owner.json<{ user: { id: string } }>('/api/me')).body.user.id;
    const now = new Date().toISOString();
    // Come le lascia la migrazione 0005: con autore → di quell'autore; senza autore → senza proprietario.
    await h.env.DB.batch([
      h.env.DB.prepare(`INSERT INTO diary_entries (id, number, seq, owner_id, custom_title, date_precision, participants, created_by, created_at, updated_at) VALUES ('11111111-1111-4111-8111-111111111111', 1, 1, ?1, 'Di Pietro', 'unknown', '[]', ?1, ?2, ?2)`).bind(id, now),
      h.env.DB.prepare(`INSERT INTO diary_entries (id, number, custom_title, date_precision, participants, created_by, created_at, updated_at) VALUES ('22222222-2222-4222-8222-222222222222', 2, 'Di un account cancellato', 'unknown', '[]', NULL, ?1, ?1)`).bind(now),
    ]);
    expect((await list(owner)).map((e) => e.customTitle)).toEqual(['Di Pietro']);
    expect(await list(amica)).toEqual([]);
    for (const b of [owner, amica]) expect((await b.json('/api/diary/22222222-2222-4222-8222-222222222222', { method: 'DELETE' })).status).toBe(404);
    // Il numero tecnico occupato dalla voce senza proprietario non blocca nessuno: il server usa il primo libero.
    expect((await create(owner, { number: 2 })).status).toBe(201);
    expect((await create(amica, { number: 2 })).status).toBe(201);
    expect((await h.env.DB.prepare('SELECT count(DISTINCT number) AS n FROM diary_entries').first<{ n: number }>())!.n).toBe(4);
  });
});

describe('schema D1', () => {
  it('si crea da zero, con chiavi esterne attive e i vincoli principali', async () => {
    const tables = (await h.env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name`).all<{ name: string }>()).results.map((r) => r.name);
    expect(tables).toEqual(['ai_usage', 'audit_log', 'blocked_identities', 'catalog_decisions', 'catalog_lists', 'catalog_rev', 'collections', 'diary_entries', 'diary_photos', 'diary_ratings', 'friendships', 'gift_attempts', 'gift_codes', 'invites', 'members', 'memory_participants', 'notifications', 'photo_tombstones', 'rate_counters', 'recipe_proposals', 'recipes', 'seppia_recipes', 'sessions', 'site_settings', 'user_blocks', 'user_state', 'users']);
    expect((await h.env.DB.prepare('PRAGMA foreign_keys').first<{ foreign_keys: number }>())!.foreign_keys).toBe(1);
    const bad = [
      `INSERT INTO diary_ratings (entry_id, participant, score, updated_at) VALUES ('00000000-0000-4000-8000-000000000000', 'X', 5, 'now')`, // voce inesistente
      `INSERT INTO members (user_id, email, role, created_at) VALUES ('00000000-0000-4000-8000-000000000000', 'a@b.it', 'owner', 'now')`, // utente inesistente
      `INSERT INTO recipes (id, status, origin, data, updated_at) VALUES ('x', 'active', 'custom', '{"title":"x"}', 'now')`, // ricetta senza forma
      `INSERT INTO recipes (id, status, origin, updated_at) VALUES ('ID Maiuscolo', 'active', 'custom', 'now')`,
      `INSERT INTO site_settings (key, value, updated_at) VALUES ('catalog_limits', '{}', 'now')`,
      `INSERT INTO invites (email, role, created_at) VALUES ('Maiuscole@Example.it', 'member', 'now')`,
      `INSERT INTO gift_codes (id, code_hmac, created_at) VALUES ('00000000-0000-4000-8000-000000000001', 'corto', 'now')`,
      // Account personali (0005)
      `UPDATE users SET username = 'Maiuscolo'`,
      `UPDATE users SET username = 'ab'`,
      `UPDATE users SET username = 'con spazio'`,
      `UPDATE users SET username = 'uguale'`, // due account, stesso username
      `INSERT INTO friendships (user_a, user_b, status, requested_by, created_at) SELECT max(id), min(id), 'pending', min(id), 'now' FROM users`, // coppia non ordinata
      `INSERT INTO friendships (user_a, user_b, status, requested_by, created_at) SELECT id, id, 'pending', id, 'now' FROM users LIMIT 1`, // con se stessi
      `INSERT INTO user_blocks (blocker_id, blocked_id, created_at) SELECT id, id, 'now' FROM users LIMIT 1`,
      `INSERT INTO memory_participants (entry_id, user_id, invited_at) SELECT '00000000-0000-4000-8000-000000000000', id, 'now' FROM users LIMIT 1`, // ricordo inesistente
      `INSERT INTO user_state (user_id, key, value, updated_at) SELECT id, 'altro', '1', 'now' FROM users LIMIT 1`,
      `INSERT INTO user_state (user_id, key, value, updated_at) SELECT id, 'shopping', 'non json', 'now' FROM users LIMIT 1`,
      `INSERT INTO notifications (user_id, kind, actor_id, created_at) SELECT id, 'pubblicità', id, 'now' FROM users LIMIT 1`,
    ];
    for (const sql of bad) await expect(h.env.DB.prepare(sql).run(), sql.slice(0, 50)).rejects.toThrow();
  });

  it('un solo regalo riscattato in tutta la vita dell’app, un solo codice valido alla volta', async () => {
    const ins = (id: string, hmac: string, extra = '') => h.env.DB.prepare(`INSERT INTO gift_codes (id, code_hmac, created_at${extra ? ', redeemed_at' : ''}) VALUES (?1, ?2, 'now'${extra})`).bind(id, hmac).run();
    await ins('00000000-0000-4000-8000-000000000001', 'a'.repeat(64));
    await expect(ins('00000000-0000-4000-8000-000000000002', 'b'.repeat(64))).rejects.toThrow(/UNIQUE/);
    await h.env.DB.prepare(`UPDATE gift_codes SET redeemed_at = 'now'`).run();
    await expect(ins('00000000-0000-4000-8000-000000000003', 'c'.repeat(64), `, 'now'`)).rejects.toThrow(/UNIQUE/);
    await expect(h.env.DB.prepare(`UPDATE gift_codes SET revoked_at = 'now'`).run()).rejects.toThrow(/CHECK/);
  });

  it('l’ultimo proprietario è protetto anche da una scrittura diretta nel database', async () => {
    await expect(h.env.DB.prepare(`UPDATE members SET role = 'member' WHERE role = 'owner'`).run()).rejects.toThrow(/last_owner/);
    await expect(h.env.DB.prepare(`DELETE FROM members WHERE role = 'owner'`).run()).rejects.toThrow(/last_owner/);
    await expect(h.env.DB.prepare(`DELETE FROM users WHERE id IN (SELECT user_id FROM members WHERE role = 'owner')`).run()).rejects.toThrow(/last_owner/);
  });

  it('una transazione (batch) che fallisce a metà non lascia nulla', async () => {
    const now = new Date().toISOString();
    await expect(
      h.env.DB.batch([
        h.env.DB.prepare(`INSERT INTO site_settings (key, value, updated_at) VALUES ('profile', '{"a":1}', ?1)`).bind(now),
        h.env.DB.prepare(`INSERT INTO site_settings (key, value, updated_at) VALUES ('non-ammessa', '{}', ?1)`).bind(now),
      ]),
    ).rejects.toThrow();
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM site_settings').first<{ n: number }>())!.n).toBe(0);
  });

  it('le migrazioni si dividono in istruzioni intere, trigger compresi', () => {
    const sql = readFileSync(join(import.meta.dirname, '..', 'migrations', '0001_init.sql'), 'utf8');
    const stmts = splitSql(sql);
    expect(stmts.filter((s) => /^CREATE TRIGGER/i.test(s))).toHaveLength(4);
    expect(stmts.every((s) => /;\s*$/.test(s))).toBe(true);
  });

  it('ogni banco di prova ha un database suo', async () => {
    const other = await createHarness();
    all.push(other);
    expect((await other.env.DB.prepare('SELECT count(*) AS n FROM users').first<{ n: number }>())!.n).toBe(0);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM users').first<{ n: number }>())!.n).toBeGreaterThan(0);
  });
});

describe('API in generale', () => {
  it('stato del servizio', async () => {
    const res = await h.browser().json<Record<string, unknown>>('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, environment: 'local', database: 'ok', photos: 'ok', login: 'configurato', gift: 'configurato' });
  });
  it('percorsi sconosciuti, metodi sbagliati, JSON rotto: errori puliti, mai dettagli interni', async () => {
    expect((await h.browser().json('/api/non-esiste')).status).toBe(404);
    expect((await owner.json('/api/diary', { method: 'PATCH', json: {} })).status).toBe(400);
    const res = await owner.fetch('/api/diary', { method: 'POST', body: '{rotto', headers: { 'content-type': 'application/json' } });
    expect(res.status).toBe(400);
    const body = await res.text();
    expect(body).not.toMatch(/at \w+ \(|SQLITE|D1_ERROR|stack/i);
    expect((await owner.fetch('/api/diary', { method: 'POST', body: 'x'.repeat(200_000), headers: { 'content-type': 'application/json' } })).status).toBe(413);
  });
  it('con APP_ORIGINS impostato l’API risponde solo su quell’indirizzo', async () => {
    const x = await createHarness({ APP_ORIGINS: 'https://www.pastata.it' });
    all.push(x);
    expect((await x.browser().fetch('/api/health')).status).toBe(403);
    expect((await x.browser().fetch('https://www.pastata.it/api/health')).status).toBe(200);
  });
  it('in produzione l’API risponde solo in HTTPS, anche senza dominio configurato', async () => {
    const x = await createHarness({ ENVIRONMENT: 'production', OIDC_TEST_ISSUER: undefined });
    all.push(x);
    expect((await x.browser().fetch('http://prova.pastata.test/api/health')).status).toBe(403);
    expect((await x.browser().fetch('https://prova.pastata.test/api/health')).status).not.toBe(403);
  });
  it('un corpo senza lunghezza dichiarata viene fermato al tetto mentre arriva', async () => {
    const chunk = new Uint8Array(40_000);
    const stream = (n: number) =>
      new ReadableStream<Uint8Array>({
        pull(controller) {
          if (n-- > 0) controller.enqueue(chunk);
          else controller.close();
        },
      });
    const req = (n: number) => new Request('https://prova.pastata.test/api/x', { method: 'POST', body: stream(n), duplex: 'half' } as RequestInit);
    expect(req(1).headers.get('content-length')).toBeNull();
    expect((await readBytes(req(2), 100_000, 'troppo')).byteLength).toBe(80_000);
    await expect(readBytes(req(50), 100_000, 'troppo')).rejects.toMatchObject({ code: 'quota' });
  });
  it('tutto ciò che non è /api va agli asset statici', async () => {
    const res = await h.browser().fetch('/ricette');
    expect(await res.text()).toBe('sito');
  });
});
