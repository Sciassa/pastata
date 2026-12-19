import { fold, nearTypo } from './words';

/**
 * Piccolo dizionario di ingredienti comuni in cucina, usato per accorgersi se la riscrittura nomina
 * un ingrediente che nel racconto e nell'elenco ingredienti non c'è.
 *
 * Ogni riga è un ingrediente: la prima forma è il nome da mostrare, le altre sono plurali e varianti.
 * Regole di prudenza:
 * - solo forme scritte per esteso (niente radici automatiche: "una noce di burro" non è "noci", "panno" non è "panna");
 * - niente parole generiche ("formaggio", "verdure", "crema", "sugo", "pasta"): generalizzare non è inventare;
 * - niente parole a doppio senso: "burro nocciola" è un colore, "l'amido della pasta" non è un ingrediente;
 * - le forme di più parole vincono su quelle corte ("vino bianco" prima di "vino", "ricotta salata" prima di "sale").
 */
const RAW: readonly string[] = [
  // base
  'sale|sala|salala|salalo|salale|salali|salare|salata|salato|salate|salati|sale grosso|sale fino',
  'pepe|pepe nero|pepe bianco|pepe rosa|pepa|pepare',
  'olio|olio extravergine d\'oliva|olio extravergine di oliva|olio d\'oliva|olio di oliva|olio extravergine|olio evo',
  'acqua',
  // ortaggi e verdure
  'aglio',
  'cipolla|cipolle|cipollina|cipolline',
  'cipollotto|cipollotti',
  'scalogno|scalogni',
  'porro|porri',
  'sedano',
  'carota|carote',
  'patata|patate',
  'pomodoro|pomodori',
  'pomodorini|pomodorino|ciliegini|ciliegino|datterini|datterino',
  'pomodori secchi|pomodoro secco|pomodorini secchi',
  'passata|passata di pomodoro',
  'polpa di pomodoro',
  'pelati|pomodori pelati',
  'concentrato di pomodoro|concentrato',
  'peperoni|peperone',
  'peperoncino|peperoncini',
  'zucchine|zucchina|zucchini|zucchino',
  'melanzane|melanzana',
  'zucca',
  'fiori di zucca',
  'funghi|fungo',
  'porcini|porcino',
  'champignon',
  'spinaci|spinacino|spinacini',
  'bietole|bietola|biete|bieta',
  'rucola',
  'radicchio',
  'cavolo nero',
  'cavolfiore|cavolfiori',
  'verza',
  'cavolo|cavoli',
  'broccoli|broccolo|broccoletti',
  'cime di rapa',
  'friarielli',
  'carciofi|carciofo',
  'asparagi|asparago',
  'piselli|pisello',
  'fave',
  'fagioli|fagiolo',
  'fagiolini',
  'ceci',
  'lenticchie',
  'mais',
  'finocchio|finocchi',
  'finocchietto',
  'cetriolo|cetrioli',
  'avocado',
  'barbabietola|barbabietole',
  'scarola|indivia',
  'lattuga',
  'topinambur',
  'rape|rapa',
  'ravanelli',
  'cicoria|catalogna|puntarelle',
  'agretti',
  'taccole',
  'songino|valeriana',
  'peperoni cruschi|peperone crusco',
  'edamame',
  'germogli di soia',
  'olive|olive nere|olive verdi|olive taggiasche',
  'capperi|cappero',
  'tartufo',
  // frutta e agrumi
  'limone|limoni|succo di limone|scorza di limone',
  'lime',
  'arancia|arance',
  'pere|pera',
  'mele|mela',
  'fichi',
  'uvetta',
  'cocco',
  'castagne',
  'melograno',
  'pompelmo',
  'fragole',
  'prugne',
  'albicocche',
  // erbe
  'basilico',
  'prezzemolo',
  'origano',
  'rosmarino',
  'salvia',
  'timo',
  'menta|mentuccia',
  'maggiorana',
  'alloro',
  'aneto',
  'coriandolo',
  'dragoncello',
  'erba cipollina',
  'lemongrass',
  // spezie
  'noce moscata',
  'zafferano',
  'curry',
  'curcuma',
  'paprika|paprica',
  'cumino',
  'cannella',
  'chiodi di garofano',
  'semi di finocchio',
  'zenzero',
  'sesamo|semi di sesamo',
  'vaniglia',
  'cardamomo',
  'ginepro',
  'pepe di cayenna',
  'semi di papavero',
  'semi di zucca',
  'rafano',
  'wasabi',
  // condimenti e salse pronte
  'senape',
  'miele',
  'zucchero',
  'aceto balsamico',
  'aceto',
  'salsa di soia|soia',
  'worcestershire|salsa worcestershire',
  'tabasco',
  'ketchup',
  'maionese',
  'miso',
  'tahina|tahin|tahini',
  'gochujang',
  'sriracha',
  'mirin',
  'sake',
  'harissa',
  'nduja',
  'pasta di acciughe',
  'colatura di alici|colatura',
  'latte di cocco',
  'burro di arachidi',
  'olio di sesamo',
  'olio di semi',
  'olio piccante',
  'pesto',
  'besciamella',
  'ragù',
  'hummus',
  'kimchi',
  'salsa di pesce',
  'salsa di ostriche',
  'pasta di curry',
  // latticini e formaggi
  'burro',
  'panna|panna da cucina|panna fresca',
  'latte',
  'latte evaporato',
  'yogurt',
  'mascarpone',
  'ricotta',
  'ricotta salata',
  'robiola',
  'stracchino|crescenza',
  'formaggio spalmabile|philadelphia',
  'mozzarella|mozzarelle|fiordilatte|fior di latte',
  'burrata',
  'stracciatella',
  'scamorza',
  'provola',
  'provolone',
  'caciocavallo',
  'fontina',
  'taleggio',
  'gorgonzola',
  'parmigiano|parmigiano reggiano',
  'grana|grana padano',
  'pecorino|pecorino romano',
  'cacio',
  'feta',
  'caprino',
  'emmental',
  'asiago',
  'brie',
  'primo sale',
  'halloumi',
  'cheddar',
  'groviera|gruyere',
  'caciotta',
  'tomino',
  'montasio',
  'castelmagno',
  'margarina',
  'ghee',
  // uova
  'uova|uovo',
  'tuorli|tuorlo',
  'albumi|albume',
  // salumi e carni
  'guanciale',
  'pancetta',
  'speck',
  'bacon',
  'prosciutto crudo',
  'prosciutto cotto',
  'prosciutto',
  'salsiccia|salsicce',
  'salame|salamino',
  'mortadella',
  'bresaola',
  'wurstel',
  'chorizo',
  'lardo',
  'strutto',
  'pollo',
  'tacchino',
  'manzo',
  'maiale',
  'vitello',
  'agnello',
  'coniglio',
  'anatra',
  'cinghiale',
  'coppa',
  'soppressata',
  'fegatini',
  'carne macinata|carne trita|macinato di manzo|macinato di maiale|macinato misto',
  // pesce
  'tonno',
  'acciughe|acciuga|alici|alice',
  'sarde|sardine',
  'salmone',
  'sgombro',
  'baccalà',
  'merluzzo',
  'pesce spada',
  'orata',
  'branzino',
  'bottarga',
  'vongole',
  'cozze',
  'gamberi|gambero|gamberetti|gamberoni|mazzancolle',
  'scampi',
  'calamari|calamaro|totani',
  'seppie|seppia|nero di seppia',
  'polpo|polipo',
  'granchio|polpa di granchio',
  'ricci di mare',
  'capesante',
  'astice|aragosta',
  'ostriche',
  'trota',
  'triglie',
  'rana pescatrice|coda di rospo',
  'moscardini',
  'telline',
  'alghe|alga nori|nori',
  // frutta secca, pane, farine
  'noci|gherigli',
  'nocciole|granella di nocciole',
  'pistacchi|pistacchio|granella di pistacchi',
  'mandorle|mandorla',
  'pinoli',
  'anacardi',
  'arachidi',
  'pangrattato|pan grattato|pane grattugiato',
  'mollica',
  'pane',
  'crostini',
  'taralli',
  'panko',
  'farina',
  'semola',
  'amido di mais|maizena',
  'lievito',
  'tofu',
  'cacao',
  'cioccolato',
  // liquidi
  'vino bianco',
  'vino rosso',
  'vino',
  'birra',
  'brandy|cognac',
  'vodka',
  'marsala',
  'brodo|brodo vegetale|brodo di pollo|brodo di carne',
];

