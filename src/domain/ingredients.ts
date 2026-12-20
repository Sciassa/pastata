import { fold } from './text';
import type { ALLERGENS } from './constants';

/**
 * Normalizzazione degli ingredienti: serve a deduplicare, aggregare la lista della spesa e confrontare
 * la dispensa ("cosa abbiamo in casa?"). Tutto deterministico, basato su regole.
 */

const DESCRIPTORS = [
  'grattugiato', 'grattugiata', 'grattugiati', 'grattugiate', 'fresco', 'fresca', 'freschi', 'fresche', 'tritato',
  'tritata', 'tritati', 'tritate', 'sminuzzato', 'a cubetti', 'a dadini', 'a rondelle', 'a fette', 'a listarelle',
  'a julienne', 'tagliato', 'tagliata', 'tagliati', 'tagliate', 'secco', 'secca', 'secchi', 'secche', 'in polvere',
  'macinato', 'macinata', 'in fiocchi', 'extravergine', 'extra vergine', 'di oliva', 'd oliva', 'sgocciolato',
  'sgocciolata', 'sgocciolati', 'sbucciato', 'sbucciata', 'pelato', 'pelata', 'grosso', 'grossa', 'fino', 'fine',
  'stagionato', 'stagionata', 'tostato', 'tostata', 'tostati', 'tostate', 'sgusciato', 'sgusciati', 'sgusciate',
  'a temperatura ambiente', 'freddo', 'fredda', 'caldo', 'calda', 'medio', 'media', 'piccolo', 'piccola', 'grande',
  'biologico', 'bio', 'qualche', 'circa', 'abbondante', 'facoltativo', 'facoltativa', 'per servire', 'per guarnire',
  'dop', 'igp', 'nero', 'nera',
];

const SYNONYMS: Array<[RegExp, string]> = [
  [/^parmigiano( reggiano)?$|^grana( padano)?$|^parmesan$/, 'parmigiano'],
  [/^pecorino( romano| sardo| siciliano)?$/, 'pecorino'],
  [/^(pomodorini|pomodori ciliegini|pomodori datterini|datterini|ciliegini|pomodorini ciliegia|pomodorini ciliegini|pomodorini datterini|pomodori ciliegia|pomodorini rossi|pomodorini gialli)$/, 'pomodorini'],
  [/^(passata|passata di pomodoro|salsa di pomodoro)$/, 'passata di pomodoro'],
  [/^(pomodori pelati|pelati|polpa di pomodoro|pomodori in scatola)$/, 'pomodori pelati'],
  [/^(concentrato di pomodoro|doppio concentrato|triplo concentrato)( di pomodoro)?$/, 'concentrato di pomodoro'],
  [/^(olio|olio evo|olio extravergine|olio d oliva)$/, 'olio extravergine di oliva'],
  [/^(sale|sale fino|sale grosso)$/, 'sale'],
  [/^(pepe|pepe nero)$/, 'pepe'],
  [/^(peperoncino|peperoncino rosso|peperoncini)$/, 'peperoncino'],
  [/^(aglio|spicchio d aglio|spicchi d aglio)$/, 'aglio'],
  [/^(cipolla|cipolla bianca|cipolla dorata|cipolla rossa)$/, 'cipolla'],
  [/^(basilico|foglie di basilico)$/, 'basilico'],
  [/^(prezzemolo|prezzemolo tritato)$/, 'prezzemolo'],
  [/^(limone|limoni|scorza di limone|succo di limone)$/, 'limone'],
  [/^(burro|burro salato|burro chiarificato)$/, 'burro'],
  [/^(panna|panna da cucina|panna fresca|panna liquida)$/, 'panna'],
  [/^(uova|uovo|tuorli|tuorlo|uova intere)$/, 'uova'],
  [/^(guanciale|pancetta|pancetta tesa|pancetta affumicata)$/, 'guanciale o pancetta'],
  [/^(acciughe|alici|filetti di acciuga|acciughe sott olio)$/, 'acciughe'],
  [/^(tonno|tonno sott olio|tonno al naturale)$/, 'tonno'],
  [/^(pangrattato|pane grattugiato|mollica|mollica di pane|panko)$/, 'pangrattato'],
  [/^(salsa di soia|soia|salsa soia)$/, 'salsa di soia'],
  [/^(zucchine|zucchina)$/, 'zucchine'],
  [/^(melanzane|melanzana)$/, 'melanzane'],
  [/^(ceci|ceci cotti|ceci in scatola)$/, 'ceci'],
  [/^(acqua di cottura|acqua di cottura della pasta)$/, 'acqua di cottura'],
];

