import { TECHNIQUES, type Technique } from '../constants';
import { extractFacts, ingredientDimension, type NegationFact, type QuantityFact, type RewriteFacts } from './facts';
import { findIngredients, mentionsIngredient } from './lexicon';
import { REWRITE_LIMITS } from './limits';
import { detectMissing, ingredientNameMentioned, isPastaIngredient, mentionsPastaCooking } from './missing';
import { contentWords, fold, nearTypo, nfc, sameRoot, segment, tidyText, wordsOf } from './words';
import type { Discrepancy, DraftStep, ModelOutput, RewriteInput, RewriteResult } from './types';

export { extractFacts } from './facts';
export type {
  DurationFact, FractionFact, FractionKind, NegationFact, NegationFamily, NumberFact, QuantityFact, RewriteFacts, TemperatureFact,
} from './facts';
export { detectMissing } from './missing';

/* ------------------------------------------------------------------ lettura della risposta del modello */

const MAX_RAW_CHARS = 60_000;
const MAX_PARSED_STEPS = 60;
const MAX_NOTES = 8;
const MAX_NOTE_CHARS = 240;

/** Il primo oggetto JSON completo dentro un testo: salta la prosa attorno e i recinti ```json. */
function firstJsonObject(s: string): unknown {
  for (let start = s.indexOf('{'); start !== -1; start = s.indexOf('{', start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < s.length; i++) {
      const ch = s.charAt(i);
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(s.slice(start, i + 1)) as unknown;
          } catch {
            break;
          }
        }
      }
    }
  }
  return undefined;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Note brevi (avvisi, cose mancanti): solo testo, una riga, senza doppioni, al massimo 8 da 240 caratteri. */
function cleanNotes(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    if (typeof item !== 'string') continue;
    let s = oneLine(item);
    if (!s) continue;
    if (s.length > MAX_NOTE_CHARS) s = `${s.slice(0, MAX_NOTE_CHARS - 1).trimEnd()}…`;
    const key = fold(s);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= MAX_NOTES) break;
  }
  return out;
}

const cleanNumber = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

const cleanTechnique = (v: unknown): Technique | null =>
  typeof v === 'string' ? (TECHNIQUES.find((t) => t === v.trim().toLowerCase()) ?? null) : null;

/**
 * Legge la risposta del modello senza fidarsi: accetta un oggetto oppure un testo con il JSON dentro
 * (anche tra ```json o con frasi attorno). Tecnica sconosciuta → null; numeri strani → null;
 * passaggi vuoti o malformati → scartati. Se non resta nemmeno un passaggio utilizzabile → null.
 * Un JSON troncato non viene "aggiustato": → null.
 */
export function parseModelOutput(raw: unknown): ModelOutput | null {
  let value: unknown = raw;
  // Alcune API incartano la risposta in { response: … }: si guarda dentro, una volta sola.
  for (let depth = 0; depth < 2; depth++) {
    if (typeof value === 'string') value = firstJsonObject(value.slice(0, MAX_RAW_CHARS));
    if (!isRecord(value)) return null;
    if (Array.isArray(value.steps)) break;
    if (!('response' in value)) return null;
    value = value.response;
  }
  if (!isRecord(value) || !Array.isArray(value.steps)) return null;

  const steps: DraftStep[] = [];
  for (const item of value.steps.slice(0, MAX_PARSED_STEPS)) {
    if (!isRecord(item) || typeof item.text !== 'string') continue;
    const text = oneLine(item.text);
    if (!text) continue;
    steps.push({ text, minutes: cleanNumber(item.minutes), timerMin: cleanNumber(item.timerMin), technique: cleanTechnique(item.technique) });
  }
  if (steps.length === 0) return null;
  return { steps, warnings: cleanNotes(value.warnings), missingInformation: cleanNotes(value.missingInformation) };
}

/* ------------------------------------------------------------------ attrezzi dei controlli */

const quote = (s: string, max = 90): string => {
  const t = oneLine(s);
  return `"${t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t}"`;
};

const rangeKey = (f: { min: number; max: number }): string => `${f.min}-${f.max}`;

interface Located<T> {
  fact: T;
  /** Numero del passaggio, da 1. */
  step: number;
}

