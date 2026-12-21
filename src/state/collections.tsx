import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CollectionKind } from '@/lib/backend';
import { useAuth } from './auth';
import { createStore, useStore } from './storage';
import { useToast } from './toast';
import { resolveRecipeId } from '@/domain/aliases';

type LocalCollections = Record<CollectionKind, string[]>;
const EMPTY: LocalCollections = { favorite: [], to_try: [], cooked: [] };
const isLocal = (v: unknown): v is LocalCollections =>
  typeof v === 'object' && v !== null && ['favorite', 'to_try', 'cooked'].every((k) => Array.isArray((v as Record<string, unknown>)[k]));

/** Raccolte di chi non ha fatto l'accesso: restano su questo dispositivo. Con l'accesso valgono quelle dell'account. */
export const localCollections = createStore<LocalCollections>('pastata:collections', EMPTY, isLocal);

interface CollectionsValue {
  sets: Record<CollectionKind, Set<string>>;
  synced: boolean;
  has: (kind: CollectionKind, id: string) => boolean;
  toggle: (kind: CollectionKind, id: string) => Promise<void>;
  localPending: number;
  migrateLocal: () => Promise<void>;
}

const Ctx = createContext<CollectionsValue | null>(null);

export function CollectionsProvider({ children }: { children: ReactNode }) {
  const { status, backend, user } = useAuth();
  const toast = useToast();
  const local = useStore(localCollections);
  // Le raccolte dell'account, con l'account a cui appartengono: quelle di un altro non valgono nemmeno per un istante.
  const [loaded, setLoaded] = useState<{ uid: string; lists: LocalCollections } | null>(null);
  const uid = status === 'user' ? (user?.id ?? null) : null;
  const remote = loaded && loaded.uid === uid ? loaded.lists : null;
  const setRemote = useCallback((f: (r: LocalCollections | null) => LocalCollections | null) => setLoaded((cur) => (cur ? { uid: cur.uid, lists: f(cur.lists) ?? cur.lists } : cur)), []);
  const synced = uid !== null && remote !== null;

  useEffect(() => {
    if (!uid || !backend) {
      setLoaded(null);
      return;
    }
    let alive = true;
    setLoaded((cur) => (cur?.uid === uid ? cur : null));
    backend
      .listCollections()
      .then((rows) => {
        if (!alive) return;
        const next: LocalCollections = { favorite: [], to_try: [], cooked: [] };
        for (const r of rows) next[r.kind].push(r.recipeId);
        setLoaded({ uid, lists: next });
      })
      .catch(() => alive && setLoaded(null));
    return () => {
      alive = false;
    };
  }, [uid, backend]);

  const source = synced ? remote! : local;
  const sets = useMemo(
    () => ({
      favorite: new Set(source.favorite.map(resolveRecipeId)),
      to_try: new Set(source.to_try.map(resolveRecipeId)),
      cooked: new Set(source.cooked.map(resolveRecipeId)),
    }),
    [source],
  );

  const toggle = useCallback(
    async (kind: CollectionKind, id: string) => {
      const on = !sets[kind].has(id);
      const apply = (c: LocalCollections): LocalCollections => ({
        ...c,
        // Togliendo si tolgono anche i vecchi id accorpati in questa ricetta.
        [kind]: on ? [...c[kind].filter((x) => x !== id), id] : c[kind].filter((x) => resolveRecipeId(x) !== id),
      });
      if (synced && backend) {
        const stale = on ? [] : (remote?.[kind] ?? []).filter((x) => x !== id && resolveRecipeId(x) === id);
        setRemote((r) => (r ? apply(r) : r)); // ottimistico
        try {
          await backend.setCollection(id, kind, on);
          for (const old of stale) await backend.setCollection(old, kind, false);
        } catch {
          setRemote((r) => (r ? { ...r, [kind]: on ? r[kind].filter((x) => x !== id) : [...r[kind], id] } : r));
          toast.show('Non salvato: controlla la connessione.', { tone: 'error' });
        }
      } else {
        localCollections.set(apply);
      }
    },
    [sets, synced, backend, toast, remote, setRemote],
  );

  const localPending = synced ? local.favorite.length + local.to_try.length + local.cooked.length : 0;

  const migrateLocal = useCallback(async () => {
    if (!synced || !backend) return;
    const kinds: CollectionKind[] = ['favorite', 'to_try', 'cooked'];
    try {
      for (const k of kinds) for (const id of local[k]) if (!remote![k].includes(id)) await backend.setCollection(id, k, true);
      setRemote((r) => (r ? { favorite: [...new Set([...r.favorite, ...local.favorite])], to_try: [...new Set([...r.to_try, ...local.to_try])], cooked: [...new Set([...r.cooked, ...local.cooked])] } : r));
      localCollections.clear();
      toast.show('Raccolte di questo dispositivo sincronizzate.');
    } catch {
      toast.show('Sincronizzazione non riuscita: i dati locali restano qui.', { tone: 'error' });
    }
  }, [synced, backend, local, remote, toast, setRemote]);

  const value = useMemo<CollectionsValue>(
    () => ({ sets, synced, has: (k, id) => sets[k].has(id), toggle, localPending, migrateLocal }),
    [sets, synced, toggle, localPending, migrateLocal],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCollections() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCollections fuori da CollectionsProvider');
  return v;
}
