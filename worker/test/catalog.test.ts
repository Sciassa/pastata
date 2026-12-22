import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { bootstrapOwner, createHarness, joinAs, type Browser, type Harness } from './harness';
import { STATIC, countActive, writeRecipe } from '../lib/catalog';
import { idClashes, type Row, type StaticList } from '../../scripts/ops/deploy-flow';
import { countActive as countActiveApp, type RecipeRow } from '../../src/domain/reconcile';
import { staticCatalogFor } from '../../scripts/catalog/lib';

const catalog = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'data', 'recipes.json'), 'utf8')) as { recipes: Array<Record<string, unknown> & { id: string; status: string; number: number }> };
const sample = catalog.recipes.find((r) => r.status === 'active')!;
const staticActive = catalog.recipes.filter((r) => r.status === 'active');
const staticArchived = catalog.recipes.filter((r) => r.status !== 'active');

let h: Harness;
let owner: Browser;
const all: Harness[] = [];
beforeEach(async () => {
  h = await createHarness();
  all.push(h);
  owner = await bootstrapOwner(h);
});
afterAll(async () => {
  for (const x of all) await x.dispose();
});

const custom = (n: number) => ({ ...sample, id: `nuova-${n}`, slug: `nuova-${n}`, number: 900 + n, title: `Ricetta nuova ${n}` });
const put = (b: Browser, id: string, body: unknown) => b.json<{ ok?: boolean; error?: { code: string; message: string } }>(`/api/catalog/recipes/${id}`, { method: 'PUT', json: body });
const status = async () => (await h.browser().json<{ active: number; staticVersion: string; staticActive: number }>('/api/catalog/status')).body;
const allRows = async () => (await h.browser().json<RecipeRow[]>('/api/catalog/rows')).body;
/** Le righe scritte dal pannello: la ricetta di esempio di Seppia (inserita dalla migrazione 0004) è a parte. */
const rows = async () => (await allRows()).filter((r) => r.author !== 'seppia');
/** Ricette attive in un database appena creato: il ricettario di base più la ricetta di esempio. */
const BASE = staticActive.length + 1;
/** Il conteggio del server deve essere sempre quello dell'app (src/domain/reconcile.ts). */
const sameAsApp = async () => {
  const s = await status();
  expect(s.active).toBe(countActiveApp(STATIC.activeIds, await allRows()));
  return s.active;
};

describe('base del catalogo', () => {
  it('l’elenco nel Worker è quello di data/recipes.json (stesso deploy, stessa versione)', () => {
    expect(staticCatalogFor(catalog.recipes)).toEqual({ version: STATIC.version, activeIds: STATIC.activeIds, archivedIds: STATIC.archivedIds });
    expect(STATIC.activeIds).toHaveLength(staticActive.length);
  });
  it('stato pubblico: attive e versione, senza massimo né posti liberi', async () => {
    const s = await status();
    expect(s).toEqual({ active: BASE, staticVersion: STATIC.version, staticActive: staticActive.length });
    expect(JSON.stringify(s)).not.toMatch(/max|free/);
    const health = (await h.browser().json<{ catalog: Record<string, unknown> }>('/api/health')).body.catalog;
    expect(health).toEqual({ version: STATIC.version, staticActive: staticActive.length, active: BASE });
  });
});

