/**
 * Limite di 215 ricette attive, imposto dal server.
 *
 * La base è l'elenco delle ricette statiche attive di QUESTA versione del sito: worker/static-catalog.json è generato
 * da data/recipes.json (npm run catalog:build), verificato da catalog:check e pubblicato insieme al sito nello stesso
 * deploy. Il browser non comunica né conteggi né elenchi.
 *
 *   attive = statiche attive senza riga "archived"/"deleted" + ricette nuove (custom) attive
 *
 * La scrittura è una sola istruzione SQL condizionale: due salvataggi simultanei per l'ultimo posto non passano entrambi
 * (D1 esegue le scritture una alla volta e l'istruzione conta e scrive nello stesso passo).
 *
 * Durante una pubblicazione (M09.1): oltre al proprio elenco, il Worker rispetta gli elenchi «in vigore» scritti in
 * catalog_lists (quello online e quello prenotato dalla versione in arrivo). Così il tetto regge anche nell'intervallo
 * fra il controllo preliminare e la pubblicazione effettiva, e fra due versioni del Worker attive nello stesso momento.
 */
import staticCatalog from '../static-catalog.json';
import type { Env } from '../env';
import { MAX_ACTIVE_RECIPES, bindingCountSql, countSql, enforcedRoomSql, reservedIdSql } from './catalog-guard';
import { HttpError, nowIso } from './http';

export { MAX_ACTIVE_RECIPES };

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

/** Attive rispetto all'elenco di questa versione (?1 = elenco JSON), escludendo la ricetta che si sta salvando (?2). */
const COUNT_SQL = countSql('?1', '?2');

/** Attive rispetto al solo elenco di questa versione del sito. */
export async function countOwnActive(env: Env): Promise<number> {
  const row = await env.DB.prepare(`SELECT ${countSql('?1', "''")} AS n`).bind(ACTIVE_JSON).first<{ n: number }>();
  return row?.n ?? 0;
}

/** Il conteggio che vincola i salvataggi: il più alto fra questo elenco e quelli in vigore (online o prenotati). */
export async function countActive(env: Env): Promise<number> {
  const row = await env.DB.prepare(`SELECT ${bindingCountSql('?1')} AS n`).bind(ACTIVE_JSON).first<{ n: number }>();
  return row?.n ?? 0;
}
export interface RecipeWrite {
  id: string;
  status: 'active' | 'archived' | 'deleted';
  origin: 'catalog' | 'custom';
  data: unknown | null;
}

/**
 * Salva una riga rispettando il tetto. Regole che non dipendono dal browser:
 * - "catalog" vale solo per una ricetta che esiste nel catalogo statico; "custom" non può prenderne l'id;
 * - attivare una ricetta che non era già contata richiede un posto libero;
 * - una statica archiviata dalla pipeline non conta e non si riattiva da qui (l'app la tiene archiviata);
 * - il posto libero deve esserci rispetto a OGNI elenco in vigore (quello online e quello di una versione in arrivo).
 */
export async function writeRecipe(env: Env, w: RecipeWrite, userId: string, max = MAX_ACTIVE_RECIPES): Promise<void> {
  const kind = kindOf(w.id);
  if (w.origin === 'catalog' && kind === 'custom') throw new HttpError('invalid', 'Questa ricetta non è nel catalogo: va salvata come ricetta nuova.');
  if (w.origin === 'custom' && kind !== 'custom') throw new HttpError('invalid', 'Questo identificativo appartiene a una ricetta del catalogo.');
  const data = w.data === null ? null : JSON.stringify(w.data);
  const res = await env.DB.prepare(
    `INSERT INTO recipes (id, status, origin, data, updated_at, updated_by)
     SELECT ?2, ?3, ?4, ?5, ?6, ?7
      WHERE (?4 <> 'custom' OR NOT ${reservedIdSql('?2')})
        AND (?3 <> 'active'
         OR ?8 = 'static_archived'
         OR EXISTS (SELECT 1 FROM recipes WHERE id = ?2 AND status = 'active')
         OR (?8 = 'static_active' AND NOT EXISTS (SELECT 1 FROM recipes WHERE id = ?2))
         OR (${COUNT_SQL} + 1 <= ?9 AND ${enforcedRoomSql('?2', '?9')}))
     ON CONFLICT (id) DO UPDATE SET status = excluded.status, data = excluded.data,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
  )
    .bind(ACTIVE_JSON, w.id, w.status, w.origin, data, nowIso(), userId, kind, max)
    .run();
  if (!res.meta.changes) {
    if (w.origin === 'custom') {
      const taken = await env.DB.prepare(`SELECT ${reservedIdSql('?1')} AS taken`).bind(w.id).first<{ taken: number }>();
      if (taken?.taken) throw new HttpError('invalid', 'Questo identificativo appartiene a una ricetta del catalogo in arrivo: scegli un altro titolo.');
    }
    throw new HttpError('quota', `Il catalogo è pieno: ${max} ricette attive. Archivia o elimina una ricetta per liberare un posto.`, { max });
  }
}
