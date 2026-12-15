import { RecipeSchema, type Recipe } from './schema';
import { speedFromMinutes } from './ratings';
import { classifyAvailability } from './availability';

/** Riga della tabella `recipes` su Supabase (override, tombstone o ricetta nuova). */
export interface RecipeRow {
  id: string;
  status: 'active' | 'archived' | 'deleted';
  origin: 'catalog' | 'custom';
  data: unknown | null;
  updated_at: string;
}

export interface ReconcileResult {
  recipes: Recipe[];
  archived: Recipe[];
  invalid: string[];
}

/**
 * Riconcilia il catalogo statico con gli aggiornamenti dinamici.
 * - `deleted` è un tombstone: la ricetta non riappare nemmeno se un nuovo catalogo statico la contiene ancora.
 * - `active` con dati validi sostituisce integralmente la versione statica (override) o aggiunge una ricetta nuova.
 * - `archived`: nascosta da catalogo ed estrazione, consultabile dal pannello.
 * - dati non validi secondo lo schema: ignorati (si usa la versione statica), segnalati.
 */
export function reconcile(staticRecipes: Recipe[], rows: RecipeRow[]): ReconcileResult {
  const byId = new Map(staticRecipes.map((r) => [r.id, r]));
  const archived: Recipe[] = [];
  const invalid: string[] = [];
  for (const row of rows) {
    if (row.status === 'deleted') {
      byId.delete(row.id);
      continue;
    }
    let rec: Recipe | undefined = byId.get(row.id);
    if (row.data) {
      const parsed = RecipeSchema.safeParse({ ...(row.data as object), id: row.id });
      // Velocità e reperibilità sono sempre derivate (tempo totale, ingredienti): le righe salvate con la scala precedente
      // (ricette personali, override, backup demo) si allineano alla scala corrente senza riscriverle.
      if (parsed.success)
        rec = {
          ...parsed.data,
          ratings: { ...parsed.data.ratings, speed: speedFromMinutes(parsed.data.times.total) },
          availability: classifyAvailability(parsed.data.ingredients),
        };
      else invalid.push(row.id);
    }
    if (!rec) continue;
    if (row.status === 'archived') {
      byId.delete(row.id);
      archived.push({ ...rec, status: 'archived' });
    } else {
      byId.set(row.id, { ...rec, status: 'active' });
    }
  }
  const recipes = [...byId.values()].sort((a, b) => a.number - b.number);
  return { recipes, archived, invalid };
}

export function nextNumber(all: Recipe[]): number {
  return all.reduce((m, r) => Math.max(m, r.number), 0) + 1;
}
