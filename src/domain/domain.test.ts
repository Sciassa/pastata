import { describe, expect, it } from 'vitest';
import { makeRecipe } from '@/test/fixtures';
import { scaleIngredients, formatQuantity, formatNumber, scalingNotes, servingsFromParam } from './scaling';
import { speedFromMinutes, ratingLabel } from './ratings';
import { activeFilterCount, applyFilters, currentFilters, EMPTY_FILTERS, filtersToParams, hasRetiredParams, paramsToFilters, searchScore, toggleStar, type Filters } from './filters';
import { drawRecipe, seeded } from './draw';
import { aggregate, shoppingText } from './shopping';
import { matchPantry } from './pantry';
import { normalizeIngredient, dietFlags, shoppingCategory } from './ingredients';
import { findDuplicates } from './dedup';
import { countActive, reconcile } from './reconcile';
import { canonicalUrl, counted, plural, slugify, shortHash } from './text';
import { CATEGORIES, DIETS, type Ingredient } from './schema';
import { classifyAvailability } from './availability';

describe('porzioni (M07: lineare dalla base, arrotondato solo a video)', () => {
  const ing = (name: string, qty: number | null, unit: Ingredient['unit'], extra: Partial<Ingredient> = {}): Ingredient => ({
    name, qty, unit, group: 'condimento', essential: false, optional: false, pantry: false, ...extra,
  });
  // Pasta alla cenere, dosi della fonte per 4.
  const cenere = [ing('penne', 350, 'g', { group: 'pasta' }), ing('gorgonzola dolce', 150, 'g'), ing('olive nere', 40, 'g'), ing('panna fresca', 150, 'g'), ing('sale', null, 'qb')];
  const show = (servings: number) => scaleIngredients(cenere, 4, servings).slice(0, 4).map((i) => formatQuantity(i.qty, i.unit));
  it('tabella della pasta alla cenere: 1, 2, 3, 4, 6 persone', () => {
    expect(show(1)).toEqual(['87,5 g', '37,5 g', '10 g', '37,5 g']);
    expect(show(2)).toEqual(['175 g', '75 g', '20 g', '75 g']);
    expect(show(3)).toEqual(['262,5 g', '112,5 g', '30 g', '112,5 g']);
    expect(show(4)).toEqual(['350 g', '150 g', '40 g', '150 g']);
    expect(show(6)).toEqual(['525 g', '225 g', '60 g', '225 g']);
  });
  it('2 → 1 → 8 → 2 torna esattamente alla base: si calcola sempre dalla fonte', () => {
    let view = scaleIngredients(cenere, 4, 2);
    for (const n of [1, 8, 2]) view = scaleIngredients(cenere, 4, n);
    expect(view.map((i) => i.qty)).toEqual([175, 75, 20, 75, null]);
    expect(scaleIngredients(cenere, 4, 4)).toEqual(cenere);
  });
  it('q.b., pizzichi e acqua di cottura non cambiano; unità, note e facoltativi restano', () => {
    const list = [ing('sale', null, 'qb'), ing('noce moscata', 1, 'pizzico'), ing('acqua di cottura', 1, 'bicchiere', { scale: 'asNeeded' }), ing('pinoli', 20, 'g', { optional: true, note: 'tostati' })];
    const s = scaleIngredients(list, 2, 6);
    expect(s[0]!.qty).toBeNull();
    expect(s[1]!.qty).toBe(1);
    expect(s[2]!.qty).toBe(1);
    expect(s[3]).toMatchObject({ qty: 60, unit: 'g', optional: true, note: 'tostati' });
  });
  it('intervalli: entrambi gli estremi si scalano', () => {
    const [x] = scaleIngredients([ing('olio', 2, 'cucchiaio', { qtyMax: 3 })], 2, 4);
    expect(x).toMatchObject({ qty: 4, qtyMax: 6 });
    expect(formatQuantity(x!.qty, x!.unit, x!.qtyMax)).toBe('4–6 cucchiai');
  });
  it('mezzi spicchi, mezze uova e cucchiaini frazionari si mostrano come frazioni', () => {
    const s = scaleIngredients([ing('aglio', 1, 'spicchio'), ing('uova', 1, 'pz'), ing('paprika', 1, 'cucchiaino')], 4, 2);
    expect(s.map((i) => formatQuantity(i.qty, i.unit))).toEqual(['½ spicchio', '½', '½ cucchiaino']);
    expect(formatQuantity(1.5, 'cucchiaio')).toBe('1 ½ cucchiai');
  });
  it('un tuorlo per raviolone resta intero (politica per pezzo)', () => {
    const list = [ing('tuorli', 4, 'pz', { scale: 'byPiece' }), ing('farina 00', 400, 'g', { scale: 'byBatch', component: 'impasto' })];
    const s = scaleIngredients(list, 4, 3);
    expect(s[0]!.qty).toBe(3);
    expect(scaleIngredients(list, 4, 1)[0]!.qty).toBe(1);
    expect(s[1]!.qty).toBe(300); // impasto: proporzionale, idratazione invariata
    expect(scalingNotes(list, 4, 8).join(' ')).toMatch(/lotti/);
  });
  it('uova contate a pezzi: al mezzo uovo, almeno mezzo (mai "¼ uova" o "2 ¾ tuorli")', () => {
    const list = [ing('uova', 1, 'pz'), ing('tuorli', 11, 'pz'), ing('cipolla', 1, 'pz'), ing('uova', 100, 'g')];
    const s = scaleIngredients(list, 8, 2);
    expect(s[0]!.qty).toBe(0.5); // 0,25 → almeno mezzo
    expect(s[1]!.qty).toBe(3); // 2,75 → 3
    expect(s[2]!.qty).toBe(0.25); // la cipolla si può dividere
    expect(s[3]!.qty).toBe(25); // a peso resta proporzionale
  });
  it('farine e pesi piccoli con precisione al decimo', () => {
    expect(formatQuantity(7.25, 'g')).toBe('7,3 g');
    expect(formatQuantity(1200, 'g')).toBe('1,2 kg');
    expect(formatQuantity(3, 'pz')).toBe('3');
    expect(formatQuantity(null, 'qb')).toBe('q.b.');
    expect(formatNumber(0.25)).toBe('¼');
  });
  it('persone: 1–8, default 2', () => {
    expect([null, '0', '1', '5', '8', '12', 'abc'].map(servingsFromParam)).toEqual([2, 2, 1, 5, 8, 8, 2]);
  });
});

