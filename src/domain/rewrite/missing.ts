import { PASTA_SHAPES } from '../constants';
import { extractFacts } from './facts';
import { findIngredients, mentionsIngredient, STAPLES } from './lexicon';
import { flat, fold, isStopWord, nearTypo, nfc, sameWord, wordsOf } from './words';
import type { RewriteInput } from './types';

/** Nomi con cui nel racconto si chiama la pasta: la parola "pasta", i formati del catalogo e quello della ricetta. */
export function pastaWords(pastaShape: string): string[] {
  const out = new Set<string>(['pasta', 'gnocchi', 'tagliolini', 'pici', 'ditali', 'mezze penne', 'pennette', 'sedanini']);
  for (const s of PASTA_SHAPES) out.add(s.replace(/-/g, ' '));
  const own = fold(pastaShape);
  if (own) out.add(own);
  return [...out];
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Il testo parla di cuocere la pasta? Controllo largo, perché si usa in due versi:
 * - sul racconto, per avvisare che la cottura della pasta non è raccontata (meglio tacere che avvisare a torto);
 * - sulla riscrittura, per accorgersi che il modello l'ha aggiunta di suo.
 * Bastano: scolare, lessare, bollire, "al dente", l'acqua della pasta, un verbo di cottura vicino alla pasta,
 * oppure un tempo subito dopo la pasta.
 */
export function mentionsPastaCooking(text: string, pastaShape: string): boolean {
  const f = fold(text);
  if (/\b(?:scol[a-z]+|less[a-z]+|sbollent[a-z]+|boll[a-z]+|al dente)\b/.test(f)) return true;
  if (/\bacqua (?:salata|di cottura|della pasta|per la pasta|della cottura)\b/.test(f)) return true;
  const pasta = `(?:${pastaWords(pastaShape).map(escapeRe).join('|')})`;
  const cook = '(?:cuoc[a-z]*|cuocere|cott[oaie]|cottura|butt[a-z]+|cal[oaie]|calare|tuff[a-z]+)';
  const near = '(?: [a-z0-9]+){0,5}? ';
  // "pasta 10 min", scritto di fretta: un tempo subito dopo la pasta è la sua cottura.
  const timed = `\\b${pasta}(?: [a-z]+){0,2}? (?:\\d+|un|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|dodici|quindici) (?:min|minuti|minuto)\\b`;
  return new RegExp(`\\b${cook}${near}${pasta}\\b`).test(f) || new RegExp(`\\b${pasta}${near}${cook}\\b`).test(f) || new RegExp(timed).test(f);
}

/** Aggettivi e precisazioni che nell'elenco ingredienti accompagnano il nome ma nel racconto di solito non si dicono. */
const DESCRIPTORS = new Set([
  'grattugiato', 'grattugiata', 'fresco', 'fresca', 'freschi', 'fresche', 'tritato', 'tritata', 'secco', 'secca',
  'secchi', 'nero', 'nera', 'bianco', 'bianca', 'rosso', 'rossa', 'rossi', 'rosse', 'grosso', 'fino', 'extravergine',
  'oliva', 'intero', 'intera', 'dolce', 'piccante', 'affumicato', 'affumicata', 'stagionato', 'tostati', 'tostate',
  'surgelati', 'surgelate', 'novelli', 'sgusciati', 'rigati', 'rigate', 'lisce', 'integrale', 'integrali', 'grande',
  'grandi', 'piccolo', 'piccola', 'piccoli', 'medio', 'media', 'maturi', 'mature', 'sott', 'romano', 'reggiano',
  'padano', 'cucina', 'tipo', 'zuccherato', 'spalmabile', 'vegetale',
]);

/** L'ingrediente dell'elenco si ritrova in queste parole? A favore di chi scrive: basta una parola del nome. */
export function ingredientNameMentioned(name: string, words: readonly string[]): boolean {
  const nameWords = wordsOf(name);
  for (const hit of findIngredients(nameWords)) if (mentionsIngredient(words, hit.label)) return true;
  for (const n of nameWords) {
    if (n.length < 4 || isStopWord(n) || DESCRIPTORS.has(n) || /^\d+$/.test(n)) continue;
    if (words.some((w) => sameWord(n, w) || nearTypo(n, w))) return true;
  }
  return false;
}

export function isPastaIngredient(name: string, pastaShape: string): boolean {
  const nameWords = wordsOf(name);
  const pasta = pastaWords(pastaShape).flatMap((p) => p.split(' ')).filter((p) => p.length >= 4);
  return nameWords.some((n) => pasta.some((p) => sameWord(n, p)));
}

function isStapleIngredient(name: string): boolean {
  const hits = findIngredients(wordsOf(name));
  return hits.length > 0 && hits.every((h) => STAPLES.has(h.label));
}

const EGGS: ReadonlySet<string> = new Set(['uova', 'tuorli', 'albumi']);
const HOMEMADE: ReadonlySet<string> = new Set(['pesto', 'ragù', 'besciamella']);

/** L'ingrediente è nominato solo per dire che non c'è ("senza aglio", "l'aglio non lo metto")? */
function onlyNegated(words: readonly string[], hits: readonly { at: number }[]): boolean {
  return hits.every((h) => {
    for (let k = h.at - 1; k >= Math.max(0, h.at - 4); k--) {
      const w = words[k];
      if (w === 'senza' || w === 'non' || w === 'niente' || w === 'no') return true;
    }
    return words[h.at + 1] === 'non' || words[h.at + 2] === 'non';
  });
}

/**
 * Cose che nel racconto sembrano mancare o non tornare. Guarda solo il racconto e l'elenco ingredienti,
 * e scrive note o domande: mai un'istruzione di cucina inventata. Nel dubbio non dice niente.
 */
export function detectMissing(input: RewriteInput): string[] {
  const out: string[] = [];
  const text = nfc(input.text);
  const words = wordsOf(text);
  if (words.length === 0) return out;

  if (!mentionsPastaCooking(text, input.pastaShape)) out.push('Nel racconto non si dice quando cuoci la pasta.');

  // Ingredienti dell'elenco mai nominati nel racconto (non quelli facoltativi, non sale, pepe, olio, acqua, non la pasta).
  for (const ing of input.ingredients) {
    const name = ing.name.trim();
    if (!name || ing.optional || isStapleIngredient(name) || isPastaIngredient(name, input.pastaShape)) continue;
    if (!ingredientNameMentioned(name, words)) out.push(`Tra gli ingredienti c'è «${name}», ma nel racconto non compare.`);
  }

  // Ingredienti nominati chiaramente nel racconto ma assenti dall'elenco.
  const listWords: string[] = [];
  for (const ing of input.ingredients) listWords.push('#', ...wordsOf(ing.name));
  const byLabel = new Map<string, { at: number }[]>();
  for (const hit of findIngredients(words)) {
    const list = byLabel.get(hit.label) ?? [];
    list.push(hit);
    byLabel.set(hit.label, list);
  }
  for (const [label, hits] of byLabel) {
    // Acqua e sale si danno per scontati; «pesto», «ragù» e «besciamella» spesso sono la salsa che si sta preparando.
    if (label === 'acqua' || label === 'sale' || HOMEMADE.has(label)) continue;
    if (onlyNegated(words, hits) || mentionsIngredient(listWords, label)) continue;
    // Tuorli e albumi vengono dalle uova dell'elenco, e "le uova" del racconto possono essere i tuorli dell'elenco.
    if (EGGS.has(label) && [...EGGS].some((egg) => mentionsIngredient(listWords, egg))) continue;
    out.push(`Nel racconto compare «${label}», che non è tra gli ingredienti.`);
  }

  // Due temperature o due tempi diversi per il forno: forse uno dei due è un errore. Solo una nota, perché può essere giusto così.
  const f = flat(text);
  const facts = extractFacts(text);
  const nearOven = (index: number): boolean => /\b(?:forno|inforn[a-z]*)\b[^.;!?\n]{0,30}$/.test(f.slice(Math.max(0, index - 45), index));
  const distinct = (items: { min: number; max: number; raw: string }[]): string[] => {
    const byValue = new Map<string, string>();
    for (const item of items) if (!byValue.has(`${item.min}-${item.max}`)) byValue.set(`${item.min}-${item.max}`, item.raw.replace(/^\D*(?=\d)/, ''));
    return [...byValue.values()];
  };
  const ovenTemperatures = distinct(facts.temperatures.filter((t) => /forno|inforn/.test(flat(t.raw)) || nearOven(t.index)));
  const ovenTimes = distinct(facts.durations.filter((d) => nearOven(d.index)));
  if (ovenTemperatures.length >= 2) out.push(`Nel racconto il forno ha due temperature diverse (${ovenTemperatures.join(' e ')}): controlla se è giusto così.`);
  if (ovenTimes.length >= 2) out.push(`Nel racconto il forno ha due tempi diversi (${ovenTimes.join(' e ')}): controlla se è giusto così.`);

  return [...new Set(out)].slice(0, 8);
}
