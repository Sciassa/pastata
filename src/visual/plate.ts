/**
 * Illustrazione vettoriale di una ricetta: il piatto visto dall'alto, su fondo caldo con il "colpo" rosso del marchio.
 * Originale e deterministica (stesso id → stessa immagine). Cambia per formato di pasta, condimento,
 * ingredienti protagonisti e contenitore (piatto, fondina, padella). Non è una foto e non lo finge.
 */
import type { HeroGlyph, PastaShape, Sauce } from '../domain/schema';
import { seeded } from '../domain/draw';
import { shortHash } from '../domain/text';

export interface VisualInput {
  id: string;
  shape: PastaShape;
  sauce: Sauce;
  hero: HeroGlyph[];
}

type Rng = () => number;

const RED = '#E50914';
const INK = '#161616';
const PASTA = '#F4C45B';

export const SAUCE_COLORS: Record<Sauce, string> = {
  rosso: '#C8281C',
  arancio: '#E2772F',
  crema: '#F7E7BE',
  bianco: '#F1ECE1',
  verde: '#5E9A3A',
  giallo: '#F0B92A',
  nero: '#2B2B2A',
  marrone: '#8A4E2A',
  rosa: '#E59A8C',
  olio: '#E8C55A',
};

/** Quanto il condimento colora la pasta. */
const COAT: Record<Sauce, number> = {
  rosso: 0.5, arancio: 0.48, crema: 0.12, bianco: 0.06, verde: 0.5, giallo: 0.32, nero: 0.65, marrone: 0.42, rosa: 0.42, olio: 0.08,
};

const LONG: PastaShape[] = ['spaghetti', 'spaghettoni', 'linguine', 'bucatini', 'tagliatelle', 'pappardelle', 'fettuccine', 'mafaldine', 'noodles', 'udon', 'ramen', 'lasagne'];
export const isLongPasta = (s: PastaShape) => LONG.includes(s);

// ---------------------------------------------------------------- colore
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function hex([r, g, b]: number[]): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v!))).toString(16).padStart(2, '0')).join('');
}
export function mix(a: string, b: string, t: number): string {
  const A = rgb(a), B = rgb(b);
  return hex(A.map((v, i) => v + (B[i]! - v) * t));
}
export function shade(c: string, k: number): string {
  return k >= 0 ? mix(c, '#ffffff', k) : mix(c, '#000000', -k);
}

const f = (n: number) => (Math.round(n * 10) / 10).toString();

// ---------------------------------------------------------------- forme di base
function blob(cx: number, cy: number, r: number, rng: Rng, wobble = 0.12, pts = 9): string {
  const k1 = rng() * 6.28, k2 = rng() * 6.28;
  const P: Array<[number, number]> = [];
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rr = r * (1 + wobble * Math.sin(a * 2 + k1) + wobble * 0.6 * Math.sin(a * 3 + k2) + (rng() - 0.5) * wobble);
    P.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  // Catmull-Rom chiuso → Bézier
  let d = `M${f(P[0]![0])},${f(P[0]![1])}`;
  for (let i = 0; i < pts; i++) {
    const p0 = P[(i - 1 + pts) % pts]!, p1 = P[i]!, p2 = P[(i + 1) % pts]!, p3 = P[(i + 2) % pts]!;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d + 'Z';
}

const g = (x: number, y: number, rot: number, body: string, s = 1) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})${s !== 1 ? ` scale(${f(s)})` : ''}">${body}</g>`;

