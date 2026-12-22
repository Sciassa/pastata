import { RecipeSchema, type Recipe } from './schema';
import { PERSONAL_NUMBER_BASE } from './constants';
import { speedFromMinutes } from './ratings';
import { classifyAvailability } from './availability';
import { neutralExample } from './example-text';

/** Riga della tabella `recipes` del database (override, tombstone o ricetta nuova). */
export interface RecipeRow {
  id: string;
  status: 'active' | 'archived' | 'deleted';
  origin: 'catalog' | 'custom';
  /** Chi l'ha scritta, secondo il server: solo 'seppia' dà diritto al badge. Assente nelle righe salvate prima della M10. */
  author?: 'editorial' | 'seppia';
  data: unknown | null;
  updated_at: string;
}

export interface ReconcileResult {
  recipes: Recipe[];
  archived: Recipe[];
  invalid: string[];
}

export interface ReconcileOptions {
  /** Id delle ricette statiche archiviate dalla pipeline (audit non superato): una riga del database non le riattiva. */
  staticArchivedIds?: ReadonlySet<string>;
}

/**
 * Riconcilia il catalogo statico con gli aggiornamenti dinamici.
 * - `deleted` è un tombstone: la ricetta non riappare nemmeno se un nuovo catalogo statico la contiene ancora.
 * - `active` con dati validi sostituisce integralmente la versione statica (override) o aggiunge una ricetta nuova.
 * - `archived`: nascosta da catalogo ed estrazione, consultabile dal pannello.
 * - dati non validi secondo lo schema: ignorati (si usa la versione statica), segnalati.
 * Regole che una scrittura diretta nel database non può aggirare (M08):
 * - una riga `catalog` vale solo per una ricetta che esiste nel catalogo statico: non pubblica candidate della coda;
 * - una ricetta archiviata dalla pipeline resta archiviata (si può correggere, non riattivare senza nuovo audit);
 * - una riga `custom` non può prendere l'id di una ricetta statica;
 * - il badge di Seppia lo decide la colonna `author` scritta dal server: un campo `personal` in una riga qualsiasi
 *   viene ignorato, e una riga di Seppia senza quel campo non viene mostrata (M10).
 * Non esiste un numero massimo di ricette attive (M10): il catalogo cresce quanto serve.
 */
export function reconcile(staticRecipes: Recipe[], rows: RecipeRow[], opts: ReconcileOptions = {}): ReconcileResult {
  const staticIds = new Set(staticRecipes.map((r) => r.id));
  const archivedIds = opts.staticArchivedIds ?? new Set<string>();
  const byId = new Map(staticRecipes.map((r) => [r.id, r]));
  const archived: Recipe[] = [];
  const invalid: string[] = [];
  const ordered = [...rows].sort((x, y) => x.updated_at.localeCompare(y.updated_at));
  for (const row of ordered) {
    const known = staticIds.has(row.id) || archivedIds.has(row.id);
    if ((row.origin === 'catalog' && !known) || (row.origin === 'custom' && known)) {
      invalid.push(row.id);
      continue;
    }
    if (row.status === 'deleted') {
      byId.delete(row.id);
      continue;
    }
    let rec: Recipe | undefined = byId.get(row.id);
    if (row.data) {
      const raw: Record<string, unknown> = { ...(row.data as object), id: row.id };
      const bySeppia = row.author === 'seppia' && row.origin === 'custom';
      if (!bySeppia) delete raw.personal;
      const parsed = RecipeSchema.safeParse(raw);
      // Velocità e reperibilità sono sempre derivate (tempo totale, ingredienti): le righe salvate con la scala precedente
      // (ricette aggiunte dal pannello, override, backup demo) si allineano alla scala corrente senza riscriverle.
      // Unica eccezione: la velocità che Seppia ha scelto a mano per una sua ricetta resta quella.
      if (parsed.success && !!parsed.data.personal === bySeppia)
        rec = {
          ...neutralExample(parsed.data),
          ratings: { ...parsed.data.ratings, speed: parsed.data.personal?.manual.includes('speed') ? parsed.data.ratings.speed : speedFromMinutes(parsed.data.times.total) },
          availability: classifyAvailability(parsed.data.ingredients),
        };
      else {
        invalid.push(row.id);
        if (bySeppia) continue; // niente versione «di prima» da mostrare al suo posto
      }
    }
    if (!rec) continue;
    if (row.status === 'archived' || archivedIds.has(row.id)) {
      byId.delete(row.id);
      archived.push({ ...rec, status: 'archived' });
    } else {
      byId.set(row.id, { ...rec, status: 'active' });
    }
  }
  const recipes = [...byId.values()].sort((a, b) => a.number - b.number);
  return { recipes, archived, invalid };
}

/**
 * Conteggio delle ricette attive, identico a quello del server (worker/lib/catalog.ts, verificato dai test):
 * statiche attive non archiviate né eliminate da una riga del database, più le nuove (`custom`) attive.
 */
export function countActive(
  staticActiveIds: Iterable<string>,
  rows: ReadonlyArray<Pick<RecipeRow, 'id' | 'origin' | 'status'>>,
): number {
  const ids = new Set(staticActiveIds);
  // Una statica si spegne solo con una riga «catalog»: una riga «custom» con lo stesso id viene ignorata dal sito.
  const off = new Set(rows.filter((r) => r.origin === 'catalog' && r.status !== 'active').map((r) => r.id));
  let n = 0;
  for (const id of ids) if (!off.has(id)) n++;
  for (const r of rows) if (r.origin === 'custom' && r.status === 'active' && !ids.has(r.id)) n++;
  return n;
}

/** Prossimo numero del ricettario. Le ricette di Seppia hanno una numerazione a parte e qui non contano. */
export function nextNumber(all: Recipe[]): number {
  return all.reduce((m, r) => (r.personal || r.number > PERSONAL_NUMBER_BASE ? m : Math.max(m, r.number)), 0) + 1;
}