interface Form {
  label: string;
  words: string[];
}

const FORMS_BY_LABEL = new Map<string, Form[]>();
const FORMS_BY_FIRST_WORD = new Map<string, Form[]>();

for (const row of RAW) {
  const parts = row.split('|');
  const label = parts[0] ?? '';
  const forms = parts.map((p) => ({ label, words: fold(p).split(' ') }));
  FORMS_BY_LABEL.set(label, forms);
  for (const form of forms) {
    const first = form.words[0] ?? '';
    const list = FORMS_BY_FIRST_WORD.get(first) ?? [];
    list.push(form);
    FORMS_BY_FIRST_WORD.set(first, list);
  }
}
for (const list of FORMS_BY_FIRST_WORD.values()) list.sort((a, b) => b.words.length - a.words.length);

/** I nomi del dizionario (uno per ingrediente). */
export const INGREDIENT_LEXICON: readonly string[] = [...FORMS_BY_LABEL.keys()];

/** Ingredienti di base, trattati a parte: non sono mai "ingredienti mancanti" e hanno regole loro nei controlli. */
export const STAPLES: ReadonlySet<string> = new Set(['sale', 'pepe', 'olio', 'acqua']);

function matchesAt(words: readonly string[], at: number, form: readonly string[]): boolean {
  for (let k = 0; k < form.length; k++) if (words[at + k] !== form[k]) return false;
  return true;
}