// ---------------------------------------------------------------- pasta lunga: nido di fili
function nest(cx: number, cy: number, R: number, shape: PastaShape, col: Cols, rng: Rng): string {
  const width: Partial<Record<PastaShape, number>> = {
    spaghetti: 4.6, spaghettoni: 5.6, linguine: 5.4, bucatini: 6.2, tagliatelle: 8.5, fettuccine: 8, pappardelle: 13,
    mafaldine: 9, noodles: 4, udon: 8, ramen: 3.6, lasagne: 16,
  };
  const w = (width[shape] ?? 4.6) * 1.55;
  const n = Math.round(260 / w) + 14;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const r0 = R * (0.12 + Math.sqrt(rng()) * 0.8);
    const a0 = rng() * Math.PI * 2;
    const sweep = (1.1 + rng() * 2.2) * (rng() < 0.5 ? 1 : -1);
    const segs = 14;
    let d = '';
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const a = a0 + sweep * t;
      const rr = Math.min(R * 0.96, r0 * (1 + 0.22 * Math.sin(t * 3.1 + i)) + (shape === 'noodles' || shape === 'ramen' ? Math.sin(t * 40) * 2.2 : 0));
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.96;
      d += (s ? 'L' : 'M') + f(x) + ',' + f(y);
    }
    const tone = rng() < 0.3 ? col.light : rng() < 0.2 ? col.dark : col.base;
    out.push(`<path d="${d}" stroke="${col.edge}" stroke-width="${f(w + 2.2)}"/><path d="${d}" stroke="${tone}" stroke-width="${f(w)}"/>`);
    if (shape === 'mafaldine' && w > 6) out.push(`<path d="${d}" stroke="${col.light}" stroke-width="1.4" stroke-dasharray="3 3"/>`);
  }
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${out.join('')}</g>`;
}

// ---------------------------------------------------------------- pasta corta: pezzi
interface Cols { base: string; light: string; dark: string; hole: string; edge: string }

function piece(shape: PastaShape, c: Cols): { body: string; size: number } {
  const st = `stroke="${c.edge}" stroke-width="1.8" stroke-linejoin="round"`;
  const tube = (L: number, W: number, ridges: number, diag: number) => {
    const h = W / 2, l = L / 2;
    const body = `<path d="M${f(-l + diag)},${f(-h)} L${f(l)},${f(-h)} Q${f(l + 3)},0 ${f(l)},${f(h)} L${f(-l)},${f(h)} Q${f(-l - 3 + diag / 2)},0 ${f(-l + diag)},${f(-h)}Z" fill="${c.base}" ${st}/>`;
    let r = '';
    for (let i = 1; i < ridges; i++) {
      const y = -h + (W / ridges) * i;
      r += `<path d="M${f(-l + 2 + (diag * (h - y)) / W)},${f(y)} L${f(l - 1)},${f(y)}" stroke="${c.dark}" stroke-width="1" opacity=".55"/>`;
    }
    const hole = `<ellipse cx="${f(l)}" cy="0" rx="${f(W * 0.16 + 1)}" ry="${f(h * 0.62)}" fill="${c.hole}"/>`;
    const shine = `<path d="M${f(-l + diag + 3)},${f(-h + 2.4)} L${f(l - 4)},${f(-h + 2.4)}" stroke="${c.light}" stroke-width="1.8" stroke-linecap="round"/>`;
    return { body: body + r + shine + hole, size: Math.max(L, W) };
  };
  switch (shape) {
    case 'penne': return tube(30, 10, 0, 7);
    case 'ziti': return tube(32, 10, 0, 0);
    case 'rigatoni': return tube(28, 14, 5, 0);
    case 'tortiglioni': return tube(30, 13, 5, 0);
    case 'mezze-maniche': return tube(17, 15, 5, 0);
    case 'maccheroni': return tube(22, 9, 0, 0);
    case 'paccheri': return tube(28, 22, 0, 0);
    case 'calamarata':
    case 'ditalini': {
      const R = shape === 'calamarata' ? 13 : 6;
      return {
        body: `<circle r="${R}" fill="${c.base}" ${st}/><circle r="${f(R * 0.55)}" fill="${c.hole}"/><path d="M${f(-R * 0.7)},${f(-R * 0.55)} A${R * 0.85},${R * 0.85} 0 0 1 ${f(R * 0.3)},${f(-R * 0.82)}" stroke="${c.light}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
        size: R * 2,
      };
    }
    case 'orzo':
      return { body: `<ellipse rx="5" ry="2.4" fill="${c.base}" stroke="${c.edge}" stroke-width="1"/>`, size: 10 };
    case 'orecchiette':
      return {
        body: `<ellipse rx="10" ry="9" fill="${c.base}" ${st}/><ellipse rx="6" ry="5.2" cx="1" cy="1" fill="${c.dark}" opacity=".55"/><path d="M-6,-5 Q0,-9 6,-5" stroke="${c.light}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
        size: 20,
      };
    case 'farfalle':
      return {
        body: `<path d="M0,-3 L-13,-10 L-15,-6 L-13,-2 L-15,2 L-13,6 L-15,10 L0,3 L15,10 L13,6 L15,2 L13,-2 L15,-6 L13,-10Z" fill="${c.base}" ${st}/><rect x="-3" y="-4.5" width="6" height="9" rx="2" fill="${c.dark}" opacity=".6"/>`,
        size: 30,
      };
    case 'conchiglie':
    case 'lumache': {
      let ridges = '';
      for (let i = -3; i <= 3; i++) ridges += `<path d="M0,6 L${f(i * 3.4)},-9" stroke="${c.dark}" stroke-width="1" opacity=".5"/>`;
      return { body: `<path d="M-12,4 Q-12,-12 0,-12 Q12,-12 12,4 Q0,10 -12,4Z" fill="${c.base}" ${st}/>${ridges}<path d="M-8,4 Q0,8 8,4 Q0,1 -8,4Z" fill="${c.hole}"/>`, size: 26 };
    }
    case 'gnocchetti-sardi': {
      let r = '';
      for (let i = -2; i <= 2; i++) r += `<path d="M${i * 3},-5 L${i * 3},5" stroke="${c.dark}" stroke-width="1" opacity=".55"/>`;
      return { body: `<ellipse rx="9" ry="6" fill="${c.base}" ${st}/>${r}`, size: 18 };
    }
    case 'fusilli':
    case 'cavatappi':
    case 'gemelli':
    case 'radiatori': {
      const L = shape === 'radiatori' ? 18 : 30, W = shape === 'radiatori' ? 16 : 11;
      let bands = '';
      const n = shape === 'radiatori' ? 5 : 6;
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + (L / n) * i + 1;
        bands += `<path d="M${f(x)},${f(W / 2 - 0.5)} Q${f(x + L / n / 2)},0 ${f(x + L / n - 1)},${f(-W / 2 + 0.5)}" stroke="${c.dark}" stroke-width="2.2" fill="none" opacity=".6" stroke-linecap="round"/>`;
      }
      return { body: `<rect x="${-L / 2}" y="${-W / 2}" width="${L}" height="${W}" rx="${W / 2}" fill="${c.base}" ${st}/>${bands}`, size: L };
    }
    case 'casarecce':
    case 'trofie':
    case 'strozzapreti': {
      const d = shape === 'trofie' ? 'M-11,3 C-6,-6 -2,6 3,-3 S10,4 12,-2' : 'M-14,4 C-8,-7 2,7 14,-4';
      const w = shape === 'trofie' ? 6 : 8;
      return {
        body: `<path d="${d}" stroke="${c.edge}" stroke-width="${w + 2.2}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${c.base}" stroke-width="${w}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${c.dark}" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".5"/>`,
        size: 28,
      };
    }
    // M07: paste ripiene e fatte a mano
    case 'cannelloni':
      return tube(36, 17, 0, 0);
    case 'anelletti':
      return {
        body: `<circle r="6" fill="none" stroke="${c.edge}" stroke-width="5.4"/><circle r="6" fill="none" stroke="${c.base}" stroke-width="3.6"/>`,
        size: 15,
      };
    case 'lorighittas': {
      let twist = '';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        twist += `<path d="M${f(Math.cos(a) * 7.2)},${f(Math.sin(a) * 7.2)} L${f(Math.cos(a + 0.35) * 11.8)},${f(Math.sin(a + 0.35) * 11.8)}" stroke="${c.dark}" stroke-width="1.1" opacity=".6"/>`;
      }
      return {
        body: `<circle r="9.5" fill="none" stroke="${c.edge}" stroke-width="7"/><circle r="9.5" fill="none" stroke="${c.base}" stroke-width="5"/>${twist}`,
        size: 24,
      };
    }
    case 'ravioli':
      return {
        body: `<rect x="-12" y="-12" width="24" height="24" rx="3" fill="${c.base}" ${st} stroke-dasharray="2.4 1.6"/><rect x="-7" y="-7" width="14" height="14" rx="6" fill="${c.light}" opacity=".7"/><path d="M-5,-4 Q0,-7 5,-4" stroke="${c.dark}" stroke-width="1" fill="none" opacity=".5"/>`,
        size: 24,
      };
    case 'agnolotti':
      return {
        body: `<path d="M-9,-6 L9,-6 Q11,0 9,6 L-9,6 Q-11,0 -9,-6Z" fill="${c.base}" ${st}/><path d="M-9,-6 L-7,-3 L-5,-6 L-3,-3 L-1,-6 L1,-3 L3,-6 L5,-3 L7,-6 L9,-3" stroke="${c.dark}" stroke-width="1" fill="none" opacity=".6"/><ellipse rx="5" ry="2.6" cy="1" fill="${c.light}" opacity=".6"/>`,
        size: 20,
      };
    case 'tortellini':
      return {
        body: `<path d="M-9,2 C-11,-8 11,-8 9,2 C7,8 2,4 0,7 C-2,4 -7,8 -9,2Z" fill="${c.base}" ${st}/><circle cx="0" cy="0" r="2.6" fill="${c.hole}"/><path d="M-6,-3 Q0,-7 6,-3" stroke="${c.light}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`,
        size: 20,
      };
    case 'culurgiones': {
      let braid = '';
      for (let i = -4; i <= 4; i++) braid += `<path d="M${f(i * 2.6 - 1.2)},-2.4 L${f(i * 2.6 + 1.2)},2.4" stroke="${c.dark}" stroke-width="1.2" opacity=".65"/>`;
      return {
        body: `<path d="M-14,0 C-10,-10 10,-10 14,0 C10,10 -10,10 -14,0Z" fill="${c.base}" ${st}/>${braid}<path d="M-9,-5 Q0,-9 9,-5" stroke="${c.light}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`,
        size: 28,
      };
    }
    default:
      return tube(24, 10, 0, 0);
  }
}