function located<T>(perStep: RewriteFacts[], pick: (f: RewriteFacts) => T[]): Located<T>[] {
  return perStep.flatMap((f, i) => pick(f).map((fact) => ({ fact, step: i + 1 })));
}

const minutesLabel = (v: number): string => (v === 1 ? '1 minuto' : `${String(v).replace('.', ',')} minuti`);

/** Il racconto è troppo corto o troppo lungo per lavorarci? Vale per la riscrittura e per il ripiego. */
export function inputProblem(input: RewriteInput): Discrepancy | null {
  const length = input.text.trim().length;
  if (length < REWRITE_LIMITS.minInputChars) {
    return { kind: 'schema', severity: 'block', message: 'Il racconto è troppo corto: scrivi almeno una frase su come la prepari.' };
  }
  if (length > REWRITE_LIMITS.maxInputChars) {
    return { kind: 'schema', severity: 'block', message: `Il racconto è troppo lungo: il massimo è ${REWRITE_LIMITS.maxInputChars} caratteri.` };
  }
  return null;
}

/** Dosi fisse scritte in un passaggio: non seguono il numero di persone. Vale per riscrittura e ripiego. */
export function absoluteQuantityWarning(q: QuantityFact, step: number): Discrepancy {
  return {
    kind: 'absolute-quantity',
    severity: 'warn',
    step,
    detail: q.raw,
    message: `Passaggio ${step}: ${quote(q.raw)} è una dose fissa e non segue il numero di persone. Meglio «metà del…», «il resto» o solo l'articolo.`,
  };
}

/** Tipografia di un passaggio scritto dal modello; toglie anche un eventuale numero d'elenco iniziale ("1. …"). */
function tidyStep(text: string): string {
  return tidyText(text.replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*·]\s+)/, ''));
}

/* ------------------------------------------------------------------ controlli */

type Push = (d: Discrepancy) => void;

/** Tempi e temperature: stessa logica a insiemi. Quello che c'è nella riscrittura deve esserci nel racconto, e viceversa. */
function checkRanged(
  kind: 'time' | 'temperature',
  inputFacts: { min: number; max: number; raw: string }[],
  outputFacts: Located<{ min: number; max: number; raw: string }>[],
  push: Push,
): void {
  const inKeys = new Map<string, string>();
  for (const f of inputFacts) if (!inKeys.has(rangeKey(f))) inKeys.set(rangeKey(f), f.raw);
  const outKeys = new Set(outputFacts.map((o) => rangeKey(o.fact)));
  const missing = [...inKeys].filter(([k]) => !outKeys.has(k)).map(([, raw]) => raw);
  const seenExtra = new Set<string>();
  const extra = outputFacts.filter((o) => {
    const k = rangeKey(o.fact);
    if (inKeys.has(k) || seenExtra.has(k)) return false;
    seenExtra.add(k);
    return true;
  });
  // Uno manca e uno è in più: quasi sempre è lo stesso dato cambiato ("15 minuti" diventato "10 minuti").
  const pairs = Math.min(missing.length, extra.length);
  for (let i = 0; i < pairs; i++) {
    const was = missing[i] ?? '';
    const now = extra[i];
    if (!now) continue;
    push({ kind, severity: 'block', step: now.step, detail: now.fact.raw, message: `Nel racconto c'è ${quote(was)}, nella riscrittura ${quote(now.fact.raw)}.` });
  }
  for (const raw of missing.slice(pairs)) {
    push({ kind: 'omission', severity: 'block', detail: raw, message: `Nel racconto c'è ${quote(raw)}, ma nella riscrittura non compare.` });
  }
  for (const o of extra.slice(pairs)) {
    push({ kind, severity: 'block', step: o.step, detail: o.fact.raw, message: `Nella riscrittura compare ${quote(o.fact.raw)}, che nel racconto non c'è.` });
  }
  if (kind !== 'time') return;
  // Lo stesso tempo detto due volte nel racconto e una sola nella riscrittura: può essere una ripetizione, quindi solo un avviso.
  for (const [k, raw] of inKeys) {
    const inCount = inputFacts.filter((f) => rangeKey(f) === k).length;
    const outCount = outputFacts.filter((o) => rangeKey(o.fact) === k).length;
    if (outCount > 0 && outCount < inCount) {
      push({ kind: 'time', severity: 'warn', detail: raw, message: `Nel racconto ${quote(raw)} compare ${inCount} volte, nella riscrittura ${outCount}: controlla che non manchi un tempo.` });
    }
  }
}