/** L'ingrediente che comincia alla parola `at` (la forma più lunga), se c'è. */
export function ingredientAt(words: readonly string[], at: number): { label: string; length: number } | null {
  const first = words[at];
  if (first === undefined) return null;
  for (const form of FORMS_BY_FIRST_WORD.get(first) ?? []) {
    if (matchesAt(words, at, form.words)) return { label: form.label, length: form.words.length };
  }
  return null;
}

export interface IngredientHit {
  label: string;
  /** Indice della prima parola. */
  at: number;
  /** Numero di parole occupate. */
  length: number;
}

/**
 * Ingredienti nominati in una sequenza di parole, da sinistra a destra e senza sovrapposizioni:
 * "vino bianco" conta come «vino bianco», non anche come «vino».
 */
export function findIngredients(words: readonly string[]): IngredientHit[] {
  const out: IngredientHit[] = [];
  let i = 0;
  while (i < words.length) {
    const hit = ingredientAt(words, i);
    if (hit) {
      out.push({ label: hit.label, at: i, length: hit.length });
      i += hit.length;
    } else i++;
  }
  return out;
}

/**
 * L'ingrediente compare in queste parole? Controllo largo, a favore di chi scrive: basta una qualsiasi forma,
 * anche dentro un nome più lungo ("vino bianco" contiene «vino») o con un errore di battitura ("panceta").
 */
export function mentionsIngredient(words: readonly string[], label: string): boolean {
  const forms = FORMS_BY_LABEL.get(label);
  if (!forms) return false;
  for (const form of forms) {
    const first = form.words[0] ?? '';
    for (let i = 0; i < words.length; i++) {
      const w = words[i] ?? '';
      if (w === first && matchesAt(words, i, form.words)) return true;
      if (form.words.length === 1 && nearTypo(w, first)) return true;
    }
  }
  return false;
}
