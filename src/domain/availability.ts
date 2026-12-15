/**
 * Reperibilità degli ingredienti (milestone 04), dimensione indipendente da costo e complessità.
 *   A — Spesa semplice: supermercato italiano normale, o un'alternativa comune indicata.
 *   B — Qualcosa di particolare: regionale, etnico o soprattutto nei supermercati ben forniti.
 *   C — Pastata sperimentale: ingredienti specialistici, spesso da negozio dedicato.
 *
 * La classificazione è editoriale e deterministica: una lista di regole sul nome dell'ingrediente.
 * Il livello della ricetta è il più alto tra gli ingredienti non facoltativi; il livello "con le alternative"
 * sostituisce ogni ingrediente particolare con l'alternativa indicata. Nessuna regola dice che un prodotto è
 * presente in ogni punto vendita: i cataloghi online non lo dimostrano.
 */
import type { Ingredient } from './schema';

export type AvailabilityLevel = 'A' | 'B' | 'C';

export const AVAILABILITY_LABELS: Record<AvailabilityLevel, string> = {
  A: 'Spesa semplice',
  B: 'Qualcosa di particolare',
  C: 'Pastata sperimentale',
};

export const AVAILABILITY_HINTS: Record<AvailabilityLevel, string> = {
  A: 'Tutto da supermercato normale.',
  B: 'Uno o più ingredienti regionali, etnici o da supermercato ben fornito.',
  C: 'Serve almeno un ingrediente specialistico, spesso da negozio dedicato.',
};

interface Rule {
  match: RegExp;
  level: Exclude<AvailabilityLevel, 'A'>;
  /** Alternativa concreta; se manca, l'ingrediente resta al suo livello anche nella variante. */
  alt?: string;
  /** Livello dell'alternativa, se non è da spesa semplice. */
  altLevel?: AvailabilityLevel;
}