/**
 * `minutes` e `timerMin` valgono solo se quel tempo è scritto nel passaggio (e quindi nel racconto):
 * per "10-12 minuti" va bene qualsiasi valore tra 10 e 12. Altrimenti il campo torna vuoto, con un avviso.
 */
function checkTimers(steps: DraftStep[], perStep: RewriteFacts[], inputFacts: RewriteFacts, push: Push): DraftStep[] {
  const inKeys = new Set(inputFacts.durations.map(rangeKey));
  return steps.map((step, i) => {
    const allowed = (perStep[i]?.durations ?? []).filter((d) => inKeys.has(rangeKey(d)));
    const fits = (v: number, lowest: number): boolean => v >= lowest && v <= 240 && allowed.some((d) => v >= d.min && v <= d.max);
    let { minutes, timerMin } = step;
    if (timerMin !== null && !fits(timerMin, 0.5)) {
      push({ kind: 'timer', severity: 'warn', step: i + 1, detail: String(timerMin), message: `Passaggio ${i + 1}: tolto il timer di ${minutesLabel(timerMin)}, perché nel racconto quel tempo non c'è.` });
      timerMin = null;
    }
    if (minutes !== null && !fits(minutes, 0)) {
      push({ kind: 'timer', severity: 'warn', step: i + 1, detail: String(minutes), message: `Passaggio ${i + 1}: tolta la durata di ${minutesLabel(minutes)}, perché nel racconto quel tempo non c'è.` });
      minutes = null;
    }
    return { ...step, minutes, timerMin };
  });
}

function checkQuantities(input: RewriteInput, inputFacts: RewriteFacts, perStep: RewriteFacts[], push: Push): void {
  const key = (q: { dim: string; min: number; max: number }): string => `${q.dim}:${rangeKey(q)}`;
  const inText = new Set(inputFacts.quantities.map(key));
  const inList = new Set<string>();
  for (const ing of input.ingredients) {
    if (ing.qty === null || !Number.isFinite(ing.qty)) continue;
    const d = ingredientDimension(ing.unit, ing.qty);
    if (!d) continue;
    inList.add(key({ dim: d.dim, min: d.value, max: d.value }));
    if (d.dim !== 'pz') continue;
    // "uova 4 pz" nell'elenco vale come "4 uova" nel testo.
    const name = fold(ing.name);
    if (/\buov[ao]\b/.test(name)) inList.add(key({ dim: 'uovo', min: d.value, max: d.value }));
    if (/\btuorl[oi]\b/.test(name)) inList.add(key({ dim: 'tuorlo', min: d.value, max: d.value }));
    if (/\balbum[ei]\b/.test(name)) inList.add(key({ dim: 'albume', min: d.value, max: d.value }));
  }
  const countedInList = (q: QuantityFact): boolean =>
    q.subject !== null &&
    input.ingredients.some((ing) => ing.qty === q.min && q.min === q.max && ingredientDimension(ing.unit, ing.qty)?.dim === 'pz' && mentionsIngredient(wordsOf(ing.name), q.subject ?? ''));

  for (const { fact: q, step } of located(perStep, (f) => f.quantities)) {
    const known = inText.has(key(q)) || (q.subject === null ? inList.has(key(q)) : countedInList(q));
    if (!known) {
      push({ kind: 'quantity', severity: 'block', step, detail: q.raw, message: `Nella riscrittura compare ${quote(q.raw)}, che non è nel racconto né tra gli ingredienti.` });
    } else if (!q.soft && !q.water) {
      push(absoluteQuantityWarning(q, step));
    }
  }

  // Cifre sciolte ("8 cm", "4 persone"): devono venire dal racconto, o al massimo da un nome ("farina 00").
  const knownNumbers = new Set<number>([
    ...inputFacts.numbers.map((n) => n.value),
    ...inputFacts.quantities.flatMap((q) => [q.min, q.max]),
  ]);
  for (const name of [input.title, ...input.ingredients.map((i) => i.name)]) {
    for (const m of fold(name).matchAll(/\d+/g)) knownNumbers.add(Number(m[0]));
  }
  for (const { fact: n, step } of located(perStep, (f) => f.numbers)) {
    if (knownNumbers.has(n.value)) continue;
    push({ kind: 'quantity', severity: 'block', step, detail: n.raw, message: `Nella riscrittura compare il numero ${quote(n.raw)}, che nel racconto non c'è.` });
  }
}

