/** Configurazione pubblica del frontend. Nessun segreto qui: solo valori pubblicabili. */
export const env = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '',
  supabaseKey: (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() || '',
  e2eMemory: import.meta.env.VITE_E2E_MEMORY_BACKEND === 'true',
};

export const backendConfigured = Boolean(env.supabaseUrl && env.supabaseKey) || env.e2eMemory;

/** Solo percorsi interni: niente open redirect verso domini esterni. */
export function safeNext(raw: string | null | undefined, fallback = '/'): string {
  if (!raw) return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\') || /[\r\n]/.test(raw)) return fallback;
  if (raw.startsWith('/auth/')) return fallback;
  return raw.slice(0, 300);
}
