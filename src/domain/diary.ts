/** Piccole regole del diario condivise tra pagine e backend locali. */

interface Dated {
  cookedOn: string | null;
  createdAt: string;
}

/** Ordine dell'album: per data della pastata (le non datate in fondo), poi per data di scrittura; i più recenti prima. */
export function byMemoryDate(a: Dated, b: Dated): number {
  if (a.cookedOn !== b.cookedOn) {
    if (!a.cookedOn) return 1;
    if (!b.cookedOn) return -1;
    return a.cookedOn < b.cookedOn ? 1 : -1;
  }
  return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
}

export function formatDiaryDate(e: { cookedOn: string | null; datePrecision: 'day' | 'month' | 'year' | 'unknown' }): string {
  if (!e.cookedOn || e.datePrecision === 'unknown') return 'Data non registrata';
  const d = new Date(`${e.cookedOn}T12:00:00`);
  if (Number.isNaN(d.getTime())) return 'Data non registrata';
  if (e.datePrecision === 'year') return String(d.getFullYear());
  if (e.datePrecision === 'month') return d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function averageScore(e: { ratings: Array<{ score: number }> }): number | null {
  if (!e.ratings.length) return null;
  return e.ratings.reduce((s, r) => s + r.score, 0) / e.ratings.length;
}

export const SERVINGS_MIN = 1;
export const SERVINGS_MAX = 24;

/**
 * La Pastata #001, quella del regalo: per chi l'ha regalata è il ricordo segnato come parte del regalo (o il suo n. 1),
 * per chi ha riscattato il regalo è il n. 1 che le è stato condiviso. Per tutti gli altri non esiste:
 * il n. 1 del loro diario è una pastata loro, non «dove tutto è iniziato».
 */
export function firstPastata<T extends { number: number; mine: boolean; gift?: boolean }>(entries: T[], who: { seppia: boolean; hasRole: boolean }): T | undefined {
  return (
    entries.find((e) => e.gift) ??
    (who.seppia ? entries.find((e) => !e.mine && e.number === 1) : undefined) ??
    (who.hasRole ? entries.find((e) => e.mine && e.number === 1) : undefined)
  );
}
