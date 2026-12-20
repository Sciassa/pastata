/** Configurazione pubblica del frontend. Nessun segreto qui: solo valori pubblicabili. */
export const env = {
  e2eMemory: import.meta.env.VITE_E2E_MEMORY_BACKEND === 'true',
};

/** La versione vera parla sempre con l'API dello stesso sito; se il server non è configurato lo dice lui. */
export const backendConfigured = true;

/** Solo percorsi interni: niente open redirect verso domini esterni. */
export function safeNext(raw: string | null | undefined, fallback = '/'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return fallback;
  // Stessa regola del server: niente caratteri di controllo (il browser li toglie) né barre rovesciate (valgono come «/»).
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x5c) return fallback;
  }
  if (raw.startsWith('/auth/') || raw.startsWith('/api/')) return fallback;
  const path = raw.slice(0, 300);
  try {
    if (new URL(path, 'https://pastata.invalid').origin !== 'https://pastata.invalid') return fallback;
  } catch {
    return fallback;
  }
  return path;
}

/** Indirizzo assoluto di una pagina dell'app, giusto sia nel build live (percorsi veri) sia nella demo (hash). */
export function appUrl(path: string): string {
  return __DEMO__ ? `${location.origin}${import.meta.env.BASE_URL}#${path}` : `${location.origin}${path}`;
}