describe('scrittura delle ricette', () => {
  it('solo il proprietario scrive; chiunque legge', async () => {
    const amica = await joinAs(h, owner, 'prova-amica', 'collaborator');
    expect((await put(amica, 'nuova-1', { status: 'active', origin: 'custom', data: custom(1) })).status).toBe(403);
    expect((await put(h.browser(), 'nuova-1', { status: 'active', origin: 'custom', data: custom(1) })).status).toBe(401);
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: custom(1) })).status).toBe(200);
    const r = await rows();
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'nuova-1', status: 'active', origin: 'custom' });
    expect((r[0]!.data as { title: string }).title).toBe('Ricetta nuova 1');
  });

  it('una ricetta che l’app non saprebbe mostrare non entra', async () => {
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: { title: 'Solo titolo' } })).status).toBe(400);
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: null })).status).toBe(400);
    expect((await put(owner, 'ID NON VALIDO', { status: 'active', origin: 'custom', data: custom(1) })).status).toBe(400);
    expect(await rows()).toHaveLength(0);
  });

  it('"catalog" vale solo per ricette statiche; "custom" non può prenderne l’id', async () => {
    expect((await put(owner, 'candidata-della-coda', { status: 'active', origin: 'catalog', data: custom(1) })).status).toBe(400);
    expect((await put(owner, sample.id, { status: 'active', origin: 'custom', data: sample })).status).toBe(400);
    expect(await rows()).toHaveLength(0);
  });

  it('modificare una statica attiva non cambia il conto', async () => {
    const before = await sameAsApp();
    expect((await put(owner, sample.id, { status: 'active', origin: 'catalog', data: { ...sample, title: 'Titolo corretto' } })).status).toBe(200);
    expect(await sameAsApp()).toBe(before);
  });

  it('archiviare o eliminare una statica la toglie dal conto; riattivarla la rimette', async () => {
    const before = await sameAsApp();
    await put(owner, sample.id, { status: 'archived', origin: 'catalog', data: null });
    expect(await sameAsApp()).toBe(before - 1);
    await put(owner, staticActive[1]!.id, { status: 'deleted', origin: 'catalog', data: null });
    expect(await sameAsApp()).toBe(before - 2);
    await put(owner, sample.id, { status: 'active', origin: 'catalog', data: null });
    expect(await sameAsApp()).toBe(before - 1);
  });

  it('una statica archiviata dalla pipeline non conta mai', async () => {
    const arch = staticArchived[0]!;
    const before = await sameAsApp();
    expect((await put(owner, arch.id, { status: 'active', origin: 'catalog', data: null })).status).toBe(200);
    expect(await sameAsApp()).toBe(before);
  });
});

describe('nessun numero massimo di ricette (M10)', () => {
  const add = (n: number) => put(owner, `nuova-${n}`, { status: 'active', origin: 'custom', data: custom(n) });

  it('la 216ª ricetta entra, e si arriva a 250 senza archiviare nulla', async () => {
    const need = 250 - BASE;
    for (let i = 1; i <= need; i++) {
      const res = await add(i);
      expect(res.status, `nuova-${i}`).toBe(200);
      if (BASE + i === 216) expect(await sameAsApp()).toBe(216);
    }
    expect(await sameAsApp()).toBe(250);
    const r = await rows();
    expect(r.filter((x) => x.status === 'active')).toHaveLength(need);
    expect(r.filter((x) => x.status !== 'active')).toHaveLength(0);
  });

  it('nessuna risposta parla più di catalogo pieno', async () => {
    for (let i = 1; i <= 216 - BASE; i++) await add(i);
    const res = await add(999);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/pieno|quota|215/);
  });

  it('oltre le 215 si archivia, si riattiva, si modifica e si elimina liberamente', async () => {
    for (let i = 1; i <= 220 - BASE; i++) await add(i);
    expect(await sameAsApp()).toBe(220);
    expect((await put(owner, 'nuova-1', { status: 'archived', origin: 'custom', data: custom(1) })).status).toBe(200);
    expect(await sameAsApp()).toBe(219);
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: { ...custom(1), title: 'Titolo rivisto' } })).status).toBe(200);
    expect((await put(owner, sample.id, { status: 'archived', origin: 'catalog', data: null })).status).toBe(200);
    expect((await put(owner, sample.id, { status: 'active', origin: 'catalog', data: null })).status).toBe(200);
    expect((await put(owner, 'nuova-2', { status: 'deleted', origin: 'custom', data: null })).status).toBe(200);
    expect(await sameAsApp()).toBe(219);
    const r = await rows();
    expect((r.find((x) => x.id === 'nuova-1')!.data as { title: string }).title).toBe('Titolo rivisto');
  });

  it('salvataggi simultanei oltre le 215: passano tutti, nessuno si perde e nessuno si duplica', async () => {
    for (let i = 1; i <= 214 - BASE; i++) await add(i);
    const results = await Promise.all([801, 802, 803, 804, 805, 806].map((n) => add(n)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(await sameAsApp()).toBe(220);
    const ids = (await rows()).map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('due salvataggi simultanei della stessa ricetta: una sola riga, vince l’ultimo, nessun doppione', async () => {
    const res = await Promise.all([1, 2, 3].map((k) => put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: { ...custom(1), title: `Versione ${k}` } })));
    expect(res.every((r) => r.status === 200)).toBe(true);
    const r = await rows();
    expect(r).toHaveLength(1);
    expect((r[0]!.data as { title: string }).title).toMatch(/^Versione [123]$/);
    expect(await sameAsApp()).toBe(BASE + 1);
  });

  it('un aggiornamento non perde dati: la ricetta salvata torna identica', async () => {
    await add(1);
    const changed = { ...custom(1), title: 'Rivista', description: 'Una descrizione nuova, più lunga di prima.' };
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: changed })).status).toBe(200);
    const saved = (await rows())[0]!.data as Record<string, unknown>;
    expect(saved.title).toBe('Rivista');
    expect(saved.description).toBe(changed.description);
    expect(saved.ingredients).toEqual(sample.ingredients);
    expect(saved.steps).toEqual(sample.steps);
  });

  it('la funzione di scrittura non ha più un tetto da ricevere', async () => {
    const uid = (await owner.json<{ user: { id: string } }>('/api/me')).body.user.id;
    expect(writeRecipe.length).toBe(3);
    const before = await countActive(h.env);
    await writeRecipe(h.env, { id: 'nuova-1', status: 'active', origin: 'custom', data: custom(1) }, uid);
    expect(await countActive(h.env)).toBe(before + 1);
  });
});