const PIECE_SCALE = 1.55;
function scatter(cx: number, cy: number, R: number, shape: PastaShape, col: Cols, rng: Rng): string {
  const size = piece(shape, col).size * PIECE_SCALE;
  const count = Math.min(140, Math.round((R * R * 2.4) / (size * size)) + 6);
  const placed: Array<[number, number]> = [];
  const out: string[] = [];
  const minD = size * 0.42;
  let tries = 0;
  while (placed.length < count && tries < count * 30) {
    tries++;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * (R - size * 0.35);
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (placed.some(([px, py]) => (px - x) ** 2 + (py - y) ** 2 < minD * minD)) continue;
    placed.push([x, y]);
    // ordina dal fondo verso l'alto: i pezzi in basso coprono quelli sopra, effetto mucchio
  }
  placed.sort((p, q) => p[1] - q[1]);
  for (const [x, y] of placed) {
    const p = piece(shape, rng() < 0.25 ? { ...col, base: col.light } : col);
    out.push(g(x, y, rng() * 360, p.body, PIECE_SCALE * (0.9 + rng() * 0.22)));
  }
  return out.join('');
}

// ---------------------------------------------------------------- ingredienti
type Topper = (rng: Rng) => string;
const leaf = (fill: string, vein = '#ffffff55', s = 1) =>
  `<path d="M${-9 * s},0 Q0,${-7 * s} ${9 * s},0 Q0,${7 * s} ${-9 * s},0Z" fill="${fill}" stroke="${shade(fill, -0.35)}" stroke-width="1"/><path d="M${-7 * s},0 L${7 * s},0" stroke="${vein}" stroke-width="1"/>`;
