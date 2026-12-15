import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { DiaryEntry } from '@/lib/backend';
import { useAuth } from './auth';

/**
 * Diario in sola memoria: i dati personali non finiscono in localStorage né nella cache del service worker.
 * Condiviso tra elenco, voce e Hall of Fame; si svuota al logout (ricarica dell'utente).
 */
interface DiaryState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  entries: DiaryEntry[];
  error: string | null;
  owner: string | null;
}
let state: DiaryState = { status: 'idle', entries: [], error: null, owner: null };
const subs = new Set<() => void>();
const set = (patch: Partial<DiaryState>) => {
  state = { ...state, ...patch };
  subs.forEach((s) => s());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export function resetDiaryCache() {
  set({ status: 'idle', entries: [], error: null, owner: null });
}

export function useDiary() {
  const { status, backend, user } = useAuth();
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  const allowed = status === 'member' && backend !== null;

  const load = useCallback(async () => {
    if (!allowed || !backend) return;
    set({ status: 'loading', error: null, owner: user?.id ?? null });
    try {
      const entries = await backend.listDiary();
      set({ status: 'ready', entries });
    } catch (e) {
      set({ status: 'error', error: e instanceof Error ? e.message : 'Errore' });
    }
  }, [allowed, backend, user?.id]);

  useEffect(() => {
    if (!allowed) {
      if (state.status !== 'idle') resetDiaryCache();
      return;
    }
    if (state.status === 'idle' || state.owner !== (user?.id ?? null)) void load();
  }, [allowed, load, user?.id]);

  const upsertLocal = useCallback((e: DiaryEntry) => {
    const others = state.entries.filter((x) => x.id !== e.id);
    set({ entries: [...others, e].sort((a, b) => b.number - a.number) });
  }, []);
  const removeLocal = useCallback((id: string) => set({ entries: state.entries.filter((x) => x.id !== id) }), []);

  return { ...s, reload: load, upsertLocal, removeLocal };
}

export function formatDiaryDate(e: Pick<DiaryEntry, 'cookedOn' | 'datePrecision'>): string {
  if (!e.cookedOn || e.datePrecision === 'unknown') return 'Data non registrata';
  const d = new Date(`${e.cookedOn}T12:00:00`);
  if (Number.isNaN(d.getTime())) return 'Data non registrata';
  if (e.datePrecision === 'year') return String(d.getFullYear());
  if (e.datePrecision === 'month') return d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function averageScore(e: Pick<DiaryEntry, 'ratings'>): number | null {
  if (!e.ratings.length) return null;
  return e.ratings.reduce((s, r) => s + r.score, 0) / e.ratings.length;
}
