/**
 * Vocabolari del catalogo, senza dipendenze: importabili dal percorso critico senza caricare Zod.
 * `schema.ts` li riesporta e ci costruisce sopra la validazione.
 */
export const UNITS = [
  'g', 'kg', 'ml', 'l', 'pz', 'cucchiaio', 'cucchiaino', 'spicchio', 'pizzico', 'qb', 'foglia', 'rametto',
  'fetta', 'ciuffo', 'manciata', 'bicchiere', 'scatola', 'vasetto', 'cm',
] as const;

export const CATEGORIES = [
  'cremose', 'croccanti', 'pomodoro', 'formaggi', 'pesto-salse-verdi', 'carne-salumi', 'mare', 'verdure',
  'fusion-asiatiche', 'speziate', 'salvacena', 'gourmet-accessibili', 'regionali-rivisitate',
] as const;

export const CATEGORY_LABELS: Record<(typeof CATEGORIES)[number], string> = {
  cremose: 'Cremose',
  croccanti: 'Croccanti',
  pomodoro: 'Pomodoro',
  formaggi: 'Formaggi',
  'pesto-salse-verdi': 'Pesti e salse verdi',
  'carne-salumi': 'Carne e salumi',
  mare: 'Mare',
  verdure: 'Verdure',
  'fusion-asiatiche': 'Fusion asiatiche',
  speziate: 'Speziate',
  salvacena: 'Salvacena',
  'gourmet-accessibili': 'Gourmet accessibili',
  'regionali-rivisitate': 'Regionali rivisitate',
};

export const TECHNIQUES = [
  'boil', 'salt-water', 'chop', 'grate', 'saute', 'fry', 'toast', 'simmer', 'blend', 'whisk', 'roast', 'drain',
  'reserve-water', 'toss', 'emulsify', 'plate', 'rest', 'marinate', 'bake', 'mix', 'zest', 'crisp',
  // M07: pasta fatta a mano
  'knead', 'roll', 'shape',
  // M10: passaggio senza una tecnica precisa (ricette personali: meglio nessuna etichetta che una inventata)
  'other',
] as const;

export const SAUCES = ['rosso', 'arancio', 'crema', 'bianco', 'verde', 'giallo', 'nero', 'marrone', 'rosa', 'olio'] as const;

export const HERO_GLYPHS = [
  'tomato', 'cherry-tomato', 'garlic', 'onion', 'chili', 'lemon', 'lime', 'orange', 'basil', 'parsley', 'herbs',
  'cheese', 'egg', 'cream', 'butter', 'cured-meat', 'sausage', 'chicken', 'beef', 'shrimp', 'mussel', 'clam',
  'squid', 'anchovy', 'tuna', 'salmon', 'mushroom', 'zucchini', 'eggplant', 'bell-pepper', 'pea', 'broccoli',
  'greens', 'pumpkin', 'potato', 'olive', 'caper', 'pistachio', 'walnut', 'nut', 'breadcrumb', 'black-pepper',
  'saffron', 'legume', 'corn', 'sesame', 'soy', 'ginger', 'miso', 'coconut', 'avocado', 'peanut', 'cauliflower',
  'artichoke', 'leek', 'carrot', 'ricotta', 'sea-urchin', 'bottarga', 'honey', 'fennel',
] as const;

export const PASTA_SHAPES = [
  'spaghetti', 'spaghettoni', 'linguine', 'bucatini', 'tagliatelle', 'pappardelle', 'fettuccine', 'mafaldine',
  'rigatoni', 'mezze-maniche', 'penne', 'paccheri', 'calamarata', 'fusilli', 'casarecce', 'trofie', 'strozzapreti',
  'orecchiette', 'farfalle', 'conchiglie', 'lumache', 'ditalini', 'orzo', 'gnocchetti-sardi', 'tortiglioni', 'ziti',
  'lasagne', 'noodles', 'udon', 'ramen', 'radiatori', 'gemelli', 'cavatappi', 'maccheroni',
  // M07: paste ripiene e fatte a mano (pacchetto M06)
  'ravioli', 'culurgiones', 'tortellini', 'agnolotti', 'lorighittas', 'anelletti', 'cannelloni',
] as const;

export const ALLERGENS = [
  'glutine', 'latte', 'uova', 'pesce', 'crostacei', 'molluschi', 'frutta-a-guscio', 'arachidi', 'soia', 'sedano',
  'senape', 'sesamo', 'solfiti', 'lupini',
] as const;

export const DIETS = ['vegetariana', 'vegana', 'senza-carne', 'senza-lattosio', 'piccante'] as const;

export const CUISINES = [
  'italiana', 'italiana-regionale', 'giapponese', 'coreana', 'cinese', 'thai', 'vietnamita', 'indiana',
  'mediorientale', 'messicana', 'filippina', 'americana', 'francese', 'spagnola', 'greca', 'turca', 'nordafricana',
  'fusion', 'internazionale', 'britannica', 'portoghese', 'malese', 'indonesiana', 'ungherese', 'cajun',
  'latinoamericana', 'peruviana', 'somala', 'siriana', 'svizzera',
] as const;

export type Category = (typeof CATEGORIES)[number];
export type Technique = (typeof TECHNIQUES)[number];
export type HeroGlyph = (typeof HERO_GLYPHS)[number];
export type PastaShape = (typeof PASTA_SHAPES)[number];
export type Sauce = (typeof SAUCES)[number];
export type Diet = (typeof DIETS)[number];
export type Unit = (typeof UNITS)[number];

/**
 * Le ricette personali di Seppia hanno una numerazione a parte (da 10001): non incrocia mai quella del ricettario,
 * che continua a crescere per conto suo.
 */
export const PERSONAL_NUMBER_BASE = 10000;
