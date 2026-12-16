import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { Recipe } from '@/domain/schema';
import { getBackend } from '@/lib/backend';
import { applyCategoryLabels } from '@/domain/settings';
import type { SettingKey } from '@/lib/backend/types';
import type { RecipeRow } from '@/domain/reconcile';
import { aliasEntries } from '@/domain/aliases';
import catalogUrl from '@data/recipes.json?url';

export type SyncState = 'static' | 'syncing' | 'synced' | 'unavailable';

interface CatalogValue {
  ready: boolean;
  error: string | null;
  recipes: Recipe[];
  archived: Recipe[];
  byId: Map<string, Recipe>;
  bySlug: Map<string, Recipe>;
  sync: SyncState;
  settings: Partial<Record<SettingKey, unknown>>;
  staticRecipes: Recipe[];
  reload: () => Promise<void>;
}

const Ctx = createContext<CatalogValue | null>(null);
const EMPTY: Recipe[] = [];

/*
 * Catalogo statico (M04, M07): un file JSON a parte, scaricato con fetch. La home disegna wordmark e scena senza aspettare di eseguire ~0,5 MB di dati. Le altre pagine aspettano il
 * catalogo nel caricamento della route (vedi router), quindi si montano già con le ricette. Il service worker
 * precarica il chunk: consultabile anche offline.
 */
let cached: Recipe[] | null = null;
/** Ricette uscite dal catalogo dopo l'audit: non si mostrano, ma diario e preferiti che le citano le ritrovano. */
let cachedArchived: Recipe[] = [];
let pending: Promise<Recipe[]> | null = null;
const listeners = new Set<() => void>();

export function loadStaticCatalog(): Promise<Recipe[]> {
  if (cached) return Promise.resolve(cached);
  // File .json vero (non un modulo JS): il parser JSON nativo costa una frazione della compilazione di un
  // oggetto letterale da 1 MB, e il thread principale resta libero. Il service worker lo precarica.
  pending ??= fetch(catalogUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`catalogo: HTTP ${res.status}`);
      return res.json() as Promise<{ recipes: Recipe[] }>;
    })
    .then(
      (m) => {
        const all = m.recipes;
        cached = all.filter((r) => r.status !== 'archived');
        cachedArchived = all.filter((r) => r.status === 'archived');
        listeners.forEach((l) => l());
        return cached;
      },
      (e: unknown) => {
        pending = null; // si potrà riprovare
        throw e;
      },
    );
  return pending;
}
// Sulla home il download parte dopo il caricamento della pagina, per non contendere banda a scena e font;
// le altre route lo chiedono subito dal router.
const prefetch = () => void loadStaticCatalog().catch(() => undefined);
if (typeof window !== 'undefined') {
  if (document.readyState === 'complete') prefetch();
  else window.addEventListener('load', prefetch, { once: true });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => cached;

/**
 * Ultime righe ricevute dal backend (dati pubblici: modifiche, archiviazioni, tombstone).
 * Se il server non risponde, il catalogo si riconcilia con queste: le ricette archiviate o eliminate
 * non ricompaiono offline. Namespace separato per demo e live.
 */
const ROWS_KEY = `pastata:${__DEMO__ ? 'demo' : 'live'}:recipe-rows:v1`;
function readCachedRows(): RecipeRow[] | null {
  try {
    const raw = localStorage.getItem(ROWS_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(v) ? (v as RecipeRow[]) : null;
  } catch {
    return null;
  }
}
function writeCachedRows(rows: RecipeRow[]) {
  try {
    localStorage.setItem(ROWS_KEY, JSON.stringify(rows));
  } catch {
    // Spazio esaurito: si tengono almeno i soli stati (senza dati) per non far riapparire ciò che è stato tolto.
    try {
      localStorage.setItem(
        ROWS_KEY,
        JSON.stringify(rows.filter((r) => r.status !== 'active').map((r) => ({ ...r, data: null }))),
      );
    } catch {
      /* ignora */
    }
  }
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const base = useSyncExternalStore(subscribe, snapshot, snapshot);
  // Esito della riconciliazione con il backend; finché manca valgono le ricette statiche.
  const [dynamic, setDynamic] = useState<{ recipes: Recipe[]; archived: Recipe[] } | null>(null);
  const staticRecipes = useMemo(() => base ?? [], [base]);
  const recipes = dynamic?.recipes ?? staticRecipes;
  const dynArchived = dynamic?.archived ?? EMPTY;
  const archived = useMemo(() => {
    if (!cachedArchived.length) return dynArchived;
    const ids = new Set(dynArchived.map((r) => r.id));
    const active = new Set((dynamic?.recipes ?? EMPTY).map((r) => r.id));
    // Una ricetta archiviata dal catalogo statico ma riattivata dall'owner resta attiva.
    return [...dynArchived, ...cachedArchived.filter((r) => !ids.has(r.id) && !active.has(r.id))];
  }, [dynArchived, dynamic, base]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = base !== null;
  const [error, setError] = useState<string | null>(null);
  const [sync, setSync] = useState<SyncState>('static');
  const [settings, setSettings] = useState<CatalogValue['settings']>({});

  const reload = useCallback(async () => {
    let base: Recipe[] = [];
    try {
      base = await loadStaticCatalog();
      setError(null);
    } catch {
      setError('Il catalogo non si è caricato. Controlla la connessione e ricarica la pagina.');
      return;
    }
    const b = await getBackend();
    if (b.kind === 'none') return;
    setSync('syncing');
    try {
      const [rows, s] = await Promise.all([b.listRecipeRows(), b.getSettings().catch(() => ({}))]);
      // Zod (validazione delle righe remote) arriva solo qui, dopo il primo disegno.
      const { reconcile } = await import('@/domain/reconcile');
      const res = reconcile(base, rows, { staticArchivedIds: new Set(cachedArchived.map((r) => r.id)) });
      // Nessuna riga nel backend: resta il catalogo statico (stessi array), nessun ridisegno delle pagine.
      setDynamic(rows.length ? { recipes: res.recipes, archived: res.archived } : null);
      applyCategoryLabels((s as Record<string, unknown>).categories);
      setSettings(s);
      setSync('synced');
      writeCachedRows(rows);
    } catch {
      // Backend in pausa o irraggiungibile: il catalogo statico resta usabile, con le ultime modifiche note.
      const cachedRows = readCachedRows();
      if (cachedRows) {
        try {
          const { reconcile } = await import('@/domain/reconcile');
          const res = reconcile(base, cachedRows, { staticArchivedIds: new Set(cachedArchived.map((r) => r.id)) });
          setDynamic({ recipes: res.recipes, archived: res.archived });
        } catch {
          /* resta il catalogo statico */
        }
      }
      setSync('unavailable');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const value = useMemo<CatalogValue>(() => {
    const all = [...recipes, ...archived];
    const byId = new Map(all.map((r) => [r.id, r]));
    const bySlug = new Map(all.map((r) => [r.slug, r]));
    // Vecchi id/slug di ricette accorpate → la ricetta che le sostituisce (se non esiste ancora con quell'id).
    for (const [from, to] of aliasEntries()) {
      const target = byId.get(to);
      if (target && !byId.has(from)) byId.set(from, target);
      if (target && !bySlug.has(from)) bySlug.set(from, target);
    }
    return {
      ready,
      error,
      recipes,
      archived,
      byId,
      bySlug,
      sync,
      settings,
      staticRecipes,
      reload,
    };
  }, [ready, error, recipes, archived, sync, settings, staticRecipes, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCatalog() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCatalog fuori da CatalogProvider');
  return v;
}
