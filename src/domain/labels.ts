import type { Diet, PastaShape, Technique } from './schema';

export const PASTA_LABEL: Record<PastaShape, string> = {
  spaghetti: 'Spaghetti', spaghettoni: 'Spaghettoni', linguine: 'Linguine', bucatini: 'Bucatini', tagliatelle: 'Tagliatelle',
  pappardelle: 'Pappardelle', fettuccine: 'Fettuccine', mafaldine: 'Mafaldine', rigatoni: 'Rigatoni', 'mezze-maniche': 'Mezze maniche',
  penne: 'Penne', paccheri: 'Paccheri', calamarata: 'Calamarata', fusilli: 'Fusilli', casarecce: 'Casarecce', trofie: 'Trofie',
  strozzapreti: 'Strozzapreti', orecchiette: 'Orecchiette', farfalle: 'Farfalle', conchiglie: 'Conchiglie', lumache: 'Lumache',
  ditalini: 'Ditalini', orzo: 'Orzo (risoni)', 'gnocchetti-sardi': 'Gnocchetti sardi', tortiglioni: 'Tortiglioni', ziti: 'Ziti',
  lasagne: 'Lasagne', noodles: 'Noodles', udon: 'Udon', ramen: 'Ramen', radiatori: 'Radiatori', gemelli: 'Gemelli',
  cavatappi: 'Cavatappi', maccheroni: 'Maccheroni', ravioli: 'Ravioli e ravioloni', culurgiones: 'Culurgiones',
  tortellini: 'Tortellini', agnolotti: 'Agnolotti', lorighittas: 'Lorighittas', anelletti: 'Anelletti', cannelloni: 'Cannelloni',
};

export const DIET_LABEL: Record<Diet, string> = {
  vegetariana: 'Vegetariana',
  vegana: 'Vegana',
  'senza-carne': 'Senza carne',
  'senza-lattosio': 'Senza latticini',
  piccante: 'Piccante',
};

export const CUISINE_LABEL: Record<string, string> = {
  italiana: 'Italiana', 'italiana-regionale': 'Italiana regionale', giapponese: 'Giapponese', coreana: 'Coreana', cinese: 'Cinese',
  thai: 'Thailandese', vietnamita: 'Vietnamita', indiana: 'Indiana', mediorientale: 'Mediorientale', messicana: 'Messicana',
  filippina: 'Filippina', americana: 'Americana', francese: 'Francese', spagnola: 'Spagnola', greca: 'Greca', turca: 'Turca',
  nordafricana: 'Nordafricana', fusion: 'Fusion', internazionale: 'Internazionale', britannica: 'Britannica', portoghese: 'Portoghese',
  malese: 'Malese', indonesiana: 'Indonesiana', ungherese: 'Ungherese', cajun: 'Cajun', latinoamericana: 'Latinoamericana',
  peruviana: 'Peruviana', somala: 'Somala', siriana: 'Siriana', svizzera: 'Svizzera',
};

export const TECHNIQUE_LABEL: Record<Technique, string> = {
  boil: 'Cuocere la pasta', 'salt-water': "Salare l'acqua", chop: 'Tagliare', grate: 'Grattugiare', saute: 'Rosolare', fry: 'Friggere',
  toast: 'Tostare', simmer: 'Sobbollire', blend: 'Frullare', whisk: 'Sbattere', roast: 'Arrostire', drain: 'Scolare',
  'reserve-water': "Tenere l'acqua di cottura", toss: 'Saltare in padella', emulsify: 'Mantecare', plate: 'Impiattare', rest: 'Riposare',
  marinate: 'Marinare', bake: 'Infornare', mix: 'Mescolare', zest: 'Grattugiare la scorza', crisp: 'Rendere croccante',
  knead: 'Impastare', roll: 'Tirare la sfoglia', shape: 'Formare la pasta', other: 'Passaggio',
};

export const ALLERGEN_LABEL: Record<string, string> = {
  glutine: 'Glutine', latte: 'Latte', uova: 'Uova', pesce: 'Pesce', crostacei: 'Crostacei', molluschi: 'Molluschi',
  'frutta-a-guscio': 'Frutta a guscio', arachidi: 'Arachidi', soia: 'Soia', sedano: 'Sedano', senape: 'Senape', sesamo: 'Sesamo',
  solfiti: 'Solfiti', lupini: 'Lupini',
};

export const PLATFORM_LABEL = { website: 'Sito', tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube' } as const;

/** Esito del confronto con la fonte (audit M07). Non è una prova in cucina. */
export const AUDIT_LABEL = {
  verified: 'Dosi, porzioni, passaggi e tempi confrontati con la fonte',
  corrected_pending_review: 'Confrontata con la fonte; una parte (porzioni o dosi) è una stima dichiarata',
  needs_review: 'Confronto con la fonte da completare',
  blocked: 'Fonte non consultabile: ricetta in revisione',
} as const;

export const BASIS_LABEL = {
  page: 'Ricetta letta sulla fonte',
  snippet: 'Ingredienti e passaggi verificati negli estratti della fonte',
  title: 'Ricostruzione editoriale: della fonte abbiamo potuto verificare solo il titolo',
  owner: 'Ricetta aggiunta da chi gestisce il ricettario',
} as const;