// L'ordine conta: vince la prima regola che corrisponde.
const RULES: Rule[] = [
  // C — specialistici
  { match: /chinkiang/, level: 'C', alt: 'aceto balsamico con qualche goccia di salsa di soia' },
  { match: /chipotle/, level: 'C', alt: 'paprika affumicata, un pizzico di peperoncino e un cucchiaino di concentrato' },
  { match: /jerk/, level: 'C', alt: 'paprika, timo secco, pimento o pepe, peperoncino e un pizzico di zucchero' },
  { match: /doenjang/, level: 'C', alt: 'miso', altLevel: 'B' },
  { match: /gochugaru/, level: 'C', alt: 'peperoncino in fiocchi con un po’ di paprika dolce' },
  { match: /kasuri|fieno greco/, level: 'C', alt: 'si può omettere' },
  { match: /foglie di curry/, level: 'C', alt: 'si possono omettere; una foglia di alloro in cottura' },
  { match: /ketchup di banana/, level: 'C', alt: 'ketchup classico' },
  { match: /melassa di melograno/, level: 'C', alt: 'aceto balsamico con un cucchiaino di miele' },
  { match: /mirin/, level: 'C', alt: 'vino bianco secco con mezzo cucchiaino di zucchero' },
  { match: /\bsake\b/, level: 'C', alt: 'vino bianco secco' },
  { match: /xawaash/, level: 'C', alt: 'cumino, coriandolo in polvere, cannella e pepe nero' },
  { match: /lao gan ma|peperoncino croccante/, level: 'C', alt: 'olio con aglio tostato e peperoncino in fiocchi fatto in padella' },
  { match: /sichuan/, level: 'C', alt: 'pepe nero macinato fresco con un po’ di scorza di limone' },
  { match: /poblano/, level: 'C', alt: 'peperoni verdi o friggitelli' },
  { match: /pul biber|aleppo/, level: 'C', alt: 'peperoncino in fiocchi con un po’ di paprika dolce' },
  { match: /shaoxing/, level: 'C', alt: 'vino bianco secco con un goccio di marsala secco' },
  { match: /cruschi/, level: 'C', alt: 'paprika dolce affumicata (manca la croccantezza)' },
  { match: /mizithra/, level: 'C', alt: 'ricotta salata' },
  // B — particolari ma da supermercato ben fornito, regionali o etnici
  { match: /gochujang/, level: 'B', alt: 'concentrato di pomodoro, peperoncino, un cucchiaino di miele e salsa di soia (gusto diverso)' },
  { match: /\bmiso\b/, level: 'B', alt: 'salsa di soia in quantità ridotta (meno rotondo)' },
  { match: /kimchi/, level: 'B' },
  { match: /tahina|pasta di sesamo/, level: 'B', alt: 'burro di arachidi senza zucchero (attenzione: arachidi)' },
  { match: /olio di sesamo/, level: 'B', alt: 'olio di semi con semi di sesamo tostati' },
  { match: /salsa d['’]ostrica/, level: 'B', alt: 'salsa di soia con un pizzico di zucchero' },
  { match: /salsa di pesce|fish sauce/, level: 'B', alt: 'colatura di alici o un filetto d’acciuga sciolto' },
  { match: /soia scura/, level: 'B', alt: 'salsa di soia normale' },
  { match: /aceto di riso/, level: 'B', alt: 'aceto di mele con un pizzico di zucchero' },
  { match: /\bnori\b/, level: 'B', alt: 'si può omettere' },
  { match: /noodles/, level: 'B', alt: 'spaghetti o linguine' },
  { match: /pak choi/, level: 'B', alt: 'spinaci o coste' },
  { match: /panko/, level: 'B', alt: 'pangrattato grosso' },
  { match: /garam masala/, level: 'B', alt: 'curry in polvere' },
  { match: /harissa/, level: 'B', alt: 'crema di peperoncino con un pizzico di cumino' },
  { match: /colatura/, level: 'B', alt: 'acciughe sott’olio sciolte in padella' },
  { match: /chorizo/, level: 'B', alt: 'salame piccante e paprika affumicata' },
  { match: /crème fra[iî]che/, level: 'B', alt: 'panna acida o panna con qualche goccia di limone' },
  { match: /panna acida/, level: 'B', alt: 'yogurt greco intero' },
  { match: /latte evaporato/, level: 'B', alt: 'latte intero ridotto di un terzo in pentolino' },
  { match: /lievito alimentare/, level: 'B', alt: 'parmigiano grattugiato (la ricetta non è più vegana)' },
  { match: /formaggio vegetale/, level: 'B', alt: 'lievito alimentare in scaglie', altLevel: 'B' },
  { match: /coriandolo fresco/, level: 'B', alt: 'prezzemolo con un po’ di scorza di lime' },
  { match: /aneto/, level: 'B', alt: 'aneto secco o barbe di finocchio' },
  { match: /finocchietto selvatico/, level: 'B', alt: 'barbe di finocchio o aneto' },
  { match: /menta secca/, level: 'B', alt: 'menta fresca tritata' },
  { match: /maggiorana fresca/, level: 'B', alt: 'maggiorana secca o origano' },
  { match: /shiitake/, level: 'B', alt: 'champignon e pleurotus' },
  { match: /friarielli/, level: 'B', alt: 'cime di rapa o broccoletti' },
  { match: /provolone del monaco/, level: 'B', alt: 'provolone dolce' },
  { match: /fiore sardo/, level: 'B', alt: 'pecorino stagionato' },
  { match: /kefalotyri/, level: 'B', alt: 'pecorino grattugiato' },
  { match: /busiate/, level: 'B', alt: 'casarecce' },
  { match: /sarde fresche/, level: 'B', alt: 'sarde surgelate già pulite' },
  { match: /topinambur/, level: 'B', alt: 'patate' },
];

export interface SpecialIngredient {
  name: string;
  level: Exclude<AvailabilityLevel, 'A'>;
  alternative?: string;
}

export interface Availability {
  level: AvailabilityLevel;
  /** Livello usando le alternative indicate. */
  adaptedLevel: AvailabilityLevel;
  special: SpecialIngredient[];
}

const ORDER: Record<AvailabilityLevel, number> = { A: 0, B: 1, C: 2 };
const max = (a: AvailabilityLevel, b: AvailabilityLevel) => (ORDER[b] > ORDER[a] ? b : a);

export function availabilityAtMost(level: AvailabilityLevel, limit: AvailabilityLevel): boolean {
  return ORDER[level] <= ORDER[limit];
}

/** Il nome offre già un'alternativa comune ("kefalotyri o pecorino") o è un misto ("erbe fresche (origano, aneto, basilico)"). */
const COMMON_ALTERNATIVE =
  /\b(o|oppure)\s+(pecorino|ricotta salata|pangrattato|prezzemolo|casarecce|spinaci|erba cipollina)\b|^cipollotto o\b|\([^)]*,[^)]*,[^)]*\)/;

export function classifyIngredient(name: string): Rule | undefined {
  const n = name.toLowerCase();
  if (COMMON_ALTERNATIVE.test(n)) return undefined;
  return RULES.find((r) => r.match.test(n));
}

export function classifyAvailability(ingredients: Pick<Ingredient, 'name' | 'optional'>[]): Availability {
  let level: AvailabilityLevel = 'A';
  let adaptedLevel: AvailabilityLevel = 'A';
  const special: SpecialIngredient[] = [];
  for (const ing of ingredients) {
    const rule = classifyIngredient(ing.name);
    if (!rule) continue;
    special.push({ name: ing.name, level: rule.level, ...(rule.alt ? { alternative: rule.alt } : {}) });
    if (ing.optional) continue;
    level = max(level, rule.level);
    adaptedLevel = max(adaptedLevel, rule.alt ? (rule.altLevel ?? 'A') : rule.level);
  }
  return { level, adaptedLevel, special };
}
