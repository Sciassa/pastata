/**
 * Libreria delle mascotte di PASTATA?!: la seppia (Seppia) e la scimmietta (Pietro).
 *
 * I personaggi NON sono ridisegnati qui: vengono dalle illustrazioni approvate da Pietro, ricostruite in vettoriale
 * (tracciamento a livelli di colore, script in scripts/trace/) e salvate come parti in brand/parts/:
 *   - seppia.svg          la seppia singola (posa iconica)
 *   - cucinano.svg        la coppia che cucina (composizione completa)
 *   - scimmia*.svg        la scimmietta presa dalla coppia, con e senza forchetta, tagliata all'altezza della padella
 *   - seppia-duo*.svg     la seppia presa dalla coppia (stesso tratto della scimmietta), per le scene a due
 * Qui le pose si compongono: stesse parti, più pochi oggetti (piatto, dado, lista, macchina fotografica...) disegnati
 * con lo stesso spessore di linea e la stessa palette. Così i due personaggi restano identici in ogni posa.
 *
 *   npm run brand:mascots   → src/assets/mascots/*.svg
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '../..');
const PARTS = join(ROOT, 'brand/parts');
const OUT = join(ROOT, 'src/assets/mascots');
mkdirSync(OUT, { recursive: true });

export const RED = '#E50914';
export const INK = '#272625';
export const WHITE = '#FFFFFF';
const P1 = '#FFF0BD'; // pasta, chiaro
const P2 = '#F8C870'; // pasta, medio
const P3 = '#F09820'; // pasta, ombra / crema di peperoni

type Part = { w: number; h: number; inner: string };
function part(name: string): Part {
  const svg = readFileSync(join(PARTS, `${name}.svg`), 'utf8');
  const [, , w, h] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(/\s+/).map(Number) as number[];
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return { w: w!, h: h!, inner };
}
const SEPPIA = part('seppia');
const SCIMMIA = part('scimmia');
const SCIMMIA_MANO = part('scimmia-mano');
const SEPPIA_DUO = part('seppia-duo');
const SEPPIA_DUO_MANO = part('seppia-duo-mano');
const DUO = part('cucinano');
const DUO_HERO = part('cucinano-esteso'); // stessa scena, con le fasce rosse prolungate a sinistra (1000, finché escono dal fondo), destra (600) e sopra (120)

const n = (v: number) => String(Math.round(v * 10) / 10);
/** Una parte posizionata: x, y dell'angolo in alto a sinistra, scala, specchio orizzontale opzionale. */
function put(p: Part, x: number, y: number, s: number, flip = false) {
  const t = flip ? `translate(${n(x + p.w * s)} ${n(y)}) scale(${-s} ${s})` : `translate(${n(x)} ${n(y)}) scale(${s})`;
  return `<g transform="${t}">${p.inner}</g>`;
}

/* ---------- oggetti, con lo stesso tratto dei personaggi ---------- */
// lw = spessore della linea rossa nella scala della scena (seppia singola ≈ 3.8, parti della coppia ≈ 4.6)
const line = (lw: number, color = RED) => `stroke="${color}" stroke-width="${n(lw)}" stroke-linecap="round" stroke-linejoin="round"`;
/** Tre tratti di "sorpresa" a raggiera, come sopra la coppia nell'illustrazione approvata. */
function burst(cx: number, cy: number, r: number, lw: number, rot = 0) {
  return [-38, 0, 38]
    .map((a) => {
      const t = ((a + rot - 90) * Math.PI) / 180;
      const r0 = r * 0.55;
      return `<path d="M${n(cx + Math.cos(t) * r0)} ${n(cy + Math.sin(t) * r0)}L${n(cx + Math.cos(t) * r)} ${n(cy + Math.sin(t) * r)}" ${line(lw * 1.15)} fill="none"/>`;
    })
    .join('');
}

