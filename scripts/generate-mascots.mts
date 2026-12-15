/**
 * Mascotte di PASTATA?!: la seppia (Seppia) e la scimmietta (Pietro), disegnate in SVG da codice.
 * Stesso spessore di linea, stessa palette, stesse curve: le scene si compongono riusando le parti.
 * Uscita: src/assets/brand/*.svg (usati dall'app) e icone PWA/favicon in public/.
 *
 *   npm run brand:mascots
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '../..');
const OUT = join(ROOT, 'src/assets/brand');
mkdirSync(OUT, { recursive: true });

export const RED = '#E50914';
export const INK = '#161616';
export const WHITE = '#FFFFFF';
export const PASTA = '#F4C45B';
export const PASTA_DARK = '#D99A2B';
const LW = 6; // spessore della linea di contorno, in unità del disegno

type Pt = [number, number];
const f = (n: number) => Math.round(n * 10) / 10;
const P = (pts: Pt[]) => pts.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');

/* ---------- utilità geometriche ---------- */
function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}
/** Bordo "a frangia" (pinna della seppia) lungo una cubica: smerli verso l'esterno. */
function finPath(p0: Pt, p1: Pt, p2: Pt, p3: Pt, side: 1 | -1, waves = 5, depth = 22): string {
  const N = waves * 8;
  const edge: Pt[] = [];
  const outer: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const t = 0.06 + (i / N) * 0.86;
    const a = bez(p0, p1, p2, p3, t);
    const b = bez(p0, p1, p2, p3, Math.min(1, t + 0.001));
    let nx = -(b[1] - a[1]);
    let ny = b[0] - a[0];
    const len = Math.hypot(nx, ny) || 1;
    nx = (nx / len) * side;
    ny = (ny / len) * side;
    // ampiezza che cresce al centro della pinna e smerli regolari
    const env = Math.sin(Math.PI * (i / N)) ** 0.6;
    const scallop = 0.55 + 0.45 * Math.abs(Math.sin((i / N) * Math.PI * waves));
    const d = depth * env * scallop;
    edge.push(a);
    outer.push([a[0] + nx * d, a[1] + ny * d]);
  }
  return `M${P(edge)} L${P(outer.reverse())} Z`;
}

