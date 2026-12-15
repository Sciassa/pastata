/**
 * Composizione dell'illustrazione di una ricetta: piatto visto dall'alto su un display a punti.
 * Deterministica: stesso id → stessa immagine. Diversa per formato di pasta, condimento e ingredienti.
 */
import type { HeroGlyph, PastaShape, Sauce } from '../domain/schema';
import { seeded } from '../domain/draw';
import { shortHash } from '../domain/text';
import { DotGrid, mix, shade } from './raster';
import { GLYPHS, P, SPRINKLE } from './glyphs';

export interface VisualInput {
  id: string;
  shape: PastaShape;
  sauce: Sauce;
  hero: HeroGlyph[];
}

export const SAUCE_COLORS: Record<Sauce, string> = {
  rosso: '#C7321F',
  arancio: '#E2772F',
  crema: '#F6EBCF',
  bianco: '#ECE8DE',
  verde: '#5F9440',
  giallo: '#E9B92F',
  nero: '#2B2B2A',
  marrone: '#8B5A33',
  rosa: '#E2988A',
  olio: '#D8B347',
};

/** Quanto il condimento "veste" la pasta. */
const COAT: Record<Sauce, number> = {
  rosso: 0.42, arancio: 0.42, crema: 0.05, bianco: 0.04, verde: 0.45, giallo: 0.3, nero: 0.6, marrone: 0.45, rosa: 0.4, olio: 0.12,
};

const PASTA = '#F2CB62';
const PLATE = '#3A3936';
const PLATE_SHADE = '#2A2A28';
const PLATE_IN = '#1D1D1C';

const LONG: PastaShape[] = ['spaghetti', 'spaghettoni', 'linguine', 'bucatini', 'tagliatelle', 'pappardelle', 'fettuccine', 'mafaldine', 'noodles', 'udon', 'ramen'];

export function isLongPasta(shape: PastaShape) {
  return LONG.includes(shape);
}

type Rng = () => number;

function pastaColors(sauce: Sauce) {
  const base = mix(PASTA, SAUCE_COLORS[sauce], COAT[sauce]);
  return { base, light: shade(base, 0.28), dark: shade(base, -0.25), hole: shade(base, -0.6), edge: shade(SAUCE_COLORS[sauce], -0.55) };
}

// ---------------- pasta lunga: un nido a spirale ----------------
function drawNest(g: DotGrid, cx: number, cy: number, R: number, shape: PastaShape, sauce: Sauce, rng: Rng) {
  const c = pastaColors(sauce);
  const width: Partial<Record<PastaShape, number>> = {
    spaghetti: 0.62, spaghettoni: 0.75, linguine: 0.7, bucatini: 0.85, tagliatelle: 1.0, fettuccine: 1.0,
    pappardelle: 1.4, mafaldine: 1.1, noodles: 0.65, udon: 1.0, ramen: 0.55,
  };
  const w = width[shape] ?? 0.6;
  const turns = 2.6 + rng() * 0.8;
  const phase = rng() * Math.PI * 2;
  const steps = 420;
  let px = cx;
  let py = cy;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = phase + t * turns * Math.PI * 2;
    const r = 1.2 + t * (R - 1.2) + Math.sin(a * 3 + phase) * 0.6;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r * 0.92;
    if (i > 0) {
      const tone = Math.sin(a * 2) > 0.3 ? c.light : Math.sin(a * 2) < -0.5 ? c.dark : c.base;
      g.capsule(px + 0.4, py + 0.5, x + 0.4, y + 0.5, w + 0.35, () => c.edge);
      g.capsule(px, py, x, y, w, (_t, s) => {
        if (shape === 'bucatini' && Math.abs(s) < 0.18) return c.dark;
        if (shape === 'mafaldine' && Math.abs(s) > w * 0.7) return c.dark;
        return tone;
      });
    }
    px = x;
    py = y;
  }
  // un secondo giro di fili in superficie, per dare volume
  for (let k = 0; k < 3; k++) {
    const a0 = rng() * Math.PI * 2;
    const r0 = R * (0.35 + rng() * 0.5);
    const a1 = a0 + 1.2 + rng();
    const seg = 24;
    let qx = cx + Math.cos(a0) * r0;
    let qy = cy + Math.sin(a0) * r0;
    for (let i = 1; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg;
      const x = cx + Math.cos(a) * r0;
      const y = cy + Math.sin(a) * r0;
      g.capsule(qx, qy, x, y, w * 0.9, () => c.light);
      qx = x;
      qy = y;
    }
  }
}

