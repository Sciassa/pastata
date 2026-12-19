import type { Backend } from './types';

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
    // Versione vera: l'API dello stesso sito. Se il server non c'è, il backend stesso si dichiara "non configurato".
    const { createApiBackend } = await import('./cloudflare');
    return createApiBackend();
  })();
  return instance;
}

export * from './types';