/** Tubo con contorno: linea rossa spessa + linea bianca interna (tentacoli, braccia, code). */
function tube(d: string, w = 15, fill = WHITE, stroke = RED) {
  return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${fill}" stroke-width="${w - LW * 1.6}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/* ---------- SEPPIA ---------- */
/**
 * Seppia di fronte, in un riquadro 240×330. Mantello allungato con la bandana, pinne a frangia sui fianchi,
 * occhi grandi nella parte bassa, braccia corte e due tentacoli lunghi.
 * `pose`: 'cook' tiene una forchetta con il tentacolo destro; 'cheer' alza i tentacoli; 'calm' a riposo.
 */
export function seppia(pose: 'cook' | 'cheer' | 'calm' = 'calm', expr: 'fierce' | 'happy' = 'fierce'): string {
  const L0: Pt = [64, 232], L1: Pt = [34, 196], L2: Pt = [30, 120], L3: Pt = [56, 70];
  const R0: Pt = [176, 232], R1: Pt = [206, 196], R2: Pt = [210, 120], R3: Pt = [184, 70];
  const mantle = `M64,232 C34,196 30,120 56,70 C76,34 98,22 120,22 C142,22 164,34 184,70 C210,120 206,196 176,232 C158,252 82,252 64,232 Z`;
  const fins =
    `<path d="${finPath(L0, L1, L2, L3, -1)}" fill="${WHITE}" stroke="${RED}" stroke-width="${LW}" stroke-linejoin="round"/>` +
    `<path d="${finPath(R0, R1, R2, R3, 1)}" fill="${WHITE}" stroke="${RED}" stroke-width="${LW}" stroke-linejoin="round"/>`;

  // braccia corte (davanti, sotto la testa) e tentacoli lunghi
  const arms = [
    tube(`M92,236 C88,252 80,262 70,266 q-8,2 -8,-6`, 15),
    tube(`M110,240 C110,258 104,272 96,280 q-6,6 -11,0`, 15),
    tube(`M130,240 C130,258 136,272 144,280 q6,6 11,0`, 15),
    tube(`M148,236 C152,252 160,262 170,266 q8,2 8,-6`, 15),
  ];
  let tentL: string, tentR: string;
  if (pose === 'cheer') {
    tentL = `M70,226 C40,232 18,206 22,176 C24,160 36,150 46,156 C54,162 48,174 40,170`;
    tentR = `M170,226 C200,232 222,206 218,176 C216,160 204,150 194,156 C186,162 192,174 200,170`;
  } else if (pose === 'cook') {
    tentL = `M72,228 C44,244 28,270 34,296 C38,312 56,312 58,300 C59,292 50,288 45,294`;
    tentR = `M168,224 C196,232 220,244 236,262`;
  } else {
    tentL = `M72,228 C44,244 28,270 34,296 C38,312 56,312 58,300 C59,292 50,288 45,294`;
    tentR = `M168,228 C196,244 212,270 206,296 C202,312 184,312 182,300 C181,292 190,288 195,294`;
  }

  // bandana: calotta a pois sopra la fascia, fascia a righe, fiocco a sinistra
  const band = `M40,118 C70,96 170,96 200,118 L204,140 C170,120 70,120 36,140 Z`;
  const dots: string[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 7; col++) {
      const x = 58 + col * 22 + (row % 2) * 11;
      const y = 42 + row * 18;
      dots.push(`<circle cx="${f(x)}" cy="${f(y)}" r="4.2" fill="${RED}"/>`);
    }
  }
  const stripes: string[] = [];
  for (let i = 0; i < 12; i++) {
    const x = 52 + i * 13.5;
    const yTop = 110 - Math.sin(((x - 40) / 160) * Math.PI) * 9;
    stripes.push(`M${f(x)},${f(yTop + 1)} l7,${f(17)}`);
  }
  const bow =
    tube(`M50,130 C40,146 36,160 42,172`, 13) +
    tube(`M50,130 C54,148 58,160 68,168`, 13) +
    `<path d="M50,130 C30,100 6,104 8,124 C10,142 34,142 50,130 Z" fill="${WHITE}" stroke="${RED}" stroke-width="${LW}" stroke-linejoin="round"/>` +
    `<path d="M50,130 C44,100 66,86 78,100 C88,114 70,132 50,130 Z" fill="${WHITE}" stroke="${RED}" stroke-width="${LW}" stroke-linejoin="round"/>` +
    `<path d="M22,118 C28,124 36,126 42,126 M62,106 C64,114 64,120 60,124" fill="none" stroke="${RED}" stroke-width="3.5" stroke-linecap="round"/>` +
    `<circle cx="50" cy="130" r="8.5" fill="${RED}"/>`;

  // volto
  const eyes =
    expr === 'fierce'
      ? `<ellipse cx="92" cy="176" rx="15" ry="17" fill="${WHITE}" stroke="${RED}" stroke-width="${LW}"/>
         <ellipse cx="148" cy="176" rx="15" ry="17" fill="${WHITE}" stroke="${RED}" stroke-width="${LW}"/>
         <circle cx="96" cy="181" r="8.5" fill="${RED}"/><circle cx="144" cy="181" r="8.5" fill="${RED}"/>
         <circle cx="99" cy="177" r="2.8" fill="${WHITE}"/><circle cx="147" cy="177" r="2.8" fill="${WHITE}"/>
         <path d="M72,152 L112,166" stroke="${RED}" stroke-width="${LW + 1}" stroke-linecap="round"/>
         <path d="M168,152 L128,166" stroke="${RED}" stroke-width="${LW + 1}" stroke-linecap="round"/>`
      : `<path d="M78,180 Q92,164 106,180" fill="none" stroke="${RED}" stroke-width="${LW + 1}" stroke-linecap="round"/>
         <path d="M134,180 Q148,164 162,180" fill="none" stroke="${RED}" stroke-width="${LW + 1}" stroke-linecap="round"/>`;
  const mouth = `<path d="M104,203 Q120,230 136,203 Q120,209 104,203 Z" fill="${RED}" stroke="${RED}" stroke-width="3" stroke-linejoin="round"/><path d="M110,206 l4,6 l4,-5.5" fill="${WHITE}"/>`;

  return `<g class="seppia">
    ${fins}
    <path d="${tentL}" fill="none" stroke="${RED}" stroke-width="16" stroke-linecap="round"/><path d="${tentL}" fill="none" stroke="${WHITE}" stroke-width="6.4" stroke-linecap="round"/>
    ${pose === 'cook' ? '' : `<path d="${tentR}" fill="none" stroke="${RED}" stroke-width="16" stroke-linecap="round"/><path d="${tentR}" fill="none" stroke="${WHITE}" stroke-width="6.4" stroke-linecap="round"/>`}
    ${arms.join('')}
    <path d="${mantle}" fill="${WHITE}" stroke="${RED}" stroke-width="${LW}" stroke-linejoin="round"/>
    <clipPath id="cap-${pose}-${expr}"><path d="${mantle}"/></clipPath>
    <g clip-path="url(#cap-${pose}-${expr})">${dots.join('')}</g>
    <path d="${band}" fill="${WHITE}" stroke="${RED}" stroke-width="${LW}" stroke-linejoin="round"/>
    <path d="${stripes.join(' ')}" stroke="${RED}" stroke-width="4" stroke-linecap="round"/>
    ${bow}
    ${eyes}
    ${mouth}
    ${pose === 'cook' ? `<path d="${tentR}" fill="none" stroke="${RED}" stroke-width="16" stroke-linecap="round"/><path d="${tentR}" fill="none" stroke="${WHITE}" stroke-width="6.4" stroke-linecap="round"/>` : ''}
  </g>`;
}

