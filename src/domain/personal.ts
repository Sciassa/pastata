/**
 * Le ricette personali di Seppia (M10): dalla bozza che scrive nell'editor alla ricetta completa che il sito mostra.
 * Lo usano l'editor (per l'anteprima e i controlli) e il server (che non si fida del browser e ricostruisce tutto da
 * capo prima di pubblicare). Nessun valore viene inventato per far tornare lo schema: ciò che manca blocca la
 * pubblicazione e viene detto, ciò che è calcolato si distingue da ciò che Seppia ha scelto a mano.
 */
import { neutralExample } from './example-text';
import { z } from 'zod';
import { ALLERGENS, CATEGORIES, CUISINES, HERO_GLYPHS, PASTA_SHAPES, SAUCES, TECHNIQUES, UNITS, type Diet } from './constants';
import { MANUAL_FIELDS, RecipeSchema, type Recipe } from './schema';
import { allergenHints, dietFlags, type Allergen } from './ingredients';
import { speedFromMinutes } from './ratings';
import { classifyAvailability } from './availability';
import { ALLERGEN_LABEL, PASTA_LABEL } from './labels';
import { absoluteQuantityWarning } from './rewrite/check';
import { extractFacts } from './rewrite/facts';
import type { RewriteInput } from './rewrite/types';
import { fold, slugify } from './text';

const short = (max: number) => z.string().max(max).default('');
const stars = z.number().int().min(1).max(5).nullable().default(null);
const minutes = z.number().min(0).max(600).nullable().default(null);

export const DraftIngredientSchema = z.object({
  name: z.string().max(80).default(''),
  qty: z.number().positive().max(5000).nullable().default(null),
  qtyMax: z.number().positive().max(5000).optional(),
  unit: z.enum(UNITS).default('g'),
  group: z.enum(['pasta', 'condimento', 'dispensa', 'guarnizione']).default('condimento'),
  optional: z.boolean().default(false),
  note: z.string().max(160).optional(),
  scale: z.enum(['proportional', 'toTaste', 'byPiece', 'byBatch', 'asNeeded']).optional(),
  component: z.string().max(40).optional(),
});

export const DraftStepSchema = z.object({
  text: z.string().max(700).default(''),
  minutes: z.number().min(0).max(240).nullable().default(null),
  timerMin: z.number().min(0.5).max(240).nullable().default(null),
  technique: z.enum(TECHNIQUES).nullable().default(null),
});

const DraftPairing = z.object({ style: short(120), why: short(320) }).default({ style: '', why: '' });

/** La bozza: tutto facoltativo, così si può salvare a metà e riprendere. I limiti di lunghezza sono quelli della ricetta. */
export const PersonalDraftSchema = z.object({
  title: short(120),
  description: short(400),
  story: short(1200),
  notes: short(1200),
  link: short(500),
  shape: z.enum(PASTA_SHAPES).default('spaghetti'),
  category: z.enum(CATEGORIES).default('salvacena'),
  cuisine: z.enum(CUISINES).default('italiana'),
  region: short(60),
  tags: z.array(z.string().max(40)).max(16).default([]),
  servings: z.number().int().min(1).max(24).default(2),
  ingredients: z.array(DraftIngredientSchema).max(45).default([]),
  times: z.object({ prep: minutes, cook: minutes, total: minutes }).default({ prep: null, cook: null, total: null }),
  ratings: z.object({ cost: stars, speed: stars, complexity: stars }).default({ cost: null, speed: null, complexity: null }),
  /** Valori che Seppia ha deciso a mano: non vengono ricalcolati. */
  manual: z.array(z.enum(MANUAL_FIELDS)).max(MANUAL_FIELDS.length).default([]),
  spicy: z.boolean().default(false),
  /** Allergeni dichiarati a mano (valgono solo se `manual` contiene 'allergens'). */
  allergens: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length).default([]),
  pairing: z.object({ wine: DraftPairing, beer: DraftPairing }).default({ wine: { style: '', why: '' }, beer: { style: '', why: '' } }),
  variants: z.array(z.string().max(300)).max(10).default([]),
  steps: z.array(DraftStepSchema).max(24).default([]),
  visual: z.object({ sauce: z.enum(SAUCES).default('rosso'), hero: z.array(z.enum(HERO_GLYPHS)).max(4).default([]) }).default({ sauce: 'rosso', hero: [] }),
});
export type PersonalDraft = z.infer<typeof PersonalDraftSchema>;
export type DraftIngredient = z.infer<typeof DraftIngredientSchema>;
export type DraftStepInput = z.infer<typeof DraftStepSchema>;

