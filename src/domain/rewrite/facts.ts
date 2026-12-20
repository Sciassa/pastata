import { ingredientAt } from './lexicon';
import { flat, isStopWord, nfc, tokenize, type Tok } from './words';

/**
 * I "fatti" di un testo, estratti senza modelli: tempi, temperature, dosi, frazioni, numeri sciolti e
 * frasi che reggono il senso ("senza aglio", "a fuoco spento", "non frullare"…).
 * I controlli confrontano i fatti del racconto con quelli della riscrittura.
 * Ogni fatto porta il pezzo di testo originale (`raw`) e la posizione (`index`), per poterlo citare.
 */

export interface DurationFact {
  /** Minuti. Per un intervallo "10-12 minuti" sono i due estremi; altrimenti coincidono. */
  min: number;
  max: number;
  raw: string;
  index: number;
}

export interface TemperatureFact {
  /** Gradi centigradi; per "180-200 °C" i due estremi. */
  min: number;
  max: number;
  raw: string;
  index: number;
}

export interface QuantityFact {
  /** Grandezza confrontabile: "g", "ml", "cucchiaio", "spicchio", "uovo", "pz"… */
  dim: string;
  min: number;
  max: number;
  raw: string;
  index: number;
  /** Dose d'acqua ("1 l d'acqua"): non conta come dose fissa da segnalare. */
  water: boolean;
  /** Misura a occhio (mestoli, pizzichi, manciate): ammessa nei passaggi. */
  soft: boolean;
  /** Per i pezzi contati ("2 peperoni"): l'ingrediente. */
  subject: string | null;
}

export type FractionKind = 'metà' | 'un terzo' | 'due terzi' | 'un quarto' | 'tre quarti';

export interface FractionFact {
  kind: FractionKind;
  raw: string;
  index: number;
}

/** Cifra che non è tempo, temperatura né dose riconosciuta ("8 cm", "4 persone"). */
export interface NumberFact {
  value: number;
  raw: string;
  index: number;
}

export type NegationFamily =
  | 'senza'
  | 'non'
  | 'fuoco-spento'
  | 'fuoco'
  | 'prima-della-fine'
  | 'a-freddo'
  | 'a-crudo'
  | 'coperto'
  | 'scoperto'
  | 'al-dente';

export interface NegationFact {
  family: NegationFamily;
  /** Chiave di confronto: uguale nel racconto e nella riscrittura quando il senso è lo stesso. */
  key: string;
  /** Per "senza…" e "non…": le parole negate ("aglio", "frullare"). */
  words: string[];
  raw: string;
  index: number;
}

export interface RewriteFacts {
  durations: DurationFact[];
  temperatures: TemperatureFact[];
  quantities: QuantityFact[];
  fractions: FractionFact[];
  /** Quante volte compare "il resto", "rimasto", "restante": la parte che completa una frazione. */
  complements: number;
  numbers: NumberFact[];
  negations: NegationFact[];
}

/* ------------------------------------------------------------------ numeri */

const NUMBER_WORDS: Record<string, number> = {
  due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12,
  tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19, venti: 20,
  venticinque: 25, trenta: 30, trentacinque: 35, quaranta: 40, quarantacinque: 45, cinquanta: 50, sessanta: 60,
  settanta: 70, ottanta: 80, novanta: 90, cento: 100, centoventi: 120,
};

const TEMPERATURE_WORDS: Record<string, number> = {
  centoquaranta: 140, centocinquanta: 150, centosessanta: 160, centosettanta: 170, centottanta: 180,
  centonovanta: 190, duecento: 200, duecentodieci: 210, duecentoventi: 220, duecentotrenta: 230,
  duecentoquaranta: 240, duecentocinquanta: 250,
};

const longestFirst = (words: string[]): string => [...words].sort((a, b) => b.length - a.length).join('|');

const DIGITS = '\\d+(?:[.,]\\d+)?';
const WORDS = longestFirst(Object.keys(NUMBER_WORDS));
/** Numero in cifre o in lettere, da "due" in su. */
const N = `(?:${DIGITS}|${WORDS})`;
/** Come sopra, più "un/uno/una". */
const N1 = `(?:${DIGITS}|${WORDS}|un[oa]?)`;