describe('rating', () => {
  it('velocità dai minuti, con i confini della metodologia', () => {
    expect([10, 20, 21, 25, 26, 30, 31, 40, 41, 60].map(speedFromMinutes)).toEqual([5, 5, 4, 4, 3, 3, 2, 2, 1, 1]);
  });
  it('etichette leggibili', () => {
    expect(ratingLabel('cost', 1)).toBe('Estremamente economica');
    expect(ratingLabel('complexity', 4)).toBe('Tecnica delicata');
  });
});

describe('filtri e ricerca', () => {
  const a = makeRecipe({ title: 'Spaghetti al limone', ratings: { cost: 1, speed: 4, complexity: 1 }, times: { prep: 2, cook: 10, total: 14 }, category: 'cremose' });
  const b = makeRecipe({
    title: 'Rigatoni salsiccia e zucca',
    ratings: { cost: 3, speed: 2, complexity: 3 },
    times: { prep: 10, cook: 15, total: 28 },
    category: 'carne-salumi',
    diets: ['senza-lattosio'],
    ingredients: [
      { name: 'rigatoni', qty: 180, unit: 'g', group: 'pasta', essential: true, optional: false, pantry: true },
      { name: 'salsiccia', qty: 200, unit: 'g', group: 'condimento', essential: true, optional: false, pantry: false },
      { name: 'zucca', qty: 300, unit: 'g', group: 'condimento', essential: true, optional: false, pantry: false },
    ],
  });
  const list = [a, b];
  it('ricerca per nome e per ingrediente', () => {
    expect(applyFilters(list, { ...EMPTY_FILTERS, q: 'limone' }).map((r) => r.id)).toEqual([a.id]);
    expect(applyFilters(list, { ...EMPTY_FILTERS, q: 'zucca' }).map((r) => r.id)).toEqual([b.id]);
    expect(searchScore(a, 'zzz')).toBe(0);
  });
  it('filtri combinabili', () => {
    expect(applyFilters(list, { ...EMPTY_FILTERS, cost: [1, 2] })).toEqual([a]);
    expect(applyFilters(list, { ...EMPTY_FILTERS, speed: [4, 5], complexity: [1] })).toEqual([a]);
    expect(applyFilters(list, { ...EMPTY_FILTERS, timeMax: 20, categories: ['carne-salumi'] })).toEqual([]);
    expect(applyFilters(list, { ...EMPTY_FILTERS, diets: ['vegetariana'] })).toEqual([a]);
    expect(applyFilters(list, { ...EMPTY_FILTERS, ingredients: ['salsiccia'] })).toEqual([b]);
  });
  it('raccolte personali', () => {
    const col = { favorite: new Set([b.id]), to_try: new Set<string>(), cooked: new Set([a.id]) };
    expect(applyFilters(list, { ...EMPTY_FILTERS, collection: 'favorite' }, col)).toEqual([b]);
    expect(applyFilters(list, { ...EMPTY_FILTERS, collection: 'not_cooked' }, col)).toEqual([b]);
  });
  it('ordinamento per tempo', () => {
    expect(applyFilters([b, a], { ...EMPTY_FILTERS, sort: 'tempo' })).toEqual([a, b]);
  });
  it('URL condivisibili: andata e ritorno, valori invalidi scartati', () => {
    const f = { ...EMPTY_FILTERS, q: 'pesto', cost: [1, 2], categories: ['mare' as const], diets: ['vegana' as const], sort: 'tempo' as const };
    const back = paramsToFilters(filtersToParams(f), { categories: CATEGORIES, diets: DIETS });
    expect(back).toEqual(f);
    const bad = paramsToFilters(new URLSearchParams('stelle_costo=9,x&costo=9&cat=boh&ordine=x'), { categories: CATEGORIES, diets: DIETS });
    expect(bad.cost).toEqual([]);
    expect(bad.categories).toEqual([]);
    expect(bad.sort).toBe('numero');
  });
});

