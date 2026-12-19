/**
 * Attrezzi di testo per la riscrittura: confronto di parole, divisione del racconto in pezzi, tipografia.
 * Tutto deterministico e senza dipendenze: gira uguale nel Worker, nel browser e nei test.
 */

const PLAIN: Record<string, string> = {
  à: 'a', á: 'a', â: 'a', ä: 'a', è: 'e', é: 'e', ê: 'e', ë: 'e', ì: 'i', í: 'i', î: 'i', ï: 'i',
  ò: 'o', ó: 'o', ô: 'o', ö: 'o', ù: 'u', ú: 'u', û: 'u', ü: 'u',
  '’': "'", '‘': "'", '`': "'", '´': "'", 'ʼ': "'", '“': '"', '”': '"',
  '–': '-', '—': '-', '−': '-', '‐': '-', '‑': '-', '\u00a0': ' ', '\t': ' ', 'º': '°', '˚': '°',
};

/** Unicode composto: da qui in poi le posizioni nel testo "piatto" e nel testo vero coincidono. */
export function nfc(s: string): string {
  return s.normalize('NFC');
}

/**
 * Testo "piatto" con la STESSA lunghezza dell'originale (già in NFC): minuscole, niente accenti,
 * apostrofi e trattini raddrizzati. Si cerca qui e si cita dal testo vero, alla stessa posizione.
 */
export function flat(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s.charAt(i);
    const low = ch.toLowerCase();
    const c = low.length === 1 ? low : ch;
    out += Object.hasOwn(PLAIN, c) ? (PLAIN[c] ?? c) : c;
  }
  return out;
}

/** Solo lettere e cifre, separate da uno spazio: per confrontare parole senza punteggiatura. */
export function fold(s: string): string {
  return flat(nfc(s)).replace(/[^a-z0-9]+/g, ' ').trim();
}

export function wordsOf(s: string): string[] {
  const f = fold(s);
  return f ? f.split(' ') : [];
}

export interface Tok {
  w: string;
  /** Posizione di inizio nel testo piatto. */
  i: number;
}

/** Parole con la loro posizione, a partire da un testo già piatto. */
export function tokenize(flatText: string): Tok[] {
  const out: Tok[] = [];
  for (const m of flatText.matchAll(/[a-z0-9]+/g)) out.push({ w: m[0], i: m.index });
  return out;
}

/** Parole che non portano contenuto: articoli, preposizioni, pronomi, avverbi di passaggio, ausiliari, unità di tempo. */
const STOP = new Set([
  'il', 'lo', 'la', 'le', 'gli', 'un', 'uno', 'una', 'del', 'dello', 'della', 'dei', 'degli', 'delle', 'dell',
  'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'all', 'dal', 'dallo', 'dalla', 'dai', 'dagli', 'dalle', 'dall',
  'nel', 'nello', 'nella', 'nei', 'negli', 'nelle', 'nell', 'sul', 'sullo', 'sulla', 'sui', 'sugli', 'sulle', 'sull',
  'col', 'coi', 'con', 'per', 'tra', 'fra', 'che', 'chi', 'cui', 'non', 'piu', 'meno', 'come', 'anche', 'pure',
  'poi', 'dopo', 'prima', 'allora', 'quindi', 'intanto', 'frattempo', 'infine', 'fine', 'punto', 'questo', 'questa',
  'questi', 'queste', 'quello', 'quella', 'quelli', 'quelle', 'quell', 'quel', 'quando', 'mentre', 'appena', 'finche',
  'fino', 'circa', 'quasi', 'ancora', 'subito', 'gia', 'cosi', 'proprio', 'tipo', 'cioe', 'cmq', 'comunque', 'ecco',
  'praticamente', 'diciamo', 'insomma', 'tutto', 'tutta', 'tutti', 'tutte', 'insieme', 'sopra', 'sotto', 'dentro',
  'fuori', 'bene', 'molto', 'poco', 'poca', 'pochi', 'poche', 'tanto', 'tanta', 'tanti', 'tante', 'troppo', 'altro',
  'altra', 'altri', 'altre', 'ogni', 'qualche', 'sono', 'sia', 'siano', 'era', 'essere', 'avere', 'hai', 'hanno',
  'viene', 'vengono', 'deve', 'devono', 'devi', 'devo', 'faccio', 'fai', 'fare', 'far', 'fatto', 'fatta', 'falli',
  'falla', 'fallo', 'falle', 'facendo', 'mio', 'mia', 'miei', 'mie', 'tuo', 'tua', 'suo', 'sua', 'loro', 'noi', 'voi',
  'lui', 'lei', 'ecc', 'eccetera', 'minuti', 'minuto', 'minutini', 'minutino', 'min', 'ora', 'ore', 'secondi',
  'gradi', 'volta', 'volte', 'bello', 'bella', 'belli', 'belle', 'giusto', 'serve', 'servono', 'vuoi', 'voglio',
  'puoi', 'posso', 'sei', 'ben', 'via', 'qui', 'qua', 'ecco', 'niente', 'nulla', 'solo', 'sempre', 'mai', 'pero',
  'oppure', 'senza', 'verso', 'ciao', 'grazie',
]);

