/**
 * Pipeline deterministica del catalogo.
 *   data/raw/batch-*.json  →  validazione, normalizzazione, controlli culinari, dedup, numerazione stabile
 *   →  data/recipes.json, data/sources.csv, data/assets_manifest.json, data/build-log.json
 *
 * `--check`: verifica soltanto che data/recipes.json rispetti lo schema e le regole (usato da `npm run build`).
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { activeRecipeProblem, candidateVersionHash, servingsEstimated, stagedOutcome, staticCatalogFor, stepQuantities } from './catalog/lib';
import { join } from 'node:path';
import { z } from 'zod';
import {
  CatalogSchema,
  RecipeSchema,
  UNITS,
  CATEGORIES,
  TECHNIQUES,
  SAUCES,
  HERO_GLYPHS,
  PASTA_SHAPES,
  ALLERGENS,
  CUISINES,
  type Recipe,
  type Diet,
} from '../src/domain/schema';
import { speedFromMinutes } from '../src/domain/ratings';
import { classifyAvailability } from '../src/domain/availability';
import { MAX_ACTIVE_RECIPES } from '../src/domain/reconcile';
import { costStars, firstShoppingCost, ingredientCost } from './lib/prices';
import { dietFlags, normalizeIngredient } from '../src/domain/ingredients';
import { findDuplicates, type DedupFinding } from '../src/domain/dedup';
import { canonicalUrl, shortHash, slugify, fold } from '../src/domain/text';

const ROOT = join(import.meta.dirname, '..');
const DRY = process.argv.includes('--dry');
const DATA = join(ROOT, 'data');
const WORKER_STATIC = join(ROOT, 'worker', 'static-catalog.json');

// ---------- schema dei record grezzi (tollerante, poi normalizzato) ----------
const RawIngredient = z.object({
  name: z.string().min(1),
  qty: z.number().nullable().optional(),
  unit: z.enum(UNITS),
  group: z.enum(['pasta', 'condimento', 'dispensa', 'guarnizione']),
  essential: z.boolean().optional().default(false),
  optional: z.boolean().optional().default(false),
  pantry: z.boolean().optional().default(false),
  note: z.string().optional(),
  /** Estremo superiore di un intervallo della fonte ("2–3 cucchiai"). */
  qty_max: z.number().positive().optional(),
  /** Politica di scala per persone (M07); default dedotto dall'unità. */
  scale: z.enum(['proportional', 'toTaste', 'byPiece', 'byBatch', 'asNeeded']).optional(),
  /** Componente della ricetta in più parti (impasto, ripieno, salsa…). */
  component: z.string().max(40).optional(),
});
const RawStep = z.object({
  text: z.string().min(1),
  minutes: z.number().nullable().optional(),
  timer_min: z.number().nullable().optional(),
  technique: z.enum(TECHNIQUES),
});
const RawPair = z.object({ style: z.string().min(1), why: z.string().min(1) });
const RawRecipe = z.object({
  candidate_id: z.string(),
  title_it: z.string().min(3),
  title_original: z.string().optional(),
  description_it: z.string().min(10),
  source: z.object({
    url: z.string().url(),
    platform: z.enum(['website', 'tiktok', 'instagram', 'youtube']),
    domain: z.string(),
    publication: z.string(),
    author: z.string(),
    author_key: z.string(),
    verification: z.enum(['fetched', 'search_indexed', 'not_accessible']),
    verified_at: z.string(),
    evidence: z.string(),
    missing_info: z.string().optional(),
  }),
  cuisine: z.enum(CUISINES),
  region: z.string().optional(),
  category: z.enum(CATEGORIES),
  tags: z.array(z.string()).default([]),
  pasta_shape: z.enum(PASTA_SHAPES),
  pasta_alternatives: z.array(z.enum(PASTA_SHAPES)).default([]),
  servings: z.number().int().min(1).max(24),
  ingredients: z.array(RawIngredient).min(2),
  prep_min: z.number(),
  cook_min: z.number(),
  total_min: z.number(),
  cost_rating: z.number().int().min(1).max(5),
  complexity_rating: z.number().int().min(1).max(5),
  steps: z.array(RawStep).min(2),
  substitutions: z.array(z.string()).default([]),
  mistakes: z.array(z.string()).default([]),
  food_safety: z.array(z.string()).default([]),
  allergens: z.array(z.enum(ALLERGENS)).default([]),
  equipment: z.array(z.string()).default([]),
  pairing: z.object({ wine: RawPair, beer: RawPair, soft: RawPair }),
  adapted: z.string().default(''),
  /** Motivazione breve del rating di complessità (M04). */
  complexity_why: z.string().optional(),
  /** Tempo attivo (mani occupate), se distinto dal totale (M04). */
  active_min: z.number().optional(),
  /** Tempo totale dichiarato dalla fonte, se noto (M04): resta distinto da quello adattato. */
  source_total_min: z.number().optional(),
  visual: z.object({ sauce: z.enum(SAUCES), hero: z.array(z.enum(HERO_GLYPHS)).min(1).max(4) }),
});
type Raw = z.infer<typeof RawRecipe>;

interface Curation {
  exclude: Array<{ candidate_id: string; reason: string; merged_into?: string }>;
  titleOnly?: string[];
  notes?: Record<string, string>;
}

interface Issue {
  candidate: string;
  level: 'error' | 'fixed' | 'warning';
  message: string;
}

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

