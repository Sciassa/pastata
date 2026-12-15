/**
 * Ingredienti protagonisti in pixel art (6×6), disegnati per PASTATA?!.
 * Ogni glifo: righe di caratteri; i caratteri sono chiavi della palette `P` qui sotto; '.' trasparente.
 */
import type { HeroGlyph } from '../domain/schema';

export const P: Record<string, string> = {
  r: '#D8352A', // rosso pomodoro
  R: '#A61F17', // rosso scuro
  o: '#E8772E', // arancio
  y: '#F2C94C', // giallo
  Y: '#D9A520', // giallo scuro
  c: '#F3E3B3', // crema
  w: '#F4F2ED', // bianco caldo
  W: '#D9D4C7', // bianco ombra
  g: '#5C9A3B', // verde
  G: '#2F6B2A', // verde scuro
  l: '#9BC45A', // verde chiaro
  b: '#8A5A34', // marrone
  B: '#5A3A22', // marrone scuro
  k: '#2A2A28', // nero
  s: '#A7AEB5', // argento
  S: '#6E7882', // argento scuro
  p: '#E59A8C', // rosa
  P: '#C46A5C', // rosa scuro
  v: '#6B3A73', // viola
  n: '#C9A66B', // nocciola
  t: '#B9C9A0', // salvia chiaro
  u: '#2E3D57', // blu notte (cozze)
  a: '#E9B44C', // ambra
};

