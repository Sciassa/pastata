import type { RecipeRow } from '@/domain/reconcile';

/**
 * Ultime righe ricevute dal backend (dati pubblici: modifiche, archiviazioni, tombstone, ricette di Seppia pubblicate).
 * Servono a due cose:
 * - se il server non risponde, il catalogo si riconcilia con queste: ciò che è stato archiviato o eliminato non
 *   ricompare offline, e le ricette pubblicate dall'app restano consultabili;
 * - a chiedere al server «è cambiato qualcosa?» (ETag): se nulla è cambiato la risposta è vuota e si riusano queste.
 * Namespace separato per demo e live.
 */
const ROWS_KEY = `pastata:${__DEMO__ ? 'demo' : 'live'}:recipe-rows:v1`;

interface Cached {
  etag: string | null;
  rows: RecipeRow[];
}

/** Etichetta dell'ultima risposta completa: la salva chi scrive le righe subito dopo. */
let lastEtag: string | null = null;
export const noteRowsEtag = (etag: string | null) => {
  lastEtag = etag;
};

export function readRowsCache(): Cached | null {
  try {
    const raw = localStorage.getItem(ROWS_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    // Formato precedente: il solo elenco.
    if (Array.isArray(v)) return { etag: null, rows: v as RecipeRow[] };
    if (v && typeof v === 'object' && Array.isArray((v as Cached).rows)) {
      const c = v as Cached;
      return { etag: typeof c.etag === 'string' ? c.etag : null, rows: c.rows };
    }
    return null;
  } catch {
    return null;
  }
}

export const readCachedRows = (): RecipeRow[] | null => readRowsCache()?.rows ?? null;

export function writeCachedRows(rows: RecipeRow[]) {
  try {
    localStorage.setItem(ROWS_KEY, JSON.stringify({ etag: lastEtag, rows } satisfies Cached));
  } catch {
    // Spazio esaurito: si tengono almeno i soli stati (senza dati) per non far riapparire ciò che è stato tolto.
    // Senza etichetta: alla prossima apertura l'elenco si richiede per intero.
    try {
      localStorage.setItem(ROWS_KEY, JSON.stringify({ etag: null, rows: rows.filter((r) => r.status !== 'active').map((r) => ({ ...r, data: null })) } satisfies Cached));
    } catch {
      /* ignora */
    }
  }
}
