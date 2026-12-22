/**
 * Compatibilità delle migrazioni con la versione del sito già online.
 *
 * Ogni file di worker/migrations dichiara nella prima riga `-- compat: additive` oppure `-- compat: breaking`.
 * - additive: aggiunge soltanto (tabelle, colonne con valore predefinito, indici, trigger). La versione precedente
 *   del Worker continua a funzionare con lo schema nuovo: dopo un deploy andato male si può tornare indietro
 *   SENZA toccare il database.
 * - breaking: toglie, rinomina o riscrive qualcosa. Il ritorno automatico alla versione precedente viene disattivato.
 * Senza dichiarazione un file è trattato come breaking (prudenza).
 */
export type Compat = 'additive' | 'breaking';

export function migrationCompat(sql: string): Compat {
  const m = /^--\s*compat:\s*(additive|breaking)\s*$/m.exec(sql.split('\n').slice(0, 5).join('\n'));
  return m?.[1] === 'additive' ? 'additive' : 'breaking';
}

/** Le colonne a cui un UPDATE assegna un valore: ciò che sta a sinistra di ogni «=» della clausola SET, fuori dalle parentesi. */
export function updateTargets(setClause: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  let quote = false;
  const push = (end: number) => {
    const name = /^\s*(\w+)\s*=/.exec(setClause.slice(start, end))?.[1];
    out.push(name ? name.toLowerCase() : '?');
  };
  for (let i = 0; i < setClause.length; i++) {
    const ch = setClause[i]!;
    if (ch === "'") quote = !quote;
    if (quote) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0 && ch === ',') {
      push(i);
      start = i + 1;
    } else if (depth === 0 && /^\s+WHERE\b/i.test(setClause.slice(i, i + 7))) {
      push(i);
      return out;
    }
  }
  push(setClause.length);
  return out;
}

/** Istruzioni che una migrazione «additive» non può contenere. Restituisce i problemi trovati (vuoto = a posto). */
export function additiveProblems(sql: string): string[] {
  const code = sql
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n');
  const out: string[] = [];
  const has = (re: RegExp) => re.test(code);
  if (has(/\bDROP\s+TABLE\b/i)) out.push('DROP TABLE');
  if (has(/\bDROP\s+COLUMN\b/i)) out.push('DROP COLUMN');
  if (has(/\bRENAME\s+(TO|COLUMN)\b/i)) out.push('RENAME');
  if (has(/\bDROP\s+INDEX\b/i)) out.push('DROP INDEX');
  // Fuori dai trigger non si riscrivono né si cancellano dati esistenti. Unica eccezione: riempire le colonne
  // aggiunte in questo stesso file (la versione precedente non le conosce, quindi per lei non cambia nulla).
  const outsideTriggers = code.replace(/CREATE\s+TRIGGER[\s\S]*?\bEND;/gi, '');
  if (/^\s*DELETE\s+FROM\b/im.test(outsideTriggers)) out.push('DELETE sui dati');
  const added = new Set([...code.matchAll(/ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+(\w+)/gi)].map((m) => `${m[1]!.toLowerCase()}.${m[2]!.toLowerCase()}`));
  for (const m of outsideTriggers.matchAll(/^\s*UPDATE\s+(\w+)\s+SET\b([^;]*);/gim)) {
    const targets = updateTargets(m[2]!);
    if (!targets.length || targets.some((c) => !added.has(`${m[1]!.toLowerCase()}.${c}`))) out.push(`UPDATE su dati esistenti: ${m[1]}`);
  }
  // Una colonna nuova obbligatoria senza valore predefinito farebbe fallire gli INSERT della versione precedente.
  for (const m of code.matchAll(/ADD\s+COLUMN\s+([^;]+);/gi)) if (/\bNOT\s+NULL\b/i.test(m[1]!) && !/\bDEFAULT\b/i.test(m[1]!)) out.push(`ADD COLUMN NOT NULL senza DEFAULT: ${m[1]!.trim().split(/\s+/)[0]}`);
  // Un trigger tolto deve essere ricreato nello stesso file (si sostituisce, non si elimina).
  for (const m of code.matchAll(/DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?(\w+)/gi)) if (!new RegExp(`CREATE\\s+TRIGGER\\s+${m[1]}\\b`, 'i').test(code)) out.push(`DROP TRIGGER ${m[1]} senza ricrearlo`);
  return out;
}

/**
 * Confini che una versione precedente del Worker non deve riattraversare, anche se lo schema glielo permetterebbe.
 * Dalla 0005 ogni diario è privato: il codice di prima mostra tutti i ricordi e le foto a chiunque abbia un ruolo nel
 * ricettario. Lo schema è «additive», ma tornare a quel codice renderebbe leggibili dati nati come privati.
 */
export const ROLLBACK_FLOOR = { schema: '0005', why: 'mostrerebbe i diari personali a tutti i membri del ricettario' } as const;

/** Lo schema con cui è stata pubblicata una versione, dalla sua etichetta («pastata abc1234 catalogo=… schema=0005»). */
export const schemaOfMessage = (message: string | null | undefined): string | null => /\bschema=(\d{4})\b/.exec(message ?? '')?.[1] ?? null;

/** Perché NON si può rimettere online una versione, o null se si può. Uno schema sconosciuto vale come incompatibile. */
export function rollbackProblem(previousSchema: string | null, databaseSchema: string): string | null {
  if (databaseSchema < ROLLBACK_FLOOR.schema) return null;
  if (previousSchema === null) return `non so con quale schema è stata pubblicata la versione precedente: se è anteriore alla ${ROLLBACK_FLOOR.schema}, ${ROLLBACK_FLOOR.why}`;
  if (previousSchema < ROLLBACK_FLOOR.schema) return `la versione precedente (schema ${previousSchema}) è anteriore agli account personali (${ROLLBACK_FLOOR.schema}): ${ROLLBACK_FLOOR.why}`;
  return null;
}