export const GLYPHS: Record<HeroGlyph, string[]> = {
  tomato: ['..gG..', '.rrgrr', 'rrrrrr', 'rrrrrR', 'rrrrRR', '.RRRR.'],
  'cherry-tomato': ['.g..g.', 'rr.rr.', 'rR.rR.', '..g...', '.rr...', '.rR...'],
  garlic: ['..W...', '.wwW..', 'wwWwW.', 'wWwwW.', 'wwWwW.', '.WWW..'],
  onion: ['..b...', '.vvv..', 'vwvwv.', 'vvwvv.', 'vwvwv.', '.vvv..'],
  chili: ['.....G', '....gG', '...rr.', '..rr..', '.rR...', 'rR....'],
  lemon: ['......', '.yyyy.', 'yyyyyY', 'yyyyyY', '.yyYY.', '......'],
  lime: ['......', '.gggg.', 'glllgG', 'gllggG', '.ggGG.', '......'],
  orange: ['..g...', '.oooo.', 'oyoooo', 'oooooo', 'oooooo', '.oooo.'],
  basil: ['......', '..gg..', '.gglg.', 'gglgg.', '.ggg..', '..G...'],
  parsley: ['.g.g..', 'gGgGg.', '.ggg..', '..G...', '..G...', '......'],
  herbs: ['g...g.', '.g.g..', 'g.G.g.', '.gGg..', '..G...', '..G...'],
  cheese: ['......', '....yY', '..yyyY', 'yyYyyY', 'yyyyyY', 'YYYYYY'],
  egg: ['.wwww.', 'wwwwwW', 'wwyywW', 'wwyywW', 'wwwwwW', '.WWWW.'],
  cream: ['..w...', '.www..', '.wwwW.', 'wwwwwW', 'wwwwwW', '.WWWW.'],
  butter: ['......', 'cccccc', 'cccccY', 'cccccY', 'YYYYYY', '......'],
  'cured-meat': ['......', 'pPPPPw', 'pppPww', 'PpppPw', 'pPppPw', '......'],
  sausage: ['......', '.bbbb.', 'bnbbbB', 'bbbnbB', '.BBBB.', '......'],
  chicken: ['..cc..', '.cccc.', '.ccnc.', '..cn..', '..W...', '.W.W..'],
  beef: ['......', '.RRR..', 'RrrRR.', 'RrwrR.', '.RRRR.', '......'],
  shrimp: ['..oo..', '.o..o.', 'o....o', 'o...oo', '.o.oo.', '..oo..'],
  mussel: ['......', '..uu..', '.uuuu.', 'uuSuuu', '.uuuu.', '..uu..'],
  clam: ['......', '.cccc.', 'cWcWcc', 'cWcWcc', '.cccc.', '..W...'],
  squid: ['......', '.wwww.', 'ww..ww', 'ww..ww', '.wwww.', '......'],
  anchovy: ['......', '......', 'ssssS.', 'SsssssS', '......', '......'],
  tuna: ['......', '.pppp.', 'pPppPp', 'ppPppP', '.pppp.', '......'],
  salmon: ['......', 'oowoow', 'owoowo', 'oowoow', 'owoowo', '......'],
  mushroom: ['.bbbb.', 'bbnbbb', 'BBBBBB', '..cc..', '..cc..', '..WW..'],
  zucchini: ['......', 'gGgGgg', 'GgGgGl', 'gGgGgg', '......', '......'],
  eggplant: ['....g.', '...gG.', '..vvv.', '.vvvv.', 'vvvv..', '.vv...'],
  'bell-pepper': ['..G...', '.rrrr.', 'rrrrRr', 'rrrrRr', 'rrrRRr', '.RRRR.'],
  pea: ['......', '.gg.gg', 'gllgll', '.gg.gg', '......', '......'],
  broccoli: ['.gGg..', 'gGgGg.', 'GgGgG.', '.gGg..', '..l...', '..l...'],
  greens: ['...g..', '..ggg.', '.gglg.', 'gglgG.', '.gGG..', '.G....'],
  pumpkin: ['..G...', '.oooo.', 'oOooOo'.replace(/O/g, 'Y'), 'oYooYo', 'oYooYo', '.oooo.'],
  potato: ['......', '.nnnn.', 'nnbnnn', 'nnnnbn', '.nnnn.', '......'],
  olive: ['......', '.kk.gg', 'kwkgwg', 'kkkggg', '.kk.gg', '......'],
  caper: ['......', '.g..g.', 'gl.gl.', '.G..G.', '..g...', '.gl...'],
  pistachio: ['......', '.nn...', 'nlln..', 'nlgn..', '.nn...', '......'],
  walnut: ['......', '.nbn..', 'nbnbn.', 'bnbnb.', '.nbn..', '......'],
  nut: ['......', '..b...', '.bnb..', '.bnb..', '..b...', '......'],
  breadcrumb: ['......', '.a..Y.', '..Y.a.', 'a.a..Y', '.Y.a..', '......'],
  'black-pepper': ['......', '.k..k.', '...k..', 'k.k...', '..k.k.', '......'],
  saffron: ['......', '.r..r.', '..R...', '.r.r..', '..R.r.', '......'],
  legume: ['......', '.nn.nn', 'ncnnc.', '.nn.nn', 'nn.nc.', '......'],
  corn: ['..yy..', '.yYyy.', '.yyYy.', '.yYyy.', '.gyyg.', '..gg..'],
  sesame: ['......', '.w..w.', '...w..', 'w.c...', '..w.w.', '......'],
  soy: ['..k...', '..k...', '.kBk..', '.kBk..', '.kkk..', '......'],
  ginger: ['......', '.nn...', 'nnnnn.', '.nnnn.', '..n...', '......'],
  miso: ['......', '..bb..', '.bnbb.', 'bbbnbb', 'WWWWWW', '......'],
  coconut: ['......', '.BBBB.', 'BwwwwB', 'BwwwwB', '.BBBB.', '......'],
  avocado: ['..gg..', '.gllg.', 'glbblg', 'glbblg', '.gllg.', '..gg..'],
  peanut: ['......', '.nn...', 'nnnn..', '.nnnn.', '..nn..', '......'],
  cauliflower: ['.wwW..', 'wWwwW.', 'wwWwW.', '.wwW..', '.gl...', '..g...'],
  artichoke: ['..g...', '.gvg..', 'gvgvg.', 'vgvgv.', '.gvg..', '..g...'],
  leek: ['....gG', '...gG.', '..lt..', '.wt...', 'ww....', 'w.....'],
  carrot: ['....gg', '...oG.', '..oo..', '.oo...', 'oo....', 'o.....'],
  ricotta: ['......', '.wwww.', 'wwWwww', 'wwwwWw', 'WWWWWW', '......'],
  'sea-urchin': ['k.k.k.', '.kok..', 'kooook', '.kook.', 'k.k.k.', '......'],
  bottarga: ['......', 'aaaaa.', 'aYaaaY', 'aaaYaa', '.aaaaa', '......'],
  honey: ['..a...', '.aa...', '.aaa..', 'aaaaa.', 'aaYaa.', '.aaa..'],
  fennel: ['.g.g.g', '..ggg.', '..tt..', '.tttt.', 'twttt.', '.ttt..'],
};

/** Colore "di spolvero" per alcuni ingredienti (puntini sparsi sul piatto). */
export const SPRINKLE: Partial<Record<HeroGlyph, string>> = {
  'black-pepper': P.k!,
  parsley: P.g!,
  basil: P.g!,
  herbs: P.g!,
  cheese: P.c!,
  breadcrumb: P.a!,
  chili: P.r!,
  sesame: P.w!,
  saffron: P.Y!,
  pistachio: P.l!,
};
