import { z } from 'zod';

import {
  UNITS,
  CATEGORIES,
  TECHNIQUES,
  SAUCES,
  HERO_GLYPHS,
  PASTA_SHAPES,
  ALLERGENS,
  DIETS,
  CUISINES,
} from './constants';

// La CSP vieta eval: Zod non prova nemmeno a compilare i validatori con new Function.
z.config({ jitless: true });

export * from './constants';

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
  /** Estremo superiore di un intervallo dichiarato dalla fonte ("2–3 cucchiai"): si scala come qty. */
  qtyMax: z.number().positive().max(5000).optional(),
  /**
   * Come cambia con le persone (M07). Default: proportional, oppure toTaste per "q.b." e pizzichi.
   * byPiece: legato a un pezzo intero (un tuorlo per raviolone): si arrotonda al pezzo, mai frazioni.
   * byBatch: dose di una preparazione a lotti (impasto, fumetto): proporzionale, con avviso sui lotti.
   * asNeeded: acqua di cottura, olio per friggere: non si scala.
   */
  scale: z.enum(['proportional', 'toTaste', 'byPiece', 'byBatch', 'asNeeded']).optional(),
  /** Componente della ricetta (impasto, ripieno, salsa…), per le ricette in più parti. */
  component: z.string().max(40).optional(),
});

export const StepSchema = z.object({
  text: text(700),
  minutes: z.number().min(0).max(240).nullable(),
  timerMin: z.number().min(0.5).max(240).nullable(),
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
  servings: z.number().int().min(1).max(24),
  ingredients: z.array(IngredientSchema).min(2).max(45),
  times: z.object({
    prep: z.number().min(0).max(300),
    cook: z.number().min(0).max(300),
    total: z.number().min(3).max(600),
    /** Tempo attivo (mani occupate), se distinto dal totale. */
    active: z.number().min(1).max(240).optional(),
    /** Tempo totale dichiarato dalla fonte, se noto: distinto da quello adattato. */
    sourceTotal: z.number().min(1).max(600).optional(),
  }),
  ratings: z.object({ cost: rating, speed: rating, complexity: rating }),
  steps: z.array(StepSchema).min(2).max(24),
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
  editorial: z.object({
    adapted: z.string().max(1200),
    estimated: z.boolean(),
    /** Motivazione breve del rating di complessità. */
    complexityWhy: z.string().max(300).optional(),
  }),
  /** Reperibilità (M04): derivata dagli ingredienti; default per le righe salvate prima della M04. */
  availability: z
    .object({
      level: z.enum(['A', 'B', 'C']),
      adaptedLevel: z.enum(['A', 'B', 'C']),
      special: z
        .array(
          z.object({
            name: z.string().max(80),
            level: z.enum(['B', 'C']),
            alternative: z.string().max(200).optional(),
          }),
        )
        .max(12),
    })
    .default({ level: 'A', adaptedLevel: 'A', special: [] }),
  status: z.enum(['active', 'archived']).default('active'),
  /** Esito dell'audit M07 contro la fonte (data/audit/m07). Assente sulle ricette create dall'owner. */
  audit: z
    .object({
      status: z.enum(['verified', 'corrected_pending_review', 'needs_review', 'blocked']),
      reviewedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      /** Porzioni dichiarate dalla fonte; le dosi salvate sono quelle della fonte per queste porzioni. */
      sourceServings: z.number().int().min(1).max(24).nullable(),
      /**
       * M08: la fonte non dichiara le porzioni; `sourceServings` è una stima editoriale documentata
       * (pasta secca / 100 g, fresca / 125 g). Le quantità restano quelle della fonte.
       */
      servingsEstimated: z.boolean().optional(),
      hash: z.string().max(20),
    })
    .optional(),
});

export type Recipe = z.infer<typeof RecipeSchema>;
export type Ingredient = z.infer<typeof IngredientSchema>;
export type Step = z.infer<typeof StepSchema>;

export const CatalogSchema = z.object({
  version: z.number().int(),
  generatedAt: z.string(),
  recipes: z.array(RecipeSchema),
});
export type Catalog = z.infer<typeof CatalogSchema>;
