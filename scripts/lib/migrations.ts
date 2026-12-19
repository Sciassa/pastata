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
  // Fuori dai trigger non si riscrivono né si cancellano dati esistenti.
  const outsideTriggers = code.replace(/CREATE\s+TRIGGER[\s\S]*?\bEND;/gi, '');
  if (/^\s*(DELETE\s+FROM|UPDATE\s+\w+\s+SET)\b/im.test(outsideTriggers)) out.push('DELETE/UPDATE sui dati');
  // Una colonna nuova obbligatoria senza valore predefinito farebbe fallire gli INSERT della versione precedente.
  for (const m of code.matchAll(/ADD\s+COLUMN\s+([^;]+);/gi)) if (/\bNOT\s+NULL\b/i.test(m[1]!) && !/\bDEFAULT\b/i.test(m[1]!)) out.push(`ADD COLUMN NOT NULL senza DEFAULT: ${m[1]!.trim().split(/\s+/)[0]}`);
  // Un trigger tolto deve essere ricreato nello stesso file (si sostituisce, non si elimina).
  for (const m of code.matchAll(/DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?(\w+)/gi)) if (!new RegExp(`CREATE\\s+TRIGGER\\s+${m[1]}\\b`, 'i').test(code)) out.push(`DROP TRIGGER ${m[1]} senza ricrearlo`);
  return out;
}
