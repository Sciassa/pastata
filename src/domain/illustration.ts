import type { HeroGlyph, Sauce } from './constants';
import { fold } from './text';

/** Nomi italiani degli ingredienti che l'illustrazione sa disegnare. */
export const HERO_LABEL: Record<HeroGlyph, string> = {
  tomato: 'pomodoro', 'cherry-tomato': 'pomodorini', garlic: 'aglio', onion: 'cipolla', chili: 'peperoncino', lemon: 'limone',
  lime: 'lime', orange: 'arancia', basil: 'basilico', parsley: 'prezzemolo', herbs: 'erbe', cheese: 'formaggio', egg: 'uovo',
  cream: 'panna', butter: 'burro', 'cured-meat': 'salumi', sausage: 'salsiccia', chicken: 'pollo', beef: 'manzo', shrimp: 'gamberi',
  mussel: 'cozze', clam: 'vongole', squid: 'calamari', anchovy: 'acciughe', tuna: 'tonno', salmon: 'salmone', mushroom: 'funghi',
  zucchini: 'zucchine', eggplant: 'melanzane', 'bell-pepper': 'peperoni', pea: 'piselli', broccoli: 'broccoli', greens: 'verdure a foglia',
  pumpkin: 'zucca', potato: 'patate', olive: 'olive', caper: 'capperi', pistachio: 'pistacchi', walnut: 'noci', nut: 'frutta secca',
  breadcrumb: 'pangrattato', 'black-pepper': 'pepe nero', saffron: 'zafferano', legume: 'legumi', corn: 'mais', sesame: 'sesamo',
  soy: 'salsa di soia', ginger: 'zenzero', miso: 'miso', coconut: 'cocco', avocado: 'avocado', peanut: 'arachidi',
  cauliflower: 'cavolfiore', artichoke: 'carciofi', leek: 'porro', carrot: 'carote', ricotta: 'ricotta', 'sea-urchin': 'ricci di mare',
  bottarga: 'bottarga', honey: 'miele', fennel: 'finocchio',
};

export const SAUCE_LABEL: Record<Sauce, string> = {
  rosso: 'rosso (pomodoro)', arancio: 'arancio (zucca, peperoni)', crema: 'crema chiara', bianco: 'bianco (formaggi, panna)',
  verde: 'verde (pesto, verdure)', giallo: 'giallo (uova, zafferano)', nero: 'nero (nero di seppia)', marrone: 'marrone (ragù, funghi)',
  rosa: 'rosa (panna e pomodoro)', olio: 'olio (in bianco)',
};