/**
 * Frazioni: quelle del racconto devono restare tutte ("metà adesso e metà alla fine" → due metà).
 * La seconda parte può essere detta "il resto" o "rimasto": conta come la parte che completa.
 */
function checkFractions(inputFacts: RewriteFacts, perStep: RewriteFacts[], push: Push): void {
  const out = located(perStep, (f) => f.fractions);
  const outComplements = perStep.reduce((n, f) => n + f.complements, 0);
  const kinds = new Set([...inputFacts.fractions.map((f) => f.kind), ...out.map((o) => o.fact.kind)]);
  let lost = 0;
  let added = 0;
  const lostNotes: Discrepancy[] = [];
  const addedNotes: Discrepancy[] = [];
  for (const kind of kinds) {
    const inCount = inputFacts.fractions.filter((f) => f.kind === kind).length;
    const outCount = out.filter((o) => o.fact.kind === kind).length;
    if (outCount < inCount) {
      lost += inCount - outCount;
      lostNotes.push({
        kind: 'fraction',
        severity: 'block',
        detail: kind,
        message: outCount === 0
          ? `Nel racconto c'è ${quote(kind)}, ma nella riscrittura non compare.`
          : `Nel racconto ${quote(kind)} compare ${inCount} volte, nella riscrittura ${outCount}: una parte è andata persa.`,
      });
    } else if (outCount > inCount) {
      added += outCount - inCount;
      const first = out.find((o) => o.fact.kind === kind);
      addedNotes.push({
        kind: 'fraction',
        severity: 'block',
        step: first?.step,
        detail: kind,
        message: inCount === 0
          ? `Nella riscrittura compare ${quote(kind)}, che nel racconto non c'è.`
          : `Nella riscrittura ${quote(kind)} compare ${outCount} volte, nel racconto ${inCount}.`,
      });
    }
  }
  if (lost > outComplements) lostNotes.forEach(push);
  if (added > inputFacts.complements) addedNotes.forEach(push);
}

const SALT_IN_TEXT = /\b(?:sal[eoai]|salare|salarl[oaie]|salat[oaie]|salal[oaie]|salando)\b/;
const WATER_IN_TEXT = /\b(?:acqua|boll[a-z]+|less[a-z]+|scol[a-z]+|sbollent[a-z]+)\b/;

function checkIngredients(input: RewriteInput, stepTexts: string[], push: Push): void {
  const textFold = fold(input.text);
  // Parole del racconto, dell'elenco ingredienti e del titolo: è tutto quello che l'utente ha scritto.
  const allowedWords: string[] = [...wordsOf(input.text), '#', ...wordsOf(input.title)];
  for (const ing of input.ingredients) allowedWords.push('#', ...wordsOf(ing.name));
  const waterOk = WATER_IN_TEXT.test(textFold) || mentionsIngredient(allowedWords, 'acqua') || mentionsPastaCooking(input.text, input.pastaShape);
  const saltOk = SALT_IN_TEXT.test(textFold);
  const reported = new Set<string>();
  stepTexts.forEach((text, i) => {
    for (const hit of findIngredients(wordsOf(text))) {
      if (reported.has(hit.label)) continue;
      const ok = hit.label === 'acqua' ? waterOk : hit.label === 'sale' ? saltOk : mentionsIngredient(allowedWords, hit.label);
      if (ok) continue;
      reported.add(hit.label);
      push({
        kind: 'ingredient',
        severity: 'block',
        step: i + 1,
        detail: hit.label,
        message: hit.label === 'sale'
          ? `Nella riscrittura compare «sale», ma nel racconto non si parla di salare.`
          : `Nella riscrittura compare «${hit.label}», che non è nel racconto né tra gli ingredienti.`,
      });
    }
  });
}

