/**
 * Pipeline deterministica del catalogo.
 *   data/raw/batch-*.json  →  validazione, normalizzazione, controlli culinari, dedup, numerazione stabile
 *   →  data/recipes.json, data/sources.csv, data/assets_manifest.json, data/build-log.json
 *
 * `--check`: verifica soltanto che data/recipes.json rispetti lo schema e le regole (usato da `npm run build`).
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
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
import { dietFlags, normalizeIngredient } from '../src/domain/ingredients';
import { findDuplicates, type DedupFinding } from '../src/domain/dedup';
import { canonicalUrl, shortHash, slugify, fold } from '../src/domain/text';

const ROOT = join(import.meta.dirname, '..');
const DATA = join(ROOT, 'data');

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
  servings: z.number().int(),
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
  visual: z.object({ sauce: z.enum(SAUCES), hero: z.array(z.enum(HERO_GLYPHS)).min(1).max(4) }),
});
type Raw = z.infer<typeof RawRecipe>;

interface Curation {
  exclude: Array<{ candidate_id: string; reason: string }>;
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
  [/\b(?:uov|tuorl|tagliatelle|pappardelle|fettuccine|maionese)/, 'uova'],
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

  const steps = r.steps.map((s) => ({
    text: s.text.trim(),
    minutes: s.minutes ?? null,
    timerMin: s.timer_min && s.timer_min > 0 ? s.timer_min : null,
    technique: s.technique,
  }));
  if (!steps.some((s) => s.technique === 'boil' || /cuoci (la pasta|gli|le|i )|lessa/i.test(s.text))) {
    warn('nessun passaggio esplicito di cottura della pasta');
  }

  const scaledNote = r.servings !== 2 ? ` Dosi riportate per ${r.servings} persone.` : '';
  if (r.servings !== 2) warn(`porzioni base ${r.servings} invece di 2`);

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
    })),
    times: { prep: r.prep_min, cook: r.cook_min, total },
    ratings: { cost: r.cost_rating, speed: speedFromMinutes(total), complexity: r.complexity_rating },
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
    editorial: { adapted: (r.adapted + scaledNote).trim(), estimated },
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
  }
  console.log(`catalogo valido: ${catalog.recipes.length} ricette`);
}

function build(): void {
  const rawDir = join(DATA, 'raw');
  const files = readdirSync(rawDir)
    .filter((f) => /^batch-.*\.json$/.test(f))
    .sort();
  const curation = readJson<Curation>(join(DATA, 'curation.json'), { exclude: [] });
  const excluded = new Map(curation.exclude.map((e) => [e.candidate_id, e.reason]));
  const numbering = readJson<Record<string, number>>(join(DATA, 'numbering.json'), {});

  const issues: Issue[] = [];
  const rejected: Array<{ candidate: string; file: string; reason: string }> = [];
  const accepted: Array<{ raw: Raw; rec: Omit<Recipe, 'id' | 'slug' | 'number'>; id: string }> = [];
  let candidates = 0;

  for (const file of files) {
    const arr = JSON.parse(readFileSync(join(rawDir, file), 'utf8')) as unknown[];
    for (const item of arr) {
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
      const raw = parsed.data;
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
      const rec = mapRaw(raw, issues, (curation.titleOnly ?? []).includes(raw.candidate_id));
      const id = `${slugify(rec.title, 48)}-${shortHash(rec.source.url, 4)}`;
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
  recipes.sort((x, y) => x.number - y.number);

  const body = JSON.stringify(recipes);
  const catalog = {
    version: parseInt(shortHash(body, 6), 36),
    generatedAt: new Date().toISOString().slice(0, 10),
    recipes,
  };
  const prev = readJson<{ version?: number; generatedAt?: string }>(join(DATA, 'recipes.json'), {});
  if (prev.version === catalog.version && prev.generatedAt) catalog.generatedAt = prev.generatedAt;

  writeFileSync(join(DATA, 'recipes.json'), JSON.stringify(catalog, null, 1) + '\n');
  writeFileSync(join(DATA, 'numbering.json'), JSON.stringify(numbering, null, 1) + '\n');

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
        issues,
        findings,
        files,
      },
      null,
      1,
    ) + '\n',
  );
  console.log(
    `candidati ${candidates} · in catalogo ${recipes.length} · esclusi ${rejected.length} · segnalazioni ${issues.length} · possibili duplicati semantici ${findings.filter((f) => f.kind === 'semantic').length}`,
  );
}

if (process.argv.includes('--check')) check();
else {
  build();
  check();
}