const HERO_RULES: Array<[RegExp, HeroGlyph]> = [
  [/pomodorin|datterin|ciliegin/, 'cherry-tomato'],
  [/pomodor|passata|pelati|polpa di pom|concentrato/, 'tomato'],
  [/peperoncino|nduja|gochujang|sriracha/, 'chili'],
  [/peperon/, 'bell-pepper'],
  [/\baglio\b/, 'garlic'],
  [/cipoll|scalogn/, 'onion'],
  [/limone/, 'lemon'],
  [/\blime\b/, 'lime'],
  [/aranci/, 'orange'],
  [/basilico|pesto/, 'basil'],
  [/prezzemolo/, 'parsley'],
  [/timo|rosmarino|salvia|menta|origano|erba cipollina|maggiorana/, 'herbs'],
  [/ricotta/, 'ricotta'],
  [/pecorino|parmigian|grana|robiola|gorgonzola|mozzarella|burrata|stracciatella|feta|provol|scamorza|caciocavallo|formagg|mascarpone|taleggio|fontina/, 'cheese'],
  [/\buov[ao]\b|tuorl/, 'egg'],
  [/panna/, 'cream'],
  [/\bburro\b(?! di arachidi)/, 'butter'],
  [/guanciale|pancetta|speck|prosciutto|bacon|salame|mortadella|bresaola/, 'cured-meat'],
  [/salsiccia|luganega|wurstel/, 'sausage'],
  [/pollo|tacchino/, 'chicken'],
  [/manzo|macinato|ragu|vitello|maiale/, 'beef'],
  [/gamber|scampi|mazzancoll/, 'shrimp'],
  [/cozze/, 'mussel'],
  [/vongole/, 'clam'],
  [/calamar|seppi|polpo|totan/, 'squid'],
  [/acciugh|alici/, 'anchovy'],
  [/tonno/, 'tuna'],
  [/salmone/, 'salmon'],
  [/fungh|porcini|champignon/, 'mushroom'],
  [/zucchin/, 'zucchini'],
  [/melanzan/, 'eggplant'],
  [/pisell/, 'pea'],
  [/broccol|cime di rapa/, 'broccoli'],
  [/spinaci|rucola|bietol|cavolo nero|verza|radicchio/, 'greens'],
  [/zucca/, 'pumpkin'],
  [/patat/, 'potato'],
  [/olive\b/, 'olive'],
  [/capper/, 'caper'],
  [/pistacch/, 'pistachio'],
  [/\bnoci\b/, 'walnut'],
  [/mandorl|nocciol|pinoli|anacard/, 'nut'],
  [/pangrattato|panko|mollica/, 'breadcrumb'],
  [/pepe nero|\bpepe\b/, 'black-pepper'],
  [/zafferano/, 'saffron'],
  [/ceci|fagioli|lenticchie|fave/, 'legume'],
  [/\bmais\b/, 'corn'],
  [/sesamo|tahin/, 'sesame'],
  [/soia/, 'soy'],
  [/zenzero/, 'ginger'],
  [/\bmiso\b/, 'miso'],
  [/cocco/, 'coconut'],
  [/avocado/, 'avocado'],
  [/arachidi/, 'peanut'],
  [/cavolfior/, 'cauliflower'],
  [/carciof/, 'artichoke'],
  [/porr[oi]/, 'leek'],
  [/carot/, 'carrot'],
  [/bottarga/, 'bottarga'],
  [/miele/, 'honey'],
  [/finocchi/, 'fennel'],
];

const SAUCE_RULES: Array<[RegExp, Sauce]> = [
  [/nero di seppia/, 'nero'],
  [/panna.*pomodor|pomodor.*panna|vodka/, 'rosa'],
  [/pomodor|passata|pelati|nduja/, 'rosso'],
  [/zucca|peperon|carot/, 'arancio'],
  [/pesto|basilico|spinaci|zucchin|broccol|pisell|rucola|prezzemolo/, 'verde'],
  [/\buov[ao]\b|tuorl|zafferano/, 'giallo'],
  [/ragu|fungh|macinato|salsiccia/, 'marrone'],
  [/panna|ricotta|robiola|gorgonzola|formagg|pecorino|parmigian|burrata|mascarpone/, 'bianco'],
  [/ceci|fagioli|patat|tahin|arachidi/, 'crema'],
];

/**
 * Un'illustrazione coerente con gli ingredienti scritti: colore del condimento e fino a tre ingredienti da disegnare,
 * nell'ordine in cui compaiono. È solo una proposta: l'editor la mostra e Seppia la cambia come vuole.
 */
export function suggestVisual(names: string[]): { sauce: Sauce; hero: HeroGlyph[] } {
  const folded = names.map((n) => fold(n)).filter(Boolean);
  const hero: HeroGlyph[] = [];
  for (const n of folded) {
    const hit = HERO_RULES.find(([re]) => re.test(n));
    if (hit && !hero.includes(hit[1])) hero.push(hit[1]);
  }
  const all = folded.join(' · ');
  const sauce = SAUCE_RULES.find(([re]) => re.test(all))?.[1] ?? 'olio';
  // Gli aromi di base lasciano il posto agli ingredienti che caratterizzano il piatto, se ce ne sono abbastanza.
  const base: HeroGlyph[] = ['garlic', 'onion', 'black-pepper', 'butter'];
  const main = hero.filter((h) => !base.includes(h));
  return { sauce, hero: (main.length >= 2 ? main : hero).slice(0, 3) };
}