const round = (r: number, fill: string, inner?: string, ir = 0.6) =>
  `<circle r="${r}" fill="${fill}" stroke="${shade(fill, -0.35)}" stroke-width="1.2"/>${inner ? `<circle r="${f(r * ir)}" fill="${inner}"/>` : ''}`;
const cube = (s: number, fill: string) => `<rect x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" rx="${f(s * 0.22)}" fill="${fill}" stroke="${shade(fill, -0.35)}" stroke-width="1.1"/><path d="M${f(-s / 2 + 2)},${f(-s / 2 + 2)} L${f(s / 2 - 2.5)},${f(-s / 2 + 2)}" stroke="${shade(fill, 0.35)}" stroke-width="1.3" stroke-linecap="round"/>`;
const crumbs = (fill: string, r = 1.6) => (rng: Rng) => `<circle r="${f(r * (0.6 + rng() * 0.8))}" fill="${fill}"/>`;
const slice = (r: number, rind: string, flesh: string, segs = 8) => {
  let s = '';
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    s += `<path d="M0,0 L${f(Math.cos(a) * r * 0.78)},${f(Math.sin(a) * r * 0.78)}" stroke="${shade(flesh, 0.45)}" stroke-width="1"/>`;
  }
  return `<circle r="${r}" fill="${rind}"/><circle r="${f(r * 0.84)}" fill="${flesh}"/>${s}<circle r="${f(r * 0.12)}" fill="${shade(flesh, 0.5)}"/>`;
};

