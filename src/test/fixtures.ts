import type { Recipe } from '@/domain/schema';

let n = 0;
export function makeRecipe(over: Partial<Recipe> = {}): Recipe {
  n++;
  const base: Recipe = {
    id: `ricetta-${n}`,
    slug: `ricetta-${n}`,
    number: n,
    title: `Ricetta ${n}`,
    description: 'Descrizione di prova.',
    category: 'pomodoro',
    tags: [],
    diets: ['vegetariana', 'senza-carne'],
    cuisine: 'italiana',
    pasta: { shape: 'spaghetti', alternatives: [] },
    servings: 2,
    ingredients: [
      { name: 'spaghetti', qty: 180, unit: 'g', group: 'pasta', essential: true, optional: false, pantry: true },
      { name: 'pomodorini', qty: 250, unit: 'g', group: 'condimento', essential: true, optional: false, pantry: false },
      { name: 'aglio', qty: 1, unit: 'spicchio', group: 'dispensa', essential: false, optional: false, pantry: true },
      { name: 'sale', qty: null, unit: 'qb', group: 'dispensa', essential: false, optional: false, pantry: true },
    ],
    times: { prep: 5, cook: 10, total: 18 },
    ratings: { cost: 1, speed: 3, complexity: 1 },
    steps: [
      { text: 'Cuoci la pasta.', minutes: 10, timerMin: 10, technique: 'boil' },
      { text: 'Salta i pomodorini.', minutes: 5, timerMin: null, technique: 'saute' },
    ],
    substitutions: [],
    mistakes: [],
    foodSafety: [],
    allergens: ['glutine'],
    equipment: ['pentola'],
    pairing: {
      wine: { style: 'Bianco', why: 'acidità' },
      beer: { style: 'Pils', why: 'pulizia' },
      soft: { style: 'Acqua frizzante', why: 'freschezza' },
    },
    source: {
      url: 'https://example.org/r',
      platform: 'website',
      domain: 'example.org',
      publication: 'Esempio',
      author: 'Autore',
      authorKey: 'autore',
      verification: 'fetched',
      contentBasis: 'page',
      verifiedAt: '2026-12-14',
      evidence: 'test',
    },
    visual: { kind: 'illustration', sauce: 'rosso', hero: ['tomato'] },
    editorial: { adapted: '', estimated: false },
    availability: { level: 'A', adaptedLevel: 'A', special: [] },
    status: 'active',
  };
  return { ...base, ...over };
}
