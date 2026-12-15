/**
 * Listino interno indicativo (M04) per calcolare le stelle del costo. Mai mostrato nell'interfaccia.
 *
 * ONESTÀ DEI DATI: i siti dei supermercati (Conad, Coop, Carrefour, Esselunga) non erano raggiungibili dalla rete
 * della sessione di lavoro. Quasi tutti i prezzi sono quindi STIME editoriali (basis: 'stima') di prezzi pieni da
 * supermercato italiano, fascia media, senza promozioni, dicembre 2026. Le poche voci con un riscontro esterno
 * hanno basis 'fonte-indiretta' e riportano URL e data. Nessuna voce è un prezzo misurato a scaffale.
 * Per sostituire una stima con un prezzo rilevato: aggiornare la voce con store, url, date, basis 'misurato'.
 */

export type PriceBasis = 'misurato' | 'fonte-indiretta' | 'stima';

export interface PriceEntry {
  key: string;
  match: RegExp;
  /** Prezzo al kg (o al litro: densità ~1). */
  perKg?: number;
  /** Prezzo al pezzo, per ciò che si compra a pezzi. */
  perPiece?: number;
  /** Peso medio di un pezzo in grammi (per convertire "pz" quando il prezzo è al kg). */
  pieceG?: number;
  /** Confezione tipica per il costo della prima spesa: grammi o pezzi. */
  pack: number;
  basis: PriceBasis;
  store?: string;
  url?: string;
  date?: string;
  note?: string;
}

const S = 'stima' as const;
const D = '2026-12-15';

