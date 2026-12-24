/**
 * Crescita del catalogo: 300, 500, 1.000 e 5.000 ricette di prova (mai salvate nel repository né pubblicate).
 * Si misura ciò che cresce con il numero: risposta pubblica del Worker, righe lette dal database, e il lavoro che il
 * sito fa per riconciliare, cercare, filtrare, ordinare ed estrarre. Le soglie sono larghe: servono a far fallire il
 * test se qualcosa diventa di colpo molto più lento, non a certificare tempi che dipendono dalla macchina.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHarness, type Harness } from './harness';
import { exampleRecipe } from '../../src/domain/personal-example';
import { PERSONAL_NUMBER_BASE } from '../../src/domain/constants';
import { reconcile, type RecipeRow } from '../../src/domain/reconcile';
import { EMPTY_FILTERS, applyFilters } from '../../src/domain/filters';
import { CatalogSchema, type Recipe } from '../../src/domain/schema';

const SIZES = [300, 500, 1000, 5000];
// Il ricettario di base così come lo carica il sito: le sole ricette attive.
const STATIC = CatalogSchema.parse(JSON.parse(readFileSync(new URL('../../data/recipes.json', import.meta.url), 'utf8'))).recipes.filter((r) => r.status === 'active');
const SHAPES = ['spaghetti', 'rigatoni', 'penne', 'fusilli', 'paccheri'] as const;
const EXTRA = ['limone', 'tonno', 'zucchine', 'pomodorini', 'ricotta', 'funghi', 'speck', 'ceci', 'gamberi', 'melanzane'];

/** Una ricetta di prova diversa dalle altre quanto basta perché ricerca e filtri abbiano qualcosa da distinguere. */
function fake(i: number): Omit<Recipe, 'id'> & { id: string } {
  const base = exampleRecipe();
  const id = `ricetta-di-prova-${String(i).padStart(5, '0')}`;
  const total = 10 + (i % 50);
  return {
    ...base,
    id,
    slug: id,
    number: PERSONAL_NUMBER_BASE + 1 + i,
    title: `Pasta di prova ${i} con ${EXTRA[i % EXTRA.length]}`,
    pasta: { shape: SHAPES[i % SHAPES.length]!, alternatives: [] },
    ingredients: [...base.ingredients, { name: EXTRA[i % EXTRA.length]!, qty: 100 + (i % 7) * 20, unit: 'g', group: 'condimento', essential: true, optional: false, pantry: false }],
    times: { prep: 5, cook: total - 5, total },
    ratings: { cost: ((i % 5) + 1) as 1, speed: total <= 20 ? 5 : total <= 25 ? 4 : total <= 30 ? 3 : total <= 40 ? 2 : 1, complexity: ((i % 4) + 1) as 1 },
    personal: { ...base.personal!, example: false },
  };
}

const all: Harness[] = [];
afterAll(async () => {
  for (const h of all) await h.dispose();
});

async function seed(h: Harness, n: number) {
  const now = '2026-12-19T10:00:00.000Z';
  for (let from = 1; from <= n; from += 40) {
    const stmts = [];
    for (let i = from; i < Math.min(from + 40, n + 1); i++) {
      const { id, ...data } = fake(i);
      stmts.push(h.env.DB.prepare("INSERT INTO recipes (id, status, origin, author, data, updated_at) VALUES (?1, 'active', 'custom', 'seppia', ?2, ?3)").bind(id, JSON.stringify(data), now));
      stmts.push(h.env.DB.prepare('INSERT INTO seppia_recipes (id, number, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)').bind(id, data.number, now));
    }
    await h.env.DB.batch(stmts);
  }
}
const ms = async <T>(fn: () => T | Promise<T>): Promise<[T, number]> => {
  const t = performance.now();
  const v = await fn();
  return [v, Math.round((performance.now() - t) * 10) / 10];
};

const report: Array<Record<string, string | number>> = [];

