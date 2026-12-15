import { describe, expect, it } from 'vitest';
import catalog from '../../data/recipes.json';
import aliases from '../../data/aliases.json';
import { RecipeSchema, type Recipe } from './schema';
import { aliasEntries, resolveRecipeId } from './aliases';
import { aggregate } from './shopping';

const recipes: Recipe[] = (catalog as unknown as { recipes: unknown[] }).recipes.map((r) => RecipeSchema.parse(r));
const ids = new Set(recipes.map((r) => r.id));
const map = aliases as Record<string, string>;

describe('ricette accorpate (alias M04)', () => {
  it('ogni alias porta a una ricetta che esiste e non è più nel catalogo', () => {
    expect(Object.keys(map).length).toBeGreaterThan(0);
    for (const [from, to] of aliasEntries()) {
      expect(ids.has(to)).toBe(true);
      expect(ids.has(from)).toBe(false);
    }
  });

  it('un id che non è un alias resta uguale', () => {
    const any = recipes[0]!.id;
    expect(resolveRecipeId(any)).toBe(any);
    expect(resolveRecipeId('ricetta-che-non-esiste')).toBe('ricetta-che-non-esiste');
  });

  it('una lista della spesa salvata con il vecchio id usa la ricetta che resta', () => {
    const [from, to] = aliasEntries()[0]!;
    const items = aggregate(recipes, [{ recipeId: from, servings: 2 }]);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.recipes.includes(to))).toBe(true);
  });
});
