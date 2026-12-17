import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { bootstrapOwner, createHarness, joinAs, type Browser, type Harness } from './harness';
import { MAX_ACTIVE_RECIPES, STATIC, countActive, countOwnActive, writeRecipe } from '../lib/catalog';
import { confirmSql, releaseSql, reserveSql, reserveStoredSql, reservedSql, type StaticList } from '../lib/catalog-guard';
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
const status = async () => (await h.browser().json<{ max: number; active: number; free: number; staticVersion: string; staticActive: number }>('/api/catalog/status')).body;
const rows = async () => (await h.browser().json<RecipeRow[]>('/api/catalog/rows')).body;
/** Il conteggio del server deve essere sempre quello dell'app (src/domain/reconcile.ts). */
const sameAsApp = async () => {
  const s = await status();
  expect(s.active).toBe(countActiveApp(STATIC.activeIds, await rows()));
  return s.active;
};

describe('base del catalogo', () => {
  it('l’elenco nel Worker è quello di data/recipes.json (stesso deploy, stessa versione)', () => {
    expect(staticCatalogFor(catalog.recipes)).toEqual({ version: STATIC.version, activeIds: STATIC.activeIds, archivedIds: STATIC.archivedIds });
    expect(STATIC.activeIds).toHaveLength(staticActive.length);
    expect(STATIC.activeIds.length).toBeLessThanOrEqual(MAX_ACTIVE_RECIPES);
  });
  it('stato pubblico: attive, massimo, posti liberi, versione', async () => {
    expect(await status()).toEqual({ max: 215, active: staticActive.length, free: 215 - staticActive.length, staticVersion: STATIC.version, staticActive: staticActive.length });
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

  it('modificare una statica attiva non occupa un posto', async () => {
    const before = await sameAsApp();
    expect((await put(owner, sample.id, { status: 'active', origin: 'catalog', data: { ...sample, title: 'Titolo corretto' } })).status).toBe(200);
    expect(await sameAsApp()).toBe(before);
  });

  it('archiviare o eliminare una statica libera un posto; riattivarla lo riprende', async () => {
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

describe('limite di 215', () => {
  const free = MAX_ACTIVE_RECIPES - staticActive.length;
  const fill = async () => {
    for (let i = 1; i <= free; i++) expect((await put(owner, `nuova-${i}`, { status: 'active', origin: 'custom', data: custom(i) })).status, `nuova-${i}`).toBe(200);
    expect(await sameAsApp()).toBe(MAX_ACTIVE_RECIPES);
  };

  it('si arriva a 215 e la 216ª viene rifiutata dal server', async () => {
    await fill();
    const res = await put(owner, 'nuova-999', { status: 'active', origin: 'custom', data: custom(999) });
    expect(res.status).toBe(413);
    expect(res.body.error).toMatchObject({ code: 'quota', max: 215 });
    expect(await sameAsApp()).toBe(215);
    expect((await status()).free).toBe(0);
  });

  it('a catalogo pieno: si salva archiviata, si modifica una attiva, ma non si riattiva', async () => {
    await fill();
    expect((await put(owner, 'nuova-999', { status: 'archived', origin: 'custom', data: custom(999) })).status).toBe(200);
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: { ...custom(1), title: 'Titolo rivisto' } })).status).toBe(200);
    expect((await put(owner, sample.id, { status: 'active', origin: 'catalog', data: { ...sample, title: 'Rivista' } })).status).toBe(200);
    expect((await put(owner, 'nuova-999', { status: 'active', origin: 'custom', data: custom(999) })).status).toBe(413);
    expect(await sameAsApp()).toBe(215);
  });

  it('archiviare libera davvero un posto (statica o nuova), eliminare anche', async () => {
    await fill();
    await put(owner, 'nuova-1', { status: 'archived', origin: 'custom', data: custom(1) });
    expect(await sameAsApp()).toBe(214);
    expect((await put(owner, 'nuova-998', { status: 'active', origin: 'custom', data: custom(998) })).status).toBe(200);
    expect((await put(owner, 'nuova-997', { status: 'active', origin: 'custom', data: custom(997) })).status).toBe(413);
    await put(owner, sample.id, { status: 'deleted', origin: 'catalog', data: null });
    expect((await put(owner, 'nuova-997', { status: 'active', origin: 'custom', data: custom(997) })).status).toBe(200);
    expect(await sameAsApp()).toBe(215);
    // ripristinare la statica a catalogo pieno: rifiutato
    expect((await put(owner, sample.id, { status: 'active', origin: 'catalog', data: null })).status).toBe(413);
  });

  it('due salvataggi simultanei per l’ultimo posto: ne passa uno solo', async () => {
    for (let i = 1; i < free; i++) await put(owner, `nuova-${i}`, { status: 'active', origin: 'custom', data: custom(i) });
    expect((await status()).free).toBe(1);
    const results = await Promise.all([801, 802, 803, 804].map((n) => put(owner, `nuova-${n}`, { status: 'active', origin: 'custom', data: custom(n) })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 413)).toHaveLength(3);
    expect(await sameAsApp()).toBe(215);
  });

  it('il conteggio non si fida del browser: scrivere direttamente nel database oltre il tetto non passa dalla funzione', async () => {
    const uid = (await owner.json<{ user: { id: string } }>('/api/me')).body.user.id;
    // tetto abbassato alla situazione attuale: nessun posto libero
    const now = await countActive(h.env);
    await expect(writeRecipe(h.env, { id: 'nuova-1', status: 'active', origin: 'custom', data: custom(1) }, uid, now)).rejects.toThrow(/pieno/);
    await writeRecipe(h.env, { id: 'nuova-1', status: 'active', origin: 'custom', data: custom(1) }, uid, now + 1);
    expect(await countActive(h.env)).toBe(now + 1);
  });

  it('catalogo statico aggiornato con ricette nuove già presenti: il conteggio resta coerente', async () => {
    // Una ricetta "custom" il cui id entra poi nel catalogo statico non viene contata due volte.
    await h.env.DB.prepare(`INSERT INTO recipes (id, status, origin, data, updated_at) VALUES (?1, 'active', 'custom', NULL, ?2)`).bind(sample.id, new Date().toISOString()).run();
    expect(await sameAsApp()).toBe(staticActive.length);
  });

  it('una riga "custom" archiviata con l’id di una statica non la spegne: il sito la ignora e la statica conta', async () => {
    await h.env.DB.prepare(`INSERT INTO recipes (id, status, origin, data, updated_at) VALUES (?1, 'archived', 'custom', NULL, ?2)`).bind(sample.id, new Date().toISOString()).run();
    expect(await sameAsApp()).toBe(staticActive.length);
  });
});

/**
 * M09.1 — Il tetto durante una pubblicazione. Il Worker di questi test ha il proprio elenco (213 statiche attive);
 * la «versione nuova» è un elenco diverso prenotato nel database, come fa scripts/ops/deploy-flow.ts prima di pubblicare.
 */
describe('tetto di 215 mentre si pubblica un catalogo nuovo', () => {
  const free = MAX_ACTIVE_RECIPES - staticActive.length;
  const grown = (extra: number, version = 'nuovo-catalogo'): StaticList => ({
    version,
    activeIds: [...STATIC.activeIds, ...Array.from({ length: extra }, (_, i) => `statica-nuova-${i + 1}`)],
    archivedIds: STATIC.archivedIds,
  });
  /** Come la pubblicazione: una sola istruzione, poi si rilegge se la prenotazione è in vigore. */
  const reserve = async (list: StaticList, token = `t-${Math.random()}`) => {
    await h.env.DB.prepare(reserveSql(list, token)).run();
    return (await h.env.DB.prepare(reservedSql(list.version, token)).all()).results.length === 1;
  };
  const under = async (list: StaticList) => countActiveApp(list.activeIds, await rows());
  const fillCustom = async () => {
    for (let i = 1; i <= free; i++) expect((await put(owner, `nuova-${i}`, { status: 'active', origin: 'custom', data: custom(i) })).status).toBe(200);
  };

  it('213 statiche + 2 nuove attive = 215: una versione con 215 statiche NON si può prenotare; nulla viene archiviato da solo', async () => {
    expect(free).toBeGreaterThan(0);
    await fillCustom();
    expect(await sameAsApp()).toBe(215);
    const next = grown(free);
    expect(next.activeIds).toHaveLength(215);
    expect(await under(next)).toBe(215 + free); // senza protezione il sito ne avrebbe 217
    expect(await reserve(next)).toBe(false);
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM catalog_lists').first<{ n: number }>())!.n).toBe(0);
    // le ricette del pannello sono rimaste com'erano
    expect((await rows()).filter((r) => r.origin === 'custom' && r.status === 'active')).toHaveLength(free);
    // decisione esplicita del proprietario: ne archivia quante servono, e allora la pubblicazione passa
    for (let i = 1; i < free; i++) await put(owner, `nuova-${i}`, { status: 'archived', origin: 'custom', data: custom(i) });
    expect(await reserve(next)).toBe(false); // ne manca ancora una
    await put(owner, `nuova-${free}`, { status: 'archived', origin: 'custom', data: custom(free) });
    expect(await reserve(next)).toBe(true);
    expect(await under(next)).toBe(215);
  });

  it('con una versione prenotata il pannello rispetta anche il suo elenco (intervallo fra controllo e pubblicazione)', async () => {
    const next = grown(free);
    expect(await reserve(next)).toBe(true);
    // per questo Worker ci sarebbero posti liberi, per la versione in arrivo no
    expect(await countOwnActive(h.env)).toBe(staticActive.length);
    expect(await status()).toMatchObject({ active: 215, free: 0 });
    const res = await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: custom(1) });
    expect(res.status).toBe(413);
    expect(res.body.error?.code).toBe('quota');
    // archiviata si salva; riattivarla no; modificare una statica attiva sì
    expect((await put(owner, 'nuova-1', { status: 'archived', origin: 'custom', data: custom(1) })).status).toBe(200);
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: custom(1) })).status).toBe(413);
    expect((await put(owner, sample.id, { status: 'active', origin: 'catalog', data: { ...sample, title: 'Rivista' } })).status).toBe(200);
    // archiviare una statica presente in entrambi gli elenchi libera un posto in entrambi
    expect((await put(owner, sample.id, { status: 'archived', origin: 'catalog', data: null })).status).toBe(200);
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: custom(1) })).status).toBe(200);
    expect(await under(next)).toBe(215);
    expect((await put(owner, 'nuova-2', { status: 'active', origin: 'custom', data: custom(2) })).status).toBe(413);
  });

  it('prenotazione e salvataggi nello stesso istante: nessun ordine porta un elenco in vigore oltre 215', async () => {
    for (let round = 0; round < 6; round++) {
      h = await createHarness();
      all.push(h);
      owner = await bootstrapOwner(h);
      // versione nuova con una statica in più: resta UN posto se la prenotazione passa
      const next = grown(1, `gara-${round}`);
      const writers = [1, 2, 3].map((n) => () => put(owner, `nuova-${n}`, { status: 'active', origin: 'custom', data: custom(n) }));
      const jobs: Array<() => Promise<unknown>> = round % 2 ? [() => reserve(next, 'gara'), ...writers] : [...writers.slice(0, 2), () => reserve(next, 'gara'), writers[2]!];
      await Promise.all(jobs.map((j) => j()));
      const reserved = (await h.env.DB.prepare(reservedSql(next.version, 'gara')).all()).results.length === 1;
      // lo stato pubblico riporta il conteggio che vincola: il più alto fra l'elenco di questo Worker e quelli in vigore
      expect((await status()).active).toBe(Math.max(await under(grown(0)), reserved ? await under(next) : 0));
      expect(await under(grown(0))).toBeLessThanOrEqual(215);
      if (reserved) expect(await under(next)).toBeLessThanOrEqual(215);
      // e in ogni caso: se la versione nuova non è prenotata, pubblicarla resta vietato finché non ci sta
      else expect(await under(next)).toBeGreaterThan(215);
    }
  });

  it('stesso id: una ricetta del pannello non viene nascosta da una statica in arrivo, e non può prenderne l’id', async () => {
    expect((await put(owner, 'statica-nuova-1', { status: 'active', origin: 'custom', data: { ...custom(1), id: 'statica-nuova-1', slug: 'statica-nuova-1' } })).status).toBe(200);
    const next = grown(1);
    expect(await reserve(next)).toBe(false); // attiva: il sito mostrerebbe la statica al posto di quella del pannello
    await put(owner, 'statica-nuova-1', { status: 'archived', origin: 'custom', data: { ...custom(1), id: 'statica-nuova-1', slug: 'statica-nuova-1' } });
    expect(await reserve(next)).toBe(false); // archiviata: sparirebbe dal pannello
    await put(owner, 'statica-nuova-1', { status: 'deleted', origin: 'custom', data: null });
    expect(await reserve(next)).toBe(true); // eliminata per scelta del proprietario: via libera
    expect(await under(next)).toBe(staticActive.length + 1); // l'id conta una volta sola
    // a prenotazione fatta, il pannello non può creare una ricetta con un id del catalogo in arrivo
    const res = await put(owner, 'statica-nuova-1', { status: 'active', origin: 'custom', data: { ...custom(1), id: 'statica-nuova-1', slug: 'statica-nuova-1' } });
    expect(res.status).toBe(400);
    expect(res.body.error?.message).toMatch(/catalogo in arrivo/);
  });

  it('statiche archiviate o eliminate dal pannello liberano posti anche per la versione nuova; quelle tolte dal catalogo non contano', async () => {
    await fillCustom();
    const next = grown(free);
    expect(await reserve(next)).toBe(false);
    // il proprietario archivia una statica ed elimina un'altra: due posti liberi anche nel catalogo nuovo (se free = 2)
    const [s1, s2] = staticActive.slice(0, 2).map((r) => r.id);
    await put(owner, s1!, { status: 'archived', origin: 'catalog', data: null });
    await put(owner, s2!, { status: 'deleted', origin: 'catalog', data: null });
    expect(await under(next)).toBe(215 + free - 2);
    if (free <= 2) expect(await reserve(next)).toBe(true);
    // una statica con modifiche dal pannello che il catalogo nuovo archivia: la riga resta, ma non conta più
    const kept = staticActive[5]!.id;
    await put(owner, kept, { status: 'active', origin: 'catalog', data: { ...staticActive[5]!, title: 'Modificata dal pannello' } });
    const shrunk: StaticList = { version: 'ritiro', activeIds: STATIC.activeIds.filter((id) => id !== kept), archivedIds: [...STATIC.archivedIds, kept] };
    expect(await under(shrunk)).toBe((await under({ ...shrunk, activeIds: STATIC.activeIds })) - 1);
  });

  it('pubblicazione riuscita, annullata, e ritorno a una versione precedente', async () => {
    const now = new Date().toISOString();
    const base: StaticList = { version: STATIC.version, activeIds: STATIC.activeIds, archivedIds: STATIC.archivedIds };
    const run = async (sql: string | string[]) => {
      for (const q of [sql].flat()) await h.env.DB.prepare(q).run();
    };
    const enforced = async () => (await h.env.DB.prepare('SELECT version FROM catalog_lists WHERE enforced = 1 ORDER BY version').all<{ version: string }>()).results.map((r) => r.version);
    expect(await reserve(base)).toBe(true);
    await run(confirmSql(base.version, now));
    // pubblicazione annullata (deploy fallito o tornato indietro): l'elenco prenotato esce dal vincolo
    const next = grown(free);
    expect(await reserve(next)).toBe(true);
    expect(await enforced()).toEqual([base.version, next.version].sort());
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: custom(1) })).status).toBe(413);
    await run(releaseSql(next.version));
    expect(await enforced()).toEqual([base.version]);
    expect((await put(owner, 'nuova-1', { status: 'active', origin: 'custom', data: custom(1) })).status).toBe(200);
    // ora la versione nuova non ci sta più: nemmeno riprendendola dall'archivio
    await run(reserveStoredSql(next.version, 'ritorno'));
    expect(await enforced()).toEqual([base.version]);
    // il proprietario libera il posto: la prenotazione passa, la conferma lascia in vigore un solo elenco
    await put(owner, 'nuova-1', { status: 'archived', origin: 'custom', data: custom(1) });
    await run(reserveStoredSql(next.version, 'ritorno'));
    expect(await enforced()).toEqual([base.version, next.version].sort());
    await run(confirmSql(next.version, now));
    expect(await enforced()).toEqual([next.version]);
    // tornare alla versione precedente: è sempre possibile se le attive ci stanno (qui sì: ha meno statiche)
    await run(reserveStoredSql(base.version, 'indietro'));
    expect(await enforced()).toEqual([base.version, next.version].sort());
    // la conferma di una versione non prenotata non spegne nulla
    await run(confirmSql('mai-vista', now));
    expect(await enforced()).toEqual([base.version, next.version].sort());
  });

  it('identificativi e versioni strani non entrano nell’istruzione', () => {
    expect(() => reserveSql({ version: "x'; DROP TABLE recipes; --", activeIds: [], archivedIds: [] }, 't')).toThrow();
    expect(() => reserveSql({ version: 'ok', activeIds: ["a'b"], archivedIds: [] }, 't')).toThrow();
  });
});

describe('impostazioni, raccolte, decisioni, proposte', () => {
  it('dedica e storia sono private; categorie, profilo e in evidenza pubblici', async () => {
    await owner.json('/api/settings/dedication', { method: 'PUT', json: { value: { text: 'privata' } } });
    await owner.json('/api/settings/story', { method: 'PUT', json: { value: { text: 'storia' } } });
    await owner.json('/api/settings/profile', { method: 'PUT', json: { value: { owner: 'Seppia' } } });
    expect(Object.keys((await h.browser().json<Record<string, unknown>>('/api/settings')).body)).toEqual(['profile']);
    const outsider = h.browser();
    await outsider.login('prova-estraneo');
    expect(Object.keys((await outsider.json<Record<string, unknown>>('/api/settings')).body)).toEqual(['profile']);
    const amica = await joinAs(h, owner, 'prova-amica', 'member');
    expect(Object.keys((await amica.json<Record<string, unknown>>('/api/settings')).body).sort()).toEqual(['dedication', 'profile', 'story']);
    expect((await owner.json('/api/settings/catalog_limits', { method: 'PUT', json: { value: {} } })).status).toBe(400);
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
