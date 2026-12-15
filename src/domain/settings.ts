import { CATEGORIES, CATEGORY_LABELS, type Category } from './constants';

/**
 * Contenuti essenziali personalizzabili dal proprietario (tabella site_settings).
 * Validazione scritta a mano: questo modulo è sul percorso critico della home e non deve trascinare Zod.
 */
export const DEFAULT_DEDICATION = ['Seppia,', '{n} paste da provare.', 'Il resto lo aggiungiamo noi.'].join('\n');

export interface Dedication {
  text: string;
  signature?: string;
}
export interface Profile {
  ownerName: string;
  tagline?: string;
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** Stringa ripulita entro i limiti, altrimenti undefined. */
const str = (v: unknown, max: number, min = 1): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length >= min && t.length <= max ? t : undefined;
};

export function readProfile(v: unknown): Profile {
  const o = obj(v);
  const ownerName = str(o?.ownerName, 40);
  if (!ownerName) return { ownerName: 'Seppia' };
  const tagline = str(o?.tagline, 120);
  return tagline ? { ownerName, tagline } : { ownerName };
}

export function readDedication(v: unknown): Dedication {
  const o = obj(v);
  const text = str(o?.text, 400);
  if (!text) return { text: DEFAULT_DEDICATION, signature: 'Pietro' };
  const signature = str(o?.signature, 60, 0);
  return signature !== undefined ? { text, signature } : { text };
}

/**
 * Testo di partenza della pagina "La nostra storia", scritto da Pietro (milestone 03). Il primo paragrafo è il titolo
 * della pagina, l'ultimo la chiusa. Il proprietario lo riscrive dal pannello: un testo salvato non viene mai toccato.
 */
export const DEFAULT_STORY = [
  'Tutto è iniziato con una pasta.',
  'A casa della zia di Seppia, tra una padella e una ricetta trovata online, nasce la prima pastata.',
  'Crema di peperoni, speck croccante e robiola.',
  'Da quella sera, cercare una nuova ricetta, provarla e mangiarla insieme è diventato il nostro piccolo rituale.',
  'PASTATA?! nasce per raccogliere tutto questo: le paste da provare, quelle da rifare e i ricordi di quelle già fatte.',
  'Il resto è ancora da cucinare.',
].join('\n\n');

/**
 * Testi di partenza precedenti: se uno è salvato identico vale come "non personalizzato" e mostra quello attuale.
 * Milestone 02, e milestone 03 prima della correzione di Pietro (era robiola, non burrata).
 */
const LEGACY_DEFAULT_STORIES = new Set([
  [
    'Le pastate sono nate a cena, a casa della zia di Seppia.',
    'Da lì è diventata un’abitudine: una sera, una padella, una pasta sfiziosa e veloce, spesso vista sui social.',
    'Finora ne abbiamo fatte tre o quattro, tutte riuscite. Le ricette precise non le abbiamo segnate: si aggiungono al diario quando tornano in mente.',
  ].join('\n\n'),
  DEFAULT_STORY.replace('speck croccante e robiola.', 'speck croccante e burrata.'),
]);

/** Gli ingredienti della prima pastata, come li ha raccontati Pietro. Solo questi: il procedimento non è noto. */
export const FIRST_PASTATA_INGREDIENTS = ['Crema di peperoni', 'Speck croccante', 'Robiola'] as const;

export interface Story {
  text: string;
}

export function readStory(v: unknown): Story {
  const text = str(obj(v)?.text, 2000);
  return { text: text && !LEGACY_DEFAULT_STORIES.has(text.trim()) ? text : DEFAULT_STORY };
}

/** Divide il testo in titolo (primo paragrafo), corpo e chiusa (ultimo paragrafo, se ce ne sono almeno tre). */
export function storyParts(text: string) {
  const ps = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const headline = ps[0] ?? '';
  const rest = ps.slice(1);
  const closing = rest.length >= 2 ? rest[rest.length - 1]! : null;
  return { headline, body: closing ? rest.slice(0, -1) : rest, closing };
}

const DEFAULT_LABELS = { ...CATEGORY_LABELS };

/** Applica le etichette personalizzate delle categorie (o ripristina quelle predefinite). */
export function applyCategoryLabels(v: unknown): void {
  const labels = obj(obj(v)?.labels) ?? {};
  for (const c of CATEGORIES) (CATEGORY_LABELS as Record<Category, string>)[c] = str(labels[c], 40) ?? DEFAULT_LABELS[c];
}

export const defaultCategoryLabel = (c: Category) => DEFAULT_LABELS[c];
