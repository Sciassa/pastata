import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Recipe } from '@/domain/schema';
import { reconcile } from '@/domain/reconcile';
import { getBackend } from '@/lib/backend';
import { applyCategoryLabels } from '@/domain/settings';

export type SyncState = 'static' | 'syncing' | 'synced' | 'unavailable';

interface CatalogValue {
  ready: boolean;
  error: string | null;
  recipes: Recipe[];
  archived: Recipe[];
  byId: Map<string, Recipe>;
  bySlug: Map<string, Recipe>;
  sync: SyncState;
  settings: Partial<Record<'dedication' | 'categories' | 'featured' | 'profile', unknown>>;
  staticRecipes: Recipe[];
  reload: () => Promise<void>;
}

const Ctx = createContext<CatalogValue | null>(null);

let staticPromise: Promise<Recipe[]> | null = null;
export function loadStaticCatalog(): Promise<Recipe[]> {
  // Il catalogo è un chunk separato, precaricato dal service worker: consultabile anche offline.
  staticPromise ??= import('@data/recipes.json').then((m) => (m.default as unknown as { recipes: Recipe[] }).recipes);
  return staticPromise;
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [staticRecipes, setStatic] = useState<Recipe[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [archived, setArchived] = useState<Recipe[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sync, setSync] = useState<SyncState>('static');
  const [settings, setSettings] = useState<CatalogValue['settings']>({});

  const reload = useCallback(async () => {
    let base: Recipe[] = [];
    try {
      base = await loadStaticCatalog();
      setStatic(base);
      setRecipes((cur) => (cur.length ? cur : base));
      setReady(true);
    } catch {
      setError('Il catalogo non si è caricato. Controlla la connessione e ricarica la pagina.');
      return;
    }
    const b = await getBackend();
    if (b.kind === 'none') return;
    setSync('syncing');
    try {
      const [rows, s] = await Promise.all([b.listRecipeRows(), b.getSettings().catch(() => ({}))]);
      const res = reconcile(base, rows);
      setRecipes(res.recipes);
      setArchived(res.archived);
      applyCategoryLabels((s as Record<string, unknown>).categories);
      setSettings(s);
      setSync('synced');
    } catch {
      // Backend in pausa o irraggiungibile: il catalogo statico resta pienamente usabile.
      setSync('unavailable');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const value = useMemo<CatalogValue>(() => {
    const all = [...recipes, ...archived];
    return {
      ready,
      error,
      recipes,
      archived,
      byId: new Map(all.map((r) => [r.id, r])),
      bySlug: new Map(all.map((r) => [r.slug, r])),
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