describe.each(SIZES)('catalogo con %i ricette dinamiche in più', (n) => {
  it(`${n}: nessun tetto, risposta pubblica, «è cambiato qualcosa?», riconciliazione, ricerca, filtri, ordinamento, estrazione`, async () => {
    const h = await createHarness();
    all.push(h);
    await seed(h, n);
    const guest = h.browser();

    // --- Worker: elenco pubblico completo ---
    const [res, tFull] = await ms(() => guest.fetch('/api/catalog/rows'));
    expect(res.status).toBe(200);
    const etag = res.headers.get('etag')!;
    const text = await res.text();
    const [rows, tParse] = await ms(() => JSON.parse(text) as RecipeRow[]);
    expect(rows).toHaveLength(n + 1); // tutte, più la ricetta di esempio: nessun limite a 215 né altrove
    expect(rows.every((r) => r.author === 'seppia' && r.data)).toBe(true);

    // --- Worker: «è cambiato qualcosa?» non rilegge le ricette ---
    const [again, t304] = await ms(() => guest.fetch('/api/catalog/rows', { headers: { 'if-none-match': etag } }));
    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
    const revRead = (await h.env.DB.prepare('SELECT rev FROM catalog_rev WHERE id = 1').all()).meta.rows_read;
    const fullRead = (await h.env.DB.prepare('SELECT id, status, origin, author, data, updated_at FROM recipes').all()).meta.rows_read;
    expect(revRead).toBe(1);
    expect(fullRead).toBe(n + 1);

    // --- una pubblicazione cambia l'etichetta: chi ha la copia vecchia la riceve nuova ---
    await h.env.DB.prepare("UPDATE recipes SET status = 'archived' WHERE id = ?1").bind(fake(1).id).run();
    const changed = await guest.fetch('/api/catalog/rows', { headers: { 'if-none-match': etag } });
    expect(changed.status).toBe(200);
    expect(changed.headers.get('etag')).not.toBe(etag);
    await changed.text();

    // --- contatori e quaderno: una sola interrogazione, non una per ricetta ---
    const [statusRes, tStatus] = await ms(() => guest.json<{ active: number }>('/api/catalog/status'));
    expect(statusRes.body.active).toBe(STATIC.length + n);

    // --- sito: riconciliazione con il ricettario di base, ricerca, filtri, ordinamento, estrazione ---
    const [merged, tReconcile] = await ms(() => reconcile(STATIC, rows));
    expect(merged.invalid).toEqual([]);
    const active = merged.recipes;
    expect(active).toHaveLength(STATIC.length + n + 1);
    expect(new Set(active.map((r) => r.id)).size).toBe(active.length);
    const none = new Set<string>();
    const sets = { favorite: none, to_try: none, cooked: none };
    // La prima ricerca prepara l'indice del testo di ogni ricetta (una volta sola); le successive lo riusano.
    const [found, tFirstSearch] = await ms(() => applyFilters(active, { ...EMPTY_FILTERS, q: 'limone' }, sets));
    expect(found.length).toBeGreaterThanOrEqual(Math.floor(n / EXTRA.length));
    const [, tSearch] = await ms(() => applyFilters(active, { ...EMPTY_FILTERS, q: 'pasta zucchine' }, sets));
    const [quick, tFilter] = await ms(() => applyFilters(active, { ...EMPTY_FILTERS, from: 'seppia', timeMax: 20, cost: [1, 2] }, sets));
    expect(quick.every((r) => r.personal && r.times.total <= 20 && r.ratings.cost <= 2)).toBe(true);
    const [sorted, tSort] = await ms(() => applyFilters(active, { ...EMPTY_FILTERS, sort: 'tempo' }, sets));
    expect(sorted).toHaveLength(active.length);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i]!.times.total).toBeGreaterThanOrEqual(sorted[i - 1]!.times.total);
    const [, tDraw] = await ms(() => {
      const picked = new Set<string>();
      for (let i = 0; i < 200; i++) picked.add(active[Math.floor(Math.random() * active.length)]!.id);
      return picked.size;
    });

    report.push({ ricette: n, 'risposta KB': Math.round(text.length / 1024), 'elenco ms': tFull, '304 ms': t304, 'righe lette 304': revRead, 'righe lette elenco': fullRead, 'parse ms': tParse, 'riconcilia ms': tReconcile, 'prima ricerca ms': tFirstSearch, 'ricerca ms': tSearch, 'filtra ms': tFilter, 'ordina ms': tSort, 'estrai×200 ms': tDraw, 'stato ms': tStatus });
    // Soglie larghe (macchina di test): un salto d'ordine di grandezza le fa scattare.
    expect(t304).toBeLessThan(500);
    expect(tFirstSearch).toBeLessThan(8000);
    expect(tSearch).toBeLessThan(500);
    expect(tFilter).toBeLessThan(1000);
    expect(tSort).toBeLessThan(1000);
    expect(tReconcile).toBeLessThan(15_000);
  }, 180_000);
});

afterAll(() => {
  // Le misure finiscono in un file fuori da git: servono a compilare docs/M10_TEST_REPORT.md, non a far passare il test.
  mkdirSync(new URL('../../test-results/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../../test-results/m10-scale.json', import.meta.url), JSON.stringify(report, null, 1));
});
