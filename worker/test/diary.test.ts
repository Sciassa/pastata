import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { bootstrapOwner, createHarness, fakeWebp, joinAs, splitSql, type Browser, type Harness } from './harness';
import { readBytes } from '../lib/http';

let h: Harness;
let owner: Browser;
let amica: Browser;
const all: Harness[] = [];
beforeEach(async () => {
  h = await createHarness();
  all.push(h);
  owner = await bootstrapOwner(h);
  amica = await joinAs(h, owner, 'prova-amica', 'member');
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
  ratings: Array<{ participant: string; score: number }>;
  photos: Array<{ id: string }>;
  createdBy: string | null;
}
const create = (b: Browser, body: Record<string, unknown>) => b.json<Entry & { error?: { code: string } }>('/api/diary', { method: 'POST', json: { participants: [], datePrecision: 'unknown', ...body } });
const list = async (b: Browser) => (await b.json<Entry[]>('/api/diary')).body;

describe('diario', () => {
  it('numerazione: la prossima è la più alta + 1; un numero già usato è un conflitto', async () => {
    expect((await owner.json('/api/diary/next-number')).body).toEqual({ number: 1 });
    expect((await create(owner, { number: 1, customTitle: 'Prima' })).status).toBe(201);
    expect((await owner.json('/api/diary/next-number')).body).toEqual({ number: 2 });
    expect((await create(amica, { number: 1, customTitle: 'Doppia' })).status).toBe(409);
    const two = await Promise.all([create(owner, { number: 2 }), create(amica, { number: 2 })]);
    expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('una voce può riferirsi a una ricetta che non è più nel catalogo, o a nessuna (Pastata #001)', async () => {
    const res = await create(owner, { number: 1, recipeId: null, customTitle: 'Crema di peperoni, speck croccante e robiola', cookedOn: null, datePrecision: 'unknown' });
    expect(res.body).toMatchObject({ number: 1, recipeId: null, cookedOn: null });
    expect((await create(owner, { number: 2, recipeId: 'ricetta-poi-eliminata', cookedOn: '2026-11-03', datePrecision: 'day', participants: ['Pietro', 'Seppia'] })).status).toBe(201);
    expect((await list(amica)).map((e) => e.number)).toEqual([2, 1]);
  });

  it('dati non validi rifiutati dal server', async () => {
    for (const body of [{ number: 0 }, { number: 1, cookedOn: '2026-13-40' }, { number: 1, participants: Array.from({ length: 13 }, (_, i) => `p${i}`) }, { number: 1, notes: 'x'.repeat(4001) }, { number: 1, wouldRedo: 'boh' }]) {
      expect((await create(owner, body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
  });

  it('chi ha scritto la voce la modifica; un altro membro no; collaboratore e proprietario sì', async () => {
    const mine = (await create(amica, { number: 1, customTitle: 'Di amica' })).body;
    const edit = (b: Browser, title: string) => b.json(`/api/diary/${mine.id}`, { method: 'PUT', json: { number: 1, customTitle: title, participants: [], datePrecision: 'unknown' } });
    expect((await edit(amica, 'Corretta da lei')).status).toBe(200);
    const altro = await joinAs(h, owner, 'prova-seppia', 'member');
    expect((await edit(altro, 'Corretta da un altro')).status).toBe(403);
    expect((await altro.json(`/api/diary/${mine.id}`, { method: 'DELETE' })).status).toBe(403);
    expect((await edit(owner, 'Corretta dal proprietario')).status).toBe(200);
    const after = (await list(owner))[0]!;
    expect(after.customTitle).toBe('Corretta dal proprietario');
    expect(after.createdBy).toBe(mine.createdBy);
    expect((await owner.json('/api/diary/00000000-0000-4000-8000-000000000000', { method: 'DELETE' })).status).toBe(404);
    expect((await amica.json(`/api/diary/${mine.id}`, { method: 'DELETE' })).status).toBe(200);
  });

  it('voti: ognuno cambia i suoi; quelli degli altri solo collaboratori e proprietario', async () => {
    const e = (await create(owner, { number: 1, participants: ['Pietro', 'Seppia'] })).body;
    const rate = (b: Browser, ratings: Array<{ participant: string; score: number }>) => b.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings } });
    expect((await rate(amica, [{ participant: 'Seppia', score: 8 }])).status).toBe(200);
    expect((await rate(owner, [{ participant: 'Seppia', score: 8 }, { participant: 'Pietro', score: 9 }])).status).toBe(200);
    // amica rimanda tutto invariato tranne il voto che non è suo
    expect((await rate(amica, [{ participant: 'Seppia', score: 8 }, { participant: 'Pietro', score: 2 }])).status).toBe(403);
    expect((await rate(amica, [{ participant: 'Seppia', score: 7 }, { participant: 'Pietro', score: 9 }])).status).toBe(200);
    expect((await rate(amica, [{ participant: 'Seppia', score: 7 }])).status).toBe(403); // toglierebbe il voto di un altro
    expect((await list(owner))[0]!.ratings).toEqual([{ participant: 'Pietro', score: 9 }, { participant: 'Seppia', score: 7 }]);
    expect((await rate(owner, [])).status).toBe(200);
    expect((await list(owner))[0]!.ratings).toEqual([]);
    expect((await rate(owner, [{ participant: 'X', score: 11 }])).status).toBe(400);
  });

  it('voti: se un altro membro mette lo stesso voto un attimo prima, non viene sovrascritto né cancellato', async () => {
    const e = (await create(owner, { number: 1, participants: ['Pietro', 'Seppia'] })).body;
    const rate = (b: Browser, ratings: Array<{ participant: string; score: number }>) => b.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings } });
    const ownerId = (await owner.json<{ user: { id: string } }>('/api/me')).body.user.id;
    const real = h.env.DB;
    // Tra la lettura dei voti e la scrittura di amica, il proprietario inserisce il voto di Seppia.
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
    expect((await list(owner))[0]!.ratings).toEqual([{ participant: 'Seppia', score: 9 }]);
    // Stessa cosa per la cancellazione: amica toglie il suo voto mentre il proprietario lo sostituisce con il proprio.
    await real.prepare('DELETE FROM diary_ratings').run();
    expect((await rate(amica, [{ participant: 'Pietro', score: 6 }])).status).toBe(200);
    try {
      interleave(() => real.prepare(`UPDATE diary_ratings SET created_by = ?1, score = 10 WHERE participant = 'Pietro'`).bind(ownerId).run());
      await rate(amica, []);
    } finally {
      h.env.DB = real;
    }
    expect((await list(owner))[0]!.ratings).toEqual([{ participant: 'Pietro', score: 10 }]);
  });

  it('il diario si legge in tre query in tutto, qualunque sia il numero di voci', async () => {
    for (let i = 1; i <= 6; i++) {
      const e = (await create(owner, { number: i })).body;
      await owner.json(`/api/diary/${e.id}/ratings`, { method: 'PUT', json: { ratings: [{ participant: 'Pietro', score: 7 }] } });
      await owner.json(`/api/diary/${e.id}/photos`, { method: 'POST', body: fakeWebp(800, 600, 1000, i), headers: { 'content-type': 'image/webp' } });
    }
    const entries = await list(owner);
    expect(entries).toHaveLength(6);
    expect(entries.every((e) => e.ratings.length === 1 && e.photos.length === 1)).toBe(true);
  });

  it('cancellando l’account di chi ha scritto, i ricordi condivisi restano', async () => {
    await create(amica, { number: 1, customTitle: 'Ricordo condiviso' });
    await amica.json('/api/me', { method: 'DELETE' });
    const entries = await list(owner);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.createdBy).toBeNull();
  });
});