// ---------- revisione M04: patch per ricetta applicate ai record grezzi (tracciabili, riproducibili) ----------
interface ReviewPatch {
  note?: string;
  title_it?: string;
  description_it?: string;
  ingredients_qty?: Record<string, number | null>;
  ingredients_rename?: Record<string, string>;
  ingredients_remove?: string[];
  ingredients_add?: Raw['ingredients'];
  steps?: Raw['steps'];
  prep_min?: number;
  cook_min?: number;
  total_min?: number;
  active_min?: number;
  complexity_rating?: number;
  complexity_why?: string;
  cost_override?: { rating: number; why: string };
  substitutions?: string[];
  mistakes?: string[];
  food_safety?: string[];
  equipment?: string[];
  pairing?: Raw['pairing'];
  tags?: string[];
  category?: Raw['category'];
  visual?: Raw['visual'];
  adapted_append?: string;
  /** Varianti aggiunte in coda alle sostituzioni (es. ricetta accorpata). */
  substitutions_append?: string[];
  pasta_shape?: Raw['pasta_shape'];
  pasta_alternatives?: Raw['pasta_alternatives'];
  /** Nuova evidenza della fonte (sostituisce la precedente, che resta nel log di build). */
  source_evidence?: string;
  /** Fonte alternativa consultabile: la precedente resta tracciata nell'evidenza. */
  source_url?: string;
  source_publication?: string;
  source_author?: string;
  source_verified_at?: string;
  source_verification?: Raw['source']['verification'];
  /** M07: porzioni della fonte (le dosi salvate sono quelle della fonte, scalate solo a video). */
  servings?: number;
  /** M07: lista ingredienti completa, trascritta dalla fonte (sostituisce quella precedente). */
  ingredients?: Raw['ingredients'];
  cuisine?: Raw['cuisine'];
  region?: string;
  allergens?: Raw['allergens'];
  title_original?: string;
  source_total_min?: number;
}

function applyReview(raw: Raw, patch: ReviewPatch | undefined, issues: Issue[], label = 'revisione M04'): Raw {
  if (!patch) return raw;
  const fix = (message: string) => issues.push({ candidate: raw.candidate_id, level: 'fixed', message: `${label}: ` + message });
  const r: Raw = structuredClone(raw);
  const byName = (n: string) => r.ingredients.find((i) => i.name === n);
  if (patch.ingredients) r.ingredients = structuredClone(patch.ingredients);
  for (const [n, q] of Object.entries(patch.ingredients_qty ?? {})) {
    const ing = byName(n);
    if (!ing) throw new Error(`${raw.candidate_id}: ingrediente da correggere non trovato "${n}"`);
    ing.qty = q;
  }
  for (const [n, to] of Object.entries(patch.ingredients_rename ?? {})) {
    const ing = byName(n);
    if (!ing) throw new Error(`${raw.candidate_id}: ingrediente da rinominare non trovato "${n}"`);
    ing.name = to;
  }
  for (const n of patch.ingredients_remove ?? []) {
    if (!byName(n)) throw new Error(`${raw.candidate_id}: ingrediente da togliere non trovato "${n}"`);
    r.ingredients = r.ingredients.filter((i) => i.name !== n);
  }
  if (patch.ingredients_add) r.ingredients.push(...patch.ingredients_add);
  const simple = [
    'title_it', 'description_it', 'steps', 'prep_min', 'cook_min', 'total_min', 'active_min', 'complexity_rating',
    'complexity_why', 'substitutions', 'mistakes', 'food_safety', 'equipment', 'pairing', 'tags', 'category', 'visual',
    'pasta_shape', 'pasta_alternatives', 'servings', 'cuisine', 'region', 'allergens', 'title_original', 'source_total_min',
  ] as const;
  for (const k of simple) if (patch[k] !== undefined) (r as Record<string, unknown>)[k] = patch[k];
  if (patch.source_url && patch.source_url !== r.source.url) {
    const prev = r.source.url;
    r.source.url = patch.source_url;
    r.source.domain = new URL(patch.source_url).hostname.replace(/^www\./, '');
    r.source.evidence = `${r.source.evidence} [Fonte precedente: ${prev}]`;
  }
  if (patch.source_publication) r.source.publication = patch.source_publication;
  if (patch.source_author) r.source.author = patch.source_author;
  if (patch.source_evidence) {
    const prevNote = r.source.evidence.match(/\[Fonte precedente: [^\]]+\]/)?.[0];
    r.source.evidence = patch.source_evidence.trim() + (prevNote ? ' ' + prevNote : '');
  }
  if (patch.source_verified_at) r.source.verified_at = patch.source_verified_at;
  if (patch.source_verification) r.source.verification = patch.source_verification;
  if (patch.substitutions_append) r.substitutions = [...(r.substitutions ?? []), ...patch.substitutions_append];
  if (patch.adapted_append) r.adapted = `${r.adapted.trim()} ${patch.adapted_append.trim()}`.trim();
  const changed = Object.keys(patch).filter((k) => k !== 'note');
  if (changed.length) fix(`${changed.join(', ')}${patch.note ? ' — ' + patch.note : ''}`);
  return RawRecipe.parse(r);
}

/** Costo stimato per due persone dal listino interno (mai nell'interfaccia: solo stelle). */
const costOverrides = new Map<string, { rating: number; why: string }>();
function costOf(r: Raw) {
  const lines = r.ingredients.map((i) => ingredientCost({ name: i.name, qty: i.qty ?? null, unit: i.unit }));
  const eur = (lines.reduce((s, l) => s + l.eur, 0) * 2) / r.servings;
  const override = costOverrides.get(r.candidate_id);
  return {
    eur,
    first: firstShoppingCost(r.ingredients),
    stars: (override?.rating ?? costStars(eur)) as 1 | 2 | 3 | 4 | 5,
    computed: costStars(eur),
    override,
    unpriced: lines.filter((l, k) => !l.key && r.ingredients[k]!.unit !== 'qb').map((l) => l.name),
    estimatedOnly: lines.every((l) => l.basis !== 'misurato'),
  };
}

