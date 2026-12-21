import { createStore } from './storage';

/** «Cosa abbiamo in casa?»: gli ingredienti scritti e la scelta sulla dispensa di base. */
export interface PantryState {
  have: string[];
  assumeBase: boolean;
}
export const PANTRY_MAX = 12;
const EMPTY: PantryState = { have: [], assumeBase: true };
export const isPantryState = (v: unknown): v is PantryState =>
  typeof v === 'object' && v !== null && Array.isArray((v as PantryState).have) && (v as PantryState).have.every((x) => typeof x === 'string') && typeof (v as PantryState).assumeBase === 'boolean';
export const isPantryEmpty = (p: PantryState) => p.have.length === 0 && p.assumeBase;
export const cleanHave = (list: string[]) => [...new Set(list.map((s) => s.toLowerCase().trim().slice(0, 40)).filter(Boolean))].slice(0, PANTRY_MAX);

/** Sta su questo dispositivo e, per chi ha fatto l'accesso, segue l'account (`state/sync.ts`). Uscendo si cancella. */
export const pantryStore = createStore<PantryState>('pastata:pantry', EMPTY, isPantryState);
