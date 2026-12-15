import { useSyncExternalStore } from 'react';

/** Piccolo store persistente su localStorage, con notifica tra componenti e tra schede. */
export function createStore<T>(key: string, initial: T, validate?: (v: unknown) => v is T) {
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
        value = e.newValue ? (JSON.parse(e.newValue) as T) : initial;
      } catch {
        value = initial;
      }
      emit();
    });
  }
  return {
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
}

export function useStore<T>(store: { get: () => T; subscribe: (f: () => void) => () => void }): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
