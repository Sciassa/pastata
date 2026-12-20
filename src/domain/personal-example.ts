/**
 * La ricetta di esempio della sezione «Le ricette di Seppia» (M10).
 * L'ha preparata Pietro perché la sezione non sia vuota al primo accesso: non è un'invenzione di Seppia, e la scheda
 * lo dice. Dopo il riscatto del regalo Seppia può modificarla, archiviarla o eliminarla; una volta eliminata non torna.
 * Nel database vero la inserisce una sola volta la migrazione 0004 (worker/migrations): un test verifica che quel
 * testo sia esattamente questo.
 */
import { PERSONAL_NUMBER_BASE } from './constants';
import { PersonalDraftSchema, buildPersonal, type PersonalDraft } from './personal';
import type { Recipe } from './schema';

export const EXAMPLE_ID = 'spaghetti-aglio-olio-e-peperoncino-esempio';
export { PERSONAL_NUMBER_BASE };
export const EXAMPLE_NUMBER = PERSONAL_NUMBER_BASE + 1;
export const EXAMPLE_DATE = '2026-12-19T00:00:00.000Z';

export const EXAMPLE_DRAFT: PersonalDraft = PersonalDraftSchema.parse({
  title: 'Spaghetti aglio, olio e peperoncino',
  description: 'Una ricetta di esempio per iniziare il tuo ricettario: il classico di mezzanotte, pronto nel tempo di cottura della pasta.',
  notes: 'Questa ricetta l’ha preparata Pietro come esempio. Puoi modificarla, farla tua oppure eliminarla: la sezione è tua.',
  shape: 'spaghetti',
  category: 'salvacena',
  cuisine: 'italiana',
  tags: ['classica', 'veloce', 'pochi ingredienti'],
  servings: 2,
  ingredients: [
    { name: 'spaghetti', qty: 200, unit: 'g', group: 'pasta' },
    { name: 'aglio', qty: 2, unit: 'spicchio', group: 'condimento' },
    { name: 'peperoncino fresco', qty: 1, unit: 'pz', group: 'condimento', note: 'oppure un pizzico di quello secco' },
    { name: "olio extravergine d'oliva", qty: 4, unit: 'cucchiaio', group: 'dispensa' },
    { name: 'prezzemolo', qty: 1, unit: 'ciuffo', group: 'guarnizione', optional: true },
    { name: 'sale', qty: null, unit: 'qb', group: 'dispensa' },
  ],
  times: { prep: 5, cook: 12, total: null },
  ratings: { cost: 1, speed: null, complexity: 1 },
  spicy: true,
  pairing: {
    wine: { style: 'Bianco secco e fresco', why: 'Pulisce la bocca dall’olio e regge il piccante senza coprire l’aglio.' },
    beer: { style: 'Lager chiara', why: 'Leggera e dissetante: spegne il peperoncino.' },
  },
  variants: ['Con una manciata di pangrattato tostato sopra, per il croccante.', 'Con un paio di acciughe sciolte nell’olio, se le hai.'],
  steps: [
    { text: 'Porta a bollore abbondante acqua e salala.', technique: 'salt-water' },
    { text: "Cuoci gli spaghetti al dente, per il tempo indicato sulla confezione; prima di scolarli tieni da parte un mestolo d'acqua di cottura.", technique: 'boil' },
    { text: "Intanto sbuccia l'aglio e taglialo a fettine sottili; affetta il peperoncino, togliendo i semi se lo vuoi meno piccante.", technique: 'chop' },
    { text: "In una padella larga scalda l'olio a fuoco dolce con l'aglio e il peperoncino per 2-3 minuti, finché l'aglio è appena dorato: non deve scurirsi, altrimenti diventa amaro.", timerMin: 3, technique: 'saute' },
    { text: "Scola gli spaghetti e saltali nella padella a fuoco medio per un minuto con un po' d'acqua di cottura, finché il condimento li avvolge.", timerMin: 1, technique: 'toss' },
    { text: 'Servi subito, con il prezzemolo tritato se ti piace.', technique: 'plate' },
  ],
  visual: { sauce: 'olio', hero: ['garlic', 'chili', 'parsley'] },
});

export function exampleRecipe(): Recipe {
  const built = buildPersonal(EXAMPLE_DRAFT, { id: EXAMPLE_ID, number: EXAMPLE_NUMBER, example: true });
  if (!built.recipe) throw new Error(`Ricetta di esempio non valida: ${built.issues.map((i) => i.message).join(' ')}`);
  return built.recipe;
}