function numberValue(s: string | undefined): number | null {
  if (s === undefined) return null;
  const t = s.trim();
  if (/^\d/.test(t)) {
    const v = Number.parseFloat(t.replace(',', '.'));
    return Number.isFinite(v) ? v : null;
  }
  if (/^un[oa]?$/.test(t)) return 1;
  if (/^mezz[oa]$/.test(t)) return 0.5;
  return Object.hasOwn(NUMBER_WORDS, t) ? (NUMBER_WORDS[t] ?? null) : null;
}

const isDigits = (s: string | undefined): boolean => s !== undefined && /^\d/.test(s);
const round = (v: number): number => Math.round(v * 1000) / 1000;

/* ------------------------------------------------------------------ unità di dose */

interface UnitDef {
  dim: string;
  factor: number;
  /** Sigla corta (g, ml, l…): vale solo dopo una cifra. */
  short?: boolean;
  /** Misura a occhio. */
  soft?: boolean;
  /** Conta anche con "un/uno/una" ("uno spicchio", "un litro"). */
  one?: boolean;
}

const UNIT_ROWS: [forms: string, def: UnitDef][] = [
  ['g|gr', { dim: 'g', factor: 1, short: true }],
  ['grammi|grammo', { dim: 'g', factor: 1 }],
  ['kg', { dim: 'g', factor: 1000, short: true }],
  ['chilo|chili|kilo|kili|chilogrammo|chilogrammi', { dim: 'g', factor: 1000, one: true }],
  ['hg', { dim: 'g', factor: 100, short: true }],
  ['etto|etti', { dim: 'g', factor: 100, one: true }],
  ['ml', { dim: 'ml', factor: 1, short: true }],
  ['millilitri', { dim: 'ml', factor: 1 }],
  ['cl', { dim: 'ml', factor: 10, short: true }],
  ['dl', { dim: 'ml', factor: 100, short: true }],
  ['l|lt', { dim: 'ml', factor: 1000, short: true }],
  ['litro|litri', { dim: 'ml', factor: 1000, one: true }],
  ['cucchiaio|cucchiai', { dim: 'cucchiaio', factor: 1, one: true }],
  ['cucchiaino|cucchiaini', { dim: 'cucchiaino', factor: 1, one: true }],
  ['spicchio|spicchi', { dim: 'spicchio', factor: 1, one: true }],
  ['uovo|uova', { dim: 'uovo', factor: 1, one: true }],
  ['tuorlo|tuorli', { dim: 'tuorlo', factor: 1, one: true }],
  ['albume|albumi', { dim: 'albume', factor: 1, one: true }],
  ['dado|dadi', { dim: 'dado', factor: 1, one: true }],
  ['fetta|fette|fettina|fettine', { dim: 'fetta', factor: 1 }],
  ['foglia|foglie|fogliolina|foglioline', { dim: 'foglia', factor: 1 }],
  ['tazza|tazze', { dim: 'tazza', factor: 1, one: true }],
  ['tazzina|tazzine', { dim: 'tazzina', factor: 1, one: true }],
  ['bicchiere|bicchieri', { dim: 'bicchiere', factor: 1, one: true }],
  ['bicchierino|bicchierini', { dim: 'bicchierino', factor: 1, one: true }],
  ['scatola|scatole|scatoletta|scatolette|lattina|lattine', { dim: 'scatola', factor: 1, one: true }],
  ['vasetto|vasetti|barattolo|barattoli', { dim: 'vasetto', factor: 1, one: true }],
  ['confezione|confezioni|busta|buste|bustina|bustine|panetto|panetti', { dim: 'confezione', factor: 1, one: true }],
  ['mestolo|mestoli|mestolino|mestolini', { dim: 'mestolo', factor: 1, soft: true }],
  ['pizzico|pizzichi', { dim: 'pizzico', factor: 1, soft: true }],
  ['manciata|manciate', { dim: 'manciata', factor: 1, soft: true }],
  ['rametto|rametti', { dim: 'rametto', factor: 1, soft: true }],
  ['ciuffo|ciuffi|mazzetto|mazzetti', { dim: 'ciuffo', factor: 1, soft: true }],
];

/** Con "un/uno/una" queste contano anche da sole ("un uovo", "uno spicchio"). */
const COUNTED_ALONE: ReadonlySet<string> = new Set(['spicchio', 'uovo', 'tuorlo', 'albume', 'dado', 'g', 'ml']);

