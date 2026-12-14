import { z } from 'zod';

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
] as const;

export const ALLERGENS = [
  'glutine', 'latte', 'uova', 'pesce', 'crostacei', 'molluschi', 'frutta-a-guscio', 'arachidi', 'soia', 'sedano',
  'senape', 'sesamo', 'solfiti', 'lupini',
] as const;

export const DIETS = ['vegetariana', 'vegana', 'senza-carne', 'senza-lattosio', 'piccante'] as const;

export const CUISINES = [
  'italiana', 'italiana-regionale', 'giapponese', 'coreana', 'cinese', 'thai', 'vietnamita', 'indiana',
  'mediorientale', 'messicana', 'filippina', 'americana', 'francese', 'spagnola', 'greca', 'turca', 'nordafricana',
  'fusion', 'internazionale', 'britannica', 'portoghese', 'malese', 'indonesiana',
] as const;

const rating = z.number().int().min(1).max(5);
const text = (max = 600) => z.string().trim().min(1).max(max);

export const IngredientSchema = z.object({
  name: text(80),
  qty: z.number().positive().max(5000).nullable(),
  unit: z.enum(UNITS),
  group: z.enum(['pasta', 'condimento', 'dispensa', 'guarnizione']),
  essential: z.boolean(),
  optional: z.boolean(),
  pantry: z.boolean(),
  note: z.string().max(160).optional(),
});

export const StepSchema = z.object({
  text: text(700),
  minutes: z.number().min(0).max(120).nullable(),
  timerMin: z.number().min(0.5).max(120).nullable(),
  technique: z.enum(TECHNIQUES),
});

const PairingItem = z.object({ style: text(120), why: text(320) });

export const SourceSchema = z.object({
  url: z.url(),
  platform: z.enum(['website', 'tiktok', 'instagram', 'youtube']),
  domain: text(80),
  publication: text(120),
  author: text(120),
  authorKey: z.string().regex(/^[a-z0-9-]+$/),
  verification: z.enum(['fetched', 'search_indexed', 'not_accessible', 'owner']),
  /** Su cosa si basa il contenuto: pagina letta, estratti con ingredienti, solo titolo (ricostruzione editoriale). */
  contentBasis: z.enum(['page', 'snippet', 'title', 'owner']),
  verifiedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  evidence: z.string().max(800),
  missingInfo: z.string().max(600).optional(),
});

export const RecipeSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/).max(80),
  slug: z.string().regex(/^[a-z0-9-]+$/).max(90),
  number: z.number().int().min(1).max(9999),
  title: text(120),
  originalTitle: z.string().max(200).optional(),
  description: text(400),
  category: z.enum(CATEGORIES),
  tags: z.array(z.string().max(40)).max(16),
  diets: z.array(z.enum(DIETS)),
  cuisine: z.enum(CUISINES),
  region: z.string().max(60).optional(),
  pasta: z.object({ shape: z.enum(PASTA_SHAPES), alternatives: z.array(z.enum(PASTA_SHAPES)).max(6) }),
  servings: z.number().int().min(1).max(12),
  ingredients: z.array(IngredientSchema).min(2).max(30),
  times: z.object({
    prep: z.number().min(0).max(120),
    cook: z.number().min(0).max(180),
    total: z.number().min(3).max(240),
  }),
  ratings: z.object({ cost: rating, speed: rating, complexity: rating }),
  steps: z.array(StepSchema).min(2).max(14),
  substitutions: z.array(text(300)).max(10),
  mistakes: z.array(text(300)).max(10),
  foodSafety: z.array(text(300)).max(6),
  allergens: z.array(z.enum(ALLERGENS)),
  equipment: z.array(text(60)).max(12),
  pairing: z.object({ wine: PairingItem, beer: PairingItem, soft: PairingItem }),
  source: SourceSchema,
  visual: z.object({
    kind: z.enum(['illustration', 'photo']),
    sauce: z.enum(SAUCES),
    hero: z.array(z.enum(HERO_GLYPHS)).min(1).max(4),
    photoPath: z.string().max(300).optional(),
  }),
  editorial: z.object({ adapted: z.string().max(900), estimated: z.boolean() }),
  status: z.enum(['active', 'archived']).default('active'),
});

export type Recipe = z.infer<typeof RecipeSchema>;
export type Ingredient = z.infer<typeof IngredientSchema>;
export type Step = z.infer<typeof StepSchema>;
export type Category = (typeof CATEGORIES)[number];
export type Technique = (typeof TECHNIQUES)[number];
export type HeroGlyph = (typeof HERO_GLYPHS)[number];
export type PastaShape = (typeof PASTA_SHAPES)[number];
export type Sauce = (typeof SAUCES)[number];
export type Diet = (typeof DIETS)[number];
export type Unit = (typeof UNITS)[number];

export const CatalogSchema = z.object({
  version: z.number().int(),
  generatedAt: z.string(),
  recipes: z.array(RecipeSchema),
});
export type Catalog = z.infer<typeof CatalogSchema>;