describe('estrazione casuale', () => {
  const pool = [makeRecipe(), makeRecipe(), makeRecipe()];
  it('pool vuoto → nessun risultato', () => {
    expect(drawRecipe([]).recipe).toBeNull();
  });
  it('evita le ripetizioni recenti quando esistono alternative', () => {
    const rng = seeded(1);
    for (let i = 0; i < 50; i++) {
      const res = drawRecipe(pool, [pool[0]!.id, pool[1]!.id], rng);
      expect(res.recipe!.id).toBe(pool[2]!.id);
    }
  });
  it('con una sola ricetta la ripete', () => {
    expect(drawRecipe([pool[0]!], [pool[0]!.id]).recipe!.id).toBe(pool[0]!.id);
  });
  it('distribuzione ragionevolmente uniforme', () => {
    const rng = seeded(42);
    const counts = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      const id = drawRecipe(pool, [], rng).recipe!.id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const c of counts.values()) expect(c).toBeGreaterThan(850);
  });
});

describe('ingredienti', () => {
  it('normalizza descrittori e sinonimi', () => {
    expect(normalizeIngredient('Parmigiano Reggiano grattugiato')).toBe('parmigiano');
    expect(normalizeIngredient("olio extravergine d'oliva")).toBe('olio extravergine di oliva');
    expect(normalizeIngredient('Pomodorini ciliegini')).toBe('pomodorini');
    expect(normalizeIngredient('Acciughe sott’olio')).toBe('acciughe');
  });
  it('categorie merceologiche', () => {
    expect(shoppingCategory('rigatoni')).toBe('Pasta e cereali');
    expect(shoppingCategory('zucchine')).toBe('Frutta e verdura');
    expect(shoppingCategory('pecorino romano')).toBe('Latticini e uova');
    expect(shoppingCategory('guanciale')).toBe('Carne e salumi');
  });
  it('preferenze alimentari senza falsi positivi', () => {
    expect(dietFlags(['cipollotto', 'pepe di Sichuan macinato']).meat).toBe(false);
    expect(dietFlags(['yogurt di soia', 'burro vegetale', 'latte di cocco']).animal).toBe(false);
    expect(dietFlags(['burro']).dairy).toBe(true);
    expect(dietFlags(['colatura di alici']).fish).toBe(true);
  });
});

