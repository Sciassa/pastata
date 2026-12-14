import type { Ingredient, Unit } from './schema';
import { shoppingCategory } from './ingredients';

/**
 * Ricalcolo delle porzioni.
 * - g/ml/pz: lineare, con arrotondamenti da cucina.
 * - spezie in cucchiaini e pizzichi: crescono meno che linearmente (un pizzico resta un pizzico).
 * - q.b.: invariato.
 */
const NON_SCALING: Unit[] = ['qb', 'pizzico'];
const COUNTABLE: Unit[] = ['pz', 'spicchio', 'foglia', 'rametto', 'fetta', 'ciuffo', 'manciata', 'scatola', 'vasetto', 'bicchiere', 'cm'];

function roundKitchen(v: number, unit: Unit): number {
  if (unit === 'g' || unit === 'ml') {
    if (v < 10) return Math.max(1, Math.round(v));
    if (v < 100) return Math.round(v / 5) * 5;
    return Math.round(v / 10) * 10;
  }
  if (unit === 'kg' || unit === 'l') return Math.round(v * 20) / 20;
  if (unit === 'spicchio' || unit === 'foglia' || unit === 'rametto' || unit === 'ciuffo') {
    return Math.max(1, Math.round(v));
  }
  // cucchiai, pezzi, fette…: al mezzo più vicino, mai sotto ¼.
  return Math.max(0.25, Math.round(v * 2) / 2 || 0.25);
}

export function scaleIngredient(ing: Ingredient, factor: number): Ingredient {
  if (ing.qty === null || NON_SCALING.includes(ing.unit) || factor === 1) return ing;
  const isSpice = shoppingCategory(ing.name) === 'Spezie ed erbe' && (ing.unit === 'cucchiaino' || ing.unit === 'cucchiaio');
  const f = isSpice && factor > 1 ? 1 + (factor - 1) * 0.75 : factor;
  return { ...ing, qty: roundKitchen(ing.qty * f, ing.unit) };
}

export function scaleIngredients(list: Ingredient[], baseServings: number, servings: number): Ingredient[] {
  const factor = servings / baseServings;
  return list.map((i) => scaleIngredient(i, factor));
}

const FRACTIONS: Array<[number, string]> = [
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

/** "180 g", "1 ½ cucchiai", "2 spicchi", "q.b." */
export function formatQuantity(qty: number | null, unit: Unit): string {
  if (unit === 'qb' || qty === null) return 'q.b.';
  if (unit === 'g' && qty >= 1000) return `${formatNumber(qty / 1000)} kg`;
  if (unit === 'ml' && qty >= 1000) return `${formatNumber(qty / 1000)} l`;
  if (unit === 'g' || unit === 'ml' || unit === 'kg' || unit === 'l' || unit === 'cm') return `${formatNumber(qty)} ${unit}`;
  if (unit === 'pz') return formatNumber(qty);
  const p = PLURAL[unit];
  if (!p) return `${formatNumber(qty)} ${unit}`;
  return `${formatNumber(qty)} ${qty > 1 ? p[1] : p[0]}`;
}
