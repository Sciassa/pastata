import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Recipe } from '@/domain/schema';
import { getBackend } from '@/lib/backend';
import { applyCategoryLabels } from '@/domain/settings';
import type { SettingKey } from '@/lib/backend/types';
// Import statico: il catalogo è un chunk a parte scaricato in parallelo al codice (modulepreload) ed è pronto al primo
// disegno, senza scheletri che poi spostano la pagina. Il service worker lo precarica: consultabile anche offline.
import catalogData from '@data/recipes.json';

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

const STATIC_RECIPES = (catalogData as unknown as { recipes: Recipe[] }).recipes;
export function loadStaticCatalog(): Promise<Recipe[]> {
  return Promise.resolve(STATIC_RECIPES);
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [staticRecipes, setStatic] = useState<Recipe[]>(STATIC_RECIPES);
  const [recipes, setRecipes] = useState<Recipe[]>(STATIC_RECIPES);
  const [archived, setArchived] = useState<Recipe[]>([]);
  const [ready, setReady] = useState(true);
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
      // Zod (validazione delle righe remote) arriva solo qui, dopo il primo disegno.
      const { reconcile } = await import('@/domain/reconcile');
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
