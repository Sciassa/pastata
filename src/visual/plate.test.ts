import { describe, expect, it } from 'vitest';
import catalog from '../../data/recipes.json';
import { plateSvg } from './plate';
import type { Recipe } from '../domain/schema';

const recipes = (catalog as unknown as { recipes: Recipe[] }).recipes;
const input = (r: (typeof recipes)[number]) => ({ id: r.id, shape: r.pasta.shape, sauce: r.visual.sauce, hero: r.visual.hero });

describe('illustrazioni delle ricette', () => {
  it('sono deterministiche', () => {
    expect(plateSvg(input(recipes[0]!))).toBe(plateSvg(input(recipes[0]!)));
  });
  it('sono tutte diverse tra loro e solo vettoriali, senza riferimenti esterni', () => {
    const all = recipes.map((r) => plateSvg(input(r)));
    expect(new Set(all).size).toBe(recipes.length);
    for (const s of all) {
      expect(s.startsWith('<svg')).toBe(true);
      expect(s).not.toMatch(/href=|<image|url\(|https?:\/\/(?!www\.w3\.org)/);
      expect(s.length).toBeLessThan(90_000);
    }
  });
});