const PASTA_WORDS = new Set([
  'spaghetti', 'spaghettoni', 'linguine', 'bucatini', 'tagliatelle', 'pappardelle', 'fettuccine', 'mafaldine',
  'rigatoni', 'mezze maniche', 'penne', 'penne rigate', 'paccheri', 'calamarata', 'fusilli', 'casarecce', 'trofie',
  'strozzapreti', 'orecchiette', 'farfalle', 'conchiglie', 'lumache', 'ditalini', 'orzo', 'gnocchetti sardi',
  'tortiglioni', 'ziti', 'lasagne', 'noodles', 'udon', 'ramen', 'radiatori', 'gemelli', 'cavatappi', 'maccheroni',
  'pasta', 'pasta corta', 'pasta lunga', 'tagliolini', 'vermicelli', 'capellini', 'fusilloni', 'pipe', 'pipe rigate',
  'noodles di grano', 'spaghetti di riso', 'noodles di riso', 'mezzi rigatoni', 'sedanini', 'pennette', 'fregola',
]);

export function normalizeIngredient(name: string): string {
  let s = fold(name);
  s = s.replace(/\([^)]*\)/g, ' ');
  for (const d of DESCRIPTORS) s = s.replace(new RegExp(`(^| )${d}( |$)`, 'g'), ' ');
  s = s.replace(/\s+/g, ' ').trim();
  for (const [re, canon] of SYNONYMS) if (re.test(s)) return canon;
  return s;
}

export function isPasta(normalized: string): boolean {
  return PASTA_WORDS.has(normalized) || /\b(pasta|spaghett|noodle|udon|ramen)\b/.test(normalized);
}

export type ShoppingCategory =
  | 'Pasta e cereali'
  | 'Frutta e verdura'
  | 'Latticini e uova'
  | 'Carne e salumi'
  | 'Pesce'
  | 'Dispensa'
  | 'Spezie ed erbe'
  | 'Altro';

export const SHOPPING_ORDER: ShoppingCategory[] = [
  'Frutta e verdura',
  'Pasta e cereali',
  'Latticini e uova',
  'Carne e salumi',
  'Pesce',
  'Dispensa',
  'Spezie ed erbe',
  'Altro',
];