describe('lista della spesa', () => {
  const a = makeRecipe();
  const b = makeRecipe({
    ingredients: [
      { name: 'Pomodorini ciliegini', qty: 0.2, unit: 'kg', group: 'condimento', essential: true, optional: false, pantry: false },
      { name: 'sale', qty: null, unit: 'qb', group: 'dispensa', essential: false, optional: false, pantry: true },
      { name: 'basilico', qty: 4, unit: 'foglia', group: 'guarnizione', essential: false, optional: false, pantry: false },
    ],
  });
  it('aggrega unità compatibili e converte kg → g', () => {
    const items = aggregate([a, b], [{ recipeId: a.id, servings: 2 }, { recipeId: b.id, servings: 2 }]);
    const pom = items.find((i) => i.key.startsWith('pomodorini'))!;
    expect(pom.qty).toBe(450);
    expect(pom.unit).toBe('g');
    expect(pom.recipes).toHaveLength(2);
    expect(items.filter((i) => i.key.startsWith('sale'))).toHaveLength(1);
  });
  it('ricalcola sulle porzioni e produce testo senza euro', () => {
    const items = aggregate([a], [{ recipeId: a.id, servings: 4 }]);
    expect(items.find((i) => i.key.startsWith('spaghetti'))!.qty).toBe(360);
    const txt = shoppingText(items);
    expect(txt).toContain('spaghetti — 360 g');
    expect(txt).not.toMatch(/€|euro/i);
  });
});

describe('cosa abbiamo in casa', () => {
  const a = makeRecipe({ title: 'Pomodorini' });
  const b = makeRecipe({
    title: 'Zucca',
    ingredients: [
      { name: 'rigatoni', qty: 180, unit: 'g', group: 'pasta', essential: true, optional: false, pantry: true },
      { name: 'zucca', qty: 300, unit: 'g', group: 'condimento', essential: true, optional: false, pantry: false },
      { name: 'salsiccia', qty: 150, unit: 'g', group: 'condimento', essential: true, optional: false, pantry: false },
    ],
  });
  it('privilegia le ricette senza ingredienti essenziali mancanti', () => {
    const res = matchPantry([b, a], ['pomodorini', 'zucca']);
    expect(res[0]!.recipe.id).toBe(a.id);
    expect(res[0]!.missingEssential).toEqual([]);
    expect(res[1]!.missingEssential).toEqual(['salsiccia']);
  });
  it('nessun ingrediente → nessun risultato', () => {
    expect(matchPantry([a, b], [])).toEqual([]);
  });
});

describe('deduplicazione', () => {
  const base = { sauce: 'rosso', techniques: ['boil', 'saute'] };
  const ing = (names: string[]) => names.map((name) => ({ name, essential: true, pantry: false }));
  it('trova URL identici, stessa fonte e quasi-duplicati', () => {
    const f = findDuplicates([
      { id: 'a', title: 'Pasta alla Nerano', url: 'https://www.x.it/nerano/?utm_source=a', authorKey: 'x', ingredients: ing(['zucchine', 'provolone del monaco', 'basilico']), ...base },
      { id: 'b', title: 'Spaghetti alla Nerano', url: 'https://x.it/nerano', authorKey: 'y', ingredients: ing(['zucchine', 'provolone del monaco', 'basilico']), ...base },
      { id: 'c', title: 'Pasta e ceci', url: 'https://z.it/ceci', authorKey: 'x', ingredients: ing(['ceci', 'rosmarino']), ...base },
    ]);
    expect(f.some((d) => d.kind === 'exact-url' && d.b === 'b')).toBe(true);
    expect(f.some((d) => d.kind === 'same-source' && d.b === 'c')).toBe(true);
    expect(f.some((d) => d.kind === 'semantic' && d.a === 'a' && d.b === 'b')).toBe(true);
  });
  it('non segnala ricette diverse che condividono qualche ingrediente', () => {
    const f = findDuplicates([
      { id: 'a', title: 'Pasta al pomodoro e basilico', url: 'https://a.it/1', authorKey: 'a', ingredients: ing(['pomodori pelati', 'basilico', 'cipolla']), ...base },
      { id: 'b', title: 'Pasta con tonno e capperi', url: 'https://b.it/2', authorKey: 'b', ingredients: ing(['tonno', 'capperi', 'pomodori pelati', 'olive']), ...base },
    ]);
    expect(f).toEqual([]);
  });
});

