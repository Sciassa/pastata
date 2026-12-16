import { resolveRecipeId } from './aliases';
import type { Recipe, Unit } from './schema';
import { normalizeIngredient, shoppingCategory, SHOPPING_ORDER, type ShoppingCategory } from './ingredients';
import { scaleIngredients, formatQuantity } from './scaling';

export interface ShoppingSource {
  recipeId: string;
  servings: number;
}

export interface ShoppingItem {
  key: string;
  name: string;
  qty: number | null;
  unit: Unit;
  category: ShoppingCategory;
  recipes: string[];
  pantry: boolean;
  optional: boolean;
  manual?: boolean;
}

const BASE: Partial<Record<Unit, [Unit, number]>> = { kg: ['g', 1000], l: ['ml', 1000] };

/** Aggrega gli ingredienti di più ricette. Somma solo unità compatibili; q.b. resta q.b. */
export function aggregate(recipes: Recipe[], sources: ShoppingSource[]): ShoppingItem[] {
  const map = new Map<string, ShoppingItem>();
  for (const src of sources) {
    const id = resolveRecipeId(src.recipeId);
    const r = recipes.find((x) => x.id === id);
    if (!r) continue;
    for (const ing of scaleIngredients(r.ingredients, r.servings, src.servings)) {
      const norm = normalizeIngredient(ing.name);
      if (norm === 'acqua di cottura' || norm === 'acqua') continue;
      const [unit, mul] = BASE[ing.unit] ?? [ing.unit, 1];
      // Intervalli ("2–3 cucchiai"): per la spesa conta l'estremo alto.
      const qty = ing.qty === null ? null : (ing.qtyMax ?? ing.qty) * mul;
      const summable = qty !== null && unit !== 'qb' && unit !== 'pizzico';
      const key = `${norm}|${summable ? unit : 'qb'}`;
      const prev = map.get(key);
      if (prev) {
        if (summable && prev.qty !== null) prev.qty += qty!;
        if (!prev.recipes.includes(r.id)) prev.recipes.push(r.id);
        prev.optional = prev.optional && ing.optional;
      } else {
        map.set(key, {
          key,
          name: norm === normalizeIngredient(ing.name) && ing.name.length < 40 ? ing.name : norm,
          qty: summable ? qty : null,
          unit: summable ? unit : 'qb',
          category: shoppingCategory(ing.name),
          recipes: [r.id],
          pantry: ing.pantry,
          optional: ing.optional,
        });
      }
    }
  }
  // Se lo stesso ingrediente ha sia una quantità sia un "q.b.", il q.b. è assorbito.
  for (const item of [...map.values()]) {
    if (item.unit === 'qb') {
      const norm = item.key.split('|')[0];
      if ([...map.values()].some((o) => o !== item && o.key.startsWith(norm + '|'))) map.delete(item.key);
    }
  }
  return [...map.values()].sort(
    (a, b) =>
      SHOPPING_ORDER.indexOf(a.category) - SHOPPING_ORDER.indexOf(b.category) ||
      a.name.localeCompare(b.name, 'it'),
  );
}

export function groupByCategory<T extends { category: ShoppingCategory }>(
  items: T[],
): Array<[ShoppingCategory, T[]]> {
  return SHOPPING_ORDER.map(
    (c) => [c, items.filter((i) => i.category === c)] as [ShoppingCategory, T[]],
  ).filter(([, l]) => l.length > 0);
}

/** Testo semplice per WhatsApp / appunti. */
export function shoppingText(
  items: Array<ShoppingItem & { done?: boolean }>,
  title = 'Spesa — PASTATA?!',
): string {
  const lines = [title, ''];
  for (const [cat, list] of groupByCategory(items.filter((i) => !i.done))) {
    lines.push(cat.toUpperCase());
    for (const i of list) {
      const q = i.qty === null && i.unit === 'qb' ? '' : ` — ${formatQuantity(i.qty, i.unit)}`;
      lines.push(`• ${i.name}${q}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}