describe('identificativi: restano protetti anche senza tetto', () => {
  const clashes = async (list: StaticList) => {
    const sql = "SELECT id, json_extract(data, '$.title') AS title FROM recipes WHERE origin = 'custom' AND status <> 'deleted'";
    const found = (await h.env.DB.prepare(sql).all<Row>()).results;
    // la stessa interrogazione che fa la pubblicazione (scripts/ops/deploy-flow.ts), sul database vero di prova
    return idClashes({ query: (q) => (q === sql ? found : (() => { throw new Error(`interrogazione diversa: ${q}`); })()) }, list);
  };
  const base: StaticList = { version: STATIC.version, activeIds: STATIC.activeIds, archivedIds: STATIC.archivedIds };

  it('una ricetta creata nell’app non può prendere l’identificativo di una ricetta di base, attiva o archiviata', async () => {
    expect((await put(owner, sample.id, { status: 'active', origin: 'custom', data: sample })).status).toBe(400);
    expect((await put(owner, staticArchived[0]!.id, { status: 'active', origin: 'custom', data: { ...sample, id: staticArchived[0]!.id } })).status).toBe(400);
    expect(await rows()).toHaveLength(0);
  });

  it('un catalogo nuovo che riusa l’identificativo di una ricetta dell’app viene riconosciuto prima di pubblicare', async () => {
    await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: custom(1) });
    await put(owner, 'nuova-2', { status: 'archived', origin: 'custom', data: custom(2) });
    await put(owner, 'nuova-3', { status: 'active', origin: 'custom', data: custom(3) });
    await put(owner, 'nuova-3', { status: 'deleted', origin: 'custom', data: null });
    expect(await clashes(base)).toEqual([]);
    const next: StaticList = { version: 'prossimo', activeIds: [...STATIC.activeIds, 'nuova-1', 'nuova-3'], archivedIds: [...STATIC.archivedIds, 'nuova-2'] };
    // attiva e archiviata sono un conflitto; quella eliminata non è più sul sito e non blocca
    expect((await clashes(next)).map((c) => c.id).sort()).toEqual(['nuova-1', 'nuova-2']);
    expect((await clashes(next)).find((c) => c.id === 'nuova-1')!.title).toBe('Ricetta nuova 1');
  });

  it('se una riga dell’app finisce comunque con l’id di una ricetta di base, non conta due volte e non la spegne', async () => {
    await h.env.DB.prepare(`INSERT INTO recipes (id, status, origin, data, updated_at) VALUES (?1, 'active', 'custom', NULL, ?2)`).bind(sample.id, new Date().toISOString()).run();
    expect(await sameAsApp()).toBe(BASE);
    await h.env.DB.prepare(`UPDATE recipes SET status = 'archived' WHERE id = ?1`).bind(sample.id).run();
    expect(await sameAsApp()).toBe(BASE);
  });
});