const TOP: Partial<Record<HeroGlyph, { make: Topper; n: [number, number]; spread?: number; over?: boolean }>> = {
  tomato: { make: (r) => `<path d="${blob(0, 0, 7 + r() * 3, r, 0.2, 7)}" fill="#D8322A" stroke="#9E1E17" stroke-width="1"/><path d="M-3,-3 q3,-2 5,0" stroke="#F07B6F" stroke-width="1.6" fill="none" stroke-linecap="round"/>`, n: [5, 8] },
  'cherry-tomato': { make: () => `<circle r="9" fill="#E0302A" stroke="#9E1E17" stroke-width="1.2"/><circle r="6.6" fill="#F06A55"/><circle cx="-2.4" cy="-1" r="1.3" fill="#FCE3B0"/><circle cx="2.4" cy="1.2" r="1.3" fill="#FCE3B0"/><circle cx="0" cy="-3.2" r="1.1" fill="#FCE3B0"/>`, n: [4, 6] },
  basil: { make: () => leaf('#3E8E3A', '#8BC77F', 1.05), n: [3, 5] },
  greens: { make: () => leaf('#2F6E31', '#79B36F', 1.25), n: [4, 6] },
  parsley: { make: crumbs('#3F8F3B', 2.2), n: [22, 30], over: true },
  herbs: { make: crumbs('#4E9444', 1.9), n: [18, 26], over: true },
  chili: { make: () => `<circle r="4.6" fill="#D21F1A" stroke="#8E120E" stroke-width="1"/><circle r="2.6" fill="#F3B6A8"/><circle r="0.9" fill="#FCE3B0"/>`, n: [6, 9] },
  lemon: { make: () => `<path d="M-9,0 C-6,-5 2,-6 9,-1" stroke="#F2C623" stroke-width="3" fill="none" stroke-linecap="round"/>`, n: [6, 9] },
  lime: { make: () => slice(9, '#5C9E2E', '#BBDB6E'), n: [1, 2] },
  orange: { make: () => slice(10, '#E9791C', '#F7A83E'), n: [1, 2] },
  cheese: { make: (r) => `<path d="M-6,-3 L6,-4 L4,4 Z" transform="rotate(${f(r() * 60)})" fill="#FBF1D2" stroke="#D9C68E" stroke-width="1"/>`, n: [10, 14] },
  ricotta: { make: (r) => `<path d="${blob(0, 0, 8 + r() * 3, r, 0.18, 8)}" fill="#FFFDF8" stroke="#E2DACB" stroke-width="1.2"/><circle cx="-2" cy="-2" r="1.6" fill="#F3EEE4"/>`, n: [3, 5] },
  butter: { make: (r) => `<path d="${blob(0, 0, 6, r, 0.15, 7)}" fill="#FBE29A" stroke="#E3BE58" stroke-width="1"/>`, n: [2, 3] },
  cream: { make: () => `<path d="M-10,0 C-6,-6 -1,6 4,0 S12,-4 12,2" stroke="#FFFDF8" stroke-width="3.4" fill="none" stroke-linecap="round"/>`, n: [2, 4] },
  egg: { make: () => `<circle r="12" fill="#F6A20E" stroke="#C47A04" stroke-width="1.4"/><ellipse cx="-4" cy="-4" rx="3.6" ry="2.4" fill="#FCD27A"/>`, n: [1, 1], spread: 0.1 },
  garlic: { make: () => `<ellipse rx="5" ry="3.6" fill="#FBF3DD" stroke="#D8C9A2" stroke-width="1"/><path d="M-3,0 L3,0" stroke="#E2D2A5" stroke-width=".9"/>`, n: [5, 8] },
  onion: { make: () => `<path d="M-8,4 A9,9 0 0 1 8,4" stroke="#C98BB0" stroke-width="2.4" fill="none" stroke-linecap="round"/>`, n: [4, 6] },
  leek: { make: () => `<circle r="6" fill="none" stroke="#B9D68A" stroke-width="2.6"/><circle r="2.4" fill="none" stroke="#E2EDC6" stroke-width="1.6"/>`, n: [5, 8] },
  'cured-meat': { make: (r) => `<rect x="-5" y="-4" width="${f(9 + r() * 3)}" height="8" rx="2" fill="#B9473C" stroke="#7D2A22" stroke-width="1"/><rect x="-5" y="1" width="${f(9 + r() * 2)}" height="2.4" fill="#F6E3D4"/>`, n: [8, 12] },
  sausage: { make: (r) => `<path d="${blob(0, 0, 4.4 + r() * 1.6, r, 0.3, 6)}" fill="#9A4F30" stroke="#5F2D17" stroke-width="1"/>`, n: [12, 16] },
  beef: { make: (r) => `<path d="${blob(0, 0, 4 + r() * 2, r, 0.35, 6)}" fill="#7A3B22" stroke="#4A200F" stroke-width="1"/>`, n: [14, 20] },
  chicken: { make: (r) => `<path d="${blob(0, 0, 6 + r() * 2, r, 0.2, 6)}" fill="#E9C189" stroke="#B88A4E" stroke-width="1"/>`, n: [6, 9] },
  shrimp: { make: () => `<path d="M-7,5 C-12,-4 -2,-11 6,-6 C10,-3 9,3 5,4" stroke="#B9472E" stroke-width="7.6" fill="none" stroke-linecap="round"/><path d="M-7,5 C-12,-4 -2,-11 6,-6 C10,-3 9,3 5,4" stroke="#F08A62" stroke-width="5.4" fill="none" stroke-linecap="round"/><path d="M-6,-3 l3,2 M-1,-7 l1,3 M4,-6 l-1,3" stroke="#B9472E" stroke-width="1"/>`, n: [4, 6] },
  mussel: { make: () => `<ellipse rx="11" ry="6.4" fill="#1F2230" stroke="#0B0C12" stroke-width="1"/><ellipse rx="7.4" ry="3.8" fill="#F0A24C"/>`, n: [4, 6] },
  clam: { make: () => `<path d="M-9,3 Q0,-12 9,3 Q0,6 -9,3Z" fill="#E7DDCB" stroke="#A8987C" stroke-width="1.2"/>`, n: [5, 7] },
  squid: { make: () => `<circle r="7" fill="none" stroke="#FBF6EC" stroke-width="3.6"/><circle r="7" fill="none" stroke="#E1D2BC" stroke-width="1" />`, n: [6, 9] },
  anchovy: { make: () => `<path d="M-11,0 Q0,-3 11,0" stroke="#7A4A2E" stroke-width="3.4" fill="none" stroke-linecap="round"/><path d="M-9,-0.5 Q0,-2.5 9,-0.5" stroke="#B57A52" stroke-width="1" fill="none"/>`, n: [4, 6] },
  tuna: { make: (r) => `<path d="${blob(0, 0, 5 + r() * 2, r, 0.3, 6)}" fill="#D9A58C" stroke="#9B6A53" stroke-width="1"/>`, n: [9, 13] },
  salmon: { make: (r) => `<path d="${blob(0, 0, 6, r, 0.25, 6)}" fill="#F2895F" stroke="#B85A35" stroke-width="1"/><path d="M-3,-2 l5,4" stroke="#FBD0B8" stroke-width="1.2"/>`, n: [6, 9] },
  mushroom: { make: () => `<path d="M-9,1 Q-9,-9 0,-9 Q9,-9 9,1 Z" fill="#A47148" stroke="#6E4527" stroke-width="1"/><rect x="-3" y="0" width="6" height="7" rx="2" fill="#E8D4B6" stroke="#B59A73" stroke-width="1"/>`, n: [4, 6] },
  zucchini: { make: () => slice(8, '#3E7B32', '#DDEBB1', 0), n: [5, 7] },
  eggplant: { make: () => cube(9, '#EADBC0') + `<path d="M-4.5,-2.5 Q-4.5,-4.5 -2.5,-4.5 L2.5,-4.5 Q4.5,-4.5 4.5,-2.5 L4.5,-1.6 L-4.5,-1.6Z" fill="#5A2D5E"/>`, n: [6, 9] },
  'bell-pepper': { make: (r) => `<path d="M-10,0 Q0,-3 10,0" stroke="${r() < 0.5 ? '#D9271E' : '#F2B518'}" stroke-width="4" fill="none" stroke-linecap="round"/>`, n: [5, 8] },
  pea: { make: () => `<circle r="3.6" fill="#6DB33F" stroke="#3E7A20" stroke-width="1"/><circle cx="-1" cy="-1" r="1" fill="#A9DB82"/>`, n: [10, 14] },
  broccoli: { make: (r) => `<path d="${blob(0, 0, 6, r, 0.25, 8)}" fill="#3E7F2F" stroke="#24521A" stroke-width="1"/><circle cx="-2" cy="-1" r="1.5" fill="#6AA84F"/><circle cx="2" cy="1" r="1.4" fill="#6AA84F"/>`, n: [5, 7] },
  cauliflower: { make: (r) => `<path d="${blob(0, 0, 6.4, r, 0.25, 8)}" fill="#F6EEDC" stroke="#C9B994" stroke-width="1"/><circle cx="-2" cy="-1" r="1.6" fill="#EADFC5"/>`, n: [5, 7] },
  pumpkin: { make: () => cube(9, '#EE8A1F'), n: [6, 9] },
  potato: { make: () => cube(9, '#F2D57E'), n: [6, 9] },
  carrot: { make: () => slice(6, '#E46F18', '#F49A3E', 0), n: [5, 8] },
  artichoke: { make: () => `<path d="M0,-10 C8,-8 9,4 0,10 C-9,4 -8,-8 0,-10Z" fill="#9DB35A" stroke="#5E7330" stroke-width="1.1"/><path d="M0,-6 C4,-4 4,4 0,7 C-4,4 -4,-4 0,-6Z" fill="#E6E2A6"/>`, n: [3, 4] },
  fennel: { make: () => `<path d="M-8,4 A9,9 0 0 1 8,4" stroke="#DDE8B8" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M0,-2 l0,-6 M-2,-6 l2,-2 l2,2" stroke="#6CA348" stroke-width="1" fill="none"/>`, n: [4, 6] },
  olive: { make: (r) => round(5, r() < 0.5 ? '#2B2A2E' : '#6F7F2E', '#00000055', 0.38), n: [6, 9] },
  caper: { make: () => round(3, '#7C8F3B'), n: [8, 12] },
  pistachio: { make: crumbs('#8DB44A', 2.2), n: [18, 24], over: true },
  walnut: { make: (r) => `<path d="${blob(0, 0, 5, r, 0.35, 7)}" fill="#A06C3D" stroke="#6B4520" stroke-width="1"/>`, n: [6, 9] },
  nut: { make: (r) => `<path d="${blob(0, 0, 4.6, r, 0.3, 7)}" fill="#C99A62" stroke="#8B6233" stroke-width="1"/>`, n: [7, 10] },
  peanut: { make: () => `<ellipse rx="5" ry="3.4" fill="#D7A55E" stroke="#9A6E30" stroke-width="1"/>`, n: [7, 10] },
  breadcrumb: { make: crumbs('#C8862C', 2), n: [26, 34], over: true },
  'black-pepper': { make: crumbs('#1D1B19', 1.3), n: [26, 36], over: true },
  saffron: { make: () => `<path d="M-4,0 l8,0" stroke="#D83A0E" stroke-width="1.6" stroke-linecap="round"/>`, n: [10, 14] },
  legume: { make: () => `<circle r="5" fill="#E2C48C" stroke="#A88B55" stroke-width="1"/><path d="M-2,-3 q3,2 1,5" stroke="#C9A86E" stroke-width="1" fill="none"/>`, n: [8, 12] },
  corn: { make: () => `<rect x="-3" y="-3" width="6" height="6" rx="2" fill="#F7CE3A" stroke="#C69A12" stroke-width="1"/>`, n: [8, 12] },
  sesame: { make: crumbs('#F4E6C4', 1.3), n: [20, 26], over: true },
  soy: { make: () => `<path d="M-12,2 C-6,-5 2,6 10,-2" stroke="#4B2A16" stroke-width="2.6" fill="none" stroke-linecap="round"/>`, n: [2, 3] },
  miso: { make: () => `<path d="M-12,2 C-6,-5 2,6 10,-2" stroke="#A9692C" stroke-width="3" fill="none" stroke-linecap="round"/>`, n: [2, 3] },
  honey: { make: () => `<path d="M-12,2 C-6,-5 2,6 10,-2" stroke="#E5A31B" stroke-width="2.4" fill="none" stroke-linecap="round"/>`, n: [2, 3] },
  ginger: { make: () => `<path d="M-6,0 l12,0" stroke="#E6C77A" stroke-width="2.2" stroke-linecap="round"/>`, n: [8, 12] },
  coconut: { make: () => `<path d="M-5,-2 L5,-3 L3,3 Z" fill="#FFFFFF" stroke="#D9D2C3" stroke-width="1"/>`, n: [10, 14] },
  avocado: { make: () => `<path d="M0,-9 C7,-9 8,6 0,9 C-8,6 -7,-9 0,-9Z" fill="#B7D46A" stroke="#56782A" stroke-width="1.2"/>`, n: [3, 5] },
  bottarga: { make: crumbs('#D7781F', 1.8), n: [18, 24], over: true },
  'sea-urchin': { make: (r) => `<path d="${blob(0, 0, 5, r, 0.3, 6)}" fill="#F28B1E" stroke="#B85C08" stroke-width="1"/>`, n: [5, 7] },
};