// ---------------- pasta corta: pezzi sparsi ----------------
function drawPiece(g: DotGrid, x: number, y: number, ang: number, shape: PastaShape, sauce: Sauce, rng: Rng, shadow = false) {
  const c0 = pastaColors(sauce);
  const c = shadow ? { base: c0.edge, light: c0.edge, dark: c0.edge, hole: c0.edge, edge: c0.edge } : c0;
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const seg = (len: number, r: number, ridge: boolean, holeEnd: boolean) => {
    const x1 = x - (dx * len) / 2;
    const y1 = y - (dy * len) / 2;
    const x2 = x + (dx * len) / 2;
    const y2 = y + (dy * len) / 2;
    g.capsule(x1, y1, x2, y2, r, (t, s) => {
      if (holeEnd && t > 0.93) return c.hole;
      if (ridge && Math.round(s * 2.2) % 2 === 0) return c.dark;
      return s > r * 0.35 ? c.light : c.base;
    });
  };
  switch (shape) {
    case 'rigatoni':
    case 'tortiglioni':
    case 'maccheroni':
    case 'ziti':
      seg(6.2, 1.7, true, true);
      break;
    case 'mezze-maniche':
      seg(3.8, 1.8, true, true);
      break;
    case 'paccheri':
      seg(5.6, 2.5, false, true);
      break;
    case 'penne': {
      const L = 6;
      const r = 1.3;
      const nx = -dy * r;
      const ny = dx * r;
      const sk = 1.4;
      g.polygon(
        [
          [x - (dx * L) / 2 + nx - dx * sk, y - (dy * L) / 2 + ny - dy * sk],
          [x + (dx * L) / 2 + nx - dx * sk, y + (dy * L) / 2 + ny - dy * sk],
          [x + (dx * L) / 2 - nx + dx * sk, y + (dy * L) / 2 - ny + dy * sk],
          [x - (dx * L) / 2 - nx + dx * sk, y - (dy * L) / 2 - ny + dy * sk],
        ],
        (_a, _b, px, py) => (((px - x) * -dy + (py - y) * dx) > 0.3 ? c.light : c.base),
      );
      break;
    }
    case 'calamarata':
      g.ring(x, y, 1.3, 2.9, c.base);
      g.ring(x, y, 2.3, 2.9, c.dark);
      break;
    case 'ditalini':
      g.ring(x, y, 0.5, 1.5, c.base);
      break;
    case 'orzo':
      for (let i = 0; i < 3; i++) {
        const ox = x + (rng() - 0.5) * 3;
        const oy = y + (rng() - 0.5) * 3;
        g.capsule(ox - dx * 0.5, oy - dy * 0.5, ox + dx * 0.5, oy + dy * 0.5, 0.45, () => c.base);
      }
      break;
    case 'fusilli':
    case 'gemelli':
    case 'cavatappi':
    case 'trofie':
    case 'strozzapreti':
    case 'casarecce': {
      const L = shape === 'trofie' ? 3.4 : shape === 'cavatappi' ? 5.8 : 5.4;
      const r = shape === 'trofie' ? 1 : 1.4;
      g.capsule(x - (dx * L) / 2, y - (dy * L) / 2, x + (dx * L) / 2, y + (dy * L) / 2, r, (t, s) =>
        Math.round(t * (shape === 'casarecce' ? 3 : 7) + s * 0.8) % 2 === 0 ? c.dark : c.light,
      );
      break;
    }
    case 'farfalle': {
      const L = 3.2;
      const H = 2.4;
      const nx = -dy;
      const ny = dx;
      const wing = (sgn: number): Array<[number, number]> => [
        [x, y],
        [x + sgn * dx * L + nx * H, y + sgn * dy * L + ny * H],
        [x + sgn * dx * L - nx * H, y + sgn * dy * L - ny * H],
      ];
      g.polygon(wing(1), c.base);
      g.polygon(wing(-1), c.light);
      g.circle(x, y, 0.9, c.dark);
      break;
    }
    case 'orecchiette':
      g.circle(x, y, 2.3, c.light);
      g.circle(x + dx * 0.3, y + dy * 0.3, 1.3, c.dark);
      break;
    case 'conchiglie':
    case 'lumache':
    case 'radiatori':
    case 'gnocchetti-sardi': {
      const r = shape === 'gnocchetti-sardi' ? 1.5 : shape === 'radiatori' ? 2.3 : 2.5;
      g.circle(x, y, r, (_a, _b, px, py) => {
        const a = Math.atan2(py - y, px - x);
        return Math.round(a * 3) % 2 === 0 ? c.base : c.dark;
      });
      if (shape !== 'gnocchetti-sardi') g.circle(x + dx * 0.6, y + dy * 0.6, r * 0.45, c.hole);
      break;
    }
    case 'lasagne':
      g.capsule(x - dx * 3.5, y - dy * 3.5, x + dx * 3.5, y + dy * 3.5, 1.8, (_t, s) => (Math.abs(s) > 1.3 ? c.dark : c.base));
      break;
    default:
      seg(4, 1.1, false, true);
  }
}