/** Piatto visto di tre quarti, con contenuto. */
function plate(cx: number, cy: number, rx: number, lw: number, content: string) {
  const ry = rx * 0.36;
  return (
    `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx + lw * 2)}" ry="${n(ry + lw * 2)}" fill="${WHITE}"/>` +
    `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${WHITE}" ${line(lw)}/>` +
    `<ellipse cx="${n(cx)}" cy="${n(cy - ry * 0.08)}" rx="${n(rx * 0.68)}" ry="${n(ry * 0.6)}" fill="none" ${line(lw * 0.55)}/>` +
    content
  );
}
/** Nido di spaghetti nello stile della padella approvata: base chiara, fasce medie, contorni arancio. */
let clipSeq = 0;
function spaghetti(cx: number, cy: number, w: number, lw: number) {
  const h = w * 0.34;
  const id = `n${++clipSeq}`;
  // sagoma: base appena curva, sopra cinque gobbe di spaghetti arrotolati
  const bumps = [-0.5, -0.3, -0.1, 0.12, 0.32, 0.5];
  const heights = [0.35, 0.8, 1, 0.9, 0.62, 0.3];
  let top = `M${n(cx + bumps[0]! * w)} ${n(cy - heights[0]! * h)}`;
  for (let i = 1; i < bumps.length; i++) {
    const xa = cx + bumps[i - 1]! * w, xb = cx + bumps[i]! * w;
    const ya = cy - heights[i - 1]! * h, yb = cy - heights[i]! * h;
    top += `Q${n((xa + xb) / 2)} ${n(Math.min(ya, yb) - h * 0.28)} ${n(xb)} ${n(yb)}`;
  }
  const mound = `${top}Q${n(cx + w * 0.52)} ${n(cy)} ${n(cx + w * 0.4)} ${n(cy + h * 0.1)}Q${n(cx)} ${n(cy + h * 0.22)} ${n(cx - w * 0.4)} ${n(cy + h * 0.1)}Q${n(cx - w * 0.52)} ${n(cy)} ${n(cx - w / 2)} ${n(cy - heights[0]! * h)}Z`;
  let swirls = '';
  const arcs: Array<[number, number, number, number, number]> = [
    // dx, dy (frazioni), rx, ry (frazioni di w), rotazione
    [-0.18, -0.45, 0.2, 0.08, -12], [0.12, -0.6, 0.22, 0.09, 8], [0.02, -0.25, 0.3, 0.1, -4], [-0.28, -0.15, 0.16, 0.06, 15], [0.3, -0.22, 0.15, 0.07, -18],
  ];
  for (const [dx, dy, rx, ry, a] of arcs) {
    const x = cx + dx * w, y = cy + dy * h * 1.6;
    swirls += `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx * w)}" ry="${n(ry * w)}" transform="rotate(${a} ${n(x)} ${n(y)})" fill="none" stroke="${P2}" stroke-width="${n(lw * 1.5)}"/>`;
    swirls += `<path d="M${n(x - rx * w * 0.9)} ${n(y + ry * w * 0.3)}A${n(rx * w)} ${n(ry * w)} ${a} 0 0 ${n(x + rx * w * 0.7)} ${n(y + ry * w * 0.6)}" transform="rotate(${a} ${n(x)} ${n(y)})" fill="none" stroke="${P3}" stroke-width="${n(lw * 0.55)}" stroke-linecap="round"/>`;
  }
  // fili lunghi: archi sottili che attraversano il nido
  for (let i = 0; i < 6; i++) {
    const y = cy - h * (0.1 + i * 0.17);
    const k = 0.5 - i * 0.05;
    const dir = i % 2 ? 1 : -1;
    swirls += `<path d="M${n(cx - w * k)} ${n(y + h * 0.1)}Q${n(cx + dir * w * 0.1)} ${n(y - h * 0.32)} ${n(cx + w * k)} ${n(y + h * 0.04)}" fill="none" stroke="${P3}" stroke-width="${n(lw * 0.5)}" stroke-linecap="round"/>`;
  }
  return (
    `<clipPath id="${id}"><path d="${mound}"/></clipPath>` +
    `<path d="${mound}" fill="${P1}"/>` +
    `<g clip-path="url(#${id})">${swirls}</g>` +
    `<path d="${mound}" fill="none" stroke="${P3}" stroke-width="${n(lw * 0.75)}" stroke-linejoin="round"/>`
  );
}
/** La prima pastata: pasta corta nella crema di peperoni, speck croccante, cucchiaiate di robiola. */
function primaPastata(cx: number, cy: number, w: number, lw: number) {
  const h = w * 0.34;
  let out = `<path d="M${n(cx - w / 2)} ${n(cy)}C${n(cx - w * 0.44)} ${n(cy - h)} ${n(cx + w * 0.44)} ${n(cy - h)} ${n(cx + w / 2)} ${n(cy)}Z" fill="${P3}" stroke="#D9731A" stroke-width="${n(lw * 0.5)}"/>`;
  // mezze maniche: tubetti corti
  const tubes: Array<[number, number, number]> = [
    [-0.3, -0.25, -20], [-0.12, -0.45, 15], [0.1, -0.3, -10], [0.28, -0.22, 25], [-0.22, -0.6, 40], [0.18, -0.62, -35], [0, -0.12, 5],
  ];
  for (const [dx, dy, a] of tubes) {
    const x = cx + dx * w, y = cy + dy * h * 1.2;
    out += `<g transform="translate(${n(x)} ${n(y)}) rotate(${a})"><rect x="${n(-w * 0.07)}" y="${n(-w * 0.03)}" width="${n(w * 0.14)}" height="${n(w * 0.06)}" rx="${n(w * 0.02)}" fill="${P2}" stroke="#D9731A" stroke-width="${n(lw * 0.4)}"/><ellipse cx="${n(w * 0.07)}" cy="0" rx="${n(w * 0.012)}" ry="${n(w * 0.026)}" fill="#D9731A"/></g>`;
  }
  // speck croccante: schegge rosse
  const shards: Array<[number, number, number]> = [[-0.36, -0.38, 10], [0.33, -0.42, -25], [-0.05, -0.78, 30], [0.2, -0.12, 60], [-0.2, -0.05, -40]];
  for (const [dx, dy, a] of shards) {
    const x = cx + dx * w, y = cy + dy * h;
    const s = w * 0.05;
    out += `<path transform="translate(${n(x)} ${n(y)}) rotate(${a})" d="M${n(-s)} 0L${n(-s * 0.2)} ${n(-s * 0.7)}L${n(s)} ${n(-s * 0.2)}L${n(s * 0.3)} ${n(s * 0.6)}Z" fill="${RED}" stroke="${RED}" stroke-width="${n(lw * 0.3)}" stroke-linejoin="round"/>`;
  }
  // robiola: tre cucchiaiate bianche e morbide, con il ricciolo lasciato dal cucchiaio
  const dollops: Array<[number, number, number]> = [[-0.02, -0.72, 1], [-0.24, -0.4, 0.72], [0.22, -0.48, 0.78]];
  for (const [dx, dy, k] of dollops) {
    const x = cx + dx * w, y = cy + dy * h, r = w * 0.085 * k;
    out += `<path d="M${n(x - r * 1.25)} ${n(y + r * 0.45)}c${n(-r * 0.2)} ${n(-r * 0.9)} ${n(r * 0.5)} ${n(-r * 1.5)} ${n(r * 1.15)} ${n(-r * 1.45)}c${n(r * 0.75)} ${n(-r * 0.05)} ${n(r * 1.5)} ${n(r * 0.55)} ${n(r * 1.35)} ${n(r * 1.45)}c${n(-r * 0.6)} ${n(r * 0.4)} ${n(-r * 1.9)} ${n(r * 0.4)} ${n(-r * 2.5)} 0z" fill="${WHITE}" ${line(lw * 0.7)}/>`;
    out += `<path d="M${n(x - r * 0.45)} ${n(y - r * 0.35)}q${n(r * 0.45)} ${n(-r * 0.5)} ${n(r * 0.9)} ${n(-r * 0.1)}" fill="none" ${line(lw * 0.45)}/>`;
  }
  return out;
}
/** Vapore: tre onde rosse. */
function steam(cx: number, cy: number, h: number, lw: number) {
  return [-1, 0, 1]
    .map((i) => {
      const x = cx + i * h * 0.32;
      const y = cy - (i === 0 ? h * 0.12 : 0);
      return `<path d="M${n(x)} ${n(y)}c${n(-h * 0.14)} ${n(-h * 0.18)} ${n(h * 0.14)} ${n(-h * 0.3)} 0 ${n(-h * 0.5)}s${n(h * 0.14)} ${n(-h * 0.3)} 0 ${n(-h * 0.5)}" fill="none" ${line(lw * 0.8)}/>`;
    })
    .join('');
}
/** Padella nera vista di tre quarti, come nella composizione approvata. */
function pan(cx: number, cy: number, w: number, lw: number, handle: 1 | -1 = 1, inside = '') {
  const ry = w * 0.12;
  const body = `M${n(cx - w / 2)} ${n(cy)}C${n(cx - w * 0.47)} ${n(cy + w * 0.32)} ${n(cx + w * 0.47)} ${n(cy + w * 0.32)} ${n(cx + w / 2)} ${n(cy)}Z`;
  const hx = cx + handle * w * 0.48;
  return (
    `<path d="M${n(hx)} ${n(cy + ry * 0.2)}L${n(hx + handle * w * 0.34)} ${n(cy - ry * 0.9)}" stroke="${WHITE}" stroke-width="${n(w * 0.1)}" stroke-linecap="round"/>` +
    `<path d="M${n(hx)} ${n(cy + ry * 0.2)}L${n(hx + handle * w * 0.34)} ${n(cy - ry * 0.9)}" stroke="${INK}" stroke-width="${n(w * 0.055)}" stroke-linecap="round"/>` +
    `<path d="${body}" fill="${WHITE}" stroke="${WHITE}" stroke-width="${n(lw * 3)}" stroke-linejoin="round"/>` +
    `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(w / 2 + lw * 1.4)}" ry="${n(ry + lw * 1.4)}" fill="${WHITE}"/>` +
    `<path d="${body}" fill="${INK}"/>` +
    `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(w / 2)}" ry="${n(ry)}" fill="${INK}"/>` +
    `<ellipse cx="${n(cx)}" cy="${n(cy + ry * 0.1)}" rx="${n(w / 2 - lw * 1.6)}" ry="${n(ry - lw * 1.1)}" fill="#3a3836"/>` +
    inside +
    `<path d="M${n(cx - w * 0.36)} ${n(cy + w * 0.17)}C${n(cx - w * 0.15)} ${n(cy + w * 0.23)} ${n(cx + w * 0.15)} ${n(cy + w * 0.23)} ${n(cx + w * 0.36)} ${n(cy + w * 0.17)}" fill="none" stroke="#4a4744" stroke-width="${n(lw * 0.6)}" stroke-linecap="round"/>`
  );
}
/** Dado bianco a spigoli morbidi, ruotato, con i punti rossi. */
function die(cx: number, cy: number, s: number, rot: number, lw: number, face: 3 | 5 | 2 | 4 = 3) {
  const h = s / 2;
  const pips: Record<number, Array<[number, number]>> = {
    2: [[-0.5, -0.5], [0.5, 0.5]],
    3: [[-0.5, -0.5], [0, 0], [0.5, 0.5]],
    4: [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]],
    5: [[-0.5, -0.5], [0.5, -0.5], [0, 0], [-0.5, 0.5], [0.5, 0.5]],
  };
  const dots = pips[face]!.map(([x, y]) => `<circle cx="${n(x * h * 0.95)}" cy="${n(y * h * 0.95)}" r="${n(s * 0.09)}" fill="${RED}"/>`).join('');
  return (
    `<g transform="translate(${n(cx)} ${n(cy)}) rotate(${rot})">` +
    `<rect x="${n(-h - lw * 2)}" y="${n(-h - lw * 2)}" width="${n(s + lw * 4)}" height="${n(s + lw * 4)}" rx="${n(s * 0.26)}" fill="${WHITE}"/>` +
    `<rect x="${n(-h)}" y="${n(-h)}" width="${n(s)}" height="${n(s)}" rx="${n(s * 0.2)}" fill="${WHITE}" ${line(lw)}/>` +
    dots +
    `</g>`
  );
}
/** Cuore rosso pieno con alone bianco. */
function heart(cx: number, cy: number, s: number, lw: number, rot = 0) {
  const d = `M0 ${n(s * 0.35)}C${n(-s * 0.9)} ${n(-s * 0.2)} ${n(-s * 0.45)} ${n(-s * 0.85)} 0 ${n(-s * 0.4)}C${n(s * 0.45)} ${n(-s * 0.85)} ${n(s * 0.9)} ${n(-s * 0.2)} 0 ${n(s * 0.35)}Z`;
  return (
    `<g transform="translate(${n(cx)} ${n(cy)}) rotate(${rot})">` +
    `<path d="${d}" fill="${WHITE}" stroke="${WHITE}" stroke-width="${n(lw * 3.4)}" stroke-linejoin="round"/>` +
    `<path d="${d}" fill="${RED}" stroke="${RED}" stroke-width="${n(lw)}" stroke-linejoin="round"/>` +
    `<path d="M${n(-s * 0.36)} ${n(-s * 0.36)}q${n(s * 0.08)} ${n(-s * 0.14)} ${n(s * 0.2)} ${n(-s * 0.1)}" fill="none" stroke="${WHITE}" stroke-width="${n(lw * 0.7)}" stroke-linecap="round"/>` +
    `</g>`
  );
}
/** Macchina fotografica compatta, nera, con l'obiettivo bianco e rosso. */
function camera(cx: number, cy: number, w: number, lw: number, rot = 0) {
  const h = w * 0.66;
  return (
    `<g transform="translate(${n(cx)} ${n(cy)}) rotate(${rot})">` +
    `<rect x="${n(-w / 2 - lw * 2)}" y="${n(-h / 2 - lw * 2 - h * 0.18)}" width="${n(w + lw * 4)}" height="${n(h + lw * 4 + h * 0.18)}" rx="${n(w * 0.2)}" fill="${WHITE}"/>` +
    `<rect x="${n(-w * 0.2)}" y="${n(-h / 2 - h * 0.18)}" width="${n(w * 0.34)}" height="${n(h * 0.3)}" rx="${n(w * 0.05)}" fill="${INK}"/>` +
    `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(w * 0.14)}" fill="${INK}"/>` +
    `<circle cx="0" cy="${n(h * 0.04)}" r="${n(h * 0.36)}" fill="${WHITE}"/>` +
    `<circle cx="0" cy="${n(h * 0.04)}" r="${n(h * 0.26)}" fill="${WHITE}" ${line(lw)}/>` +
    `<circle cx="0" cy="${n(h * 0.04)}" r="${n(h * 0.1)}" fill="${RED}"/>` +
    `<circle cx="${n(w * 0.33)}" cy="${n(-h * 0.26)}" r="${n(w * 0.05)}" fill="${RED}"/>` +
    `</g>`
  );
}
/** Lista della spesa: foglio bianco con righe e spunte rosse. */
function list(cx: number, cy: number, w: number, lw: number, rot = 0) {
  const h = w * 1.3;
  let rows = '';
  for (let i = 0; i < 4; i++) {
    const y = -h / 2 + h * 0.2 + i * h * 0.2;
    const done = i < 2;
    rows += done
      ? `<path d="M${n(-w * 0.32)} ${n(y)}l${n(w * 0.07)} ${n(w * 0.07)} ${n(w * 0.12)} ${n(-w * 0.14)}" fill="none" ${line(lw * 0.7)}/>`
      : `<rect x="${n(-w * 0.33)}" y="${n(y - w * 0.06)}" width="${n(w * 0.12)}" height="${n(w * 0.12)}" rx="${n(w * 0.02)}" fill="none" ${line(lw * 0.55)}/>`;
    rows += `<path d="M${n(-w * 0.1)} ${n(y)}H${n(w * (0.3 - (i % 2) * 0.08))}" fill="none" ${line(lw * 0.6)}/>`;
  }
  return (
    `<g transform="translate(${n(cx)} ${n(cy)}) rotate(${rot})">` +
    `<rect x="${n(-w / 2 - lw * 2)}" y="${n(-h / 2 - lw * 2)}" width="${n(w + lw * 4)}" height="${n(h + lw * 4)}" rx="${n(w * 0.1)}" fill="${WHITE}"/>` +
    `<path d="M${n(-w / 2)} ${n(-h / 2)}H${n(w / 2)}V${n(h / 2 - w * 0.08)}l${n(-w * 0.12)} ${n(w * 0.08)} ${n(-w * 0.12)} ${n(-w * 0.08)} ${n(-w * 0.13)} ${n(w * 0.08)} ${n(-w * 0.13)} ${n(-w * 0.08)} ${n(-w * 0.12)} ${n(w * 0.08)} ${n(-w * 0.13)} ${n(-w * 0.08)}Z" fill="${WHITE}" ${line(lw)}/>` +
    rows +
    `</g>`
  );
}
/** Punto interrogativo disegnato con lo stesso tratto. */
function question(cx: number, cy: number, s: number, lw: number, rot = 0) {
  return (
    `<g transform="translate(${n(cx)} ${n(cy)}) rotate(${rot})">` +
    `<path d="M${n(-s * 0.3)} ${n(-s * 0.3)}c0 ${n(-s * 0.4)} ${n(s * 0.62)} ${n(-s * 0.44)} ${n(s * 0.62)} ${n(-s * 0.02)}c0 ${n(s * 0.26)} ${n(-s * 0.3)} ${n(s * 0.26)} ${n(-s * 0.3)} ${n(s * 0.5)}" fill="none" stroke="${WHITE}" stroke-width="${n(lw * 3.2)}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M${n(-s * 0.3)} ${n(-s * 0.3)}c0 ${n(-s * 0.4)} ${n(s * 0.62)} ${n(-s * 0.44)} ${n(s * 0.62)} ${n(-s * 0.02)}c0 ${n(s * 0.26)} ${n(-s * 0.3)} ${n(s * 0.26)} ${n(-s * 0.3)} ${n(s * 0.5)}" fill="none" ${line(lw * 1.3)}/>` +
    `<circle cx="${n(s * 0.01)}" cy="${n(s * 0.48)}" r="${n(lw * 1.25)}" fill="${RED}" stroke="${WHITE}" stroke-width="${n(lw)}"/>` +
    `</g>`
  );
}
/** Coriandoli: trattini rossi e gialli. */
function confetti(seed: number, x0: number, y0: number, w: number, h: number, lw: number, count = 14) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = x0 + rnd() * w, y = y0 + rnd() * h, a = rnd() * 180, len = lw * (2 + rnd() * 2);
    const c = i % 3 === 0 ? P2 : RED;
    out += `<path transform="translate(${n(x)} ${n(y)}) rotate(${n(a)})" d="M${n(-len / 2)} 0H${n(len / 2)}" stroke="${c}" stroke-width="${n(lw)}" stroke-linecap="round"/>`;
  }
  return out;
}
/** Il tavolo: una fascia rossa come il colpo del marchio, con il filo bianco; copre la parte bassa dei personaggi. */
function table(x: number, y: number, w: number, h: number, lw: number, roundRight = false) {
  // roundRight: il bordo destro finisce con un angolo morbido invece che con un taglio (pagina storia su desktop)
  const r = roundRight ? Math.min(h * 0.6, 22) : 0;
  const edge = (top: number) =>
    roundRight ? `H${n(x + w - r)}Q${n(x + w)} ${n(top)} ${n(x + w)} ${n(top + r)}V${n(y + h)}` : `H${n(x + w)}V${n(y + h)}`;
  return (
    `<path d="M${n(x)} ${n(y - lw * 1.6)}${edge(y - lw * 1.6)}H${n(x)}Z" fill="${WHITE}"/>` +
    `<path d="M${n(x)} ${n(y)}${edge(y)}H${n(x)}Z" fill="${RED}"/>` +
    `<path d="M${n(x)} ${n(y + lw * 2.2)}H${n(x + w - r * 1.2)}" stroke="${WHITE}" stroke-width="${n(lw * 0.6)}"/>`
  );
}