function toppings(cx: number, cy: number, R: number, hero: HeroGlyph[], rng: Rng): string {
  const out: string[] = [];
  hero.slice(0, 3).forEach((h, i) => {
    const t = TOP[h];
    if (!t) return;
    const n = Math.round(t.n[0] + rng() * (t.n[1] - t.n[0]) * (i === 0 ? 1 : 0.7));
    const spread = (t.spread ?? 0.62) * R;
    for (let k = 0; k < n; k++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * spread;
      out.push(g(cx + Math.cos(a) * r, cy + Math.sin(a) * r, rng() * 360, t.make(rng), t.over ? 1.25 : 1.6));
    }
  });
  // spezie e polveri per ultime, sopra a tutto
  return out.join('');
}

// ---------------------------------------------------------------- contenitori e fondo
type Vessel = 'plate' | 'bowl' | 'pan';

function vessel(kind: Vessel, cx: number, cy: number, R: number, handleAngle: number): { under: string; well: number } {
  const shadow = `<ellipse cx="${f(cx + 6)}" cy="${f(cy + 10)}" rx="${f(R)}" ry="${f(R * 0.97)}" fill="#161616" opacity=".10"/>`;
  if (kind === 'pan') {
    const hx = cx + Math.cos(handleAngle) * (R + 60), hy = cy + Math.sin(handleAngle) * (R + 60);
    const handle = `<path d="M${f(cx + Math.cos(handleAngle) * R * 0.9)},${f(cy + Math.sin(handleAngle) * R * 0.9)} L${f(hx)},${f(hy)}" stroke="${INK}" stroke-width="20" stroke-linecap="round"/>`;
    return {
      under: shadow + handle + `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R)}" fill="${INK}"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R * 0.88)}" fill="#2B2A28"/><path d="M${f(cx - R * 0.7)},${f(cy - R * 0.55)} A${f(R * 0.93)},${f(R * 0.93)} 0 0 1 ${f(cx + R * 0.25)},${f(cy - R * 0.9)}" stroke="#4A4845" stroke-width="3" fill="none" stroke-linecap="round"/>`,
      well: R * 0.86,
    };
  }
  if (kind === 'bowl') {
    return {
      under: shadow + `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R)}" fill="#FFFFFF" stroke="#E3DACD" stroke-width="2"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R * 0.8)}" fill="#F4EFE7"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R * 0.93)}" fill="none" stroke="${RED}" stroke-width="3"/>`,
      well: R * 0.78,
    };
  }
  return {
    under: shadow + `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R)}" fill="#FFFFFF" stroke="#E3DACD" stroke-width="2"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R * 0.78)}" fill="#FBF8F3" stroke="#EFE8DE" stroke-width="2"/>`,
    well: R * 0.8,
  };
}