/** Testa della seppia per header, favicon e icona: solo mantello, bandana, occhi. */
export function seppiaHead(): string {
  // riuso della seppia, inquadrata sulla parte alta
  return seppia('calm', 'fierce');
}

/* ---------- SCIMMIETTA ---------- */
/** Scimmietta rossa con maschera bianca, in un riquadro 240×300. `pose`: 'cook' con forchetta, 'calm', 'cheer'. */
export function scimmia(pose: 'cook' | 'calm' | 'cheer' = 'calm', expr: 'fierce' | 'happy' = 'fierce'): string {
  const outline = `stroke="${WHITE}" stroke-width="5" paint-order="stroke"`;
  const body = `<path d="M80,164 C52,196 50,262 74,294 Q120,308 166,294 C190,262 188,196 160,164 Z" fill="${RED}" ${outline}/>`;
  const belly = `<path d="M96,236 C96,214 144,214 144,236 C146,262 136,282 120,284 C104,282 94,262 96,236 Z" fill="none" stroke="${WHITE}" stroke-width="4" stroke-linecap="round"/>`;
  let arm: string;
  if (pose === 'cook') arm = `<path d="M86,204 C70,222 54,232 32,236" fill="none" stroke="${WHITE}" stroke-width="27" stroke-linecap="round"/><path d="M86,204 C70,222 54,232 32,236" fill="none" stroke="${RED}" stroke-width="19" stroke-linecap="round"/><circle cx="28" cy="236" r="14" fill="${RED}" ${outline}/>`;
  else if (pose === 'cheer') arm = `<path d="M74,196 C50,180 40,150 46,124" fill="none" stroke="${WHITE}" stroke-width="27" stroke-linecap="round"/><path d="M74,196 C50,180 40,150 46,124" fill="none" stroke="${RED}" stroke-width="19" stroke-linecap="round"/><path d="M180,196 C204,180 214,150 208,124" fill="none" stroke="${WHITE}" stroke-width="27" stroke-linecap="round"/><path d="M180,196 C204,180 214,150 208,124" fill="none" stroke="${RED}" stroke-width="19" stroke-linecap="round"/>`;
  else arm = `<path d="M84,200 C70,222 72,250 92,262" fill="none" stroke="${WHITE}" stroke-width="5" stroke-linecap="round"/><path d="M156,200 C170,222 168,250 148,262" fill="none" stroke="${WHITE}" stroke-width="5" stroke-linecap="round"/>`;
  const ears = [
    [50, 108],
    [190, 108],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="27" fill="${RED}" ${outline}/><circle cx="${x}" cy="${y}" r="15" fill="none" stroke="${WHITE}" stroke-width="4"/>`)
    .join('');
  const head = `<circle cx="120" cy="106" r="66" fill="${RED}" ${outline}/>`;
  const tuft = `<path d="M100,44 C104,26 122,20 134,30 C124,30 118,36 120,44 C128,36 142,38 146,48" fill="none" stroke="${RED}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`;
  const mask = `<g fill="${WHITE}"><circle cx="99" cy="102" r="27"/><circle cx="141" cy="102" r="27"/><ellipse cx="120" cy="138" rx="42" ry="28"/></g>`;
  const eyes =
    expr === 'fierce'
      ? `<ellipse cx="101" cy="106" rx="8" ry="10" fill="${RED}"/><ellipse cx="139" cy="106" rx="8" ry="10" fill="${RED}"/>
         <circle cx="103.5" cy="102" r="2.6" fill="${WHITE}"/><circle cx="141.5" cy="102" r="2.6" fill="${WHITE}"/>
         <path d="M82,86 L112,96" stroke="${RED}" stroke-width="7" stroke-linecap="round"/><path d="M158,86 L128,96" stroke="${RED}" stroke-width="7" stroke-linecap="round"/>`
      : `<path d="M90,108 Q101,94 112,108" fill="none" stroke="${RED}" stroke-width="6.5" stroke-linecap="round"/><path d="M128,108 Q139,94 150,108" fill="none" stroke="${RED}" stroke-width="6.5" stroke-linecap="round"/>`;
  const face = `<circle cx="114" cy="128" r="3.4" fill="${RED}"/><circle cx="126" cy="128" r="3.4" fill="${RED}"/>
    <path d="M98,142 Q120,164 142,142" fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round"/>`;
  return `<g class="scimmia">${body}${belly}${ears}${head}${tuft}${mask}${eyes}${face}${arm}</g>`;
}

/* ---------- oggetti ---------- */
function fork(x: number, y: number, angle: number, scale = 1): string {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">
    <rect x="-4" y="0" width="8" height="62" rx="4" fill="${INK}"/>
    <path d="M-13,-34 L-13,-6 C-13,6 13,6 13,-6 L13,-34" fill="none" stroke="${INK}" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M-4.3,-34 L-4.3,-2 M4.3,-34 L4.3,-2" stroke="${INK}" stroke-width="5.5" stroke-linecap="round"/>
  </g>`;
}

function pan(cx: number, cy: number, w: number): string {
  const h = w * 0.3;
  const rnd = mulberry(11);
  const strands: string[] = [];
  for (let i = 0; i < 16; i++) {
    const x0 = cx - w * 0.36 + rnd() * w * 0.2;
    const x3 = cx + w * 0.16 + rnd() * w * 0.2;
    const y0 = cy - h * 0.05 + rnd() * h * 0.3;
    const lift = h * (0.5 + rnd() * 0.7);
    const d = `M${f(x0)},${f(y0)} C${f(x0 + w * 0.12)},${f(y0 - lift)} ${f(x3 - w * 0.12)},${f(y0 - lift * 0.9)} ${f(x3)},${f(y0 + rnd() * 8)}`;
    strands.push(d);
  }
  const mound = `M${f(cx - w * 0.4)},${f(cy)} C${f(cx - w * 0.3)},${f(cy - h * 1.1)} ${f(cx + w * 0.3)},${f(cy - h * 1.1)} ${f(cx + w * 0.4)},${f(cy)} Z`;
  return `<g class="pan">
    <path d="M${f(cx + w * 0.47)},${f(cy + h * 0.05)} L${f(cx + w * 0.72)},${f(cy - h * 0.22)}" stroke="${INK}" stroke-width="${f(w * 0.06)}" stroke-linecap="round"/>
    <path d="${mound}" fill="${PASTA}" stroke="${PASTA_DARK}" stroke-width="3"/>
    <path d="${strands.join(' ')}" fill="none" stroke="${PASTA_DARK}" stroke-width="7" stroke-linecap="round"/>
    <path d="${strands.join(' ')}" fill="none" stroke="${PASTA}" stroke-width="4" stroke-linecap="round"/>
    <path d="M${f(cx - w / 2)},${f(cy)} C${f(cx - w * 0.46)},${f(cy + h * 1.25)} ${f(cx + w * 0.46)},${f(cy + h * 1.25)} ${f(cx + w / 2)},${f(cy)} Z" fill="${INK}"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${f(w / 2)}" ry="${f(h * 0.22)}" fill="none" stroke="${INK}" stroke-width="7"/>
    <path d="M${f(cx - w * 0.4)},${f(cy + h * 0.35)} C${f(cx - w * 0.2)},${f(cy + h * 0.6)} ${f(cx + w * 0.2)},${f(cy + h * 0.6)} ${f(cx + w * 0.4)},${f(cy + h * 0.35)}" fill="none" stroke="#3a3a3a" stroke-width="3" stroke-linecap="round"/>
  </g>`;
}

const steam = (x: number, y: number) =>
  `<g fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round">
    <path d="M${x},${y} c-18,-22 18,-36 0,-62 c-12,-18 10,-30 6,-46"/>
    <path d="M${x + 34},${y + 4} c-14,-18 16,-30 2,-52"/>
  </g>`;
const spark = (x: number, y: number) =>
  `<g stroke="${RED}" stroke-width="6" stroke-linecap="round"><path d="M${x},${y} l0,-26"/><path d="M${x - 26},${y + 6} l-12,-18"/><path d="M${x + 26},${y + 6} l12,-18"/></g>`;

/* ---------- composizioni ---------- */
const svg = (vb: string, body: string, title: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>\n`;

function mulberry(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const files: Record<string, string> = {
  'seppia.svg': svg('-24 0 288 330', seppia('calm'), 'La seppia'),
  'seppia-cheer.svg': svg('-24 0 288 330', seppia('cheer', 'happy'), 'La seppia che festeggia'),
  'scimmia.svg': svg('0 20 240 290', scimmia('calm'), 'La scimmietta'),
  'scimmia-cheer.svg': svg('0 20 240 290', scimmia('cheer', 'happy'), 'La scimmietta che festeggia'),
  // scena principale: seppia a sinistra, scimmietta a destra, padella al centro
  'cucinano.svg': svg(
    '0 0 640 470',
    `<g transform="translate(40 30)">${seppia('cook')}</g>
     <g transform="translate(390 60)">${scimmia('cook')}</g>
     ${steam(300, 236)}${spark(312, 84)}
     ${fork(320, 336, 135, 1)}${fork(374, 340, 225, 1)}
     ${pan(318, 362, 300)}
     <g transform="translate(390 60)"><circle cx="28" cy="236" r="14" fill="${RED}" stroke="${WHITE}" stroke-width="5" paint-order="stroke"/></g>`,
    'La seppia e la scimmietta cucinano insieme',
  ),
  'head.svg': svg('0 14 240 240', seppia('calm'), 'PASTATA?!'),
};

for (const [name, content] of Object.entries(files)) writeFileSync(join(OUT, name), content);
console.log('mascotte:', Object.keys(files).join(', '));