export function isStopWord(w: string): boolean {
  return STOP.has(w);
}

/** Parole di contenuto (almeno 3 lettere, non di servizio, non numeri), senza ripetizioni. */
export function contentWords(s: string): string[] {
  const seen = new Set<string>();
  for (const w of wordsOf(s)) {
    if (w.length < 3 || STOP.has(w) || /^\d+$/.test(w)) continue;
    seen.add(w);
  }
  return [...seen];
}

function commonPrefix(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  return i;
}

/** Verbi irregolari frequenti in cucina: "tolgo" e "togli", "spengo" e "spegni", "sciolgo" e "sciogli", "tengo" e "tieni". */
const IRREGULAR_ROOTS: [RegExp, string][] = [
  [/^tolg/, 'togl'], [/^speng/, 'spegn'], [/^sciolg/, 'sciogl'], [/^teng/, 'tien'], [/^raccolg/, 'raccogl'], [/^scelg/, 'scegl'],
];

function regularRoot(w: string): string {
  for (const [re, to] of IRREGULAR_ROOTS) if (re.test(w)) return w.replace(re, to);
  return w;
}

/**
 * Stessa radice, in modo largo: "taglio" e "taglia", "metto" e "mettili", "bolle" e "bollore".
 * Serve per capire se una parola del racconto si ritrova nella riscrittura (e viceversa), non per gli ingredienti.
 */
export function sameRoot(first: string, second: string): boolean {
  if (first === second) return true;
  const a = regularRoot(first);
  const b = regularRoot(second);
  const n = Math.min(a.length, b.length);
  if (n < 3) return false;
  const p = commonPrefix(a, b);
  return p >= 5 || (p >= 4 && p >= n - 2) || (p >= 3 && p >= n - 1);
}

/** Stessa parola a meno della desinenza: "peperone" e "peperoni" sì, "pomodori" e "pomodorini" no. */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const p = commonPrefix(a, b);
  return p >= 3 && p >= Math.max(a.length, b.length) - 2;
}

function editDistance(a: string, b: string, limit: number): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      const v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > limit) return best;
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/**
 * Errore di battitura plausibile ("panceta" per "pancetta"): solo parole di almeno 6 lettere con la stessa iniziale.
 * Le parole corte restano fuori apposta: "aglio" non deve passare perché nel racconto c'è "agli".
 */
export function nearTypo(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 6 || a.charCodeAt(0) !== b.charCodeAt(0)) return false;
  const limit = Math.max(a.length, b.length) >= 9 ? 2 : 1;
  if (Math.abs(a.length - b.length) > limit) return false;
  return editDistance(a, b, limit) <= limit;
}

/* ------------------------------------------------------------------ divisione del racconto in pezzi */

const ABBREVIATIONS = new Set([
  'q', 'b', 'qb', 'min', 'ca', 'es', 'ecc', 'gr', 'g', 'kg', 'ml', 'cl', 'dl', 'l', 'lt', 'sec', 'n', 'nr', 'h', 'c',
]);

/** Frasi di una riga: si chiude su . ! ? … seguiti da spazio o fine riga, non su decimali e abbreviazioni ("q.b.", "min."). */
function sentences(line: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;
  while (i < line.length) {
    const ch = line.charAt(i);
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '…') {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < line.length && '.!?…'.includes(line.charAt(j))) j++;
    const atEnd = j >= line.length;
    const spaceAfter = !atEnd && /\s/.test(line.charAt(j));
    let split = atEnd || spaceAfter;
    if (split && !atEnd && ch === '.' && j === i + 1) {
      const before = /([a-zA-Z]+)$/.exec(line.slice(start, i))?.[1]?.toLowerCase() ?? '';
      if (ABBREVIATIONS.has(before)) {
        const next = line.slice(j).trimStart().charAt(0);
        split = next !== '' && next !== next.toLowerCase();
      }
    }
    if (split) {
      const s = line.slice(start, j).trim();
      if (s) out.push(s);
      start = j;
    }
    i = j;
  }
  const tail = line.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

const CONNECTORS = /\b(dopodiche|dopo di che|nel frattempo|nel mentre|a questo punto|alla fine|intanto|infine|quindi|poi|dopo)\b/g;
/** Sotto questa lunghezza un pezzo tagliato su un connettivo non sta in piedi da solo. */
const MIN_CONNECTOR_PIECE = 25;
/** Sotto questa lunghezza un frammento si riattacca al pezzo vicino. */
const MIN_FRAGMENT = 15;

/**
 * Taglia una frase sui connettivi di sequenza ("poi", "intanto", "alla fine"…) quando i due pezzi restano
 * abbastanza lunghi. Cade solo la virgola prima del connettivo: le parole restano tutte ("e poi" resta "e poi").
 */
