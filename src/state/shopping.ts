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
export const isShoppingState = (v: unknown): v is ShoppingState =>
  typeof v === 'object' && v !== null && (['sources', 'checked', 'removed', 'manual'] as const).every((k) => Array.isArray((v as ShoppingState)[k]));
// Le liste salvate prima che esistessero «removed» e «manual» si leggono lo stesso.
const stored = (v: unknown): v is ShoppingState => typeof v === 'object' && v !== null && Array.isArray((v as ShoppingState).sources) && Array.isArray((v as ShoppingState).checked);
export const isShoppingEmpty = (s: ShoppingState) => s.sources.length + s.checked.length + s.removed.length + s.manual.length === 0;

/**
 * Lista della spesa: sta su questo dispositivo (funziona anche offline e senza account) e, per chi ha fatto l'accesso,
 * segue l'account (`state/sync.ts`). Uscendo dall'account si cancella dal dispositivo.
 */
export const shoppingStore = createStore<ShoppingState>('pastata:shopping', EMPTY, stored);

export function addToShopping(recipeId: string, servings: number) {
  shoppingStore.set((s) => ({
    ...s,
    sources: [...s.sources.filter((x) => x.recipeId !== recipeId), { recipeId, servings }],
  }));
}