const CAT_RULES: Array<[RegExp, ShoppingCategory]> = [
  [/acqua di cottura|^acqua$/, 'Altro'],
  [/parmigiano|pecorino|grana|mozzarella|burrata|ricotta|stracciatella|provola|scamorza|fontina|gorgonzola|taleggio|feta|mascarpone|formaggio|cheddar|burro|panna|latte|yogurt|uova|tuorl|philadelphia|stracchino|caciocavallo|emmental|halloumi|crescenza|robiola|asiago|brie|ghee/, 'Latticini e uova'],
  [/guanciale|pancetta|salsiccia|prosciutto|speck|mortadella|nduja|salame|chorizo|pollo|manzo|maiale|carne|bacon|wurstel|tacchino|bresaola|lardo/, 'Carne e salumi'],
  [/acciug|alici|tonno|salmone|gamber|cozze|vongole|calamar|seppi|polpo|baccala|sgombro|sarde|bottarga|ricci|pesce|totani|scampi|mazzancolle|surimi|colatura/, 'Pesce'],
  [/basilico|prezzemolo|menta|origano|timo|rosmarino|salvia|erba cipollina|aneto|coriandolo|alloro|maggiorana|pepe|peperoncino|paprika|curcuma|cumino|zafferano|cannella|noce moscata|curry|garam|sale|semi di finocchio|za atar|sumac|harissa|cardamomo|chili|gochugaru|shichimi|furikake|spezi/, 'Spezie ed erbe'],
  [/pomodor|zucchin|melanzan|peperon|cipoll|aglio|scalogn|porr|carot|sedano|limon|lime|arancia|funghi|champignon|porcini|spinaci|rucola|cavol|broccol|cime di rapa|friarielli|piselli|fave|asparagi|carciofi|zucca|patat|finocchi|insalata|lattuga|radicchio|bietol|kale|cavolo nero|avocado|zenzero|cetriol|fagiolini|mais|verza|scarola|erbette|lemongrass|citronella|cipollotti|cipollotto/, 'Frutta e verdura'],
  [/olio|aceto|soia|miso|tahina|concentrato|passata|pelati|ceci|fagioli|lenticchie|legumi|capperi|olive|pangrattato|farina|zucchero|miele|vino|brodo|dado|pistacchi|noci|mandorle|nocciole|pinoli|anacardi|arachidi|burro di arachidi|sesamo|latte di cocco|gochujang|sriracha|senape|maionese|ketchup|sugo|pesto|amido|maizena|sciroppo|salsa|kimchi|panko|mirin|sake|worcestershire|tabasco|fish sauce|nam pla|curry paste|pasta di curry/, 'Dispensa'],
];

export function shoppingCategory(name: string): ShoppingCategory {
  const n = normalizeIngredient(name);
  if (isPasta(n)) return 'Pasta e cereali';
  for (const [re, cat] of CAT_RULES) if (re.test(n)) return cat;
  return 'Altro';
}

// Parole chiave per derivare le preferenze alimentari. Volutamente prudenti: nel dubbio la ricetta NON viene
// marcata vegetariana o vegana.
const MEAT = /\b(?:guanciale|pancetta|salsiccia|prosciutto|speck|mortadella|nduja|salame|chorizo|pollo|manzo|maiale|carne|bacon|wurstel|tacchino|bresaola|lardo|brodo di pollo|brodo di carne|strutto|agnello|vitello|anatra)/;
const FISH = /\b(?:acciug|alici|tonno|salmone|gamber|cozze|vongole|calamar|seppi|polpo|baccala|sgombro|sarde|bottarga|ricci|pesce|totani|scampi|mazzancolle|surimi|colatura|fish sauce|salsa di pesce|nam pla|dashi|katsuobushi|worcestershire|ostric|granchio|aragosta|astice)/;
const ANIMAL = /\b(?:parmigiano|pecorino|grana|mozzarella|burrata|ricotta|stracciatella|provola|scamorza|fontina|gorgonzola|taleggio|feta|mascarpone|formaggio(?! (?:vegetale|vegano|di anacardi))|cheddar|burro(?! (?:di arachidi|di cacao|vegetale|di anacardi|di mandorle))|panna(?! (?:vegetale|di soia|di avena|di cocco))|latte(?! (?:di cocco|di soia|di avena|di mandorl|di riso|vegetale))|yogurt(?! (?:di soia|vegetale|di cocco))|uov|tuorl|miele|philadelphia|stracchino|caciocavallo|emmental|halloumi|crescenza|robiola|asiago|brie|ghee)/;
const DAIRY = /\b(?:parmigiano|pecorino|grana|mozzarella|burrata|ricotta|stracciatella|provola|scamorza|fontina|gorgonzola|taleggio|feta|mascarpone|formaggio(?! (?:vegetale|vegano|di anacardi))|cheddar|burro(?! (?:di arachidi|di cacao|vegetale|di anacardi|di mandorle))|panna(?! (?:vegetale|di soia|di avena|di cocco))|latte(?! (?:di cocco|di soia|di avena|di mandorl|di riso|vegetale))|yogurt(?! (?:di soia|vegetale|di cocco))|philadelphia|stracchino|caciocavallo|emmental|halloumi|crescenza|robiola|asiago|brie|ghee)/;
const EGG_PASTA = /^(?!.*(?:senza uova|di semola)).*\b(?:tagliatelle|pappardelle|fettuccine|tagliolini|all uovo|lasagne)\b/;