function scatterPieces(g: DotGrid, cx: number, cy: number, R: number, shape: PastaShape, sauce: Sauce, rng: Rng) {
  const big = shape === 'paccheri' || shape === 'lasagne' || shape === 'calamarata';
  const tiny = shape === 'orzo' || shape === 'ditalini' || shape === 'gnocchetti-sardi';
  const count = big ? 6 : tiny ? 18 : 9;
  const placed: Array<[number, number]> = [];
  const minD = big ? 6.2 : tiny ? 3 : 5.2;
  let tries = 0;
  while (placed.length < count && tries < 900) {
    tries++;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * (R - (big ? 3 : 2.2));
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (placed.some(([px, py]) => (px - x) ** 2 + (py - y) ** 2 < minD * minD)) continue;
    placed.push([x, y]);
  }
  // dal basso verso l'alto, così i pezzi "sopra" coprono quelli sotto
  placed.sort((a, b) => a[1] - b[1]);
  for (const [x, y] of placed) {
    const ang = rng() * Math.PI;
    const st = rng();
    // ombra: lo stesso pezzo, leggermente più grande e scuro, separa i pezzi dal condimento
    drawPiece(g, x + 0.45, y + 0.55, ang, shape, sauce, seeded(Math.floor(st * 1e9)), true);
    drawPiece(g, x, y, ang, shape, sauce, seeded(Math.floor(st * 1e9)));
  }
}

export interface Composition {
  grid: DotGrid;
  panel: string;
  off: string;
}

