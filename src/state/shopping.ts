import type { Unit } from '@/domain/schema';
import type { ShoppingCategory } from '@/domain/ingredients';
import { createStore } from './storage';

export interface ShoppingState {
  sources: Array<{ recipeId: string; servings: number }>;
  checked: string[];
  removed: string[];
  manual: Array<{ key: string; name: string; qty: number | null; unit: Unit; category: ShoppingCategory }>;
}

const EMPTY: ShoppingState = { sources: [], checked: [], removed: [], manual: [] };
const valid = (v: unknown): v is ShoppingState =>
  typeof v === 'object' && v !== null && Array.isArray((v as ShoppingState).sources) && Array.isArray((v as ShoppingState).checked);

export const shoppingStore = createStore<ShoppingState>('pastata:shopping', EMPTY, valid);

export function addToShopping(recipeId: string, servings: number) {
  shoppingStore.set((s) => ({
    ...s,
    sources: [...s.sources.filter((x) => x.recipeId !== recipeId), { recipeId, servings }],
  }));
}