function splitOnConnectors(sentence: string): string[] {
  const f = flat(sentence);
  const out: string[] = [];
  let start = 0;
  let lastCut: { from: number; to: number } | null = null;
  for (const m of f.matchAll(CONNECTORS)) {
    let pieceStart = m.index;
    let q = pieceStart;
    while (q > 0 && f.charAt(q - 1) === ' ') q--;
    const conj = /(?:^|[\s,;:])(e|ed|ma)$/.exec(f.slice(0, q));
    const hadConjunction = conj !== null;
    if (conj?.[1]) {
      pieceStart = q - conj[1].length;
      q = pieceStart;
    }
    let hadPunctuation = false;
    while (q > 0 && ' ,;:'.includes(f.charAt(q - 1))) {
      if (f.charAt(q - 1) !== ' ') hadPunctuation = true;
      q--;
    }
    if (q <= start) continue; // connettivo a inizio pezzo: niente da tagliare
    const word = m[0];
    // "dopo" taglia solo a inizio proposizione ("…, dopo 5 minuti"), non in "subito dopo" o "5 minuti dopo".
    if (word === 'dopo' && !hadPunctuation && !hadConjunction) continue;
    if (word === 'alla fine' && /\bfino$/.test(f.slice(0, q))) continue;
    if (f.slice(m.index + word.length).trim() === '') continue;
    if (q - start < MIN_CONNECTOR_PIECE) continue;
    out.push(sentence.slice(start, q));
    lastCut = { from: q, to: pieceStart };
    start = pieceStart;
  }
  const tail = sentence.slice(start);
  if (lastCut && tail.trim().length < MIN_CONNECTOR_PIECE && out.length > 0) {
    // L'ultimo pezzo è troppo corto: si riattacca com'era, virgola compresa.
    const prev = out.pop() ?? '';
    out.push(prev + sentence.slice(lastCut.from, lastCut.to) + tail);
  } else {
    out.push(tail);
  }
  return out.map((p) => p.trim()).filter(Boolean);
}

/**
 * Divide il racconto in pezzi nell'ordine in cui è scritto: righe, elenchi ("1.", "-", "•"), fine frase,
 * connettivi di sequenza. Non riscrive e non toglie parole (cadono solo il segno dell'elenco e la virgola
 * prima di un connettivo). Lo usano il ripiego senza AI e il controllo "frase sparita".
 */
export function segment(text: string): string[] {
  const pieces: string[] = [];
  for (const rawLine of nfc(text).replace(/\r\n?/g, '\n').split(/\n+/)) {
    const line = rawLine.trim().replace(/^(?:\d{1,2}[.)]|[-–—•*·])\s+/, '').trim();
    if (!line) continue;
    for (const s of sentences(line)) pieces.push(...splitOnConnectors(s));
  }
  // Frammenti troppo corti ("Fatto.", "ok"): si uniscono al pezzo prima; il primo si unisce a quello dopo.
  const merged: string[] = [];
  for (const p of pieces) {
    const prev = merged[merged.length - 1];
    if (prev !== undefined && (p.length < MIN_FRAGMENT || prev.length < MIN_FRAGMENT)) merged[merged.length - 1] = `${prev} ${p}`;
    else merged.push(p);
  }
  return merged;
}

/* ------------------------------------------------------------------ tipografia */

/**
 * Sistemazione tipografica che non cambia il senso: spazi, apostrofi dritti, "2-3 minuti", "180 °C",
 * punteggiatura elementare, maiuscola iniziale e punto finale.
 */
export function tidyText(text: string): string {
  let s = nfc(text)
    .replace(/[’‘`´ʼ]/g, "'")
    .replace(/[\u00a0\t\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Intervalli: "2 – 3 minuti", "2/3 minuti" → "2-3 minuti".
  s = s.replace(/(\d+)\s*[–—−‐‑-]\s*(\d+)(?=\s*(?:minut|min\b|or[ae]\b|second|°|gradi))/gi, '$1-$2');
  s = s.replace(/(\d+)\s*\/\s*(\d+)(?=\s*minut)/gi, (all, a: string, b: string) => (Number(b) > Number(a) ? `${a}-${b}` : all));
  // Temperature: "180°", "180°C", "180 ° c" → "180 °C".
  s = s.replace(/(\d)\s*[°º˚]\s*[cC]?(?![a-zA-Z])/g, '$1 °C');
  // Punteggiatura elementare.
  s = s
    .replace(/\s+([,;:.!?])/g, '$1')
    .replace(/([,;:])(?:\s*[,;:])+/g, '$1')
    .replace(/!{2,}/g, '!')
    .replace(/\?{2,}/g, '?')
    .replace(/\.{4,}/g, '...')
    .replace(/(^|[^.])\.\.(?!\.)/g, '$1.')
    .replace(/([,;:])(?=[^\s\d])/g, '$1 ')
    .replace(/^[\s,;:.•*·–—-]+/, '')
    .replace(/[\s,;:]+$/, '');
  if (!s) return '';
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (!/[.!?…]$/.test(s)) s += '.';
  return s;
}
