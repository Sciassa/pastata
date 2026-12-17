/**
 * Tetto delle ricette attive: il conteggio e la «prenotazione» di un catalogo, in SQL.
 *
 * Questo file non dipende dal Worker: lo usano sia l'API (worker/lib/catalog.ts, con parametri legati) sia la
 * pubblicazione (scripts/ops/deploy-flow.ts, che scrive il nuovo elenco nel database PRIMA di pubblicare).
 * Un solo testo SQL per entrambi: il conteggio non può divergere.
 *
 *   attive(elenco) = statiche dell'elenco non archiviate/eliminate dal pannello + ricette nuove (custom) attive
 *
 * Coerente con quello che mostra il sito (src/domain/reconcile.ts):
 * - una statica si spegne solo con una riga «catalog» archiviata o eliminata;
 * - una riga «custom» con l'id di una statica viene ignorata dal sito: la statica resta accesa e conta una volta.
 */
export const MAX_ACTIVE_RECIPES = 215;

export interface StaticList {
  version: string;
  activeIds: string[];
  archivedIds: string[];
}

/** `list` = espressione SQL che vale un array JSON di id; `except` = espressione con l'id da non contare. */
export const countSql = (list: string, except: string): string => `(
  (SELECT count(*) FROM json_each(${list}) j
     WHERE j.value <> ${except}
       AND NOT EXISTS (SELECT 1 FROM recipes r WHERE r.id = j.value AND r.origin = 'catalog' AND r.status <> 'active'))
  + (SELECT count(*) FROM recipes r
     WHERE r.origin = 'custom' AND r.status = 'active' AND r.id <> ${except}
       AND r.id NOT IN (SELECT value FROM json_each(${list})))
)`;

/** Vero se, aggiungendo una ricetta, NESSUN elenco in vigore (online o prenotato) supera il tetto. */
export const enforcedRoomSql = (except: string, max: string): string =>
  `NOT EXISTS (SELECT 1 FROM catalog_lists g WHERE g.enforced = 1 AND ${countSql('g.active_ids', except)} + 1 > ${max})`;

/** Vero se l'id appartiene a una ricetta statica (attiva o archiviata) di un elenco in vigore. */
export const reservedIdSql = (id: string): string =>
  `EXISTS (SELECT 1 FROM catalog_lists g WHERE g.enforced = 1
     AND (${id} IN (SELECT value FROM json_each(g.active_ids)) OR ${id} IN (SELECT value FROM json_each(g.archived_ids))))`;

/** Il conteggio che vincola: il più alto fra l'elenco indicato e gli elenchi in vigore. */
export const bindingCountSql = (list: string): string =>
  `max(${countSql(list, "''")}, coalesce((SELECT max(${countSql('g.active_ids', "''")}) FROM catalog_lists g WHERE g.enforced = 1), 0))`;

/** Ricette del pannello (non eliminate) che prenderebbero lo stesso id di una statica dell'elenco: il sito le nasconderebbe. */
const overlapSql = (active: string, archived: string): string =>
  `SELECT r.id FROM recipes r WHERE r.origin = 'custom' AND r.status <> 'deleted'
     AND (r.id IN (SELECT value FROM json_each(${active})) OR r.id IN (SELECT value FROM json_each(${archived})))`;

const lit = (s: string): string => `'${s.replace(/'/g, "''")}'`;

function checkList(list: StaticList): void {
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(list.version)) throw new Error('Versione del catalogo non valida.');
  for (const id of [...list.activeIds, ...list.archivedIds]) if (!/^[a-z0-9-]{1,80}$/.test(id)) throw new Error(`Identificativo di ricetta non valido: ${id}`);
}

/**
 * Prenota un catalogo: una sola istruzione, che scrive SOLO se con quell'elenco le attive restano entro il tetto e
 * nessuna ricetta del pannello verrebbe nascosta da una statica con lo stesso id. `token` identifica questa prenotazione:
 * rileggendolo si sa se è andata a buon fine. Conta e scrive nello stesso passo: un salvataggio dal pannello arriva
 * prima (e la prenotazione lo vede) oppure dopo (e trova l'elenco già in vigore).
 */
export function reserveSql(list: StaticList, token: string, max = MAX_ACTIVE_RECIPES): string {
  checkList(list);
  return `WITH nuovo(version, active_ids, archived_ids) AS (SELECT ${lit(list.version)}, ${lit(JSON.stringify(list.activeIds))}, ${lit(JSON.stringify(list.archivedIds))})
INSERT INTO catalog_lists (version, active_ids, archived_ids, enforced, reserved_at)
SELECT n.version, n.active_ids, n.archived_ids, 1, ${lit(token)} FROM nuovo n
 WHERE ${countSql('n.active_ids', "''")} <= ${Math.trunc(max)}
   AND NOT EXISTS (${overlapSql('n.active_ids', 'n.archived_ids')})
ON CONFLICT (version) DO UPDATE SET active_ids = excluded.active_ids, archived_ids = excluded.archived_ids, enforced = 1, reserved_at = excluded.reserved_at;`;
}

/** Come reserveSql, ma per un elenco già in archivio (ritorno a una versione precedente). */
export function reserveStoredSql(version: string, token: string, max = MAX_ACTIVE_RECIPES): string {
  return `UPDATE catalog_lists SET enforced = 1, reserved_at = ${lit(token)}
 WHERE version = ${lit(version)}
   AND ${countSql('catalog_lists.active_ids', "''")} <= ${Math.trunc(max)}
   AND NOT EXISTS (${overlapSql('catalog_lists.active_ids', 'catalog_lists.archived_ids')});`;
}

/** La prenotazione con questo token è in vigore? (una riga = sì) */
export const reservedSql = (version: string, token: string): string =>
  `SELECT version FROM catalog_lists WHERE version = ${lit(version)} AND enforced = 1 AND reserved_at = ${lit(token)}`;

/** Pubblicazione riuscita: resta in vigore solo l'elenco online; della storia si tengono gli ultimi 12. */
export const confirmSql = (version: string, now: string): string[] => [
  `UPDATE catalog_lists SET online_at = ${lit(now)} WHERE version = ${lit(version)} AND enforced = 1`,
  `UPDATE catalog_lists SET enforced = 0 WHERE version <> ${lit(version)} AND EXISTS (SELECT 1 FROM catalog_lists WHERE version = ${lit(version)} AND enforced = 1)`,
  `DELETE FROM catalog_lists WHERE enforced = 0 AND version NOT IN (SELECT version FROM catalog_lists ORDER BY reserved_at DESC LIMIT 12)`,
];

/** Pubblicazione annullata: l'elenco prenotato esce dal vincolo (resta in archivio). */
export const releaseSql = (version: string): string => `UPDATE catalog_lists SET enforced = 0 WHERE version = ${lit(version)}`;
