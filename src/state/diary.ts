import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { byMemoryDate } from '@/domain/diary';
import type { DiaryEntry } from '@/lib/backend';
import { useAuth } from './auth';
import { onPersonalDataClear } from './privacy';

export { averageScore, formatDiaryDate } from '@/domain/diary';

/**
 * Il mio diario (i miei ricordi e quelli condivisi con me che ho accettato), in sola memoria: i dati personali non
 * finiscono in localStorage né nella cache del service worker. Condiviso tra elenco, ricordo e Hall of Fame;
 * si svuota all'uscita e quando l'account cambia.
 */
interface DiaryState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  entries: DiaryEntry[];
  error: string | null;
  owner: string | null;
}
const IDLE: DiaryState = { status: 'idle', entries: [], error: null, owner: null };
let state: DiaryState = IDLE;
const subs = new Set<() => void>();
const set = (patch: Partial<DiaryState>) => {
  state = { ...state, ...patch };
  subs.forEach((s) => s());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

/** Quando è arrivata l'ultima risposta del server, e quante modifiche ho fatto qui da allora. */
let loadedAt = 0;
let localEdits = 0;
const FRESH_MS = 5000;
/** Un ricordo compare una volta sola, anche se la risposta lo ripetesse. */
const tidy = (list: DiaryEntry[]) => [...new Map(list.map((e) => [e.id, e])).values()].sort(byMemoryDate);

export function resetDiaryCache() {
  if (state !== IDLE) {
    state = IDLE;
    subs.forEach((s) => s());
  }
}
onPersonalDataClear(resetDiaryCache);

/**
 * `fresh`: la pagina, aprendosi o tornando in primo piano, ricontrolla in silenzio. Serve ai ricordi condivisi: se chi
 * l'ha scritto toglie l'accesso, conteggi ed elenchi in memoria non devono continuare a mostrarlo.
 */
export function useDiary({ fresh = false }: { fresh?: boolean } = {}) {
  const { status, backend, user } = useAuth();
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  const uid = user?.id ?? null;
  const allowed = status === 'user' && backend !== null && uid !== null;

  const load = useCallback(async () => {
    if (!allowed || !backend) return;
    // I ricordi di un altro account non restano a schermo nemmeno per il tempo del caricamento.
    set({ status: 'loading', error: null, owner: uid, ...(state.owner !== uid ? { entries: [] } : {}) });
    try {
      const entries = await backend.listDiary();
      if (state.owner !== uid) return; // nel frattempo è cambiato l'account
      loadedAt = Date.now();
      set({ status: 'ready', entries: tidy(entries) });
    } catch (e) {
      if (state.owner === uid) set({ status: 'error', error: e instanceof Error ? e.message : 'Errore' });
    }
  }, [allowed, backend, uid]);

  useEffect(() => {
    if (!allowed) {
      resetDiaryCache();
      return;
    }
    if (state.status === 'idle' || state.owner !== uid) void load();
  }, [allowed, load, uid]);

  const refresh = useCallback(async () => {
    if (!allowed || !backend || state.status !== 'ready' || state.owner !== uid || Date.now() - loadedAt < FRESH_MS) return;
    loadedAt = Date.now();
    const edits = localEdits;
    try {
      const entries = await backend.listDiary();
      // Se nel frattempo è cambiato qualcosa qui (account, un ricordo salvato), questa risposta è già vecchia.
      if (state.owner === uid && state.status === 'ready' && edits === localEdits) set({ entries: tidy(entries) });
    } catch {
      /* resta ciò che si vedeva: ci si riprova alla prossima apertura */
    }
  }, [allowed, backend, uid]);

  useEffect(() => {
    if (!fresh) return;
    const check = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [fresh, refresh]);

  const upsertLocal = useCallback((e: DiaryEntry) => {
    localEdits++;
    const others = state.entries.filter((x) => x.id !== e.id);
    set({ entries: [...others, e].sort(byMemoryDate) });
  }, []);
  const removeLocal = useCallback((id: string) => {
    localEdits++;
    set({ entries: state.entries.filter((x) => x.id !== id) });
  }, []);

  // Chi non è l'account del diario in memoria non riceve niente, nemmeno per un istante.
  const visible = allowed && s.owner === uid ? s : IDLE;
  return { ...visible, reload: load, upsertLocal, removeLocal };
}
