import { env } from '../env';
import { BackendError, type Backend } from './types';

const notConfigured = (): never => {
  throw new BackendError('Backend non configurato: mancano le variabili Supabase.', 'not_configured');
};

/** Backend nullo: il catalogo funziona, le funzioni personali spiegano cosa manca. */
const noneBackend: Backend = new Proxy({ kind: 'none' } as Backend, {
  get(target, prop) {
    if (prop === 'kind') return 'none';
    if (prop === 'getUser' || prop === 'myRole') return async () => null;
    if (prop === 'onAuthChange') return () => () => {};
    if (prop === 'listRecipeRows') return async () => [];
    if (prop === 'getSettings') return async () => ({});
    if (prop === 'then') return undefined;
    return (target as unknown as Record<string, unknown>)[prop as string] ?? (async () => notConfigured());
  },
});

let instance: Promise<Backend> | null = null;
export function getBackend(): Promise<Backend> {
  instance ??= (async () => {
    // __DEMO__ è sostituito con true/false al build: nel build live questo ramo e demo.ts spariscono dal bundle.
    if (__DEMO__) {
      const { createDemoBackend } = await import('./demo');
      return createDemoBackend();
    }
    // Confronto letterale: nel build di produzione il ramo viene eliminato e memory.ts non entra nel bundle.
    if (import.meta.env.VITE_E2E_MEMORY_BACKEND === 'true') {
      const { createMemoryBackend } = await import('./memory');
      return createMemoryBackend();
    }
    if (env.supabaseUrl && env.supabaseKey) {
      const { createSupabaseBackend } = await import('./supabase');
      return createSupabaseBackend();
    }
    return noneBackend;
  })();
  return instance;
}

export * from './types';