/* ---------- pose ---------- */
type Pose = { file: string; w: number; h: number; body: string; label: string };
const svg = (p: Pose) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(p.w)} ${n(p.h)}">${p.body}</svg>\n`;

// Scale di lavoro: la seppia singola è alta 157.5 e ha il tratto di ~3.8; le parti della coppia hanno il tratto di ~4.6.
const LWS = 3.8;
const LWD = 4.6;

const poses: Pose[] = [];

// 01 — La coppia principale (home). Composizione approvata, invariata.
poses.push({ file: '01-cucinano', w: DUO.w, h: DUO.h, body: DUO.inner, label: 'La seppia e la scimmietta cucinano insieme una padella di spaghetti' });

// 01b — La stessa scena per la home, con le fasce rosse che escono dai bordi (niente tagli netti sullo schermo).
poses.push({ file: '01-cucinano-hero', w: DUO_HERO.w, h: DUO_HERO.h, body: DUO_HERO.inner, label: 'La seppia e la scimmietta cucinano insieme una padella di spaghetti' });

// 02 — Seppia, posa iconica (logo, profilo, favicon, icona).
poses.push({ file: '02-seppia', w: SEPPIA.w, h: SEPPIA.h, body: SEPPIA.inner, label: 'La seppia con la bandana' });

