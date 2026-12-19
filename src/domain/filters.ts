import type { Category, Diet, Recipe } from './schema';
import { availabilityAtMost, type AvailabilityLevel } from './availability';
import { fold } from './text';
import { normalizeIngredient } from './ingredients';

export type SortKey = 'numero' | 'tempo' | 'costo' | 'complessita' | 'alfabetico';

/** Da dove viene una ricetta: dal ricettario preparato per il regalo, o dal quaderno di Seppia. */
export type Provenance = 'originale' | 'seppia';
export const provenanceOf = (r: Recipe): Provenance => (r.personal ? 'seppia' : 'originale');

export interface Filters {
  q: string;
  ingredients: string[];
  costMax: number | null;
  speedMin: number | null;
  complexityMax: number | null;
  timeMax: number | null;
  /** Reperibilità massima della ricetta così com'è scritta (A = solo spesa semplice). */
  availMax?: AvailabilityLevel | null;
  /** Provenienza: solo il ricettario originale oppure solo le ricette di Seppia (assente o null = tutte). */
  from?: Provenance | null;
  categories: Category[];
  diets: Diet[];
  collection: 'favorite' | 'to_try' | 'not_cooked' | null;
  sort: SortKey;
}

export const EMPTY_FILTERS: Filters = {
  q: '',
  ingredients: [],
  costMax: null,
  speedMin: null,
  complexityMax: null,
  timeMax: null,
  availMax: null,
  from: null,
  categories: [],
  diets: [],
  collection: null,
  sort: 'numero',
};

export interface CollectionState {
  favorite: Set<string>;
  to_try: Set<string>;
  cooked: Set<string>;
}

export function activeFilterCount(f: Filters): number {
  return (
    (f.q.trim() ? 1 : 0) +
    f.ingredients.length +
    (f.costMax ? 1 : 0) +
    (f.speedMin ? 1 : 0) +
    (f.complexityMax ? 1 : 0) +
    (f.timeMax ? 1 : 0) +
    (f.availMax ? 1 : 0) +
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
  if (f.costMax && r.ratings.cost > f.costMax) return false;
  if (f.speedMin && r.ratings.speed < f.speedMin) return false;
  if (f.complexityMax && r.ratings.complexity > f.complexityMax) return false;
  if (f.timeMax && r.times.total > f.timeMax) return false;
  if (f.availMax && !availabilityAtMost(r.availability.level, f.availMax)) return false;
  if (f.from && provenanceOf(r) !== f.from) return false;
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
  if (f.costMax) p.set('costo', String(f.costMax));
  if (f.speedMin) p.set('velocita', String(f.speedMin));
  if (f.complexityMax) p.set('complessita', String(f.complexityMax));
  if (f.timeMax) p.set('minuti', String(f.timeMax));
  if (f.availMax) p.set('spesa', f.availMax);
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
  return {
    q: (p.get('q') ?? '').slice(0, 80),
    ingredients: list('ing').map((s) => s.slice(0, 40)),
    costMax: int(p.get('costo'), 1, 5),
    speedMin: int(p.get('velocita'), 1, 5),
    complexityMax: int(p.get('complessita'), 1, 5),
    timeMax: int(p.get('minuti'), 5, 120),
    availMax: p.get('spesa') === 'A' || p.get('spesa') === 'B' ? (p.get('spesa') as 'A' | 'B') : null,
    from: p.get('da') === 'originale' || p.get('da') === 'seppia' ? (p.get('da') as Provenance) : null,
    categories: list('cat').filter((c) => valid.categories.includes(c)) as Category[],
    diets: list('dieta').filter((d) => valid.diets.includes(d)) as Diet[],
    collection: col === 'favorite' || col === 'to_try' || col === 'not_cooked' ? col : null,
    sort: sort && ['numero', 'tempo', 'costo', 'complessita', 'alfabetico'].includes(sort) ? sort : 'numero',
  };
}
