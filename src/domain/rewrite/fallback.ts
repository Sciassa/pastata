import { absoluteQuantityWarning, inputProblem } from './check';
import { extractFacts } from './facts';
import { REWRITE_LIMITS } from './limits';
import { detectMissing } from './missing';
import { flat, nfc, segment, tidyText } from './words';
import type { Discrepancy, DraftStep, RewriteInput, RewriteResult } from './types';

/** Avviso fisso del ripiego: deve essere chiaro che non è una riscrittura. */
export const FALLBACK_NOTICE =
  'Questa è una sistemazione automatica semplice (a capo, maiuscole, punteggiatura): non è una riscrittura. Rileggi e sistema a mano dove serve.';

/** "un po" e "un pò" → "un po'": è solo l'apostrofo che manca, la parola resta quella. */
function fixPo(s: string): string {
  return s.replace(/\b([Pp])(?:ò|o)(?=[\s,;:.!?]|$)(?!')/g, "$1o'");
}

/** Un pezzo più lungo del massimo si spezza sull'ultima virgola (o spazio) utile: nessuna parola cade. */
function splitLong(piece: string, max: number): string[] {
  const out: string[] = [];
  let rest = piece;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '));
    if (cut < max * 0.4) cut = window.lastIndexOf(' ');
    if (cut <= 0) cut = max - 1;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Tempo del passaggio: solo se nel pezzo c'è un unico tempo esplicito, non un intervallo e non un riferimento
 * ("2 minuti prima della fine", "negli ultimi 3 minuti", "ogni 5 minuti"), che non è la durata del passaggio.
 */
function singleDuration(text: string): number | null {
  const { durations } = extractFacts(text);
  const only = durations[0];
  if (durations.length !== 1 || !only || only.min !== only.max) return null;
  if (only.min < 0.5 || only.min > 240) return null;
  const f = flat(nfc(text));
  const after = f.slice(only.index + only.raw.length);
  const before = f.slice(0, only.index);
  if (/^\s+(?:prima|dalla fine)\b/.test(after) || /\b(?:ultimi|ultimo|ogni)\s+$/.test(before)) return null;
  return only.min;
}

/**
 * Ripiego senza AI: mette in ordine il racconto senza riscriverlo.
 * Va a capo su righe, elenchi, fine frase e connettivi ("poi", "intanto", "alla fine"…), poi sistema
 * maiuscole, spazi, apostrofi e punteggiatura elementare. Non cambia e non toglie parole, non sceglie tecniche,
 * e mette il tempo solo quando nel pezzo ce n'è uno solo ed esplicito.
 */
export function fallbackRewrite(input: RewriteInput): RewriteResult {
  const discrepancies: Discrepancy[] = [];
  const problem = inputProblem(input);
  if (problem) discrepancies.push(problem);

  let pieces = segment(input.text)
    .flatMap((p) => splitLong(tidyText(fixPo(p)), REWRITE_LIMITS.maxStepChars - 1))
    .map((p) => tidyText(p))
    .filter(Boolean);

  // Troppi pezzi: si uniscono i due vicini più corti, finché si rientra nel massimo (senza superare la lunghezza di un passaggio).
  while (pieces.length > REWRITE_LIMITS.maxSteps) {
    let best = 0;
    let bestLength = Number.POSITIVE_INFINITY;
    for (let i = 0; i < pieces.length - 1; i++) {
      const length = (pieces[i]?.length ?? 0) + (pieces[i + 1]?.length ?? 0);
      if (length < bestLength) {
        best = i;
        bestLength = length;
      }
    }
    pieces = [...pieces.slice(0, best), `${pieces[best] ?? ''} ${pieces[best + 1] ?? ''}`, ...pieces.slice(best + 2)];
  }

  const steps: DraftStep[] = pieces.map((text) => {
    const minutes = singleDuration(text);
    return { text, minutes, timerMin: minutes, technique: null };
  });

  if (steps.length === 0 && !problem) {
    discrepancies.push({ kind: 'schema', severity: 'block', message: 'Nel racconto non c\'è testo da sistemare.' });
  }
  steps.forEach((step, i) => {
    for (const q of extractFacts(step.text).quantities) {
      if (!q.soft && !q.water) discrepancies.push(absoluteQuantityWarning(q, i + 1));
    }
  });

  const warnings = [FALLBACK_NOTICE, ...new Set(discrepancies.filter((d) => d.severity === 'warn').map((d) => d.message))];
  return {
    engine: 'fallback',
    ok: !discrepancies.some((d) => d.severity === 'block'),
    steps,
    discrepancies,
    warnings,
    missingInformation: detectMissing(input),
  };
}