// L'ordine conta: vince la prima voce che corrisponde al nome normalizzato (minuscolo).
export const PRICES: PriceEntry[] = [
  // --- voci a costo nullo o da riconoscere prima delle altre
  { key: 'crosta', match: /crosta di/, perKg: 0, pack: 1, basis: S, note: 'avanzo che si conserva' },
  { key: 'brodo', match: /brodo|dado/, perKg: 0.6, pack: 1000, basis: S, note: 'brodo da dado o granulare' },
  // --- pasta
  { key: 'pasta-uovo-fresca', match: /fresc\w* all'uovo|all'uovo fresc/, perKg: 6.5, pack: 250, basis: S },
  { key: 'pasta-uovo-secca', match: /all'uovo|tagliatelle|pappardelle/, perKg: 4.8, pack: 250, basis: S },
  { key: 'noodles', match: /noodles/, perKg: 7, pack: 250, basis: S },
  { key: 'pasta-speciale', match: /busiate|trofie|fusilli integrali|integral/, perKg: 3.4, pack: 500, basis: S },
  {
    key: 'pasta-secca',
    match: /^(spaghett|linguine|bucatini|penne|rigatoni|mezze maniche|fusilli|farfalle|conchiglie|ditali|orecchiette|paccheri|calamarata|casarecce|maccheroni|campanelle|orzo|fettuccine|pasta mista|ditalini|spaghettoni)/,
    perKg: 2.2,
    pack: 500,
    basis: S,
    note: 'pasta di semola di marca, non primo prezzo',
  },
  // --- latticini e formaggi
  { key: 'parmigiano', match: /parmigiano|grana/, perKg: 22, pack: 200, basis: S },
  { key: 'pecorino', match: /pecorino|fiore sardo|kefalotyri/, perKg: 20, pack: 200, basis: S },
  { key: 'ricotta-salata', match: /ricotta salata|mizithra/, perKg: 15, pack: 250, basis: S },
  { key: 'ricotta', match: /ricotta|quark/, perKg: 6.5, pack: 250, basis: S },
  { key: 'robiola', match: /robiola|stracchino|crescenza/, perKg: 14, pack: 100, basis: S },
  { key: 'spalmabile', match: /spalmabile/, perKg: 10, pack: 150, basis: S },
  { key: 'mascarpone', match: /mascarpone/, perKg: 9, pack: 250, basis: S },
  { key: 'burrata', match: /burrata/, perKg: 18, pack: 125, basis: S },
  { key: 'mozzarella', match: /mozzarella|fiordilatte/, perKg: 9.5, pack: 125, basis: S },
  { key: 'feta', match: /feta|primo sale/, perKg: 14, pack: 200, basis: S },
  { key: 'gorgonzola', match: /gorgonzola/, perKg: 14, pack: 200, basis: S },
  { key: 'provola', match: /provola|scamorza/, perKg: 13, pack: 250, basis: S },
  { key: 'provolone', match: /provolone/, perKg: 16, pack: 200, basis: S },
  { key: 'formaggi-stagionati', match: /groviera|gruy|fontina|appenzeller|alpeggio|cheddar|emmental|manchego|semidura|formaggio grattugiato/, perKg: 20, pack: 200, basis: S },
  { key: 'formaggio-vegetale', match: /formaggio vegetale/, perKg: 25, pack: 200, basis: S },
  { key: 'lievito-alimentare', match: /lievito alimentare/, perKg: 45, pack: 125, basis: S },
  { key: 'burro', match: /^burro(?! vegetale)/, perKg: 11, pack: 250, basis: S },
  { key: 'burro-vegetale', match: /burro vegetale/, perKg: 9, pack: 250, basis: S },
  { key: 'panna-acida', match: /panna acida|crème fra|creme fra/, perKg: 10, pack: 200, basis: S },
  { key: 'panna', match: /panna/, perKg: 6, pack: 200, basis: S },
  { key: 'yogurt', match: /yogurt/, perKg: 5, pack: 170, basis: S },
  { key: 'latte-evaporato', match: /latte evaporato/, perKg: 5, pack: 410, basis: S },
  { key: 'latte-cocco', match: /latte di cocco|crema di cocco/, perKg: 5.5, pack: 400, basis: S },
  { key: 'bevanda-soia', match: /bevanda di soia/, perKg: 1.8, pack: 1000, basis: S },
  { key: 'latte', match: /^latte/, perKg: 1.6, pack: 1000, basis: S },
  { key: 'uova', match: /^uov|tuorl/, perPiece: 0.32, pieceG: 55, pack: 6, basis: S, note: 'uova da allevamento a terra, confezione da 6' },
  { key: 'tofu', match: /tofu/, perKg: 10, pack: 250, basis: S },
  // --- salumi e carne
  { key: 'speck', match: /speck/, perKg: 28, pack: 100, basis: S },
  { key: 'crudo', match: /prosciutto crudo/, perKg: 35, pack: 100, basis: S },
  { key: 'guanciale', match: /guanciale/, perKg: 22, pack: 150, basis: S },
  { key: 'pancetta', match: /pancetta|bacon/, perKg: 15, pack: 150, basis: S },
  { key: 'nduja', match: /nduja/, perKg: 30, pack: 180, basis: S },
  { key: 'chorizo', match: /chorizo|salame/, perKg: 25, pack: 150, basis: S },
  { key: 'mortadella', match: /mortadella/, perKg: 18, pack: 150, basis: S },
  { key: 'salsiccia', match: /salsiccia/, perKg: 10, pack: 400, basis: S },
  { key: 'wurstel', match: /würstel|wurstel/, perKg: 8, pack: 250, basis: S },
  { key: 'macinato-manzo', match: /manzo/, perKg: 13, pack: 400, basis: S },
  { key: 'macinato-maiale', match: /maiale|carne macinata/, perKg: 9.5, pack: 400, basis: S },
  { key: 'pollo', match: /^(petto di |cosce di )?pollo\b/, perKg: 10, pack: 400, basis: S },
  // --- pesce
  {
    key: 'gamberi',
    match: /gamber/,
    perKg: 18,
    pieceG: 15,
    pack: 250,
    basis: 'fonte-indiretta',
    url: 'https://ilfattoalimentare.it/gamberi-prezzi-specie-freschi-surgelati.html',
    date: D,
    store: 'catene italiane, prezzi online raccolti da Il Fatto Alimentare (dic. 2025)',
    note: 'intervallo riportato 12–50 €/kg; 18 €/kg = sgusciati surgelati di fascia media, non il primo prezzo',
  },
  { key: 'calamari', match: /calamar|totan/, perKg: 15, pack: 400, basis: S, note: 'puliti, anche surgelati' },
  { key: 'cozze', match: /cozze/, perKg: 4.5, pack: 1000, basis: S },
  { key: 'vongole', match: /vongole/, perKg: 14, pack: 500, basis: S },
  { key: 'sarde', match: /sarde|alici fresche/, perKg: 9, pack: 500, basis: S },
  { key: 'acciughe', match: /acciug|alici sott/, perKg: 55, pieceG: 4, pack: 50, basis: S, note: 'vasetto o latta piccola, prezzo sul peso sgocciolato' },
  { key: 'colatura', match: /colatura/, perKg: 110, pack: 100, basis: S },
  { key: 'tonno', match: /tonno/, perKg: 17, pack: 160, basis: S, note: 'sgocciolato' },
  { key: 'sgombro', match: /sgombro/, perKg: 14, pack: 125, basis: S },
  { key: 'salmone', match: /salmone/, perKg: 26, pack: 250, basis: S },
  { key: 'bottarga', match: /bottarga/, perKg: 160, pack: 40, basis: S },
  // --- pomodoro
  { key: 'pomodori-secchi', match: /pomodori secchi/, perKg: 18, pieceG: 8, pack: 180, basis: S },
  { key: 'concentrato', match: /concentrato/, perKg: 7, pack: 130, basis: S },
  { key: 'passata', match: /passata|pelati|polpa|frantumati/, perKg: 1.8, pack: 700, basis: S },
  { key: 'pomodorini', match: /pomodorin/, perKg: 4.5, pieceG: 15, pack: 500, basis: S },
  { key: 'pomodori', match: /pomodor/, perKg: 3, pieceG: 150, pack: 500, basis: S },
  // --- verdure (prezzi medi annuali; d'inverno le estive costano di più)
  { key: 'peperoni-cruschi', match: /cruschi/, perKg: 90, pieceG: 6, pack: 50, basis: S },
  { key: 'peperoni', match: /peperon(?!cino)|friggitell|poblano/, perKg: 3.8, pieceG: 200, pack: 500, basis: S },
  { key: 'asparagi', match: /asparag/, perKg: 8, pack: 500, basis: S },
  { key: 'carciofini', match: /carciofini/, perKg: 18, pack: 280, basis: S },
  { key: 'carciofi', match: /carciof/, perPiece: 1.1, pack: 3, basis: S },
  { key: 'funghi-misti', match: /funghi misti|shiitake|pleurotus/, perKg: 10, pack: 300, basis: S },
  { key: 'funghi', match: /funghi|champignon/, perKg: 5.5, pack: 400, basis: S },
  { key: 'friarielli', match: /friarielli|cime di rapa|broccolett/, perKg: 4, pack: 500, basis: S },
  { key: 'spinaci-surgelati', match: /spinaci surgelati/, perKg: 3.2, pack: 450, basis: S },
  { key: 'foglie', match: /spinac|rucola|pak choi|erbe e foglie/, perKg: 9, pack: 125, basis: S },
  { key: 'piselli', match: /piselli/, perKg: 3.5, pack: 450, basis: S },
  { key: 'verdure-miste', match: /verdure miste/, perKg: 3, pack: 600, basis: S },
  { key: 'erbe-fresche', match: /^(erbe fresche|erbe e foglie|basilico|prezzemolo|coriandolo|aneto|menta fresca|maggiorana fresca|finocchietto|salvia|timo fresco|rosmarino|foglie di curry)/, perKg: 30, pack: 30, basis: S, note: 'mazzetto o vasetto' },
  { key: 'patate', match: /patat/, perKg: 1.5, pieceG: 180, pack: 1500, basis: S },
  { key: 'cipolle', match: /cipoll(?!otto|ina)/, perKg: 1.6, pieceG: 150, pack: 1000, basis: S },
  { key: 'cipollotto', match: /^(cipollott|erba cipollina)/, perPiece: 0.25, pieceG: 25, pack: 6, basis: S },
  { key: 'scalogno', match: /scalogn/, perKg: 6, pieceG: 30, pack: 250, basis: S },
  { key: 'porro', match: /porr/, perKg: 3, pieceG: 200, pack: 2, basis: S },
  { key: 'zucchine', match: /zucchin/, perKg: 2.8, pieceG: 200, pack: 500, basis: S },
  { key: 'melanzane', match: /melanzan/, perKg: 2.8, pieceG: 300, pack: 1, basis: S },
  { key: 'zucca', match: /zucca/, perKg: 2.2, pack: 1000, basis: S },
  { key: 'cavolfiore', match: /cavolfior|broccol|cavolo|cavoletti|verza/, perKg: 2.6, pack: 1000, basis: S },
  { key: 'carote-sedano', match: /carot|sedano|finocchio\b/, perKg: 1.8, pieceG: 100, pack: 500, basis: S },
  { key: 'topinambur', match: /topinambur/, perKg: 5, pack: 500, basis: S },
  { key: 'kimchi', match: /kimchi/, perKg: 22, pack: 300, basis: S },
  // --- legumi
  { key: 'legumi', match: /ceci|borlotti|cannellini|fagioli|lenticchie/, perKg: 3.2, pack: 400, basis: S, note: 'lessati in scatola o secchi a peso equivalente' },
  { key: 'hummus', match: /hummus/, perKg: 13, pack: 200, basis: S },
  // --- frutta, agrumi, erbe
  { key: 'limone', match: /limon/, perPiece: 0.45, pieceG: 120, pack: 3, basis: S },
  { key: 'lime', match: /\blime\b/, perPiece: 0.5, pieceG: 60, pack: 3, basis: S },
  { key: 'arancia', match: /aranc|pompelm/, perPiece: 0.5, pieceG: 200, pack: 4, basis: S },
  { key: 'pera-mela', match: /pera|mela|banana|melograno/, perPiece: 0.5, pieceG: 180, pack: 4, basis: S },
  { key: 'zenzero', match: /zenzero/, perKg: 8, pack: 100, basis: S },
  { key: 'aglio', match: /aglio(?! in polvere)/, perKg: 9, pack: 3, basis: S },
  { key: 'peperoncino-fresco', match: /peperoncino (fresco|rosso)/, perKg: 15, pieceG: 10, pack: 3, basis: S },
  // --- frutta secca, pane
  { key: 'pinoli', match: /pinoli/, perKg: 65, pack: 50, basis: S },
  { key: 'pistacchi', match: /pistacch/, perKg: 38, pack: 100, basis: S },
  { key: 'frutta-secca', match: /noci|noce(?! moscata)|mandorl|anacard|arachid/, perKg: 19, pack: 150, basis: S },
  { key: 'panko', match: /panko/, perKg: 14, pack: 150, basis: S },
  { key: 'pane', match: /pangrattato|mollica|pane/, perKg: 3.5, pack: 400, basis: S },
  { key: 'uvetta', match: /uvetta/, perKg: 9, pack: 200, basis: S },
  // --- condimenti in vasetto, salse
  { key: 'olive', match: /^olive/, perKg: 16, pieceG: 4, pack: 180, basis: S },
  { key: 'capperi', match: /capper/, perKg: 22, pack: 100, basis: S },
  { key: 'pesto-salse-etniche', pieceG: 15, match: /gochujang|miso|doenjang|harissa|tahina|pasta di sesamo|pasta di curry|chipotle|melassa/, perKg: 22, pack: 200, basis: S },
  { key: 'salse-asiatiche', match: /salsa d'ostrica|salsa di pesce|fish sauce|olio di peperoncino|crema di peperoncino/, perKg: 15, pack: 200, basis: S },
  { key: 'soia', match: /soia/, perKg: 9, pack: 150, basis: S },
  { key: 'mirin-sake-vini', match: /mirin|sake|shaoxing/, perKg: 15, pack: 300, basis: S },
  { key: 'vodka', match: /vodka/, perKg: 15, pack: 500, basis: S },
  { key: 'vino', match: /vino/, perKg: 5, pack: 750, basis: S, note: 'bottiglia da cucina; il resto si beve' },
  { key: 'aceto', match: /aceto/, perKg: 4, pack: 500, basis: S },
  { key: 'ketchup', match: /ketchup|tabasco/, perKg: 5, pack: 300, basis: S },
  { key: 'miele-sciroppi', match: /miele|sciroppo|composta/, perKg: 10, pack: 250, basis: S },
  { key: 'olio-sesamo', match: /olio di sesamo/, perKg: 22, pack: 250, basis: S },
  { key: 'olio-evo', match: /extravergine|olio d'oliva|^olio$/, perKg: 9.5, pack: 1000, basis: S },
  { key: 'olio-semi', match: /olio/, perKg: 2.8, pack: 1000, basis: S },
  { key: 'zafferano', match: /zafferano/, perPiece: 1.3, pack: 3, basis: S, note: 'bustina' },
  { key: 'spezie', pieceG: 1, match: /paprika|curry|cumino|garam|masala|xawaash|jerk|pepe|noce moscata|origano|erbe secche|alloro|cannella|sichuan|gochugaru|pul biber|peperoncino|fieno greco|timo|menta secca|aglio in polvere/, perKg: 45, pack: 40, basis: S },
  { key: 'farina-zucchero', match: /farina|zucchero/, perKg: 1.3, pack: 1000, basis: S },
  { key: 'sale-acqua', match: /^sale|acqua/, perKg: 0, pack: 1, basis: S },
  { key: 'alga-nori', match: /nori/, perKg: 120, pack: 25, basis: S },
  { key: 'semi-sesamo', match: /sesamo/, perKg: 14, pack: 150, basis: S },
];

/** Grammi per unità di misura del catalogo (liquidi a densità ~1). */
export const UNIT_GRAMS: Record<string, number> = {
  g: 1,
  kg: 1000,
  ml: 1,
  l: 1000,
  cucchiaio: 13,
  cucchiaino: 4,
  spicchio: 5,
  pizzico: 0.4,
  foglia: 0.5,
  rametto: 2,
  fetta: 30,
  ciuffo: 10,
  manciata: 25,
  bicchiere: 150,
  scatola: 240,
  vasetto: 150,
  cm: 5,
  qb: 0,
};

/** Fasce del costo per due persone (euro), proposte nel brief M04 e confermate dalla calibrazione. */
export const COST_BANDS = [3, 5, 8, 12] as const;

export function costStars(eur: number): 1 | 2 | 3 | 4 | 5 {
  if (eur <= COST_BANDS[0]) return 1;
  if (eur <= COST_BANDS[1]) return 2;
  if (eur <= COST_BANDS[2]) return 3;
  if (eur <= COST_BANDS[3]) return 4;
  return 5;
}

export interface CostLine {
  name: string;
  key: string | null;
  grams: number;
  eur: number;
  basis: PriceBasis | null;
}

export function priceFor(name: string): PriceEntry | undefined {
  const n = name.toLowerCase().trim();
  return PRICES.find((p) => p.match.test(n));
}

/** Costo degli ingredienti effettivamente usati (non delle confezioni). "q.b." conta zero. */
export function ingredientCost(ing: { name: string; qty: number | null; unit: string }): CostLine {
  const p = priceFor(ing.name);
  if (!p || ing.qty == null || ing.unit === 'qb') return { name: ing.name, key: p?.key ?? null, grams: 0, eur: 0, basis: p?.basis ?? null };
  if (ing.unit === 'pz' && p.perPiece != null) {
    return { name: ing.name, key: p.key, grams: ing.qty * (p.pieceG ?? 0), eur: ing.qty * p.perPiece, basis: p.basis };
  }
  const grams =
    ing.unit === 'pz' ? ing.qty * (p.pieceG ?? 100) : ing.unit === 'scatola' && p.pack > 50 ? ing.qty * p.pack : ing.qty * (UNIT_GRAMS[ing.unit] ?? 0);
  const perKg = p.perKg ?? (p.perPiece != null && p.pieceG ? (p.perPiece / p.pieceG) * 1000 : 0);
  return { name: ing.name, key: p.key, grams, eur: (grams / 1000) * perKg, basis: p.basis };
}

/** Costo della prima spesa: confezioni intere degli ingredienti non di dispensa. */
export function firstShoppingCost(ings: Array<{ name: string; pantry: boolean; optional: boolean }>): number {
  let eur = 0;
  for (const i of ings) {
    if (i.pantry || i.optional) continue;
    const p = priceFor(i.name);
    if (!p) continue;
    eur += p.perPiece != null && !p.perKg ? p.perPiece * p.pack : ((p.perKg ?? 0) * p.pack) / 1000;
  }
  return eur;
}