describe('riconciliazione catalogo statico ↔ backend', () => {
  const a = makeRecipe();
  const b = makeRecipe();
  it('tombstone, override, archivio, ricetta nuova, dati invalidi', () => {
    const custom = makeRecipe({ id: 'nuova', number: 500, title: 'Nuova' });
    const res = reconcile(
      [a, b],
      [
        { id: a.id, status: 'deleted', origin: 'catalog', data: null, updated_at: '' },
        { id: b.id, status: 'active', origin: 'catalog', data: { ...b, title: 'Modificata' }, updated_at: '' },
        { id: 'nuova', status: 'active', origin: 'custom', data: custom, updated_at: '' },
        { id: 'rotta', status: 'active', origin: 'custom', data: { title: 1 }, updated_at: '' },
      ],
    );
    expect(res.recipes.map((r) => r.title)).toEqual(['Modificata', 'Nuova']);
    expect(res.invalid).toEqual(['rotta']);
    const arch = reconcile([a], [{ id: a.id, status: 'archived', origin: 'catalog', data: null, updated_at: '' }]);
    expect(arch.recipes).toEqual([]);
    expect(arch.archived[0]!.id).toBe(a.id);
  });
  it('una scrittura diretta non pubblica candidate, non riattiva archiviate (M08)', () => {
    const arch = makeRecipe({ id: 'archiviata', number: 600 });
    const res = reconcile(
      [a],
      [
        { id: 'candidata-coda', status: 'active', origin: 'catalog', data: makeRecipe({ id: 'candidata-coda', number: 601 }), updated_at: '1' },
        { id: 'archiviata', status: 'active', origin: 'catalog', data: arch, updated_at: '2' },
        { id: a.id, status: 'active', origin: 'custom', data: { ...a, title: 'Furto di id' }, updated_at: '3' },
      ],
      { staticArchivedIds: new Set(['archiviata']) },
    );
    expect(res.recipes.map((r) => r.id)).toEqual([a.id]);
    expect(res.recipes[0]!.title).toBe(a.title);
    expect(res.archived.map((r) => r.id)).toEqual(['archiviata']);
    expect(res.invalid).toEqual(['candidata-coda', a.id]);
  });
  it('nessun numero massimo: 213 ricette di base e 40 nuove restano tutte attive (253), nell’ordine dei numeri', () => {
    const base = Array.from({ length: 213 }, (_, i) => makeRecipe({ id: `s${i}`, slug: `s${i}`, number: i + 1 }));
    const rows = Array.from({ length: 40 }, (_, i) => ({
      id: `n${i}`,
      status: 'active' as const,
      origin: 'custom' as const,
      data: makeRecipe({ id: `n${i}`, slug: `n${i}`, number: 300 + i }),
      updated_at: `2026-12-${String(1 + (i % 28)).padStart(2, '0')}`,
    }));
    const res = reconcile(base, rows);
    expect(res.recipes).toHaveLength(253);
    expect(res.archived).toHaveLength(0);
    expect(res.invalid).toEqual([]);
    expect(res.recipes.at(-1)!.id).toBe('n39');
  });
  it('ricalcola la velocità delle righe salvate con la scala precedente', () => {
    const old = makeRecipe({ id: 'vecchia', number: 501 });
    const saved = { ...old, times: { ...old.times, total: 18 }, ratings: { ...old.ratings, speed: 3 } };
    const res = reconcile([], [{ id: 'vecchia', status: 'active', origin: 'custom', data: saved, updated_at: '' }]);
    expect(res.recipes[0]!.ratings.speed).toBe(5);
  });
});

describe('testo', () => {
  it('slug, hash stabile e URL canonici', () => {
    expect(slugify('Pasta "e" patate à la Seppia!')).toBe('pasta-e-patate-a-la-seppia');
    expect(shortHash('abc')).toBe(shortHash('abc'));
    expect(canonicalUrl('https://www.tiktok.com/@a/video/1?is_from_webapp=1&sender_device=pc')).toBe('https://tiktok.com/@a/video/1');
  });
});