export const emptyDraft = (): PersonalDraft => PersonalDraftSchema.parse({});

/** Lunghezza massima del racconto libero («Racconta come la prepari»). */
export const MAX_ORIGINAL_TEXT = 4000;

export interface DraftIssue {
  /** Parte dell'editor dove si sistema. */
  where: 'base' | 'ingredienti' | 'procedimento' | 'valutazioni' | 'abbinamenti' | 'illustrazione';
  message: string;
}

export interface PersonalValues {
  /** Tempo totale usato e quello che risulterebbe dal calcolo (preparazione + cottura). */
  total: { value: number | null; suggested: number | null; manual: boolean };
  speed: { value: number | null; suggested: number | null; manual: boolean };
  diets: Diet[];
  allergens: { value: Allergen[]; suggested: Array<{ allergen: Allergen; because: string }>; manual: boolean };
}

export interface BuiltPersonal {
  /** La ricetta pronta da pubblicare, o null se manca qualcosa. */
  recipe: Recipe | null;
  /** Ciò che impedisce di pubblicare. */
  issues: DraftIssue[];
  /** Ciò che conviene ricontrollare, ma non blocca. */
  warnings: string[];
  values: PersonalValues;
}

/** Valori calcolati e valori scelti a mano, uno accanto all'altro: l'editor li mostra così, il server li ricalcola così. */
export function personalValues(d: PersonalDraft): PersonalValues {
  const named = d.ingredients.filter((i) => i.name.trim());
  const names = named.map((i) => i.name);
  const sum = d.times.prep !== null && d.times.cook !== null ? d.times.prep + d.times.cook : null;
  const manualTotal = d.manual.includes('total') && d.times.total !== null;
  const total = manualTotal ? d.times.total : sum;
  const suggestedSpeed = total !== null && total >= 1 ? speedFromMinutes(total) : null;
  const manualSpeed = d.manual.includes('speed') && d.ratings.speed !== null;
  const fl = dietFlags(names);
  const diets: Diet[] = [];
  if (names.length) {
    if (!fl.meat && !fl.fish) diets.push('vegetariana');
    if (!fl.meat && !fl.fish && !fl.animal && !fl.dairy) diets.push('vegana');
    if (!fl.meat) diets.push('senza-carne');
    if (!fl.dairy) diets.push('senza-lattosio');
  }
  if (d.spicy) diets.push('piccante');
  const hints = names.length ? allergenHints(names, d.shape) : [];
  const manualAllergens = d.manual.includes('allergens');
  const detected = ALLERGENS.filter((a) => hints.some((h) => h.allergen === a));
  return {
    total: { value: total, suggested: sum, manual: manualTotal },
    speed: { value: manualSpeed ? d.ratings.speed : suggestedSpeed, suggested: suggestedSpeed, manual: manualSpeed },
    diets,
    allergens: { value: manualAllergens ? ALLERGENS.filter((a) => d.allergens.includes(a)) : detected, suggested: hints, manual: manualAllergens },
  };
}

/** Identificativo di una ricetta personale nuova: titolo leggibile più un suffisso casuale deciso dal server. */
export const personalId = (title: string, suffix: string): string => `${slugify(title || 'ricetta', 56) || 'ricetta'}-${suffix}`;

/**
 * Indirizzo pubblico della ricetta: nasce dal titolo alla prima pubblicazione (la bozza parte senza titolo, quindi
 * l'identificativo non lo contiene) e poi non cambia più, anche se il titolo viene corretto.
 */
export const personalSlug = (title: string, id: string): string => personalId(title, id.slice(id.lastIndexOf('-') + 1));

const clean = (s: string) => s.trim().replace(/\s+/g, ' ');

/**
 * Costruisce la ricetta completa. `id`, `number`, `example` e `slug` (quello già pubblicato, se c'è) li decide il
 * server; tutto il resto viene dalla bozza.
 * Tecnica non indicata → «Passaggio» (nessuna etichetta inventata). Abbinamenti e nota: solo se scritti.
 */
