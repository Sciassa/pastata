/** Configurazione pubblica del frontend. Nessun segreto qui: solo valori pubblicabili. */
export const env = {
  e2eMemory: import.meta.env.VITE_E2E_MEMORY_BACKEND === 'true',
};

/** La versione vera parla sempre con l'API dello stesso sito; se il server non è configurato lo dice lui. */
export const backendConfigured = true;

/** Solo percorsi interni: niente open redirect verso domini esterni. */
export function safeNext(raw: string | null | undefined, fallback = '/'): string {
  if (!raw) return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\') || /[\r\n]/.test(raw)) return fallback;
  if (raw.startsWith('/auth/')) return fallback;
  return raw.slice(0, 300);
}

/** Indirizzo assoluto di una pagina dell'app, giusto sia nel build live (percorsi veri) sia nella demo (hash). */
export function appUrl(path: string): string {
  return __DEMO__ ? `${location.origin}${import.meta.env.BASE_URL}#${path}` : `${location.origin}${path}`;
}
