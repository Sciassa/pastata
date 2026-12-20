/**
 * Scrittura delle ricette dinamiche (modifiche alle statiche, archiviazioni, eliminazioni, ricette nuove).
 *
 * Il catalogo può crescere senza un numero massimo (M10): non esistono «posti» da liberare. Restano le regole che
 * proteggono identificativi e riferimenti, e che non dipendono dal browser:
 * - "catalog" vale solo per una ricetta che esiste nel catalogo statico di QUESTA versione del sito
 *   (worker/static-catalog.json, generato da data/recipes.json e pubblicato nello stesso deploy);
 * - "custom" non può prendere l'identificativo di una ricetta statica;
 * - una ricetta personale di Seppia (`author = 'seppia'`) non si tocca da qui: ha le sue rotte (worker/routes/seppia.ts).
 */
import staticCatalog from '../static-catalog.json';
import type { Env } from '../env';
import { HttpError, nowIso } from './http';

export const STATIC = {
  version: staticCatalog.version as string,
  activeIds: staticCatalog.activeIds as string[],
  archivedIds: staticCatalog.archivedIds as string[],
};
const ACTIVE = new Set(STATIC.activeIds);
const ARCHIVED = new Set(STATIC.archivedIds);
const ACTIVE_JSON = JSON.stringify(STATIC.activeIds);

export type RecipeKind = 'static_active' | 'static_archived' | 'custom';
export const kindOf = (id: string): RecipeKind => (ACTIVE.has(id) ? 'static_active' : ARCHIVED.has(id) ? 'static_archived' : 'custom');

/**
 * Quante ricette sono attive (solo informativo: pannello e controllo di salute). Stesso conto dell'app
 * (src/domain/reconcile.ts): statiche attive non spente da una riga «catalog», più le ricette nuove attive.
 */
export async function countActive(env: Env): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT (SELECT count(*) FROM json_each(?1) j
              WHERE NOT EXISTS (SELECT 1 FROM recipes r WHERE r.id = j.value AND r.origin = 'catalog' AND r.status <> 'active'))
          + (SELECT count(*) FROM recipes r
              WHERE r.origin = 'custom' AND r.status = 'active' AND r.id NOT IN (SELECT value FROM json_each(?1))) AS n`,
  )
    .bind(ACTIVE_JSON)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export interface RecipeWrite {
  id: string;
  status: 'active' | 'archived' | 'deleted';
  origin: 'catalog' | 'custom';
  data: unknown | null;
}

export async function writeRecipe(env: Env, w: RecipeWrite, userId: string): Promise<void> {
  const kind = kindOf(w.id);
  if (w.origin === 'catalog' && kind === 'custom') throw new HttpError('invalid', 'Questa ricetta non è nel catalogo: va salvata come ricetta nuova.');
  if (w.origin === 'custom' && kind !== 'custom') throw new HttpError('invalid', 'Questo identificativo appartiene a una ricetta del catalogo.');
  const data = w.data === null ? null : JSON.stringify(w.data);
  // La condizione sull'autore sta nella stessa istruzione: nemmeno due richieste simultanee possono sovrascrivere
  // una ricetta di Seppia passando da questa rotta.
  const res = await env.DB.prepare(
    `INSERT INTO recipes (id, status, origin, data, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT (id) DO UPDATE SET status = excluded.status, data = excluded.data,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by
      WHERE recipes.author = 'editorial'`,
  )
    .bind(w.id, w.status, w.origin, data, nowIso(), userId)
    .run();
  if (!res.meta.changes) throw new HttpError('forbidden', 'Questa è una ricetta di Seppia: si modifica solo dalla sua sezione.');
}