export function buildPersonal(draft: PersonalDraft, meta: { id: string; number: number; example: boolean; slug?: string }): BuiltPersonal {
  const issues: DraftIssue[] = [];
  const warnings: string[] = [];
  const v = personalValues(draft);
  const title = clean(draft.title);
  const description = clean(draft.description);
  if (title.length < 3) issues.push({ where: 'base', message: 'Manca il titolo.' });
  if (!description) issues.push({ where: 'base', message: 'Manca una riga di descrizione.' });
  const link = draft.link.trim();
  if (link && !/^https:\/\/\S+$/.test(link)) issues.push({ where: 'base', message: 'Il link deve iniziare con https://' });

  const ingredients = draft.ingredients
    .filter((i) => i.name.trim())
    .map((i) => ({
      name: clean(i.name),
      qty: i.unit === 'qb' ? null : i.qty,
      unit: i.unit,
      group: i.group,
      essential: !i.optional,
      optional: i.optional,
      pantry: i.group === 'dispensa',
      ...(i.note?.trim() ? { note: i.note.trim() } : {}),
      ...(i.qtyMax && i.qty && i.qtyMax > i.qty && i.unit !== 'qb' ? { qtyMax: i.qtyMax } : {}),
      ...(i.scale ? { scale: i.scale } : {}),
      ...(i.component?.trim() ? { component: i.component.trim() } : {}),
    }));
  if (ingredients.length < 2) issues.push({ where: 'ingredienti', message: 'Servono almeno due ingredienti.' });
  for (const i of ingredients)
    if (i.qty === null && !['qb', 'pizzico'].includes(i.unit)) issues.push({ where: 'ingredienti', message: `«${i.name}»: manca la quantità (oppure scegli «q.b.»).` });
  const seen = new Set<string>();
  for (const i of ingredients) {
    const k = `${fold(i.name)}|${i.component ?? ''}`;
    if (seen.has(k)) warnings.push(`«${i.name}» compare due volte tra gli ingredienti.`);
    seen.add(k);
  }
  if (ingredients.length && !ingredients.some((i) => i.group === 'pasta')) warnings.push('Nessun ingrediente è segnato come pasta: le dosi per persona potrebbero non tornare.');

  const steps = draft.steps
    .filter((s) => s.text.trim())
    .map((s) => ({ text: s.text.trim(), minutes: s.minutes, timerMin: s.timerMin, technique: s.technique ?? ('other' as const) }));
  if (steps.length < 2) issues.push({ where: 'procedimento', message: 'Servono almeno due passaggi.' });
  // Una dose fissa scritta in un passaggio non seguirebbe il numero di persone: si avvisa, non si blocca (stessa regola
  // della riscrittura). Vale anche per i passaggi scritti a mano.
  steps.forEach((step, i) => {
    for (const q of extractFacts(step.text).quantities) if (!q.soft && !q.water) warnings.push(absoluteQuantityWarning(q, i + 1).message);
  });

  if (draft.times.prep === null || draft.times.cook === null) issues.push({ where: 'valutazioni', message: 'Indica i minuti di preparazione e di cottura.' });
  if (v.total.value !== null && v.total.value < 3) issues.push({ where: 'valutazioni', message: 'Il tempo totale deve essere di almeno 3 minuti.' });
  if (v.total.manual && v.total.suggested !== null && v.total.value !== null && v.total.value < v.total.suggested)
    warnings.push(`Il tempo totale (${v.total.value} min) è più corto di preparazione più cottura (${v.total.suggested} min).`);
  if (draft.ratings.cost === null) issues.push({ where: 'valutazioni', message: 'Scegli quanto costa (da 1 a 5).' });
  if (draft.ratings.complexity === null) issues.push({ where: 'valutazioni', message: 'Scegli quanto è difficile (da 1 a 5).' });

  // Allergeni: quelli dichiarati a mano restano come sono, ma se ne manca uno che gli ingredienti fanno prevedere lo diciamo.
  if (v.allergens.manual)
    for (const h of v.allergens.suggested)
      if (!v.allergens.value.includes(h.allergen))
        warnings.push(`Tra gli allergeni non c’è «${ALLERGEN_LABEL[h.allergen] ?? h.allergen}», ma tra gli ingredienti c’è ${h.because === 'pasta di grano' ? 'la pasta di grano' : `«${h.because}»`}.`);

  for (const k of ['wine', 'beer'] as const)
    if (!draft.pairing[k].style.trim() && draft.pairing[k].why.trim()) issues.push({ where: 'abbinamenti', message: `${k === 'wine' ? 'Vino' : 'Birra'}: c’è il perché ma manca cosa abbinare.` });
  if (!draft.visual.hero.length) issues.push({ where: 'illustrazione', message: 'Scegli almeno un ingrediente da disegnare.' });

  if (issues.length || v.total.value === null || v.speed.value === null || draft.ratings.cost === null || draft.ratings.complexity === null || draft.times.prep === null || draft.times.cook === null)
    return { recipe: null, issues, warnings, values: v };

  const pairing: Recipe['pairing'] = {};
  for (const k of ['wine', 'beer'] as const) if (draft.pairing[k].style.trim()) pairing[k] = { style: clean(draft.pairing[k].style), why: clean(draft.pairing[k].why) };

  const candidate = {
    id: meta.id,
    slug: meta.slug ?? personalSlug(title, meta.id),
    number: meta.number,
    title,
    description,
    category: draft.category,
    tags: [...new Set(draft.tags.map((t) => clean(t).toLowerCase()).filter(Boolean))],
    diets: v.diets,
    cuisine: draft.cuisine,
    ...(draft.region.trim() ? { region: clean(draft.region) } : {}),
    pasta: { shape: draft.shape, alternatives: [] },
    servings: draft.servings,
    ingredients,
    times: { prep: draft.times.prep, cook: draft.times.cook, total: v.total.value },
    ratings: { cost: draft.ratings.cost, speed: v.speed.value, complexity: draft.ratings.complexity },
    steps,
    substitutions: draft.variants.map(clean).filter(Boolean),
    mistakes: [],
    foodSafety: [],
    allergens: v.allergens.value,
    equipment: [],
    pairing,
    personal: {
      by: 'seppia' as const,
      example: meta.example,
      ...(draft.story.trim() ? { story: draft.story.trim() } : {}),
      ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
      ...(link ? { link } : {}),
      manual: MANUAL_FIELDS.filter((m) => (m === 'total' ? v.total.manual : m === 'speed' ? v.speed.manual : v.allergens.manual)),
    },
    visual: { kind: 'illustration' as const, sauce: draft.visual.sauce, hero: draft.visual.hero },
    editorial: { adapted: '', estimated: false },
    availability: classifyAvailability(ingredients),
    status: 'active' as const,
  };
  const parsed = RecipeSchema.safeParse(candidate);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    issues.push({ where: 'base', message: `C’è un dato che non torna${first?.path.length ? ` (${first.path.join(' → ')})` : ''}: ${first?.message ?? 'ricontrolla i campi'}.` });
    return { recipe: null, issues, warnings, values: v };
  }
  return { recipe: parsed.data, issues, warnings, values: v };
}