// 03 — Scimmietta, con la sua forchetta.
poses.push({ file: '03-scimmia', w: SCIMMIA.w, h: SCIMMIA.h, body: SCIMMIA.inner, label: 'La scimmietta con la forchetta' });

// 04 — Estrazione: la scimmietta lancia il dado.
{
  const w = 360, h = 300;
  const s = 0.95, x = 40, y = h - SCIMMIA_MANO.h * s;
  const body =
    put(SCIMMIA_MANO, x, y, s) +
    die(68, 66, 54, -18, LWD, 5) +
    burst(68, 66, 66, LWD * 0.9, -30) +
    `<path d="M58 140c-6-18 0-36 10-44" fill="none" ${line(LWD * 0.7)} stroke-dasharray="2 9"/>`;
  poses.push({ file: '04-estrai', w, h, body, label: 'La scimmietta lancia un dado' });
}

// 05 — Seppia chef: presenta un piatto di spaghetti appena fatto.
{
  const w = 262, h = 196;
  const body =
    put(SEPPIA, 0, h - SEPPIA.h - 4, 1) +
    plate(190, 166, 60, LWS, spaghetti(190, 166, 92, LWS)) +
    steam(214, 112, 44, LWS);
  poses.push({ file: '05-chef', w, h, body, label: 'La seppia presenta un piatto di spaghetti' });
}

