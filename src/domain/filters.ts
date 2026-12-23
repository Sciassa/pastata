import type { Category, Diet, Recipe } from './schema';
import type { RatingKind } from './ratings';
import { fold } from './text';
import { normalizeIngredient } from './ingredients';

export type SortKey = 'numero' | 'tempo' | 'costo' | 'complessita' | 'alfabetico';

/** Lunghezza massima della ricerca. */
export const QUERY_MAX = 80;

/** Le stelle si scelgono una per una: `[1, 5]` = una stella oppure cinque. Nessuna scelta = qualsiasi valutazione. */
export type Stars = number[];
export const STAR_KINDS = ['cost', 'speed', 'complexity'] as const satisfies readonly RatingKind[];

export interface Filters {
  q: string;
  ingredients: string[];
  cost: Stars;
  speed: Stars;
  complexity: Stars;
  timeMax: number | null;
  /** Solo le ricette di Seppia (null = tutte). */
  from: 'seppia' | null;
  categories: Category[];
  diets: Diet[];
  collection: 'favorite' | 'to_try' | 'not_cooked' | null;
  sort: SortKey;
}

export const EMPTY_FILTERS: Filters = {
  q: '',
  ingredients: [],
  cost: [],
  speed: [],
  complexity: [],
  timeMax: null,
  from: null,
  categories: [],
  diets: [],
  collection: null,
  sort: 'numero',
};

const ALL_STARS: Stars = [1, 2, 3, 4, 5];
/** Solo valori da 1 a 5, senza doppioni, in ordine. */
const cleanStars = (v: unknown): Stars => (Array.isArray(v) ? ALL_STARS.filter((n) => v.includes(n)) : []);
export const toggleStar = (stars: Stars, n: number): Stars => cleanStars(stars.includes(n) ? stars.filter((x) => x !== n) : [...stars, n]);

/**
 * Fino a dicembre 2026 le stelle erano soglie: costo e complessità «fino a», velocità «almeno». Una soglia salvata o in
 * un vecchio collegamento diventa le stelle che faceva passare. Quella che le faceva passare tutte non filtrava: resta vuota.
 */
const LEGACY_STARS = {
  cost: { saved: 'costMax', param: 'costo', passes: (n: number, limit: number) => n <= limit },
  speed: { saved: 'speedMin', param: 'velocita', passes: (n: number, limit: number) => n >= limit },
  complexity: { saved: 'complexityMax', param: 'complessita', passes: (n: number, limit: number) => n <= limit },
} as const;
function fromThreshold(kind: RatingKind, limit: unknown): Stars {
  if (typeof limit !== 'number' || !ALL_STARS.includes(limit)) return [];
  const stars = ALL_STARS.filter((n) => LEGACY_STARS[kind].passes(n, limit));
  return stars.length === ALL_STARS.length ? [] : stars;
}

/** Nomi nuovi nell'indirizzo: `costo=3` in un vecchio collegamento vuol dire «fino a 3» e non deve cambiare senso. */
const STAR_PARAM: Record<RatingKind, string> = { cost: 'stelle_costo', speed: 'stelle_velocita', complexity: 'stelle_complessita' };

/**
 * Filtri salvati sul dispositivo da una versione precedente: restano solo quelli che l'interfaccia mostra ancora, e le
 * vecchie soglie diventano stelle scelte. Un filtro tolto non deve continuare a nascondere ricette senza che si possa
 * vedere né spegnere.
 */
export function currentFilters(saved: Filters): Filters {
  const old = saved as unknown as Record<string, unknown>;
  const stars = (k: RatingKind) => (k in old ? cleanStars(old[k]) : fromThreshold(k, old[LEGACY_STARS[k].saved]));
  const kept = Object.fromEntries((Object.keys(EMPTY_FILTERS) as Array<keyof Filters>).map((k) => [k, saved[k] ?? EMPTY_FILTERS[k]])) as unknown as Filters;
  return { ...kept, cost: stars('cost'), speed: stars('speed'), complexity: stars('complexity'), from: kept.from === 'seppia' ? 'seppia' : null };
}

/** Parametri di indirizzi e filtri salvati che non esistono più, o che oggi si scrivono in un altro modo. */
export const hasRetiredParams = (p: URLSearchParams): boolean =>
  p.has('spesa') || (p.has('da') && p.get('da') !== 'seppia') || STAR_KINDS.some((k) => p.has(LEGACY_STARS[k].param));

export interface CollectionState {
  favorite: Set<string>;
  to_try: Set<string>;
  cooked: Set<string>;
}

export function activeFilterCount(f: Filters): number {
  return (
    (f.q.trim() ? 1 : 0) +
    f.ingredients.length +
    f.cost.length +
    f.speed.length +
    f.complexity.length +
    (f.timeMax ? 1 : 0) +
    (f.from ? 1 : 0) +
    f.categories.length +
    f.diets.length +
    (f.collection ? 1 : 0)
  );
}

