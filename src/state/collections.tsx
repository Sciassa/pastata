import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CollectionKind } from '@/lib/backend';
import { useAuth } from './auth';
import { createStore, useStore } from './storage';
import { useToast } from './toast';

type LocalCollections = Record<CollectionKind, string[]>;
const EMPTY: LocalCollections = { favorite: [], to_try: [], cooked: [] };
const isLocal = (v: unknown): v is LocalCollections =>
  typeof v === 'object' && v !== null && ['favorite', 'to_try', 'cooked'].every((k) => Array.isArray((v as Record<string, unknown>)[k]));

/** Raccolte locali (ospiti e utenti non invitati): restano sul dispositivo. */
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
  const { status, backend } = useAuth();
  const toast = useToast();
  const local = useStore(localCollections);
  const [remote, setRemote] = useState<LocalCollections | null>(null);
  const synced = status === 'member' && remote !== null;

  useEffect(() => {
    if (status !== 'member' || !backend) {
      setRemote(null);
      return;
    }
    let alive = true;
    backend
      .listCollections()
      .then((rows) => {
        if (!alive) return;
        const next: LocalCollections = { favorite: [], to_try: [], cooked: [] };
        for (const r of rows) next[r.kind].push(r.recipeId);
        setRemote(next);
      })
      .catch(() => alive && setRemote(null));
    return () => {
      alive = false;
    };
  }, [status, backend]);

  const source = synced ? remote! : local;
  const sets = useMemo(
    () => ({ favorite: new Set(source.favorite), to_try: new Set(source.to_try), cooked: new Set(source.cooked) }),
    [source],
  );

  const toggle = useCallback(
    async (kind: CollectionKind, id: string) => {
      const on = !sets[kind].has(id);
      const apply = (c: LocalCollections): LocalCollections => ({
        ...c,
        [kind]: on ? [...c[kind].filter((x) => x !== id), id] : c[kind].filter((x) => x !== id),
      });
      if (synced && backend) {
        setRemote((r) => (r ? apply(r) : r)); // ottimistico
        try {
          await backend.setCollection(id, kind, on);
        } catch {
          setRemote((r) => (r ? { ...r, [kind]: on ? r[kind].filter((x) => x !== id) : [...r[kind], id] } : r));
          toast.show('Non salvato: controlla la connessione.', { tone: 'error' });
        }
      } else {
        localCollections.set(apply);
      }
    },
    [sets, synced, backend, toast],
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
  }, [synced, backend, local, remote, toast]);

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