// 06 — Scimmietta affamata: forchetta in mano, aspetta il piatto.
{
  const w = 330, h = 300;
  const s = 0.95;
  const body =
    put(SCIMMIA, 20, 8, s) +
    plate(186, 268, 118, LWD, spaghetti(186, 272, 180, LWD)) +
    burst(262, 52, 44, LWD * 0.9, 20);
  poses.push({ file: '06-affamata', w, h, body, label: 'La scimmietta aspetta il piatto con la forchetta in mano' });
}

// 07 — Il ricordo della prima pastata: a tavola, un piatto in due.
{
  const sS = 0.78, sM = 0.78;
  const w = 600, h = 300;
  const sx = 0, sy = 28;
  const mx = 340, my = 40;
  const ty = 248;
  const body =
    put(SEPPIA_DUO_MANO, sx, sy, sS) +
    put(SCIMMIA_MANO, mx, my, sM) +
    table(0, ty, w, h - ty, LWD, true) +
    plate(300, ty + 6, 104, LWD, primaPastata(300, ty + 8, 160, LWD)) +
    steam(300, ty - 52, 40, LWD);
  poses.push({ file: '07-ricordo', w, h, body, label: 'La seppia e la scimmietta a tavola con la prima pastata' });
}

// 08 — Diario: la seppia scatta una foto.
{
  const w = 220, h = 190;
  const body = put(SEPPIA, 4, h - SEPPIA.h - 2, 1) + camera(150, 140, 72, LWS, -8) + burst(196, 104, 30, LWS * 0.9, 35);
  poses.push({ file: '08-diario', w, h, body, label: 'La seppia scatta una foto per il diario' });
}

