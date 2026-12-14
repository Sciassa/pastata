import type { Recipe } from './schema';
import { normalizeIngredient, isPasta } from './ingredients';
import { fold } from './text';

/** Ingredienti che quasi tutti hanno sempre in casa: considerati disponibili se l'opzione è attiva. */
export const BASE_PANTRY = ['sale', 'pepe', 'olio extravergine di oliva', 'aglio', 'acqua', 'acqua di cottura', 'zucchero', 'peperoncino'];

export interface PantryMatch {
  recipe: Recipe;
  have: number;
  total: number;
  ratio: number;
  missingEssential: string[];
  missing: string[];
}

function owned(name: string, have: Set<string>, assumeBase: boolean, anyPasta: boolean): boolean {
  const n = normalizeIngredient(name);
  if (assumeBase && BASE_PANTRY.includes(n)) return true;
  if (anyPasta && isPasta(n)) return true;
  const f = fold(name);
  for (const h of have) if (n === h || n.includes(h) || f.includes(h) || h.includes(n)) return true;
  return false;
}

/**
 * Ordina le ricette per compatibilità con ciò che c'è in casa:
 * meno ingredienti essenziali mancanti → percentuale disponibile più alta → meno mancanti → più semplice → più rapida → più economica.
 */
export function matchPantry(
  recipes: Recipe[],
  haveRaw: string[],
  opts: { assumeBase?: boolean; anyPasta?: boolean; limit?: number } = {},
): PantryMatch[] {
  const have = new Set(haveRaw.map((h) => normalizeIngredient(h)).filter(Boolean));
  if (have.size === 0) return [];
  const assumeBase = opts.assumeBase ?? true;
  const anyPasta = opts.anyPasta ?? true;
  const res = recipes.map((recipe) => {
    const needed = recipe.ingredients.filter((i) => !i.optional);
    const missing = needed.filter((i) => !owned(i.name, have, assumeBase, anyPasta));
    const missingEssential = missing.filter((i) => i.essential).map((i) => i.name);
    const hits = needed.length - missing.length;
    return {
      recipe,
      have: hits,
      total: needed.length,
      ratio: needed.length ? hits / needed.length : 0,
      missingEssential,
      missing: missing.map((i) => i.name),
    };
  });
  // Serve almeno un ingrediente dichiarato dall'utente, non solo dispensa e pasta.
  const relevant = res.filter((m) =>
    m.recipe.ingredients.some((i) => {
      const n = normalizeIngredient(i.name);
      return [...have].some((h) => n === h || n.includes(h) || h.includes(n)) && !isPasta(n);
    }),
  );
  relevant.sort(
    (a, b) =>
      a.missingEssential.length - b.missingEssential.length ||
      b.ratio - a.ratio ||
      a.missing.length - b.missing.length ||
      a.recipe.ratings.complexity - b.recipe.ratings.complexity ||
      b.recipe.ratings.speed - a.recipe.ratings.speed ||
      a.recipe.ratings.cost - b.recipe.ratings.cost,
  );
  return relevant.slice(0, opts.limit ?? 30);
}

/** Suggerimenti per l'autocompletamento: ingredienti normalizzati presenti nel catalogo, per frequenza. */
export function ingredientVocabulary(recipes: Recipe[]): string[] {
  const freq = new Map<string, number>();
  for (const r of recipes)
    for (const i of r.ingredients) {
      const n = normalizeIngredient(i.name);
      if (!n || isPasta(n) || BASE_PANTRY.includes(n) || n.length > 32) continue;
      freq.set(n, (freq.get(n) ?? 0) + 1);
    }
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it')).map(([n]) => n);
}