/** Il contrario: da una ricetta personale pubblicata alla bozza per modificarla. */
export function draftFromRecipe(published: Recipe): PersonalDraft {
  const r = neutralExample(published);
  const manual = r.personal?.manual ?? [];
  return PersonalDraftSchema.parse({
    title: r.title,
    description: r.description,
    story: r.personal?.story ?? '',
    notes: r.personal?.notes ?? '',
    link: r.personal?.link ?? '',
    shape: r.pasta.shape,
    category: r.category,
    cuisine: r.cuisine,
    region: r.region ?? '',
    tags: r.tags,
    servings: r.servings,
    ingredients: r.ingredients.map((i) => ({ name: i.name, qty: i.qty, qtyMax: i.qtyMax, unit: i.unit, group: i.group, optional: i.optional, note: i.note, scale: i.scale, component: i.component })),
    times: { prep: r.times.prep, cook: r.times.cook, total: r.times.total },
    ratings: r.ratings,
    manual,
    spicy: r.diets.includes('piccante'),
    allergens: r.allergens,
    pairing: { wine: r.pairing.wine ?? { style: '', why: '' }, beer: r.pairing.beer ?? { style: '', why: '' } },
    variants: r.substitutions,
    steps: r.steps.map((s) => ({ ...s, technique: s.technique === 'other' ? null : s.technique })),
    visual: { sauce: r.visual.sauce, hero: r.visual.hero },
  });
}

/**
 * Ciò che la riscrittura del procedimento riceve: titolo, formato, ingredienti, porzioni, tempi dichiarati e il
 * racconto. Nient'altro: niente storia personale, note, link, e nulla che riguardi l'account.
 */
export function rewriteInputOf(d: PersonalDraft, text: string): RewriteInput {
  return {
    title: d.title.trim(),
    pastaShape: PASTA_LABEL[d.shape].toLowerCase(),
    servings: d.servings,
    ingredients: d.ingredients.filter((i) => i.name.trim()).map((i) => ({ name: i.name.trim(), qty: i.unit === 'qb' ? null : i.qty, unit: i.unit, ...(i.optional ? { optional: true } : {}) })),
    times: { prep: d.times.prep, cook: d.times.cook, total: d.times.total },
    text,
  };
}