const UNITS = new Map<string, UnitDef>();
for (const [forms, def] of UNIT_ROWS) for (const f of forms.split('|')) UNITS.set(f, def);

/** Unità dell'elenco ingredienti → grandezza usata nei confronti. */
export function ingredientDimension(unit: string, qty: number): { dim: string; value: number } | null {
  const u = unit.trim().toLowerCase().replace(/\./g, '');
  if (u === 'pz' || u === 'pezzo' || u === 'pezzi' || u === '') return { dim: 'pz', value: qty };
  const def = UNITS.get(u);
  return def ? { dim: def.dim, value: round(qty * def.factor) } : null;
}

/* ------------------------------------------------------------------ maschera delle posizioni già lette */

class Mask {
  private readonly spans: [number, number][] = [];
  free(from: number, to: number): boolean {
    return !this.spans.some(([a, b]) => from < b && to > a);
  }
  take(from: number, to: number): void {
    this.spans.push([from, to]);
  }
}

/* ------------------------------------------------------------------ temperature */

const TEMPERATURE_DIGITS = /\b(\d{2,3})(?:\s?[-/]\s?(\d{2,3}))?\s?(?:°\s?c(?![a-z])|°|gradi(?![a-z]))/g;
const TEMPERATURE_WORDS_RE = new RegExp(`\\b(${longestFirst(Object.keys(TEMPERATURE_WORDS))})\\s+gradi(?![a-z])`, 'g');
/** "forno a 180" senza unità: nel parlato è una temperatura. Solo tre cifre, per non confonderla con i minuti. */
const OVEN_BARE = /\b(?:forno|inforn[a-z]*)(?:\s+[a-z']+){0,3}?\s+a\s+(\d{3})(?![\d.,]|\s?(?:°|gradi|g\b|gr\b|ml\b|w\b|watt|min|sec))/g;

function readTemperatures(src: string, f: string, mask: Mask): TemperatureFact[] {
  const out: TemperatureFact[] = [];
  const push = (index: number, length: number, a: number, b: number): void => {
    if (!mask.free(index, index + length)) return;
    mask.take(index, index + length);
    out.push({ min: Math.min(a, b), max: Math.max(a, b), raw: src.slice(index, index + length).trim(), index });
  };
  for (const m of f.matchAll(TEMPERATURE_DIGITS)) {
    const a = Number(m[1]);
    push(m.index, m[0].length, a, m[2] ? Number(m[2]) : a);
  }
  for (const m of f.matchAll(TEMPERATURE_WORDS_RE)) {
    const v = TEMPERATURE_WORDS[m[1] ?? ''];
    if (v !== undefined) push(m.index, m[0].length, v, v);
  }
  for (const m of f.matchAll(OVEN_BARE)) {
    const digits = m[1] ?? '';
    const at = m.index + m[0].length - digits.length;
    if (!mask.free(at, at + digits.length)) continue;
    mask.take(at, at + digits.length);
    out.push({ min: Number(digits), max: Number(digits), raw: src.slice(m.index, m.index + m[0].length).trim(), index: m.index });
  }
  return out;
}

/* ------------------------------------------------------------------ tempi */

const FIXED_DURATIONS: [RegExp, number][] = [
  [/\bun\s+quarto\s+d'\s?ora\b/g, 15],
  [/\btre\s+quarti\s+d'\s?ora\b/g, 45],
  [/\b(?:una\s+)?mezz'?\s?or(?:a|etta)\b/g, 30],
  [/\bun\s+paio\s+d(?:i\s+|')ore\b/g, 120],
  [/\bun\s+paio\s+d(?:i\s+|')minut[io]\b/g, 2],
  [/\buna\s+decina\s+di\s+minuti\b/g, 10],
  [/\buna\s+quindicina\s+di\s+minuti\b/g, 15],
  [/\buna\s+ventina\s+di\s+minuti\b/g, 20],
  [/\buna\s+trentina\s+di\s+minuti\b/g, 30],
  [/\buna\s+quarantina\s+di\s+minuti\b/g, 40],
  [/\bmezzo\s+minuto\b/g, 0.5],
];

const RANGE = `(?:(?:\\s?(?<sym>[-/])\\s?|\\s+(?<conj>o|a|ai|e|e\\s+i)\\s+|(?<gap>\\s+))(?<b>${N}))?`;
const LEAD = `\\b(?:(?<pre>da|dai|tra|fra)\\s+(?:i\\s+|gli\\s+)?)?`;

const HOURS = new RegExp(
  `${LEAD}(?:(?<a>${N1})${RANGE}\\s?|(?<apos>un')\\s?)(?<unit>or[ae]|orett[ae]|h)(?![a-z])` +
    `(?:\\s+e\\s+(?:(?<half>mezz[oa])|(?<q1>un\\s+quarto)|(?<q3>tre\\s+quarti)|(?<extra>${N})(?:\\s?min(?:ut[oi])?(?![a-z])|(?=\\s*(?:[.,;:!?)]|$)))))?`,
  'dg',
);
const MINUTES = new RegExp(
  `${LEAD}(?<a>${N1})${RANGE}\\s?(?<unit>minut(?:ini|ino|etti|etto|i|o)|min)(?![a-z])(?:\\s+e\\s+(?<half>mezzo))?`,
  'dg',
);
const SECONDS = new RegExp(`${LEAD}(?<a>${N1})${RANGE}\\s?(?<unit>second[io]|sec)(?![a-z])`, 'dg');
/** "10'" scritto come si fa sui pacchi di pasta. */
const PRIME_MINUTES = /(\d{1,3})\s?'(?!['a-z0-9])/g;

function readDurations(src: string, f: string, mask: Mask): DurationFact[] {
  const out: DurationFact[] = [];
  const push = (index: number, end: number, a: number, b: number): void => {
    if (!mask.free(index, end)) return;
    mask.take(index, end);
    out.push({ min: round(Math.min(a, b)), max: round(Math.max(a, b)), raw: src.slice(index, end).trim(), index });
  };

  for (const [re, minutes] of FIXED_DURATIONS) {
    for (const m of f.matchAll(re)) push(m.index, m.index + m[0].length, minutes, minutes);
  }

  const scan = (re: RegExp, factor: number): void => {
    for (const m of f.matchAll(re)) {
      const g = m.groups ?? {};
      const spans = m.indices?.groups ?? {};
      const end = m.index + m[0].length;
      const unit = g.unit ?? '';
      let a = g.apos ? 1 : numberValue(g.a);
      let b = numberValue(g.b);
      let start = m.index;
      if (a === null) continue;
      if (unit === 'h' && !isDigits(g.a)) continue;
      if (b !== null) {
        // "da 10 a 12", "tra 10 e 12": le parole "a" ed "e" fanno un intervallo solo con il loro "da" o "tra".
        const conj = g.conj?.replace(/\s+/g, ' ');
        const pre = g.pre;
        const validWordRange =
          conj === undefined || conj === 'o' || ((conj === 'a' || conj === 'ai') && (pre === 'da' || pre === 'dai')) ||
          ((conj === 'e' || conj === 'e i') && (pre === 'tra' || pre === 'fra'));
        // "10 12 minuti", detto a voce senza trattino: vale solo tra due cifre vicine ("2 5 minuti dopo" no).
        const validSpokenRange = g.gap === undefined || (isDigits(g.a) && isDigits(g.b) && b > a && b <= a * 2);
        if (!validWordRange || !validSpokenRange) {
          // Non è un intervallo: vale solo il numero attaccato all'unità ("ne metto 2 e 5 minuti dopo…").
          a = b;
          b = null;
          start = spans.b?.[0] ?? start;
        }
      } else if (g.pre) {
        // "tra 5 minuti": la preposizione non fa parte del tempo.
        start = spans.a?.[0] ?? start;
      }
      let lo = a * factor;
      let hi = (b ?? a) * factor;
      let tail = 0;
      if (g.half) tail = factor === 60 ? 30 : 0.5;
      else if (g.q1) tail = 15;
      else if (g.q3) tail = 45;
      else if (g.extra) tail = numberValue(g.extra) ?? 0;
      lo += tail;
      hi += tail;
      push(start, end, lo, hi);
    }
  };
  scan(HOURS, 60);
  scan(MINUTES, 1);
  scan(SECONDS, 1 / 60);

  for (const m of f.matchAll(PRIME_MINUTES)) {
    const before = m.index > 0 ? f.charAt(m.index - 1) : ' ';
    if (/[a-z0-9'.,]/.test(before)) continue;
    const v = Number(m[1]);
    push(m.index, m.index + m[0].length, v, v);
  }
  return out.sort((x, y) => x.index - y.index);
}

/* ------------------------------------------------------------------ dosi */

const QUANTITY = new RegExp(
  `\\b(?<a>${N1}|mezz[oa])(?:(?:\\s?(?<sym>[-/])\\s?|\\s+(?<conj>o)\\s+)(?<b>${N}))?\\s?(?<unit>${longestFirst([...UNITS.keys()])})(?![a-z'])(?<half>\\s+e\\s+mezz[oa])?`,
  'g',
);

/** "1/2 cucchiaino" è mezzo cucchiaino; "2/3 cucchiai" invece nel parlato è "due o tre". */
const SMALL_FRACTIONS: Record<string, number> = { '1/2': 0.5, '1/3': 1 / 3, '1/4': 0.25, '3/4': 0.75 };

function readQuantities(src: string, f: string, mask: Mask): QuantityFact[] {
  const out: QuantityFact[] = [];
  for (const m of f.matchAll(QUANTITY)) {
    const g = m.groups ?? {};
    const def = UNITS.get(g.unit ?? '');
    if (!def) continue;
    const end = m.index + m[0].length;
    if (!mask.free(m.index, end)) continue;
    const a = numberValue(g.a);
    const b = numberValue(g.b);
    if (a === null) continue;
    const article = /^un[oa]?$/.test(g.a ?? '');
    if (def.short && (!isDigits(g.a) || (g.b !== undefined && !isDigits(g.b)))) continue;
    if (article && !def.one) continue;
    const rest = f.slice(end);
    // "un cucchiaio di legno" è un attrezzo, non una dose.
    if ((def.dim === 'cucchiaio' || def.dim === 'cucchiaino') && /^\s+di\s+legno\b/.test(rest)) continue;
    // Con l'articolo, un contenitore è una dose solo se dice di che cosa: "un bicchiere di vino" sì,
    // "mescola con un cucchiaio", "il fondo di un bicchiere", "forma un panetto" no.
    if (article && !COUNTED_ALONE.has(def.dim) && !/^\s+d(?:i\s|')/.test(rest)) continue;
    let lo = a;
    let hi = b ?? a;
    if (b !== null && g.sym === '/') {
      const frac = SMALL_FRACTIONS[`${a}/${b}`];
      if (frac !== undefined) {
        lo = frac;
        hi = frac;
      }
    }
    if (g.half) {
      lo += 0.5;
      hi += 0.5;
    }
    mask.take(m.index, end);
    out.push({
      dim: def.dim,
      min: round(Math.min(lo, hi) * def.factor),
      max: round(Math.max(lo, hi) * def.factor),
      raw: src.slice(m.index, end).trim(),
      index: m.index,
      water: /^\s*(?:di\s+acqua|d'\s?acqua)/.test(rest),
      soft: def.soft === true,
      subject: null,
    });
  }
  return out;
}

const COUNT_FILLERS = new Set(['bei', 'belle', 'bella', 'bel', 'grossi', 'grosse', 'grossa', 'grandi', 'piccoli', 'piccole', 'piccola']);

/** Pezzi contati: "2 peperoni", "tre zucchine", "mezza cipolla". L'articolo ("una cipolla") non conta come dose. */
function readCountedIngredients(src: string, toks: Tok[], mask: Mask): QuantityFact[] {
  const out: QuantityFact[] = [];
  const words = toks.map((t) => t.w);
  for (let k = 0; k < toks.length; k++) {
    const tok = toks[k];
    if (!tok || /^un[oa]?$/.test(tok.w)) continue;
    const value = numberValue(tok.w);
    if (value === null || !mask.free(tok.i, tok.i + tok.w.length)) continue;
    let at = k + 1;
    if (COUNT_FILLERS.has(words[at] ?? '')) at++;
    const hit = ingredientAt(words, at);
    if (!hit) continue;
    const last = toks[at + hit.length - 1];
    if (!last) continue;
    const end = last.i + last.w.length;
    // Tra il numero e l'ingrediente non deve esserci punteggiatura ("…alle 8, cozze…").
    if (/[.,;:!?]/.test(src.slice(tok.i, end))) continue;
    mask.take(tok.i, end);
    out.push({ dim: 'pz', min: value, max: value, raw: src.slice(tok.i, end), index: tok.i, water: false, soft: false, subject: hit.label });
  }
  return out;
}

/* ------------------------------------------------------------------ frazioni */

const FRACTIONS: [RegExp, FractionKind][] = [
  [/\bmeta\b/g, 'metà'],
  [/\bdimezz[a-z]+/g, 'metà'],
  [/\b1\s?\/\s?2\b/g, 'metà'],
  [/\b(?:un|1)\s+terzo\b/g, 'un terzo'],
  [/\b1\s?\/\s?3\b/g, 'un terzo'],
  [/\b(?:due|2)\s+terzi\b/g, 'due terzi'],
  [/\b2\s?\/\s?3\b/g, 'due terzi'],
  [/\b(?:un|1)\s+quarto\b/g, 'un quarto'],
  [/\b1\s?\/\s?4\b/g, 'un quarto'],
  [/\b(?:tre|3)\s+quarti\b/g, 'tre quarti'],
  [/\b3\s?\/\s?4\b/g, 'tre quarti'],
];

const COMPLEMENT = /\b(?:il\s+resto|il\s+rimanente|rimast[oaie]|rimanent[ei]|restant[ei]|avanzat[oaie])\b/g;

function readFractions(src: string, f: string, mask: Mask): FractionFact[] {
  const out: FractionFact[] = [];
  for (const [re, kind] of FRACTIONS) {
    for (const m of f.matchAll(re)) {
      const end = m.index + m[0].length;
      if (!mask.free(m.index, end)) continue;
      mask.take(m.index, end);
      out.push({ kind, raw: src.slice(m.index, end), index: m.index });
    }
  }
  return out.sort((x, y) => x.index - y.index);
}

/* ------------------------------------------------------------------ numeri sciolti */

function readNumbers(src: string, f: string, mask: Mask): NumberFact[] {
  const out: NumberFact[] = [];
  for (const m of f.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const end = m.index + m[0].length;
    if (!mask.free(m.index, end)) continue;
    const value = numberValue(m[0]);
    if (value === null) continue;
    const next = /^\s?[a-z°%]+/.exec(f.slice(end))?.[0] ?? '';
    out.push({ value, raw: src.slice(m.index, end + next.length).trim(), index: m.index });
  }
  return out;
}

/* ------------------------------------------------------------------ frasi che reggono il senso */

/** Parole da saltare dopo "senza" o "non" per arrivare a quella che conta ("non ci metto l'aglio" → metto, aglio). */
const NEGATION_SKIP = new Set([
  'il', 'lo', 'la', 'l', 'i', 'gli', 'le', 'un', 'uno', 'una', 'di', 'del', 'dello', 'della', 'dei', 'degli', 'delle',
  'd', 'mai', 'piu', 'troppo', 'ancora', 'mica', 'ci', 'ne', 'li', 'si', 'mi', 'ti', 'vi', 'far', 'fare', 'farlo',
  'farla', 'farli', 'farle', 'faccio', 'fai', 'fa', 'deve', 'devono', 'devi', 'devo', 'bisogna', 'va', 'vanno',
  'serve', 'servono', 'sono', 'sia', 'siano', 'ho', 'ha', 'hai', 'lasciare', 'lasciar', 'lascio', 'lasciarlo',
  'lasciarla', 'lasciarli', 'lasciarle', 'voglio', 'vuoi', 'aver', 'avere', 'essere', 'alcun', 'alcuna', 'nessun',
  'nessuna', 'niente', 'nulla', 'tutto', 'tutta', 'tutti', 'tutte', 'proprio', 'assolutamente', 'e',
]);
/** Qui la negazione finisce. */
const NEGATION_STOP = new Set(['ed', 'o', 'ma', 'poi', 'perche', 'che', 'se', 'quando', 'finche', 'altrimenti', 'cosi', 'senza', 'non', 'intanto', 'quindi']);
/** "non so", "non ricordo", "non solo", "non appena", "non mi piace": modi di dire o motivi, non istruzioni. */
const NEGATION_IDIOMS = new Set([
  'so', 'saprei', 'ricordo', 'ricordi', 'sicuro', 'sicura', 'importa', 'idea', 'detto', 'dico', 'solo', 'appena', 'sempre', 'tanto',
  'molto', 'piace', 'piacciono', 'piaceva', 'amo', 'sopporto', 'digerisco',
]);

const SCOPERTO = /\bsenza\s+(?:il\s+)?coperchio\b|\bscopert[oaie]\b|\bscoperchi[a-z]*\b|\b(?:tolg[oa]|togli[a-z]*|lev[oa])\s+(?:il\s+)?coperchio\b|\bnon\s+(?:lo\s+|la\s+|li\s+|le\s+)?(?:copr[a-z]+|copert[oaie])\b/g;
const COPERTO = /\b(?:copert[oaie]|copr[oi]|copri[a-z]*|coprire|coprendo|coperchio)\b/g;
const SPENTO = /\b(?:(?:a\s+)?(?:fuoco|fiamma|fornello|gas)\s+spent[oa]|spe(?:ng[oa]|gn[a-z]+)(?:\s+(?:il\s+|la\s+)?(?:fuoco|fiamma|fornello|gas))?|(?:[a-z]+\s+)?(?:fuori\s+|lontano\s+|via\s+)?dal\s+(?:fuoco|fornello))\b/g;
const FIRE_LEVEL = /\b(?:a\s+|su\s+)?(?:fuoco|fiamma)\s+(?:molto\s+|piuttosto\s+|abbastanza\s+|bello\s+|bella\s+)?(?:al\s+)?(medi[oa][-\s]bass[oa]|medi[oa][-\s]alt[oa]|bassissim[oa]|bass[oa]|dolce|lent[oa]|minimo|moderat[oa]|medi[oa]|alt[oa]|viv[oa]|vivace|allegr[oa]|forte|massimo|sostenut[oa])\b/g;
const FIRE_MOVE = /\b(alz[a-z]+|abbass[a-z]+)\s+(?:un\s+po'?\s+)?(?:il\s+|la\s+)?(?:fuoco|fiamma)\b/g;
const BEFORE_END = /\bprima\s+(?:della\s+fine|di\s+fine\s+cottura|del\s+termine|del\s+tempo|che\s+finisca|di\s+finire)(?:\s+(?:della\s+|di\s+|la\s+)?cottura)?\b/g;

function fireLevel(word: string): string {
  const w = word.replace(/\s/g, '-');
  if (/^medi[oa]-bass/.test(w)) return 'medio-basso';
  if (/^medi[oa]-alt/.test(w)) return 'medio-alto';
  if (/^(bass|dolce|lent|minimo)/.test(w)) return 'basso';
  if (/^(medi|moderat)/.test(w)) return 'medio';
  return 'alto';
}

function readNegations(src: string, f: string, toks: Tok[]): NegationFact[] {
  const out: NegationFact[] = [];
  const mask = new Mask();
  const add = (family: NegationFamily, key: string, index: number, length: number, words: string[] = []): void => {
    out.push({ family, key, words, raw: src.slice(index, index + length).trim(), index });
  };

  for (const m of f.matchAll(SCOPERTO)) {
    mask.take(m.index, m.index + m[0].length);
    add('scoperto', 'scoperto', m.index, m[0].length);
  }
  for (const m of f.matchAll(COPERTO)) {
    const end = m.index + m[0].length;
    if (!mask.free(m.index, end)) continue;
    // "copri con la mozzarella" non è un coperchio.
    const rest = f.slice(end);
    if (/^\s+(?:con|di)\s/.test(rest) && !/^\s+con\s+(?:il\s+|un\s+)?coperchio\b/.test(rest)) continue;
    add('coperto', 'coperto', m.index, m[0].length);
  }
  for (const m of f.matchAll(SPENTO)) add('fuoco-spento', 'fuoco-spento', m.index, m[0].length);
  for (const m of f.matchAll(FIRE_LEVEL)) add('fuoco', `fuoco:${fireLevel(m[1] ?? '')}`, m.index, m[0].length);
  // "alzo il fuoco" vale come fuoco alto, "abbasso il fuoco" come fuoco basso.
  for (const m of f.matchAll(FIRE_MOVE)) add('fuoco', (m[1] ?? '').startsWith('alz') ? 'fuoco:alto' : 'fuoco:basso', m.index, m[0].length);
  for (const m of f.matchAll(BEFORE_END)) add('prima-della-fine', 'prima-della-fine', m.index, m[0].length);
  for (const m of f.matchAll(/\ba\s+freddo\b/g)) add('a-freddo', 'a-freddo', m.index, m[0].length);
  for (const m of f.matchAll(/\ba\s+crudo\b/g)) add('a-crudo', 'a-crudo', m.index, m[0].length);
  for (const m of f.matchAll(/\bal\s+dente\b/g)) add('al-dente', 'al-dente', m.index, m[0].length);

  const sameClause = (from: Tok, to: Tok): boolean => !/[.,;:!?\n]/.test(f.slice(from.i + from.w.length, to.i));

  for (let k = 0; k < toks.length; k++) {
    const tok = toks[k];
    if (!tok || (tok.w !== 'senza' && tok.w !== 'non' && tok.w !== 'niente')) continue;
    if (!mask.free(tok.i, tok.i + tok.w.length)) continue;
    if (tok.w === 'niente') {
      // "niente formaggio" vale "senza formaggio"; "non fa niente", "niente di che", "niente male" sono modi di dire.
      const next = toks[k + 1]?.w ?? '';
      if (!next || NEGATION_SKIP.has(next) || NEGATION_STOP.has(next) || isStopWord(next) || next === 'male' || next.length < 3) continue;
    }
    if (tok.w === 'non') {
      // "finché non è morbido", "fino a quando l'acqua non bolle": qui "non" non nega niente.
      let pleonastic = false;
      for (let b = k - 1; b >= Math.max(0, k - 4); b--) {
        const prev = toks[b];
        if (!prev || !sameClause(prev, tok)) break;
        const before = toks[b - 1]?.w ?? '';
        if (/^(finche|finquando|fintanto)$/.test(prev.w) || ((prev.w === 'che' || prev.w === 'quando') && /^(fino|fin|meno|a)$/.test(before))) {
          pleonastic = true;
          break;
        }
      }
      if (pleonastic) continue;
    }
    const words: string[] = [];
    let last = tok;
    for (let j = k + 1; j < toks.length && j <= k + 7 && words.length < 2; j++) {
      const next = toks[j];
      if (!next || !sameClause(last, next) || NEGATION_STOP.has(next.w)) break;
      if (next.w === 'e' && words.length > 0) {
        // "senza sale e pepe" continua; "senza olio e alla fine…" finisce qui.
        const after = toks[j + 1]?.w ?? '';
        if (!after || isStopWord(after) || NEGATION_SKIP.has(after) || NEGATION_STOP.has(after)) break;
        continue;
      }
      if (NEGATION_SKIP.has(next.w) || /^\d+$/.test(next.w)) continue;
      // "non appena", "non solo", "non so": modi di dire, la negazione non c'è.
      if (tok.w === 'non' && words.length === 0 && NEGATION_IDIOMS.has(next.w)) break;
      if (isStopWord(next.w)) {
        if (words.length > 0) break;
        continue;
      }
      words.push(next.w);
      last = next;
    }
    if (words.length === 0) continue;
    const end = last.i + last.w.length;
    const family = tok.w === 'non' ? 'non' : 'senza';
    add(family, `${family}:${words[0] ?? ''}`, tok.i, end - tok.i, words);
  }
  return out.sort((x, y) => x.index - y.index);
}

/* ------------------------------------------------------------------ ingresso unico */

/**
 * Estrae i fatti di un testo. L'ordine conta: prima le temperature, poi i tempi, poi le dosi, poi le frazioni;
 * quello che è già stato letto non viene riletto ("un quarto d'ora" è un tempo, non la frazione "un quarto").
 */
export function extractFacts(text: string): RewriteFacts {
  const src = nfc(text);
  const f = flat(src);
  const toks = tokenize(f);
  const mask = new Mask();
  const temperatures = readTemperatures(src, f, mask);
  const durations = readDurations(src, f, mask);
  const quantities = readQuantities(src, f, mask);
  const fractions = readFractions(src, f, mask);
  quantities.push(...readCountedIngredients(src, toks, mask));
  quantities.sort((x, y) => x.index - y.index);
  const numbers = readNumbers(src, f, mask);
  const complements = [...f.matchAll(COMPLEMENT)].length;
  return { durations, temperatures, quantities, fractions, complements, numbers, negations: readNegations(src, f, toks) };
}