const indexCache = new WeakMap<Recipe, { title: string; text: string; ings: string[] }>();
function indexOf(r: Recipe) {
  let idx = indexCache.get(r);
  if (!idx) {
    const ings = r.ingredients.map((i) => fold(i.name));
    idx = {
      title: fold(r.title + ' ' + (r.originalTitle ?? '')),
      text: fold([r.description, r.tags.join(' '), r.cuisine, r.region ?? '', r.pasta.shape, r.source?.author ?? '', r.source?.publication ?? '', r.personal ? 'seppia ricetta di seppia' : ''].join(' ')),
      ings: [...ings, ...r.ingredients.map((i) => normalizeIngredient(i.name))],
    };
    indexCache.set(r, idx);
  }
  return idx;
}

/** Punteggio di pertinenza testuale (0 = nessuna corrispondenza). Ogni parola della query deve comparire. */
export function searchScore(r: Recipe, query: string): number {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return 1;
  const idx = indexOf(r);
  let score = 0;
  for (const w of words) {
    if (idx.title.includes(w)) score += 3;
    else if (idx.ings.some((i) => i.includes(w))) score += 2;
    else if (idx.text.includes(w)) score += 1;
    else if (String(r.number) === w.replace(/^0+/, '')) score += 4;
    else return 0;
  }
  return score;
}

export function hasIngredient(r: Recipe, wanted: string): boolean {
  const w = fold(wanted);
  const n = normalizeIngredient(wanted);
  return indexOf(r).ings.some((i) => i.includes(w) || i === n);
}

export function matches(r: Recipe, f: Filters, col?: CollectionState): boolean {
  // Una delle stelle scelte, per ciascuna scala.
  if (STAR_KINDS.some((k) => f[k].length > 0 && !f[k].includes(r.ratings[k]))) return false;
  if (f.timeMax && r.times.total > f.timeMax) return false;
  if (f.from === 'seppia' && !r.personal) return false;
  if (f.categories.length && !f.categories.includes(r.category)) return false;
  if (f.diets.length && !f.diets.every((d) => r.diets.includes(d))) return false;
  if (f.ingredients.length && !f.ingredients.every((i) => hasIngredient(r, i))) return false;
  if (f.collection && col) {
    if (f.collection === 'favorite' && !col.favorite.has(r.id)) return false;
    if (f.collection === 'to_try' && !col.to_try.has(r.id)) return false;
    if (f.collection === 'not_cooked' && col.cooked.has(r.id)) return false;
  }
  return true;
}

export function applyFilters(list: Recipe[], f: Filters, col?: CollectionState): Recipe[] {
  const q = f.q.trim();
  const scored = list
    .filter((r) => matches(r, f, col))
    .map((r) => ({ r, s: q ? searchScore(r, q) : 1 }))
    .filter((x) => x.s > 0);
  const by: Record<SortKey, (a: Recipe, b: Recipe) => number> = {
    numero: (a, b) => a.number - b.number,
    tempo: (a, b) => a.times.total - b.times.total || a.number - b.number,
    costo: (a, b) => a.ratings.cost - b.ratings.cost || a.number - b.number,
    complessita: (a, b) => a.ratings.complexity - b.ratings.complexity || a.number - b.number,
    alfabetico: (a, b) => a.title.localeCompare(b.title, 'it'),
  };
  scored.sort((x, y) => (q && f.sort === 'numero' ? y.s - x.s : 0) || by[f.sort](x.r, y.r));
  return scored.map((x) => x.r);
}

// ---------- serializzazione URL (filtri condivisibili) ----------
export function filtersToParams(f: Filters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.ingredients.length) p.set('ing', f.ingredients.join(','));
  for (const k of STAR_KINDS) if (f[k].length) p.set(STAR_PARAM[k], f[k].join(','));
  if (f.timeMax) p.set('minuti', String(f.timeMax));
  if (f.from) p.set('da', f.from);
  if (f.categories.length) p.set('cat', f.categories.join(','));
  if (f.diets.length) p.set('dieta', f.diets.join(','));
  if (f.collection) p.set('raccolta', f.collection);
  if (f.sort !== 'numero') p.set('ordine', f.sort);
  return p;
}

function int(v: string | null, min: number, max: number): number | null {
  if (!v) return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export function paramsToFilters(p: URLSearchParams, valid: { categories: readonly string[]; diets: readonly string[] }): Filters {
  const list = (k: string) => (p.get(k) ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12);
  const sort = p.get('ordine') as SortKey | null;
  const col = p.get('raccolta');
  const stars = (k: RatingKind): Stars => {
    const now = p.get(STAR_PARAM[k]);
    return now === null ? fromThreshold(k, int(p.get(LEGACY_STARS[k].param), 1, 5)) : cleanStars(now.split(',').map(Number));
  };
  return {
    q: (p.get('q') ?? '').slice(0, QUERY_MAX),
    ingredients: list('ing').map((s) => s.slice(0, 40)),
    cost: stars('cost'),
    speed: stars('speed'),
    complexity: stars('complexity'),
    timeMax: int(p.get('minuti'), 5, 120),
    from: p.get('da') === 'seppia' ? 'seppia' : null,
    categories: list('cat').filter((c) => valid.categories.includes(c)) as Category[],
    diets: list('dieta').filter((d) => valid.diets.includes(d)) as Diet[],
    collection: col === 'favorite' || col === 'to_try' || col === 'not_cooked' ? col : null,
    sort: sort && ['numero', 'tempo', 'costo', 'complessita', 'alfabetico'].includes(sort) ? sort : 'numero',
  };
}