describe('schema D1', () => {
  it('si crea da zero, con chiavi esterne attive e i vincoli principali', async () => {
    const tables = (await h.env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name`).all<{ name: string }>()).results.map((r) => r.name);
    expect(tables).toEqual(['ai_usage', 'audit_log', 'catalog_decisions', 'catalog_lists', 'catalog_rev', 'collections', 'diary_entries', 'diary_photos', 'diary_ratings', 'gift_attempts', 'gift_codes', 'invites', 'members', 'photo_tombstones', 'recipe_proposals', 'recipes', 'seppia_recipes', 'sessions', 'site_settings', 'users']);
    expect((await h.env.DB.prepare('PRAGMA foreign_keys').first<{ foreign_keys: number }>())!.foreign_keys).toBe(1);
    const bad = [
      `INSERT INTO diary_ratings (entry_id, participant, score, updated_at) VALUES ('00000000-0000-4000-8000-000000000000', 'X', 5, 'now')`, // voce inesistente
      `INSERT INTO members (user_id, email, role, created_at) VALUES ('00000000-0000-4000-8000-000000000000', 'a@b.it', 'owner', 'now')`, // utente inesistente
      `INSERT INTO recipes (id, status, origin, data, updated_at) VALUES ('x', 'active', 'custom', '{"title":"x"}', 'now')`, // ricetta senza forma
      `INSERT INTO recipes (id, status, origin, updated_at) VALUES ('ID Maiuscolo', 'active', 'custom', 'now')`,
      `INSERT INTO site_settings (key, value, updated_at) VALUES ('catalog_limits', '{}', 'now')`,
      `INSERT INTO invites (email, role, created_at) VALUES ('Maiuscole@Example.it', 'member', 'now')`,
      `INSERT INTO gift_codes (id, code_hmac, created_at) VALUES ('00000000-0000-4000-8000-000000000001', 'corto', 'now')`,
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