const BACKGROUNDS = ['#F9F6F1', '#FDF3DC', '#FFFFFF', '#FBEDE7'];

function swoosh(rng: Rng, color: string): string {
  // grande colpo di pennello diagonale: entra da un lato, esce dall'altro, con un filo bianco dentro
  const flip = rng() < 0.5;
  const y1 = 250 + rng() * 120, y2 = 30 + rng() * 120, w = 70 + rng() * 50;
  let d = `M-20,${f(y1)} C120,${f(y1 - 40 - rng() * 60)} 250,${f(y2 + 90)} 420,${f(y2)} L420,${f(y2 + w)} C270,${f(y2 + w + 90)} 140,${f(y1 + 50)} -20,${f(y1 + w)}Z`;
  const line = `M-20,${f(y1 + w * 0.55)} C130,${f(y1 - 10)} 260,${f(y2 + w + 50)} 420,${f(y2 + w * 0.5)}`;
  const tf = flip ? ' transform="matrix(-1 0 0 1 400 0)"' : '';
  d = `<path d="${d}" fill="${color}"/><path d="${line}" stroke="#FFFFFF" stroke-width="3" fill="none" opacity=".9"/>`;
  return `<g${tf}>${d}</g>`;
}

export function plateSvg(input: VisualInput, opts: { title?: string } = {}): string {
  const seed = parseInt(shortHash(input.id, 6), 36);
  const rng = seeded(seed);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rng() * arr.length)]!;

  const bg = pick(BACKGROUNDS);
  const sw = swoosh(rng, rng() < 0.82 ? RED : PASTA);
  const kind: Vessel = rng() < 0.22 ? 'pan' : rng() < 0.38 ? 'bowl' : 'plate';
  const cx = 200 + (rng() - 0.5) * 16, cy = 204 + (rng() - 0.5) * 12;
  const R = kind === 'pan' ? 150 : 168;
  const { under, well } = vessel(kind, cx, cy, R, (Math.PI / 4) * (rng() < 0.5 ? 1 : 3) + (rng() - 0.5) * 0.4);

  const sauceCol = SAUCE_COLORS[input.sauce];
  const base = mix(PASTA, sauceCol, COAT[input.sauce]);
  const col: Cols = { base, light: shade(base, 0.32), dark: shade(base, -0.28), hole: shade(base, -0.55), edge: shade(base, -0.42) };

  // pozza di condimento sotto la pasta (non per i condimenti all'olio)
  const pool = input.sauce === 'olio' ? `<path d="${blob(cx, cy, well * 0.8, rng, 0.1)}" fill="${sauceCol}" opacity=".3"/>` : `<path d="${blob(cx, cy, well * 0.86, rng, 0.12)}" fill="${sauceCol}"/>`;
  const pasta = isLongPasta(input.shape) ? nest(cx, cy, well * 0.86, input.shape, col, rng) : scatter(cx, cy, well * 0.9, input.shape, col, rng);

  // macchie di sugo sopra la pasta per i condimenti densi
  let dabs = '';
  if (['rosso', 'arancio', 'marrone', 'verde', 'rosa', 'crema', 'nero'].includes(input.sauce)) {
    const n = input.sauce === 'crema' ? 4 : 7;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * well * 0.55;
      dabs += `<path d="${blob(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 9 + rng() * 12, rng, 0.3, 7)}" fill="${sauceCol}" opacity=".92"/>`;
    }
  }

  const tops = toppings(cx, cy, well * 0.85, input.hero, rng);
  const title = opts.title ? `<title>${escapeXml(opts.title)}</title>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">${title}` +
    `<rect width="400" height="400" fill="${bg}"/>${sw}${under}${pool}${pasta}${dabs}${tops}</svg>`
  );
}

function escapeXml(s: string) {
  return s.replace(/[<>&"']/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch]!);
}

/**
 * Codifica minima per un data URI SVG: solo i caratteri che lo romperebbero (% # < > e virgolette doppie → singole).
 * encodeURIComponent gonfia ogni spazio, virgola e barra: così il risultato pesa circa un terzo in meno.
 */
export function compactSvgUri(svg: string): string {
  return svg
    .replace(/\s+/g, ' ')
    .replace(/"/g, "'")
    .replace(/%/g, '%25')
    .replace(/#/g, '%23')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E');
}

const cache = new Map<string, string>();
export function recipeVisualDataUri(input: VisualInput): string {
  const key = `${input.id}|${input.shape}|${input.sauce}|${input.hero.join(',')}`;
  let uri = cache.get(key);
  if (!uri) {
    uri = 'data:image/svg+xml;charset=utf-8,' + compactSvgUri(plateSvg(input));
    if (cache.size > 300) cache.clear();
    cache.set(key, uri);
  }
  return uri;
}