describe('impostazioni, raccolte, decisioni, proposte', () => {
  it('categorie e in evidenza sono pubbliche; le righe di versioni precedenti (dedica, storia, profilo) restano ma non escono per nessuno', async () => {
    const at = new Date().toISOString();
    await h.env.DB.batch(
      ['dedication', 'story', 'profile'].map((k) => h.env.DB.prepare(`INSERT INTO site_settings (key, value, updated_at) VALUES (?1, '{"text":"riservata"}', ?2)`).bind(k, at)),
    );
    await owner.json('/api/settings/featured', { method: 'PUT', json: { value: { id: null } } });
    const outsider = h.browser();
    await outsider.login('prova-estraneo');
    const amica = await joinAs(h, owner, 'prova-amica', 'member');
    for (const b of [h.browser(), outsider, amica, owner]) expect(Object.keys((await b.json<Record<string, unknown>>('/api/settings')).body)).toEqual(['featured']);
    for (const k of ['dedication', 'story', 'profile', 'catalog_limits']) expect((await owner.json(`/api/settings/${k}`, { method: 'PUT', json: { value: {} } })).status, k).toBe(400);
    const kept = await h.env.DB.prepare(`SELECT count(*) AS n FROM site_settings WHERE key IN ('dedication', 'story', 'profile')`).first<{ n: number }>();
    expect(kept!.n).toBe(3);
  });

  it('le raccolte sono personali', async () => {
    const amica = await joinAs(h, owner, 'prova-amica', 'member');
    await owner.json('/api/collections', { method: 'PUT', json: { recipeId: sample.id, kind: 'favorite', on: true } });
    await owner.json('/api/collections', { method: 'PUT', json: { recipeId: sample.id, kind: 'favorite', on: true } });
    await amica.json('/api/collections', { method: 'PUT', json: { recipeId: sample.id, kind: 'to_try', on: true } });
    expect((await owner.json('/api/collections')).body).toEqual([{ recipeId: sample.id, kind: 'favorite' }]);
    expect((await amica.json('/api/collections')).body).toEqual([{ recipeId: sample.id, kind: 'to_try' }]);
    await owner.json('/api/collections', { method: 'PUT', json: { recipeId: sample.id, kind: 'favorite', on: false } });
    expect((await owner.json('/api/collections')).body).toEqual([]);
  });

  it('decisioni sulle candidate: le scrive il proprietario, la lettura pubblica non mostra le note', async () => {
    expect((await owner.json('/api/catalog/decisions', { method: 'PUT', json: { candidateId: 'M06-014', hash: 'abcdef012345', decision: 'approve', note: 'buona' } })).status).toBe(200);
    await owner.json('/api/catalog/decisions', { method: 'PUT', json: { candidateId: 'M06-014', hash: 'abcdef012345', decision: 'reject', note: null } });
    const pub = (await h.browser().json<Array<Record<string, unknown>>>('/api/catalog/decisions')).body;
    expect(pub).toHaveLength(1);
    expect(pub[0]).toMatchObject({ candidateId: 'M06-014', hash: 'abcdef012345', decision: 'reject', note: null });
    await owner.json('/api/catalog/decisions', { method: 'PUT', json: { candidateId: 'M06-015', hash: 'abcdef012345', decision: 'approve', note: 'segreta' } });
    expect(JSON.stringify((await h.browser().json('/api/catalog/decisions')).body)).not.toContain('segreta');
    expect(JSON.stringify((await owner.json('/api/catalog/decisions')).body)).toContain('segreta');
  });

  it('proposte: i membri propongono e vedono le proprie, il proprietario decide, il testo non si riscrive', async () => {
    const amica = await joinAs(h, owner, 'prova-amica', 'member');
    expect((await amica.json('/api/proposals', { method: 'POST', json: { title: 'Pasta alla Norma', sourceUrl: 'https://example.test/norma', note: 'da provare' } })).status).toBe(200);
    expect((await amica.json('/api/proposals', { method: 'POST', json: { title: 'x', sourceUrl: 'http://insicuro.test' } })).status).toBe(400);
    await owner.json('/api/proposals', { method: 'POST', json: { title: 'Proposta del proprietario' } });
    const hers = (await amica.json<Array<{ id: string; title: string; status: string }>>('/api/proposals')).body;
    expect(hers.map((p) => p.title)).toEqual(['Pasta alla Norma']);
    const allP = (await owner.json<Array<{ id: string }>>('/api/proposals')).body;
    expect(allP).toHaveLength(2);
    expect((await amica.json(`/api/proposals/${hers[0]!.id}`, { method: 'PATCH', json: { status: 'accepted', ownerNote: null } })).status).toBe(403);
    expect((await owner.json(`/api/proposals/${hers[0]!.id}`, { method: 'PATCH', json: { status: 'reviewing', ownerNote: 'la guardo' } })).status).toBe(200);
    // non più in attesa: l'autrice non può cancellarla, il proprietario sì
    expect((await amica.json(`/api/proposals/${hers[0]!.id}`, { method: 'DELETE' })).status).toBe(403);
    await expect(h.env.DB.prepare(`UPDATE recipe_proposals SET title = 'riscritta' WHERE id = ?1`).bind(hers[0]!.id).run()).rejects.toThrow(/proposal_immutable/);
    expect((await owner.json(`/api/proposals/${hers[0]!.id}`, { method: 'DELETE' })).status).toBe(200);
  });
});