/** "senza olio" nel racconto può diventare "a secco" nella riscrittura: stesso senso. */
const NEGATION_SYNONYMS: [word: RegExp, same: RegExp][] = [[/^(olio|grassi|condimento|burro)$/, /\ba secco\b/]];

function sharesWord(a: readonly string[], b: readonly string[]): boolean {
  return a.some((x) => b.some((y) => sameRoot(x, y) || nearTypo(x, y)));
}

function negationKept(n: NegationFact, others: NegationFact[], otherText: string): boolean {
  if (n.family !== 'senza' && n.family !== 'non') return others.some((o) => o.key === n.key);
  if (others.some((o) => (o.family === 'senza' || o.family === 'non') && sharesWord(n.words, o.words))) return true;
  return NEGATION_SYNONYMS.some(([word, same]) => n.words.some((w) => word.test(w)) && same.test(otherText));
}

function checkNegations(inputFacts: RewriteFacts, inputText: string, perStep: RewriteFacts[], outputText: string, push: Push): void {
  const out = located(perStep, (f) => f.negations);
  const outFacts = out.map((o) => o.fact);
  const inFold = fold(inputText);
  const outFold = fold(outputText);
  const pairedOutput = new Set<NegationFact>();
  const seen = new Set<string>();
  for (const n of inputFacts.negations) {
    if (seen.has(n.key) || negationKept(n, outFacts, outFold)) continue;
    seen.add(n.key);
    // Fuoco cambiato ("basso" diventato "alto"): si mostrano i due pezzi uno accanto all'altro.
    const changed = n.family === 'fuoco' ? out.find((o) => o.fact.family === 'fuoco' && !inputFacts.negations.some((x) => x.key === o.fact.key)) : undefined;
    if (changed) {
      pairedOutput.add(changed.fact);
      push({ kind: 'negation', severity: 'block', step: changed.step, detail: n.raw, message: `Nel racconto c'è ${quote(n.raw)}, nella riscrittura ${quote(changed.fact.raw)}.` });
    } else {
      push({ kind: 'negation', severity: 'block', detail: n.raw, message: `Nel racconto c'è ${quote(n.raw)}, ma nella riscrittura non si ritrova.` });
    }
  }
  // Il contrario (una precisazione che c'è solo nella riscrittura) non blocca: è un avviso da rileggere.
  const warned = new Set<string>();
  for (const o of out) {
    if (pairedOutput.has(o.fact) || warned.has(o.fact.key) || negationKept(o.fact, inputFacts.negations, inFold)) continue;
    warned.add(o.fact.key);
    push({ kind: 'negation', severity: 'warn', step: o.step, detail: o.fact.raw, message: `Nella riscrittura c'è ${quote(o.fact.raw)}, che nel racconto non compare.` });
  }
}

/** Parole di cucina generiche: da sole non bastano a dire che una frase del racconto parla della ricetta. */
const COOKING_ROOTS = [
  'tagli', 'trit', 'affett', 'sbucci', 'grattug', 'cuoc', 'cott', 'less', 'boll', 'scol', 'frigg', 'fritt', 'soffri',
  'rosol', 'tost', 'sfum', 'mantec', 'salt', 'mescol', 'gir', 'vers', 'aggiung', 'unisc', 'mett', 'butt', 'frull',
  'scald', 'sciogl', 'sciolg', 'inforn', 'forn', 'padell', 'pentol', 'condi', 'serv', 'impiatt', 'spegn', 'speng',
  'copr', 'sbatt', 'impast', 'stend', 'ripos', 'marin', 'schiacci', 'spolver', 'gratin', 'tegli', 'pirofil', 'tegam',
  'casseruol', 'ciotol', 'frullator', 'fuoco', 'fiamm', 'sugo', 'salsa', 'pasta', 'crem',
];

/** Una frase "ancorata" parla davvero della ricetta: nomina un ingrediente, un numero, o almeno due parole di cucina. */
function isAnchored(piece: string): boolean {
  const words = wordsOf(piece);
  if (findIngredients(words).length > 0) return true;
  const facts = extractFacts(piece);
  if (facts.durations.length + facts.temperatures.length + facts.quantities.length > 0) return true;
  const cooking = new Set(words.filter((w) => COOKING_ROOTS.some((r) => w.startsWith(r))));
  return cooking.size >= 2;
}

