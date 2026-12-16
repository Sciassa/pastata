import type { Ingredient, Unit } from './schema';

/**
 * Ricalcolo per persone (M07).
 * Le dosi salvate sono quelle della fonte per `servings` persone e non si toccano mai: ogni vista ricalcola
 * dalla base, in modo lineare (qty × persone / base), senza arrotondare il dato. Si arrotonda solo a video
 * (formatQuantity), quindi 2 → 1 → 8 → 2 torna esattamente alla base.
 * Politiche per ingrediente:
 * - proportional (default): lineare, anche gli intervalli (qty e qtyMax).
 * - toTaste: q.b. e pizzichi, invariati.
 * - asNeeded: acqua di cottura, olio per friggere: invariati.
 * - byPiece: pezzi indivisibili legati a un'unità (un tuorlo per raviolone): interi, almeno uno.
 * - byBatch: preparazioni a lotti (impasti, brodi): lineare, con avviso sui lotti per dosi grandi.
 * I tempi e le temperature non si scalano.
 */
export const SERVINGS_MIN = 1;
export const SERVINGS_MAX = 8;
export const SERVINGS_DEFAULT = 2;

export type ScalePolicy = NonNullable<Ingredient['scale']>;

export function policyOf(ing: Ingredient): ScalePolicy {
  if (ing.unit === 'qb' || ing.qty === null) return 'toTaste';
  if (ing.scale) return ing.scale;
  if (ing.unit === 'pizzico') return 'toTaste';
  return 'proportional';
}

export function clampServings(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.min(SERVINGS_MAX, Math.max(SERVINGS_MIN, Math.round(n))) : SERVINGS_DEFAULT;
}

/** Persone dalla query string (?porzioni=), con default 2. */
export function servingsFromParam(v: string | null): number {
  return v ? clampServings(Number(v)) : SERVINGS_DEFAULT;
}

export function scaleIngredient(ing: Ingredient, factor: number): Ingredient {
  const policy = policyOf(ing);
  if (factor === 1 || ing.qty === null || policy === 'toTaste' || policy === 'asNeeded') return ing;
  if (policy === 'byPiece') {
    const q = Math.max(1, Math.round(ing.qty * factor));
    return { ...ing, qty: q, ...(ing.qtyMax ? { qtyMax: Math.max(q, Math.round(ing.qtyMax * factor)) } : {}) };
  }
  if (isCountedEgg(ing)) {
    // "2 ¾ tuorli" o "¼ di uovo" non si misurano: si arrotonda al mezzo uovo, almeno mezzo.
    const half = (x: number) => Math.max(0.5, Math.round(x * 2) / 2);
    return { ...ing, qty: half(ing.qty * factor), ...(ing.qtyMax ? { qtyMax: half(ing.qtyMax * factor) } : {}) };
  }
  return { ...ing, qty: ing.qty * factor, ...(ing.qtyMax ? { qtyMax: ing.qtyMax * factor } : {}) };
}

function isCountedEgg(ing: Ingredient): boolean {
  return ing.unit === 'pz' && /\b(uov[ao]|tuorl[io]|album[ei])/i.test(ing.name);
}

export function scaleIngredients(list: Ingredient[], baseServings: number, servings: number): Ingredient[] {
  const factor = servings / baseServings;
  return list.map((i) => scaleIngredient(i, factor));
}

/** Avvisi pratici quando si cambiano molto le dosi (mai sui tempi: restano quelli della ricetta). */
export function scalingNotes(list: Ingredient[], baseServings: number, servings: number): string[] {
  const factor = servings / baseServings;
  const notes: string[] = [];
  if (factor === 1) return notes;
  const pasta = scaleIngredients(list, baseServings, servings)
    .filter((i) => i.group === 'pasta' && (i.unit === 'g' || i.unit === 'kg') && i.qty !== null)
    .reduce((s, i) => s + (i.unit === 'kg' ? i.qty! * 1000 : i.qty!), 0);
  if (list.some((i) => policyOf(i) === 'byBatch') && factor > 1.5)
    notes.push('Impasto o base fatti a lotti: con dosi grandi lavorali in più volte, mantenendo le stesse proporzioni.');
  if (pasta > 600) notes.push('Tanta pasta: serve una pentola più grande (o due) e l\'acqua impiega di più ad arrivare a bollore. Salta il condimento in due padellate se non ci sta.');
  if (list.some((i) => policyOf(i) === 'byPiece'))
    notes.push('Alcuni ingredienti vanno a pezzo intero (uno per porzione o per pezzo): restano interi.');
  return notes;
}

const FRACTIONS: Array<[number, string]> = [
  [0.125, '⅛'],
  [0.25, '¼'],
  [1 / 3, '⅓'],
  [0.5, '½'],
  [2 / 3, '⅔'],
  [0.75, '¾'],
];

export function formatNumber(v: number): string {
  const whole = Math.floor(v + 1e-9);
  const frac = v - whole;
  if (frac < 0.05) return String(whole);
  for (const [n, s] of FRACTIONS) {
    if (Math.abs(frac - n) < 0.05) return whole ? `${whole} ${s}` : s;
  }
  return v.toLocaleString('it-IT', { maximumFractionDigits: 1 });
}

const PLURAL: Partial<Record<Unit, [string, string]>> = {
  cucchiaio: ['cucchiaio', 'cucchiai'],
  cucchiaino: ['cucchiaino', 'cucchiaini'],
  spicchio: ['spicchio', 'spicchi'],
  pizzico: ['pizzico', 'pizzichi'],
  foglia: ['foglia', 'foglie'],
  rametto: ['rametto', 'rametti'],
  fetta: ['fetta', 'fette'],
  ciuffo: ['ciuffo', 'ciuffi'],
  manciata: ['manciata', 'manciate'],
  bicchiere: ['bicchiere', 'bicchieri'],
  scatola: ['scatola', 'scatole'],
  vasetto: ['vasetto', 'vasetti'],
};

/** Pesi e volumi a video: al decimo (87,5 g), interi sopra il chilo/litro convertiti (1,2 kg). */
export function formatDecimal(v: number): string {
  return (Math.round(v * 10) / 10).toLocaleString('it-IT', { maximumFractionDigits: 1 });
}

const METRIC: Unit[] = ['g', 'ml', 'kg', 'l', 'cm'];

function num(qty: number, unit: Unit): string {
  return METRIC.includes(unit) ? formatDecimal(qty) : formatNumber(qty);
}

/** "180 g", "87,5 g", "1 ½ cucchiai", "2–3 cucchiai", "2 spicchi", "q.b." */
export function formatQuantity(qty: number | null, unit: Unit, qtyMax?: number): string {
  if (unit === 'qb' || qty === null) return 'q.b.';
  const max = qtyMax && qtyMax > qty ? qtyMax : undefined;
  if ((unit === 'g' || unit === 'ml') && qty >= 1000) {
    const big = unit === 'g' ? 'kg' : 'l';
    return `${formatDecimal(qty / 1000)}${max ? '–' + formatDecimal(max / 1000) : ''} ${big}`;
  }
  const n = `${num(qty, unit)}${max ? '–' + num(max, unit) : ''}`;
  if (METRIC.includes(unit)) return `${n} ${unit}`;
  if (unit === 'pz') return n;
  const p = PLURAL[unit];
  if (!p) return `${n} ${unit}`;
  return `${n} ${(max ?? qty) > 1 ? p[1] : p[0]}`;
}