describe('reperibilità', () => {
  const ing = (name: string, optional = false) => ({ name, optional });
  it('spesa semplice, particolare e sperimentale, con le alternative', () => {
    expect(classifyAvailability([ing('spaghetti'), ing('aglio')]).level).toBe('A');
    const b = classifyAvailability([ing('spaghetti'), ing('gochujang')]);
    expect([b.level, b.adaptedLevel]).toEqual(['B', 'A']);
    const c = classifyAvailability([ing('noodles'), ing('aceto nero di Chinkiang')]);
    expect([c.level, c.adaptedLevel]).toEqual(['C', 'A']);
    expect(classifyAvailability([ing('kimchi di cavolo')]).adaptedLevel).toBe('B');
  });
  it('un ingrediente facoltativo o con alternativa comune nel nome non alza il livello', () => {
    expect(classifyAvailability([ing('panko', true)]).level).toBe('A');
    expect(classifyAvailability([ing('kefalotyri o pecorino grattugiato')]).level).toBe('A');
  });
  it('i filtri tolti (spesa, ricettario originale) non nascondono più ricette: né dagli indirizzi, né dai filtri salvati', () => {
    const plain = makeRecipe();
    const exotic = makeRecipe({ availability: { level: 'C', adaptedLevel: 'A', special: [] } });
    const old = new URLSearchParams('spesa=A&da=originale&minuti=120');
    expect(hasRetiredParams(old)).toBe(true);
    const f = paramsToFilters(old, { categories: [], diets: [] });
    expect(f).toEqual({ ...EMPTY_FILTERS, timeMax: 120 });
    expect(filtersToParams(f).toString()).toBe('minuti=120');
    expect(hasRetiredParams(new URLSearchParams('da=seppia&minuti=20'))).toBe(false);
    const saved = currentFilters({ ...EMPTY_FILTERS, timeMax: 120, availMax: 'A', from: 'originale' } as unknown as Filters);
    expect(saved).toEqual({ ...EMPTY_FILTERS, timeMax: 120 });
    expect(activeFilterCount(saved)).toBe(1);
    expect(applyFilters([plain, exotic], saved)).toHaveLength(2);
    // Salvati da una versione che non aveva ancora tutti i campi, oppure ancora validi
    expect(currentFilters({ ingredients: ['limone'], categories: [], from: 'seppia' } as unknown as Filters)).toEqual({ ...EMPTY_FILTERS, ingredients: ['limone'], from: 'seppia' });
  });
});

describe('conteggio delle ricette attive: uno solo per app e database', () => {
  const S = ['s1', 's2', 's3'];
  const row = (id: string, origin: 'catalog' | 'custom', status: 'active' | 'archived' | 'deleted') => ({ id, origin, status });
  it('conta statiche attive e nuove attive', () => {
    expect(countActive(S, [])).toBe(3);
    expect(countActive(S, [row('n1', 'custom', 'active'), row('n2', 'custom', 'archived')])).toBe(4);
  });
  it('una statica archiviata o eliminata non conta; modificarla non cambia il conto', () => {
    expect(countActive(S, [row('s1', 'catalog', 'archived')])).toBe(2);
    expect(countActive(S, [row('s2', 'catalog', 'deleted')])).toBe(2);
    expect(countActive(S, [row('s3', 'catalog', 'active')])).toBe(3);
  });
  it('una nuova archiviata non conta; una nuova con id statico non conta due volte', () => {
    expect(countActive(S, [row('n1', 'custom', 'archived')])).toBe(3);
    expect(countActive(S, [row('s1', 'custom', 'active')])).toBe(3);
  });
  it('coincide con il catalogo riconciliato dell’app', () => {
    const stat = S.map((id, i) => makeRecipe({ id, slug: id, number: i + 1 }));
    const rows = [
      { ...row('s1', 'catalog', 'archived'), data: null, updated_at: '2026-12-16T10:00:00Z' },
      { ...row('n1', 'custom', 'active'), data: { ...makeRecipe({ id: 'n1', slug: 'n1', number: 9 }) }, updated_at: '2026-12-16T11:00:00Z' },
    ];
    expect(reconcile(stat, rows).recipes.length).toBe(countActive(S, rows));
  });
});

describe('concordanze dei contatori', () => {
  it('uno al singolare; zero e gli altri al plurale', () => {
    expect([0, 1, 2, 21].map((n) => counted(n, 'ricordo', 'ricordi'))).toEqual(['0 ricordi', '1 ricordo', '2 ricordi', '21 ricordi']);
    expect(plural(1, 'preferita', 'preferite')).toBe('preferita');
  });
});