/** Radici: la parola si ritrova tra quelle note? */
const isKnown = (w: string, vocabulary: readonly string[]): boolean => vocabulary.some((v) => sameRoot(w, v) || nearTypo(w, v));

function checkOmissions(input: RewriteInput, stepTexts: string[], push: Push): void {
  const inputWords = wordsOf(input.text);
  const outputWords = wordsOf(stepTexts.join(' '));

  // Ingredienti usati nel racconto e spariti dalla riscrittura: avviso.
  const negatedOnly = (at: number): boolean => inputWords.slice(Math.max(0, at - 4), at).some((w) => w === 'senza' || w === 'non' || w === 'niente');
  const usedLabels = new Map<string, boolean>();
  for (const hit of findIngredients(inputWords)) usedLabels.set(hit.label, (usedLabels.get(hit.label) ?? true) && negatedOnly(hit.at));
  for (const [label, onlyNegated] of usedLabels) {
    if (onlyNegated || label === 'acqua' || mentionsIngredient(outputWords, label)) continue;
    push({ kind: 'omission', severity: 'warn', detail: label, message: `Nel racconto usi «${label}», ma nella riscrittura non compare.` });
  }
  for (const ing of input.ingredients) {
    const name = ing.name.trim();
    if (!name || findIngredients(wordsOf(name)).length > 0 || isPastaIngredient(name, input.pastaShape)) continue;
    if (ingredientNameMentioned(name, inputWords) && !ingredientNameMentioned(name, outputWords)) {
      push({ kind: 'omission', severity: 'warn', detail: name, message: `Nel racconto usi «${name}», ma nella riscrittura non compare.` });
    }
  }

  // Una frase intera del racconto sparita: blocco, ma con soglie prudenti.
  // - vale solo se il racconto ha almeno 3 pezzi (con meno, la riscrittura rimescola troppo per giudicare);
  // - solo per frasi "ancorate" alla ricetta (un saluto o "la faccio sempre la domenica" possono cadere);
  // - solo se la frase ha almeno 4 parole di contenuto e nella riscrittura ne resta al massimo una su cinque:
  //   una riscrittura fedele cambia i verbi ("faccio andare" → "cuoci") ma tiene ingredienti, attrezzi, aggettivi.
  const pieces = segment(input.text);
  if (pieces.length < 3) return;
  const outputContent = contentWords(stepTexts.join(' '));
  for (const piece of pieces) {
    const words = contentWords(piece);
    if (words.length < 4 || !isAnchored(piece)) continue;
    const kept = words.filter((w) => isKnown(w, outputContent)).length;
    if (kept / words.length <= 0.2) {
      push({ kind: 'omission', severity: 'block', detail: piece, message: `Questa parte del racconto non si ritrova nella riscrittura: ${quote(piece, 110)}.` });
    }
  }
}

/**
 * Passaggi che non vengono dal racconto (regola scelta per i "passaggi aggiunti"):
 * 1. Cottura della pasta: se il racconto non dice mai di cuocerla (né scolare, bollire, "al dente"…) e la
 *    riscrittura sì, è un passaggio inventato → blocco. La cosa giusta è una nota in `missingInformation`.
 * 2. In generale: un passaggio con almeno 3 parole di contenuto di cui almeno tre su quattro non hanno
 *    nessuna parente nel racconto, nell'elenco ingredienti o nel titolo → blocco. La soglia è alta apposta:
 *    riscrivere cambia i verbi, ma non può cambiare quasi tutte le parole.
 */
function checkAddedSteps(input: RewriteInput, stepTexts: string[], push: Push): void {
  if (!mentionsPastaCooking(input.text, input.pastaShape)) {
    const at = stepTexts.findIndex((t) => mentionsPastaCooking(t, input.pastaShape));
    if (at !== -1) {
      push({ kind: 'length', severity: 'block', step: at + 1, detail: stepTexts[at], message: `Passaggio ${at + 1}: nella riscrittura si cuoce la pasta, ma nel racconto non c'è scritto.` });
    }
  }
  const vocabulary = contentWords([input.text, input.title, input.pastaShape, ...input.ingredients.map((i) => i.name)].join(' '));
  stepTexts.forEach((text, i) => {
    const words = contentWords(text);
    if (words.length < 3) return;
    const unknown = words.filter((w) => !isKnown(w, vocabulary));
    if (unknown.length / words.length >= 0.75) {
      push({ kind: 'length', severity: 'block', step: i + 1, detail: text, message: `Il passaggio ${i + 1} (${quote(text, 70)}) non viene dal racconto.` });
    }
  });
}