export function composeRecipe(input: VisualInput, w = 40, h = 40): Composition {
  const seed = parseInt(shortHash(input.id, 6), 36);
  const rng = seeded(seed);
  const g = new DotGrid(w, h);
  const cx = w / 2 + (rng() - 0.5) * 2;
  const cy = h / 2 + (rng() - 0.5) * 2;
  const R = Math.min(w, h) / 2 - 1.6;

  // piatto: tesa con ombra in basso a destra, fondo
  g.ring(cx, cy, R - 1.2, R, (_x, _y, px, py) => ((px - cx) + (py - cy) > R * 0.9 ? PLATE_SHADE : PLATE));
  g.circle(cx, cy, R - 1.2, PLATE_IN);

  // condimento: pozza irregolare
  const sauce = SAUCE_COLORS[input.sauce];
  const k1 = rng() * 6;
  const pool = R - 4.4;
  g.fill([cx - pool, cy - pool, cx + pool, cy + pool], (px, py) => {
    const a = Math.atan2(py - cy, px - cx);
    const rr = pool * (0.86 + 0.1 * Math.sin(a * 3 + k1) + 0.05 * Math.sin(a * 7 + k1 * 2));
    return (px - cx) ** 2 + (py - cy) ** 2 <= rr * rr;
  }, () => (rng() < 0.12 ? shade(sauce, 0.12) : rng() < 0.1 ? shade(sauce, -0.12) : sauce));

  // pasta
  if (isLongPasta(input.shape)) drawNest(g, cx, cy, R - 4.6, input.shape, input.sauce, rng);
  else scatterPieces(g, cx, cy, R - 3.4, input.shape, input.sauce, rng);

  // spolvero di finitura
  for (const hkey of input.hero) {
    const sp = SPRINKLE[hkey];
    if (!sp) continue;
    for (let i = 0; i < 12; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * (R - 5);
      g.set(Math.floor(cx + Math.cos(a) * r), Math.floor(cy + Math.sin(a) * r), sp);
    }
  }

  // ingredienti protagonisti: il primo fuori dal piatto (in alto a destra), gli altri sopra la pasta
  const slots: Array<[number, number]> = [
    [w - 7, 1],
    [cx - 2 + (rng() - 0.5) * 6, cy - 8 + rng() * 3],
    [cx - 9 + rng() * 2, cy + 1 + rng() * 3],
    [cx + 3 + rng() * 2, cy + 4 + rng() * 2],
  ];
  input.hero.slice(0, 4).forEach((hk, i) => {
    const glyph = GLYPHS[hk];
    if (!glyph) return;
    const [sx, sy] = slots[i]!;
    // ombra sotto il glifo, per staccarlo dalla pasta
    glyph.forEach((row, gy) => [...row].forEach((ch, gx) => { if (P[ch]) g.set(Math.round(sx) + gx + 1, Math.round(sy) + gy + 1, '#151514'); }));
    g.stamp(sx, sy, glyph, P);
  });

  return { grid: g, panel: '#141413', off: '#242422' };
}

/** SVG del display: punti accesi come cerchi, punti spenti come pattern. */
export function compositionSvg(c: Composition, opts: { title?: string } = {}): string {
  const { grid } = c;
  const dots: string[] = [];
  // raggruppa per colore per ridurre la dimensione dell'SVG
  const byColor = new Map<string, string[]>();
  for (let y = 0; y < grid.h; y++)
    for (let x = 0; x < grid.w; x++) {
      const col = grid.get(x, y);
      if (!col) continue;
      const arr = byColor.get(col) ?? [];
      arr.push(`M${x + 0.5} ${y + 0.5}h0`);
      byColor.set(col, arr);
    }
  for (const [col, d] of byColor) dots.push(`<path d="${d.join('')}" stroke="${col}"/>`);
  const title = opts.title ? `<title>${escapeXml(opts.title)}</title>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${grid.w} ${grid.h}" width="${grid.w * 12}" height="${grid.h * 12}">${title}` +
    `<defs><pattern id="o" width="1" height="1" patternUnits="userSpaceOnUse"><circle cx=".5" cy=".5" r=".2" fill="${c.off}"/></pattern></defs>` +
    `<rect width="100%" height="100%" fill="${c.panel}"/><rect width="100%" height="100%" fill="url(#o)"/>` +
    `<g stroke-width=".82" stroke-linecap="round" fill="none">${dots.join('')}</g></svg>`
  );
}

function escapeXml(s: string) {
  return s.replace(/[<>&"']/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch]!);
}

const cache = new Map<string, string>();
export function recipeVisualDataUri(input: VisualInput, w = 40, h = 40): string {
  const key = `${input.id}|${w}x${h}|${input.shape}|${input.sauce}|${input.hero.join(',')}`;
  let uri = cache.get(key);
  if (!uri) {
    uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(compositionSvg(composeRecipe(input, w, h)));
    cache.set(key, uri);
  }
  return uri;
}