describe('filtri a stelle: scelte puntuali, anche multiple', () => {
  const valid = { categories: CATEGORIES, diets: DIETS };
  // tutte le 125 combinazioni di stelle
  const all = [1, 2, 3, 4, 5].flatMap((cost) => [1, 2, 3, 4, 5].flatMap((speed) => [1, 2, 3, 4, 5].map((complexity) => makeRecipe({ id: `r-${cost}${speed}${complexity}`, ratings: { cost, speed, complexity } } as never))));
  const got = (f: Partial<Filters>) => applyFilters(all, { ...EMPTY_FILTERS, ...f }).map((r) => r.id.slice(2)).sort();
  const where = (test: (c: number, s: number, x: number) => boolean) => all.map((r) => r.id.slice(2)).filter((id) => test(+id[0]!, +id[1]!, +id[2]!)).sort();

  it('una stella, più stelle, stelle non consecutive, nessuna', () => {
    expect(got({})).toHaveLength(125);
    expect(got({ cost: [3] })).toEqual(where((c) => c === 3));
    expect(got({ speed: [3, 4, 5] })).toEqual(where((_, s) => s >= 3));
    expect(got({ complexity: [1, 5] })).toEqual(where((_, __, x) => x === 1 || x === 5));
  });
  it('una qualsiasi nello stesso filtro, tutte le condizioni tra filtri diversi', () => {
    const r = got({ cost: [1, 2], speed: [4, 5], complexity: [3] });
    expect(r).toEqual(['143', '153', '243', '253']);
    expect(got({ cost: [1], timeMax: 1 })).toEqual([]);
  });
  it('si accende e si spegne un valore alla volta, senza riempire quelli in mezzo', () => {
    expect(toggleStar([], 5)).toEqual([5]);
    expect(toggleStar([5], 1)).toEqual([1, 5]);
    expect(toggleStar([1, 5], 5)).toEqual([1]);
    expect(activeFilterCount({ ...EMPTY_FILTERS, cost: [1, 5], speed: [4] })).toBe(3);
  });
  it('indirizzo: andata e ritorno', () => {
    const f = { ...EMPTY_FILTERS, cost: [1, 5], speed: [4], complexity: [2, 3] };
    const p = filtersToParams(f);
    expect(decodeURIComponent(p.toString())).toBe('stelle_costo=1,5&stelle_velocita=4&stelle_complessita=2,3');
    expect(hasRetiredParams(p)).toBe(false);
    expect(paramsToFilters(p, valid)).toEqual(f);
    expect(paramsToFilters(new URLSearchParams('stelle_costo=5,1,1,7,x,'), valid).cost).toEqual([1, 5]);
  });

  // la regola di prima, per confronto: costo e complessità «fino a», velocità «almeno»
  for (const n of [1, 2, 3, 4, 5]) {
    it(`vecchia soglia ${n}: stesse ricette di prima, da un collegamento e dalla copia salvata`, () => {
      const old = { costMax: where((c) => c <= n), speedMin: where((_, s) => s >= n), complexityMax: where((_, __, x) => x <= n) };
      const param = { costMax: 'costo', speedMin: 'velocita', complexityMax: 'complessita' };
      for (const k of ['costMax', 'speedMin', 'complexityMax'] as const) {
        const url = new URLSearchParams(`${param[k]}=${n}`);
        expect(hasRetiredParams(url)).toBe(true);
        expect(got(paramsToFilters(url, valid)), k).toEqual(old[k]);
        const saved = { q: '', ingredients: ['limone'], costMax: null, speedMin: null, complexityMax: null, timeMax: 20, from: null, categories: [], diets: [], collection: null, sort: 'numero', [k]: n };
        const f = currentFilters(saved as unknown as Filters);
        expect(Object.keys(f).sort()).toEqual(Object.keys(EMPTY_FILTERS).sort());
        expect([f.timeMax, f.ingredients]).toEqual([20, ['limone']]);
        expect(got({ ...f, timeMax: null, ingredients: [] }), k).toEqual(old[k]);
        expect(currentFilters(f)).toEqual(f);
      }
    });
  }
  it('una soglia che faceva passare tutto non lascia filtri accesi', () => {
    expect(activeFilterCount(paramsToFilters(new URLSearchParams('costo=5&velocita=1&complessita=5'), valid))).toBe(0);
  });
  it('se ci sono i nomi nuovi, quelli vecchi non contano', () => {
    expect(paramsToFilters(new URLSearchParams('costo=2&stelle_costo=4'), valid).cost).toEqual([4]);
  });
});
