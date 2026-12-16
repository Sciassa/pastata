/** Cerca nella pagina della fonte (cache locale) le righe su dosi/porzioni/tempi: aiuta quando il JSON-LD non dichiara la resa. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { facts } from './draft-facts.mts';
for (const key of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
  const d = JSON.parse(readFileSync(join(process.cwd(), '.cache', 'audit-drafts', `${key}.json`), 'utf8')) as { source_url: string };
  const f = facts(d.source_url);
  if (!f?.textFile || !existsSync(f.textFile)) {
    console.log(`${key}: testo non disponibile`);
    continue;
  }
  const lines = readFileSync(f.textFile, 'utf8').split('\n');
  const hits = lines
    .map((l, n) => [n, l.trim()] as const)
    .filter(([, l]) => /\b(dosi|persone|porzioni|serves|servings|yield|preparazione|cottura|riposo|tempo|minuti|min\b|difficolt|costo)\b/i.test(l) && l.length < 160);
  const ing = lines.findIndex((l) => /^\s*(ingredienti|ingredients)\b/i.test(l));
  if (process.argv.includes('--ctx') || !hits.some(([, l]) => /persone|porzioni|serves|servings|dosi per/i.test(l)))
    console.log(`-- ${key} contesto ingredienti (riga ${ing}):\n` + lines.slice(Math.max(0, ing - 8), ing + 4).map((l) => '  | ' + l.trim()).join('\n'));
  console.log(`== ${key}\n` + hits.slice(0, 14).map(([n, l]) => `  ${n}: ${l}`).join('\n'));
}