export interface DietFlags {
  meat: boolean;
  fish: boolean;
  animal: boolean;
  dairy: boolean;
}

export function dietFlags(ingredientNames: string[]): DietFlags {
  const all = ingredientNames.map((n) => fold(n));
  return {
    meat: all.some((n) => MEAT.test(n)),
    fish: all.some((n) => FISH.test(n)),
    animal: all.some((n) => ANIMAL.test(n) || EGG_PASTA.test(n)),
    dairy: all.some((n) => DAIRY.test(n)),
  };
}

// Allergeni riconoscibili dai nomi degli ingredienti. Stesse regole per il catalogo di base (scripts/build-catalog.ts)
// e per le ricette personali: servono a non dimenticarne uno, non sostituiscono la lettura delle etichette.
const ALLERGEN_RULES: Array<[RegExp, (typeof ALLERGENS)[number]]> = [
  [
    /\b(?:parmigiano|pecorino|grana|mozzarella|burrata|ricotta|stracciatella|provola|scamorza|fontina|gorgonzola|taleggio|feta|mascarpone|formaggio(?! (?:vegetale|vegano|di anacardi))|cheddar|burro(?! (?:di arachidi|di cacao|vegetale|di anacardi|di mandorle))|panna(?! (?:vegetale|di soia|di avena|di cocco))|latte(?! (?:di cocco|di soia|di avena|di mandorl|di riso|vegetale))|yogurt(?! (?:di soia|vegetale|di cocco))|stracchino|caciocavallo|halloumi|robiola|ghee)/,
    'latte',
  ],
  [/\b(?:uov|tuorl|(?:tagliatelle|pappardelle|fettuccine)(?! di semola)|maionese)/, 'uova'],
  [
    /\b(?:acciug|tonno|salmone|sgombro|sarde|bottarga|baccala|pesce|colatura|fish sauce|salsa di pesce|katsuobushi|dashi)/,
    'pesce',
  ],
  [/\b(?:gamber|scampi|mazzancolle|granchio|astice|aragosta)/, 'crostacei'],
  [/\b(?:cozze|vongole|calamar|seppi|polpo|totani|ricci di mare|ostric)/, 'molluschi'],
  [/\b(?:noci\b|mandorl|nocciol|pistacch|anacard|pinoli|noci pecan|macadamia)/, 'frutta-a-guscio'],
  [/arachid/, 'arachidi'],
  [/soia|miso|tofu|edamame|tempeh/, 'soia'],
  [/sesamo|tahina|tahini/, 'sesamo'],
  [/\bsedano/, 'sedano'],
  [/senape/, 'senape'],
  [/\b(?:vino|aceto|mirin|sake)\b/, 'solfiti'],
];

export type Allergen = (typeof ALLERGENS)[number];

/** Allergeni che gli ingredienti lasciano prevedere, con l'ingrediente che li ha fatti scattare. */
export function allergenHints(ingredientNames: string[], pastaShape: string): Array<{ allergen: Allergen; because: string }> {
  const folded = ingredientNames.map((n) => ({ name: n, f: fold(n) }));
  const out: Array<{ allergen: Allergen; because: string }> = [];
  const wheat = !['noodles', 'ramen', 'udon'].includes(pastaShape) || folded.some((n) => /grano|frumento|udon|ramen/.test(n.f));
  if (wheat && !folded.some((n) => /senza glutine|di riso|di mais/.test(n.f))) out.push({ allergen: 'glutine', because: 'pasta di grano' });
  for (const [re, a] of ALLERGEN_RULES) {
    const hit = folded.find((n) => re.test(n.f));
    if (hit) out.push({ allergen: a, because: hit.name });
  }
  return out;
}

export const detectAllergens = (ingredientNames: string[], pastaShape: string): Allergen[] => allergenHints(ingredientNames, pastaShape).map((h) => h.allergen);
