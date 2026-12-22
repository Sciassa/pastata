import { useSyncExternalStore } from 'react';

/**
 * Ogni store persistente si iscrive qui. Tutto ciò che non è dichiarato «non personale» (il tema) viene cancellato
 * quando si esce dall'account o l'account cambia: chi aggiunge uno store nuovo non deve ricordarsi di farlo.
 */
const personalStores: Array<{ key: string; clear: () => void }> = [];
const keptKeys = new Set<string>();
export const personalStoreKeys = (): string[] => personalStores.map((s) => s.key);
export const keptStoreKeys = (): ReadonlySet<string> => keptKeys;
export function clearPersonalStores() {
  for (const s of personalStores) s.clear();
}

/** Piccolo store persistente su localStorage, con notifica tra componenti e tra schede. */
export function createStore<T>(key: string, initial: T, validate?: (v: unknown) => v is T, opts: { personal?: boolean } = {}) {
  let value: T = initial;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (!validate || validate(parsed)) value = parsed as T;
    }
  } catch {
    /* storage non disponibile o dati corrotti: si riparte da zero */
  }
  const subs = new Set<() => void>();
  const emit = () => subs.forEach((s) => s());
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key !== key) return;
      try {
        const parsed = e.newValue ? (JSON.parse(e.newValue) as unknown) : initial;
        value = !validate || validate(parsed) ? (parsed as T) : initial;
      } catch {
        value = initial;
      }
      emit();
    });
  }
  const store = {
    key,
    get: () => value,
    set(next: T | ((prev: T) => T)) {
      value = typeof next === 'function' ? (next as (p: T) => T)(value) : next;
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* quota piena: lo stato resta in memoria */
      }
      emit();
    },
    clear() {
      value = initial;
      try {
        localStorage.removeItem(key);
      } catch {
        /* ignora */
      }
      emit();
    },
    subscribe(fn: () => void) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
  if (opts.personal === false) keptKeys.add(key);
  else personalStores.push(store);
  return store;
}

export function useStore<T>(store: { get: () => T; subscribe: (f: () => void) => () => void }): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