// 09 — Lista della spesa: la scimmietta controlla la lista.
{
  const w = 320, h = 300;
  const s = 0.95;
  const body = put(SCIMMIA_MANO, 36, h - SCIMMIA_MANO.h * s, s) + list(76, 214, 78, LWD, -12);
  poses.push({ file: '09-spesa', w, h, body, label: 'La scimmietta con la lista della spesa' });
}

// 10 — Pastata riuscita: tutti e due, coriandoli e piatto finito.
{
  const w = 600, h = 300;
  const body =
    confetti(11, 30, 4, 540, 110, LWD * 1.1, 24) +
    put(SEPPIA_DUO, 0, 30, 0.78) +
    put(SCIMMIA, 350, 42, 0.78) +
    plate(300, 262, 118, LWD, spaghetti(300, 266, 180, LWD)) +
    burst(300, 150, 60, LWD);
  poses.push({ file: '10-riuscita', w, h, body, label: 'La seppia e la scimmietta festeggiano una pastata riuscita' });
}

// 11 — Preferiti: la seppia stringe un cuore.
{
  const w = 210, h = 180;
  const body = put(SEPPIA, 4, h - SEPPIA.h - 2, 1) + heart(150, 128, 52, LWS, 12);
  poses.push({ file: '11-preferiti', w, h, body, label: 'La seppia con un cuore' });
}