/* ------------------------------------------------------------------ controllo completo */

/**
 * Confronta la riscrittura del modello con il racconto, senza usare altri modelli.
 * Restituisce i passaggi sistemati nella tipografia e l'elenco delle differenze: se ce n'è almeno una
 * bloccante (`block`) la riscrittura non va usata così com'è (`ok` è false).
 */
export function checkRewrite(input: RewriteInput, output: ModelOutput): RewriteResult {
  const discrepancies: Discrepancy[] = [];
  const seen = new Set<string>();
  const push: Push = (d) => {
    if (seen.has(d.message)) return;
    seen.add(d.message);
    discrepancies.push(d);
  };

  let steps: DraftStep[] = output.steps
    .map((s) => ({ ...s, text: tidyStep(s.text) }))
    .filter((s) => s.text !== '');
  const stepTexts = steps.map((s) => s.text);
  const inputText = nfc(input.text);

  // 1. Forma: racconto utilizzabile, numero e lunghezza dei passaggi, lunghezza totale.
  const problem = inputProblem(input);
  if (problem) push(problem);
  if (steps.length === 0) {
    push({ kind: 'schema', severity: 'block', message: 'La riscrittura non ha passaggi.' });
  } else if (steps.length === 1) {
    const short = segment(inputText).length <= 1 && inputText.trim().length <= 160;
    push({
      kind: 'schema',
      severity: short ? 'warn' : 'block',
      message: short ? 'La riscrittura ha un solo passaggio: una ricetta ne ha di solito almeno 2.' : 'La riscrittura ha un solo passaggio, ma il racconto ne descrive di più.',
    });
  } else if (steps.length > REWRITE_LIMITS.maxSteps) {
    push({ kind: 'schema', severity: 'block', message: `La riscrittura ha ${steps.length} passaggi: il massimo è ${REWRITE_LIMITS.maxSteps}.` });
  }
  stepTexts.forEach((t, i) => {
    if (t.length > REWRITE_LIMITS.maxStepChars) {
      push({ kind: 'schema', severity: 'block', step: i + 1, message: `Il passaggio ${i + 1} è troppo lungo (${t.length} caratteri, il massimo è ${REWRITE_LIMITS.maxStepChars}).` });
    }
  });
  const outputChars = stepTexts.reduce((n, t) => n + t.length, 0);
  if (outputChars > inputText.trim().length * 2.2 + 200) {
    push({ kind: 'length', severity: 'block', message: 'La riscrittura è molto più lunga del racconto: probabilmente c\'è qualcosa in più.' });
  }

  // 2-8. Fatti del racconto contro fatti della riscrittura.
  const inputFacts = extractFacts(inputText);
  const perStep = stepTexts.map((t) => extractFacts(t));
  checkRanged('time', inputFacts.durations, located(perStep, (f) => f.durations), push);
  steps = checkTimers(steps, perStep, inputFacts, push);
  checkRanged('temperature', inputFacts.temperatures, located(perStep, (f) => f.temperatures), push);
  checkQuantities(input, inputFacts, perStep, push);
  checkFractions(inputFacts, perStep, push);
  checkIngredients(input, stepTexts, push);
  checkNegations(inputFacts, inputText, perStep, stepTexts.join(' '), push);
  checkOmissions(input, stepTexts, push);
  checkAddedSteps(input, stepTexts, push);

  const modelNotes = { warnings: cleanNotes(output.warnings), missing: cleanNotes(output.missingInformation) };
  const warnings = [...new Set([...modelNotes.warnings, ...discrepancies.filter((d) => d.severity === 'warn').map((d) => d.message)])];
  const missingInformation = [...new Set([...modelNotes.missing, ...detectMissing(input)])];

  return {
    engine: 'ai',
    ok: !discrepancies.some((d) => d.severity === 'block'),
    steps,
    discrepancies,
    warnings,
    missingInformation,
  };
}