/** Minuti di cottura della pasta in acqua separata (timer del passaggio di bollitura), 0 se one-pot. */
function pastaBoilMinutes(r: Raw): number {
  return Math.max(0, ...r.steps.filter((s) => s.technique === 'boil').map((s) => s.timer_min ?? 0));
}

/** Acqua per due porzioni (2–3 l, pentola coperta, fornello domestico): ~10 minuti al bollore. */
export const WATER_BOIL_MIN = 10;

function mapRaw(r: Raw, issues: Issue[], titleOnly: boolean): Omit<Recipe, 'id' | 'slug' | 'number'> {
  const fix = (message: string) => issues.push({ candidate: r.candidate_id, level: 'fixed', message });
  const warn = (message: string) => issues.push({ candidate: r.candidate_id, level: 'warning', message });

  const names = r.ingredients.map((i) => i.name);
  const folded = names.map(fold);

  // Allergeni: completati da regole quando mancano (dichiarato nel log).
  const allergens = new Set(r.allergens);
  const wheat =
    !['noodles', 'ramen', 'udon'].includes(r.pasta_shape) ||
    folded.some((n) => /grano|frumento|udon|ramen/.test(n));
  if (wheat && !allergens.has('glutine') && !folded.some((n) => /senza glutine|di riso|di mais/.test(n))) {
    allergens.add('glutine');
    fix('allergene "glutine" aggiunto (pasta di grano)');
  }
  for (const [re, a] of ALLERGEN_RULES) {
    if (!allergens.has(a) && folded.some((n) => re.test(n))) {
      allergens.add(a);
      fix(`allergene "${a}" aggiunto da ingrediente`);
    }
  }

  // Preferenze alimentari derivate dagli ingredienti, controllate contro i tag dichiarati.
  const f = dietFlags(names);
  const diets: Diet[] = [];
  if (!f.meat && !f.fish) diets.push('vegetariana');
  if (!f.meat && !f.fish && !f.animal) diets.push('vegana');
  if (!f.meat) diets.push('senza-carne');
  if (!f.dairy) diets.push('senza-lattosio');
  const spicy =
    r.tags.includes('piccante') ||
    folded.some((n) =>
      /peperoncino|nduja|harissa|gochujang|sriracha|chili|jalape|gochugaru|curry piccante|sambal/.test(n),
    );
  if (spicy) diets.push('piccante');
  if (r.tags.includes('vegana') && !diets.includes('vegana'))
    warn('tag "vegana" dichiarato ma ingredienti animali presenti: tag rimosso');
  if (r.tags.includes('vegetariana') && !diets.includes('vegetariana'))
    warn('tag "vegetariana" dichiarato ma carne/pesce presenti: tag rimosso');
  const tags = r.tags.filter((t) => !['vegana', 'vegetariana', 'piccante', 'senza-lattosio'].includes(t));

  // Tempi: il totale non può essere inferiore alla cottura; la velocità è sempre calcolata.
  let total = r.total_min;
  if (total < r.cook_min) {
    total = r.cook_min + Math.min(r.prep_min, 5);
    fix(`tempo totale corretto a ${total} min (era inferiore alla cottura)`);
  }
  if (total < 8) warn(`tempo totale molto basso (${total} min): verificare`);
  const boilMin = pastaBoilMinutes(r);
  if (boilMin && total < WATER_BOIL_MIN + boilMin + 1)
    warn(`tempo totale ${total} min sotto il minimo realistico ${WATER_BOIL_MIN + boilMin + 1} (acqua ${WATER_BOIL_MIN} + pasta ${boilMin} + 1)`);

  // Ogni ingrediente non "q.b." deve comparire nei passaggi (per la sua parola principale).
  const stepText = fold(r.steps.map((s) => s.text).join(' '));
  const generic = /^(sale|pepe|olio|acqua)/;
  for (const ing of r.ingredients) {
    const head = fold(ing.name).split(/[ ,(]/).filter((w) => w.length > 2 && !['di', 'del', 'della', 'con', 'per', 'non'].includes(w));
    if (generic.test(fold(ing.name)) || !head.length) continue;
    const stems = head.slice(0, 2).map((w) => w.slice(0, Math.max(4, w.length - 2)));
    if (!stems.some((st) => stepText.includes(st))) warn(`ingrediente non citato nei passaggi: "${ing.name}"`);
  }

  const steps = r.steps.map((s) => ({
    text: s.text.trim(),
    minutes: s.minutes ?? null,
    timerMin: s.timer_min && s.timer_min > 0 ? s.timer_min : null,
    technique: s.technique,
  }));
  if (!steps.some((s) => s.technique === 'boil' || /cuoci (la pasta|gli|le|i )|lessa/i.test(s.text))) {
    warn('nessun passaggio esplicito di cottura della pasta');
  }

  // Le dosi stanno negli ingredienti: un numero con unità nei passaggi non seguirebbe lo slider delle persone.
  for (const [k, s] of r.steps.entries()) {
    for (const q of stepQuantities(s.text)) warn(`passaggio ${k + 1}: quantità scritta nel testo ("${q}"): non segue le persone`);
  }

  const estimated = r.source.verification !== 'fetched' || /stim|ricostru|editorial/i.test(r.adapted);

  return {
    title: r.title_it.trim(),
    originalTitle: r.title_original?.trim() || undefined,
    description: r.description_it.trim(),
    category: r.category,
    tags: [...new Set(tags)].slice(0, 16),
    diets,
    cuisine: r.cuisine,
    region: r.region || undefined,
    pasta: {
      shape: r.pasta_shape,
      alternatives: r.pasta_alternatives.filter((p) => p !== r.pasta_shape).slice(0, 6),
    },
    servings: r.servings,
    ingredients: r.ingredients.map((i) => ({
      name: i.name.trim(),
      qty: i.unit === 'qb' ? null : (i.qty ?? null),
      unit: i.unit,
      group: i.group,
      essential: i.essential,
      optional: i.optional,
      pantry: i.pantry,
      ...(i.note ? { note: i.note.trim() } : {}),
      ...(i.qty_max && i.unit !== 'qb' ? { qtyMax: i.qty_max } : {}),
      ...(i.scale ? { scale: i.scale } : {}),
      ...(i.component ? { component: i.component.trim() } : {}),
    })),
    times: {
      prep: r.prep_min,
      cook: r.cook_min,
      total,
      ...(r.active_min ? { active: r.active_min } : {}),
      ...(r.source_total_min ? { sourceTotal: r.source_total_min } : {}),
    },
    ratings: { cost: costOf(r).stars, speed: speedFromMinutes(total), complexity: r.complexity_rating },
    steps,
    substitutions: r.substitutions,
    mistakes: r.mistakes,
    foodSafety: r.food_safety,
    allergens: ALLERGENS.filter((a) => allergens.has(a)),
    equipment: r.equipment,
    pairing: r.pairing,
    source: {
      url: canonicalUrl(r.source.url),
      platform: r.source.platform,
      domain: r.source.domain.replace(/^www\./, ''),
      publication: r.source.publication,
      author: r.source.author,
      authorKey: slugify(r.source.author_key, 60),
      verification: r.source.verification,
      contentBasis: titleOnly ? 'title' : r.source.verification === 'fetched' ? 'page' : 'snippet',
      verifiedAt: r.source.verified_at,
      evidence: r.source.evidence,
      ...(r.source.missing_info ? { missingInfo: r.source.missing_info } : {}),
    },
    visual: { kind: 'illustration', sauce: r.visual.sauce, hero: r.visual.hero },
    editorial: {
      adapted: r.adapted.trim(),
      estimated,
      ...(r.complexity_why ? { complexityWhy: r.complexity_why.trim() } : {}),
    },
    availability: classifyAvailability(r.ingredients),
    status: 'active',
  };
}

function readJson<T>(path: string, fallback: T): T {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback;
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function check(): void {
  const catalog = CatalogSchema.parse(JSON.parse(readFileSync(join(DATA, 'recipes.json'), 'utf8')));
  const ids = new Set<string>();
  const numbers = new Set<number>();
  for (const r of catalog.recipes) {
    if (ids.has(r.id)) throw new Error(`id duplicato ${r.id}`);
    if (numbers.has(r.number)) throw new Error(`numero duplicato ${r.number}`);
    ids.add(r.id);
    numbers.add(r.number);
    if (r.ratings.speed !== speedFromMinutes(r.times.total))
      throw new Error(`rating velocità incoerente ${r.id}`);
    if (JSON.stringify(r.availability) !== JSON.stringify(classifyAvailability(r.ingredients)))
      throw new Error(`reperibilità non aggiornata ${r.id}: rigenera con npm run catalog:build`);
    if (r.status !== 'active') continue;
    // M08: nel catalogo definitivo ogni ricetta attiva ha un audit verificato sulla fonte e scala con lo slider.
    const problem = activeRecipeProblem(r);
    if (problem) throw new Error(problem);
  }
  const active = catalog.recipes.filter((r) => r.status === 'active').length;
  if (active > MAX_ACTIVE_RECIPES) throw new Error(`troppe ricette attive: ${active} (massimo ${MAX_ACTIVE_RECIPES})`);
  // M09: l'elenco che il server usa per il limite deve corrispondere a questo catalogo, altrimenti il deploy si ferma.
  const expected = JSON.stringify(staticCatalogFor(catalog.recipes), null, 1) + '\n';
  if (!existsSync(WORKER_STATIC) || readFileSync(WORKER_STATIC, 'utf8') !== expected)
    throw new Error('worker/static-catalog.json non corrisponde a data/recipes.json: rigenera con npm run catalog:build');
  console.log(`catalogo valido: ${catalog.recipes.length} ricette (${active} attive)`);
}

// ---------- audit M07: un record per ricetta in data/audit/m07/<candidate_id>.json ----------
const AuditRecord = z.object({
  candidate_id: z.string(),
  status: z.enum(['verified', 'corrected_pending_review', 'needs_review', 'blocked']),
  reviewed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Come è stata letta la fonte: pagina con dati strutturati, solo testo, fonte alternativa, non letta. */
  source_read: z.enum(['jsonld', 'page', 'alt', 'none']),
  source_url: z.string().url().optional(),
  source_servings: z.number().int().min(1).max(24).nullable(),
  /** Esito dei controlli (quantità, tempi, passaggi, sicurezza, allergeni, rating, visual). */
  checks: z.record(z.string(), z.string()).default({}),
  findings: z.array(z.string()).default([]),
  /** publish: in catalogo · archive: fuori (riferimenti salvati restano) · reserve: candidata non attiva · reject: scartata */
  decision: z.enum(['publish', 'archive', 'reserve', 'reject']),
  reason: z.string().optional(),
  patch: z.record(z.string(), z.unknown()).default({}),
});
type Audit = z.infer<typeof AuditRecord>;

function loadAudits(): Map<string, Audit & { hash: string }> {
  const dir = join(DATA, 'audit', 'm07');
  const out = new Map<string, Audit & { hash: string }>();
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const a = AuditRecord.parse(JSON.parse(readFileSync(join(dir, f), 'utf8')));
    if (f !== `${a.candidate_id}.json`) throw new Error(`audit ${f}: candidate_id ${a.candidate_id} non coincide col nome del file`);
    // L'impronta lega l'esito alla versione esatta di dati e correzioni: cambia se cambia una virgola.
    const hash = shortHash(JSON.stringify({ s: a.status, d: a.decision, u: a.source_url, n: a.source_servings, p: a.patch }), 10);
    out.set(a.candidate_id, { ...a, hash });
  }
  return out;
}

/** Nota di adattamento visibile nella scheda, ricavata dall'audit (mai dai testi della fonte). */
/** Il calcolo dichiarato nel finding C2 (es. "250 g di spaghetti / 100 g = 2,5, arrotondato a 3 porzioni"). */
function servingsCalc(a: Audit): string {
  const f = a.findings.find((x) => /\bC2\b/.test(x) && /non dichiara le porzioni/i.test(x)) ?? '';
  const m = /non dichiara le porzioni[^;]*;\s*([^.]*(?:\.\d[^.]*)*)/i.exec(f);
  const calc = m?.[1]?.replace(/\s*\(C2\)\s*/g, ' ').trim();
  return calc ? `: ${calc}` : '';
}

function auditEditorial(a: Audit): { adapted: string; estimated: boolean } {
  const where = a.source_read === 'alt' ? 'su una fonte alternativa' : 'sulla fonte';
  const per = !a.source_servings
    ? ''
    : servingsEstimated(a)
      ? ` (quantità della fonte; la fonte non dichiara le porzioni: ${a.source_servings} è una stima di PASTATA?!${servingsCalc(a)})`
      : ` (dosi originali per ${a.source_servings})`;
  const base = `Dosi e procedimento letti ${where} il ${a.reviewed_at.split('-').reverse().join('.')}${per}; passaggi riscritti con parole nostre.`;
  if (a.status === 'verified') return { adapted: base, estimated: false };
  const estimates = a.findings.filter((f) => /stim|conver|non dichiar|assente|manca|non indica/i.test(f)).slice(0, 2);
  const tail = estimates.length ? ` Stime dichiarate: ${estimates.join(' ')}` : ' Alcuni valori sono stime editoriali.';
  return { adapted: (base + tail).slice(0, 1100), estimated: true };
}

function auditEvidence(a: Audit): string {
  const how = { jsonld: 'pagina letta, con dati strutturati della ricetta', page: 'pagina letta (testo)', alt: 'fonte alternativa letta', none: 'non letta' }[a.source_read];
  return `Audit M07 del ${a.reviewed_at}: ${how}${a.source_servings ? `, ${a.source_servings} porzioni dichiarate o stimate` : ''}.`;
}

/** Audit superato: le nuove entrano solo se verificate (vedi stagedOutcome); le storiche anche se corrette e in attesa dell'ultima occhiata. */
// M08: anche le storiche restano in catalogo solo se verificate (nessuna corrected_pending_review nel definitivo).
const PUBLISHABLE_BASELINE = new Set(['verified']);

function build(): void {
  const rawDir = join(DATA, 'raw');
  const files = readdirSync(rawDir)
    .filter((f) => /^batch-.*\.json$/.test(f))
    .sort();
  const curation = readJson<Curation>(join(DATA, 'curation.json'), { exclude: [] });
  const excluded = new Map(curation.exclude.map((e) => [e.candidate_id, e.reason]));
  const numbering = readJson<Record<string, number>>(join(DATA, 'numbering.json'), {});
  // ID stabili (M04): una volta assegnato, l'id di un candidato non cambia anche se cambiano titolo o URL.
  const ids = readJson<Record<string, string>>(join(DATA, 'ids.json'), {});
  const review = readJson<Record<string, ReviewPatch>>(join(DATA, 'review-m4.json'), {});
  const audits = loadAudits();
  // Pacchetto M06 (data/staging): import idempotente per candidate_id, mai pubblicato senza audit superato.
  const STAGED = join(DATA, 'staging', 'm06', 'candidati-141.json');
  const plan = readJson<{ initial_candidates: string[]; max_active_count: number }>(
    join(DATA, 'staging', 'm06', 'piano-catalogo.json'),
    { initial_candidates: [], max_active_count: 215 },
  );
  const initial = new Set(plan.initial_candidates);
  const archivedOut: Array<{ raw: Raw; rec: Omit<Recipe, 'id' | 'slug' | 'number'>; id: string }> = [];
  const auditLog: Record<string, { status: string; decision: string; hash: string; outcome: string }> = {};
  // Approvazioni dell'owner portate nel repository dalla pubblicazione mensile (scripts/catalog/publish-approved.mts).
  const approvals = readJson<Record<string, { hash: string; approvedAt: string; revoked?: string }>>(join(DATA, 'catalog-approvals.json'), {});
  const queueOut: Array<Record<string, unknown>> = [];
  // --dry --review <file>: prova un file di patch aggiuntivo senza scrivere nulla (per revisioni a blocchi).
  const extraIdx = process.argv.indexOf('--review');
  if (extraIdx > 0) Object.assign(review, readJson<Record<string, ReviewPatch>>(process.argv[extraIdx + 1]!, {}));
  for (const [cid, p] of Object.entries(review)) if (p.cost_override) costOverrides.set(cid, p.cost_override);
  const costReport: Record<string, unknown> = {};

  const issues: Issue[] = [];
  const rejected: Array<{ candidate: string; file: string; reason: string }> = [];
  const accepted: Array<{ raw: Raw; rec: Omit<Recipe, 'id' | 'slug' | 'number'>; id: string }> = [];
  let candidates = 0;

  // --dry --raw <file>: prova un file di ricette nuove (formato dei batch) insieme al catalogo, senza scrivere nulla.
  const rawIdx = process.argv.indexOf('--raw');
  const extraRaw = DRY && rawIdx > 0 ? [process.argv[rawIdx + 1]!] : [];
  const seen = new Set<string>();
  for (const file of [...files, ...extraRaw, ...(existsSync(STAGED) ? [STAGED] : [])]) {
    const staged = file === STAGED;
    const arr = JSON.parse(readFileSync(file.includes('/') ? file : join(rawDir, file), 'utf8')) as unknown[];
    for (const item of arr) {
      const cidRaw = (item as { candidate_id?: string }).candidate_id;
      if (cidRaw && seen.has(cidRaw)) throw new Error(`candidate_id ripetuto ${cidRaw} (${file}): import non idempotente`);
      if (cidRaw) seen.add(cidRaw);
      const audit = cidRaw ? audits.get(cidRaw) : undefined;
      // M08: l'impronta di approvazione copre l'intera versione pubblicabile: record grezzo della candidata, eventuale
      // revisione e audit completo (esito, fonte, porzioni, correzioni, rilievi). Cambia una virgola → serve nuova approvazione.
      const versionHash = staged && cidRaw && audit ? candidateVersionHash(item, review[cidRaw], audit) : null;
      let archiveOnly = false;
      if (staged) {
        const appr = cidRaw ? approvals[cidRaw] : undefined;
        const { outcome, ownerApproved } = stagedOutcome(audit, appr, versionHash);
        const ok = outcome === 'active';
        if (cidRaw && audit)
          auditLog[cidRaw] = { status: audit.status, decision: audit.decision, hash: audit.hash, outcome: ok ? (ownerApproved ? 'pubblicata (approvata dall\'owner)' : 'pubblicata') : 'non pubblicata' };
        if (!ok) {
          // Candidata non attiva: va nella coda dell'owner (riserve verificate approvabili, le altre in attesa di audit).
          const it = item as Raw;
          if (audit?.decision !== 'reject')
            queueOut.push({
              id: cidRaw,
              title: it.title_it,
              description: it.description_it,
              url: it.source?.url,
              domain: it.source?.domain,
              author: it.source?.author,
              cuisine: it.cuisine,
              shape: it.pasta_shape,
              servings: (audit?.patch as { servings?: number } | undefined)?.servings ?? it.servings,
              totalMin: (audit?.patch as { total_min?: number } | undefined)?.total_min ?? it.total_min,
              ingredients: (((audit?.patch as { ingredients?: Raw['ingredients'] } | undefined)?.ingredients ?? it.ingredients) || []).map((i) => i.name).slice(0, 14),
              role: initial.has(cidRaw!) ? 'iniziale' : 'riserva',
              audit: audit ? { status: audit.status, decision: audit.decision, hash: versionHash, findings: audit.findings.slice(0, 6), reason: audit.reason ?? null } : null,
              approvable: Boolean(audit && audit.status === 'verified'),
            });
          // Già pubblicata e poi ritirata (rollback) o cambiata dopo l'approvazione: esce dal catalogo attivo ma resta
          // nel dataset come archiviata, così diario e preferiti che la citano la ritrovano.
          if (outcome === 'queue') continue;
          archiveOnly = true;
        }
        if (!archiveOnly && !initial.has(cidRaw!) && !audit!.reason && !ownerApproved)
          throw new Error(`${cidRaw}: riserva promossa senza motivazione (campo reason dell'audit)`);
      }
      candidates++;
      const parsed = RawRecipe.safeParse(item);
      const cid = (item as { candidate_id?: string }).candidate_id ?? '?';
      if (!parsed.success) {
        rejected.push({
          candidate: cid,
          file,
          reason:
            'schema: ' +
            parsed.error.issues
              .slice(0, 3)
              .map((i) => `${i.path.join('.')} ${i.message}`)
              .join('; '),
        });
        continue;
      }
      let raw = applyReview(parsed.data, review[parsed.data.candidate_id], issues);
      if (audit) raw = applyReview(raw, audit.patch as ReviewPatch, issues, 'audit M07');
      if (excluded.has(raw.candidate_id)) {
        rejected.push({
          candidate: raw.candidate_id,
          file,
          reason: 'curatela: ' + excluded.get(raw.candidate_id),
        });
        continue;
      }
      if (raw.source.verification === 'not_accessible') {
        rejected.push({ candidate: raw.candidate_id, file, reason: 'fonte non accessibile' });
        continue;
      }
      const rec = mapRaw(raw, issues, (curation.titleOnly ?? []).includes(raw.candidate_id) && !(audit && audit.source_read !== 'none'));
      if (audit) {
        rec.audit = { status: audit.status, reviewedAt: audit.reviewed_at, sourceServings: audit.source_servings, ...(servingsEstimated(audit) ? { servingsEstimated: true } : {}), hash: versionHash ?? audit.hash };
        if (audit.source_read !== 'none') {
          rec.source.contentBasis = 'page';
          // La nota di adattamento precedente parlava di dosi stimate dai risultati di ricerca: dopo la lettura della
          // fonte non è più vera. La sostituisce la sintesi dell'audit, con le stime che restano dichiarate.
          rec.editorial = { ...rec.editorial, ...auditEditorial(audit) };
          if (!(audit.patch as ReviewPatch).source_evidence) rec.source.evidence = auditEvidence(audit);
          delete rec.source.missingInfo;
        }
      }
      const id = (ids[raw.candidate_id] ??= `${slugify(rec.title, 48)}-${shortHash(rec.source.url, 4)}`);
      if (archiveOnly) {
        archivedOut.push({ raw, rec: { ...rec, status: 'archived' }, id });
        continue;
      }
      if (audit && !staged) {
        const ok = PUBLISHABLE_BASELINE.has(audit.status) && audit.decision === 'publish';
        auditLog[raw.candidate_id] = { status: audit.status, decision: audit.decision, hash: audit.hash, outcome: ok ? 'pubblicata' : 'archiviata' };
        if (!ok) {
          // Fuori dal catalogo attivo ma ancora risolvibile: diario e preferiti che la citano non si rompono.
          archivedOut.push({ raw, rec: { ...rec, status: 'archived' }, id });
          continue;
        }
      }
      const c = costOf(raw);
      costReport[raw.candidate_id] = {
        id,
        eur_for_2: Math.round(c.eur * 100) / 100,
        first_shopping_eur: Math.round(c.first * 10) / 10,
        stars: c.stars,
        stars_from_price_list: c.computed,
        previous_stars: raw.cost_rating,
        ...(c.override ? { override: c.override } : {}),
        unpriced: c.unpriced,
        basis: c.estimatedOnly ? 'stima' : 'misto',
      };
      accepted.push({ raw, rec, id });
    }
  }

  // Deduplicazione: duplicati esatti e stessa fonte → il secondo è escluso; semantici → solo segnalati.
  const findings: DedupFinding[] = findDuplicates(
    accepted.map((a) => ({
      id: a.id,
      title: a.rec.title,
      url: a.rec.source.url,
      authorKey: a.rec.source.authorKey,
      ingredients: a.rec.ingredients,
      sauce: a.rec.visual.sauce,
      techniques: a.rec.steps.map((s) => s.technique),
    })),
  );
  const drop = new Set(findings.filter((f) => f.kind !== 'semantic').map((f) => f.b));
  for (const f of findings.filter((x) => x.kind !== 'semantic')) {
    const a = accepted.find((x) => x.id === f.b);
    rejected.push({
      candidate: a?.raw.candidate_id ?? f.b,
      file: '-',
      reason: `${f.kind} con ${f.a} (${f.detail})`,
    });
  }

  // Numerazione editoriale stabile: i numeri già assegnati non cambiano mai.
  let next = Math.max(0, ...Object.values(numbering)) + 1;
  const recipes: Recipe[] = [];
  for (const a of accepted) {
    if (drop.has(a.id)) continue;
    if (!numbering[a.id]) numbering[a.id] = next++;
    const recipe = RecipeSchema.parse({ ...a.rec, id: a.id, slug: a.id, number: numbering[a.id] });
    recipes.push(recipe);
  }
  const active = recipes.length;
  if (active > plan.max_active_count) throw new Error(`catalogo attivo ${active} oltre il massimo ${plan.max_active_count}`);
  for (const a of archivedOut) {
    if (!numbering[a.id]) numbering[a.id] = next++;
    recipes.push(RecipeSchema.parse({ ...a.rec, id: a.id, slug: a.id, number: numbering[a.id] }));
  }
  recipes.sort((x, y) => x.number - y.number);

  const body = JSON.stringify(recipes);
  const catalog = {
    version: parseInt(shortHash(body, 6), 36),
    generatedAt: new Date().toISOString().slice(0, 10),
    recipes,
  };
  const prev = readJson<{ version?: number; generatedAt?: string }>(join(DATA, 'recipes.json'), {});
  if (prev.version === catalog.version && prev.generatedAt) catalog.generatedAt = prev.generatedAt;

  if (DRY) {
    const onlyIdx = process.argv.indexOf('--only');
    const touched = new Set(onlyIdx > 0 ? process.argv[onlyIdx + 1]!.split(',') : Object.keys(review));
    if (extraRaw.length)
      for (const it of JSON.parse(readFileSync(extraRaw[0]!, 'utf8')) as Array<{ candidate_id?: string }>)
        if (it.candidate_id) touched.add(it.candidate_id);
    for (const rj of rejected.filter((x) => touched.has(x.candidate))) console.log(`  ESCLUSA ${rj.candidate}: ${rj.reason}`);
    for (const f of findings.filter((x) => [...touched].some((c) => ids[c] === x.a || ids[c] === x.b)))
      console.log(`  DUPLICATO? ${f.kind} ${f.a} ~ ${f.b} (${f.detail})`);
    const mine = issues.filter((i) => touched.has(i.candidate) && i.level === 'warning');
    console.log(`prova a secco: ${recipes.length} ricette valide, ${touched.size} patch; avvisi sulle ricette toccate:`);
    for (const i of mine) console.log(`  ${i.candidate} (#${numbering[ids[i.candidate]!]}): ${i.message}`);
    return;
  }
  writeFileSync(join(DATA, 'recipes.json'), JSON.stringify(catalog, null, 1) + '\n');
  writeFileSync(WORKER_STATIC, JSON.stringify(staticCatalogFor(catalog.recipes), null, 1) + '\n');
  writeFileSync(join(DATA, 'numbering.json'), JSON.stringify(numbering, null, 1) + '\n');
  writeFileSync(join(DATA, 'ids.json'), JSON.stringify(ids, null, 1) + '\n');
  // Ricette accorpate o archiviate: il vecchio id/slug resta valido e porta alla ricetta che la sostituisce.
  const aliases: Record<string, string> = {};
  for (const e of curation.exclude) {
    const from = ids[e.candidate_id];
    const to = e.merged_into ? ids[e.merged_into] : undefined;
    if (from && to && recipes.some((r) => r.id === to)) aliases[from] = to;
  }
  writeFileSync(join(DATA, 'aliases.json'), JSON.stringify(aliases, null, 1) + '\n');
  // Coda dell'owner: candidate non attive con esito dell'audit e impronta da approvare (nessun testo integrale).
  writeFileSync(
    join(DATA, 'queue', 'candidates.json'),
    JSON.stringify({ note: 'Candidate non pubblicate. Approvabili solo se verificate; l\'approvazione vale per l\'impronta indicata.', maxActive: plan.max_active_count, active, items: queueOut }, null, 1) + '\n',
  );
  // Costi in euro: solo per la redazione, mai importati dall'app.
  writeFileSync(
    join(DATA, 'cost-report.json'),
    JSON.stringify({ note: 'Stime interne per le stelle del costo. Non mostrare in euro nell\'interfaccia. Listino: scripts/lib/prices.ts', bands_eur_for_2: [3, 5, 8, 12], recipes: costReport }, null, 1) + '\n',
  );

  const header = [
    'number',
    'id',
    'title',
    'url',
    'platform',
    'domain',
    'publication',
    'author',
    'author_key',
    'verification',
    'content_basis',
    'verified_at',
    'evidence',
    'missing_info',
    'estimated',
  ];
  const rows = recipes.map((r) =>
    [
      r.number,
      r.id,
      r.title,
      r.source.url,
      r.source.platform,
      r.source.domain,
      r.source.publication,
      r.source.author,
      r.source.authorKey,
      r.source.verification,
      r.source.contentBasis,
      r.source.verifiedAt,
      r.source.evidence,
      r.source.missingInfo ?? '',
      r.editorial.estimated,
    ]
      .map(csvCell)
      .join(','),
  );
  writeFileSync(join(DATA, 'sources.csv'), [header.join(','), ...rows].join('\n') + '\n');

  const manifest = {
    note: 'Tutti i visual delle ricette sono illustrazioni vettoriali originali (piatto visto dall\'alto) generate in modo deterministico dal codice di PASTATA?! (src/visual/plate.ts). Non sono fotografie e non lo dichiarano. Nessuna foto o video di terzi è incluso. Le foto personali del Diario non sono nel repository: stanno nello storage privato.',
    license: 'Stessa licenza del codice del progetto; nessun diritto di terzi.',
    assets: recipes.map((r) => ({
      recipe: r.id,
      number: r.number,
      kind: 'illustration',
      generator: 'src/visual/plate.ts',
      style: 'illustrazione vettoriale flat, vista dall\'alto',
      replaceableWithPhoto: true,
      seed: r.id,
      inputs: { shape: r.pasta.shape, sauce: r.visual.sauce, hero: r.visual.hero },
      origin: 'originale (generata)',
      author: 'PASTATA?!',
      license: 'progetto',
      attribution_required: false,
      licenseVerified: true,
    })),
    brand: [
      { file: 'src/assets/brand/wordmark.svg', origin: 'originale (Archivo corsivo nero ridisegnato in tracciato)', generator: 'scripts/generate-wordmark.py', license: 'SIL OFL 1.1 (font di partenza) + progetto' },
      { file: 'src/assets/brand/{seppia,seppia-cheer,scimmia,scimmia-cheer,cucinano,head}.svg', origin: 'originale', generator: 'scripts/generate-mascots.mts', license: 'progetto' },
      { file: 'public/favicon.svg', origin: 'originale', generator: 'scripts/generate-brand-assets.mts' },
      { file: 'public/icons/*', origin: 'originale', generator: 'scripts/generate-brand-assets.mts' },
      { file: 'src/assets/fonts/archivo-*.woff2', origin: 'Archivo — Omnibus-Type', license: 'SIL OFL 1.1' },
    ],
  };
  writeFileSync(join(DATA, 'assets_manifest.json'), JSON.stringify(manifest, null, 1) + '\n');

  const usedIngredients = new Map<string, number>();
  for (const r of recipes)
    for (const i of r.ingredients)
      usedIngredients.set(
        normalizeIngredient(i.name),
        (usedIngredients.get(normalizeIngredient(i.name)) ?? 0) + 1,
      );

  writeFileSync(
    join(DATA, 'build-log.json'),
    JSON.stringify(
      {
        candidates,
        accepted: recipes.length,
        map: Object.fromEntries(
          accepted.filter((a) => !drop.has(a.id)).map((a) => [a.raw.candidate_id, a.id]),
        ),
        rejected,
        audit: auditLog,
        issues,
        findings,
        files,
      },
      null,
      1,
    ) + '\n',
  );
  console.log(
    `candidati ${candidates} · in catalogo ${active} (+${recipes.length - active} archiviate) · audit ${Object.keys(auditLog).length} · esclusi ${rejected.length} · segnalazioni ${issues.length} · possibili duplicati semantici ${findings.filter((f) => f.kind === 'semantic').length}`,
  );
}

if (process.argv.includes('--check')) check();
else {
  build();
  if (!DRY) check();
}