// 12 — Vuoto / errore: la scimmietta davanti a una padella vuota.
{
  const w = 340, h = 300;
  const s = 0.95;
  const body =
    put(SCIMMIA_MANO, 16, 6, s) +
    pan(210, 252, 190, LWD, 1) +
    question(268, 70, 54, LWD, 12) +
    question(306, 118, 34, LWD, -10);
  poses.push({ file: '12-vuoto', w, h, body, label: 'La scimmietta guarda una padella vuota' });
}

// Testa della seppia, ritagliata stretta: favicon e icone molto piccole.
{
  const cut = { x: 8, y: 6, w: 150, h: 112 };
  poses.push({
    file: 'seppia-testa',
    w: cut.w,
    h: cut.h,
    body: `<g transform="translate(${-cut.x} ${-cut.y})">${SEPPIA.inner}</g>`,
    label: 'La testa della seppia',
  });
}

/* ---------- la prima pastata e i suoi ingredienti (illustrazioni, non foto) ---------- */
{
  const w = 320, h = 200;
  poses.push({
    file: 'prima-pastata',
    w,
    h,
    body: plate(160, 136, 138, 4.4, primaPastata(160, 140, 214, 4.4)) + steam(160, 66, 50, 4.4),
    label: 'Illustrazione della prima pastata: crema di peperoni, speck croccante e robiola',
  });
}
{
  const lw = 3.6;
  // peperone: corpo rosso a tre lobi, picciolo nero, riflesso bianco
  const pep =
    `<path d="M22 26c-8 4-10 16-8 28 2 9 6 16 12 16 4 0 6-3 8-4 2 2 4 4 8 4s6-2 8-4c2 1 4 4 8 4 6 0 10-7 12-16 2-12 0-24-8-28-6-3-12 0-16 2-4-2-10-5-16-2z" fill="${WHITE}" stroke="${WHITE}" stroke-width="${lw * 3}" stroke-linejoin="round"/>` +
    `<path d="M22 26c-8 4-10 16-8 28 2 9 6 16 12 16 4 0 6-3 8-4 2 2 4 4 8 4s6-2 8-4c2 1 4 4 8 4 6 0 10-7 12-16 2-12 0-24-8-28-6-3-12 0-16 2-4-2-10-5-16-2z" fill="${RED}" stroke="${RED}" stroke-width="${lw}" stroke-linejoin="round"/>` +
    `<path d="M31 27c3-4 15-4 18 0" fill="none" stroke="${INK}" stroke-width="${lw * 1.3}" stroke-linecap="round"/>` +
    `<path d="M40 25c0-7 2-11 7-13" fill="none" stroke="${INK}" stroke-width="${lw * 1.4}" stroke-linecap="round"/>` +
    `<path d="M21 36c-2 6-2 13 1 19" fill="none" stroke="${WHITE}" stroke-width="${lw * 0.9}" stroke-linecap="round"/>`;
  poses.push({ file: 'ingrediente-peperone', w: 80, h: 80, body: pep, label: 'Peperone' });
  // speck: fetta ondulata rossa con le venature bianche
  const speckD = 'M12 30c10-8 18 4 28-4s18 2 28-4l2 26c-10 6-18-4-28 4s-18-4-28 4z';
  const speck =
    `<path d="${speckD}" fill="${WHITE}" stroke="${WHITE}" stroke-width="${lw * 3}" stroke-linejoin="round"/>` +
    `<path d="${speckD}" fill="${RED}" stroke="${RED}" stroke-width="${lw}" stroke-linejoin="round"/>` +
    `<path d="M16 40c9-6 16 3 25-3s16 1 25-4" fill="none" stroke="${WHITE}" stroke-width="${lw * 0.8}" stroke-linecap="round"/>` +
    `<path d="M18 50c8-5 14 2 22-2" fill="none" stroke="${WHITE}" stroke-width="${lw * 0.6}" stroke-linecap="round"/>`;
  poses.push({ file: 'ingrediente-speck', w: 80, h: 80, body: speck, label: 'Speck croccante' });
  // robiola: panetto morbido visto di tre quarti, con una cucchiaiata già presa
  const rob =
    // panetto basso e morbido: facce un po' bombate, spigoli arrotondati
    `<path d="M13 41c0-2 1-3 3-4l22-9c1.5-.6 2.5-.6 4 0l22 9c2 1 3 2 3 4v12c0 2-1 3-3 4l-22 9c-1.5.6-2.5.6-4 0l-22-9c-2-1-3-2-3-4z" fill="${WHITE}" ${line(lw)}/>` +
    `<path d="M15 39.5l23 9.5c1.3.5 2.7.5 4 0l23-9.5M40 49.5v16" fill="none" ${line(lw * 0.9)}/>` +
    // la cucchiaiata presa al centro: un incavo cremoso con il ricciolo del cucchiaio
    `<path d="M31 37.5c2-3.5 16-3.5 18 0-2 3.5-16 3.5-18 0z" fill="${WHITE}" ${line(lw * 0.8)}/>` +
    `<path d="M35 38.5q5 2.5 10 0" fill="none" ${line(lw * 0.55)}/>`;
  poses.push({ file: 'ingrediente-robiola', w: 80, h: 80, body: rob, label: 'Robiola' });
}

for (const p of poses) writeFileSync(join(OUT, `${p.file}.svg`), svg(p));
writeFileSync(
  join(OUT, 'index.json'),
  JSON.stringify(
    poses.map((p) => ({ file: `${p.file}.svg`, width: Math.round(p.w * 10) / 10, height: Math.round(p.h * 10) / 10, label: p.label })),
    null,
    2,
  ) + '\n',
);
console.log(`${poses.length} pose in src/assets/mascots/`);
