/**
 * Generatori SVG puri (stringhe) per gli asset del brand: usati dagli script di build degli asset
 * (icone, favicon, materiali di stampa). I componenti React usano le stesse geometrie.
 */
import { layoutDots } from './dotfont';
import { mascotPixels, type MascotPose } from './mascot';

export interface Palette {
  ink: string;
  fin: string;
  eye: string;
  pupil: string;
  pasta: string;
  accent: string;
  off?: string;
}

export const INK_ON_LIGHT: Palette = {
  ink: '#111111',
  fin: '#6B6A66',
  eye: '#F4F2ED',
  pupil: '#111111',
  pasta: '#E5C36D',
  accent: '#D71920',
};

export const LIGHT_ON_INK: Palette = {
  ink: '#F4F2ED',
  fin: '#A3A3A3',
  eye: '#111111',
  pupil: '#F4F2ED',
  pasta: '#E5C36D',
  accent: '#FF4438',
};

export type DotShape = 'dot' | 'square';

function cellShape(x: number, y: number, fill: string, shape: DotShape, r = 0.42): string {
  if (shape === 'dot') return `<circle cx="${x + 0.5}" cy="${y + 0.5}" r="${r}" fill="${fill}"/>`;
  return `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${fill}"/>`;
}

/** Wordmark PASTATA?! — il "?!" è una legatura disegnata e prende il colore d'accento. */
export function wordmarkSvg(opts: { palette?: Palette; shape?: DotShape; accent?: boolean; title?: boolean } = {}) {
  const p = opts.palette ?? INK_ON_LIGHT;
  const shape = opts.shape ?? 'dot';
  const { cells, width, height } = layoutDots('PASTATA?!', { tracking: 1 });
  const ligStart = width - 7;
  const body = cells
    .map((c) => cellShape(c.x, c.y, opts.accent !== false && c.x >= ligStart ? p.accent : p.ink, shape))
    .join('');
  const t = opts.title === false ? '' : '<title>PASTATA?!</title>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="PASTATA?!">${t}${body}</svg>`;
}

export function dotTextSvg(text: string, fill: string, shape: DotShape = 'dot') {
  const { cells, width, height } = layoutDots(text, { tracking: 1 });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${cells
    .map((c) => cellShape(c.x, c.y, fill, shape))
    .join('')}</svg>`;
}

/** Restituisce solo i nodi (senza <svg>), traslati e scalati: per comporre asset più grandi. */
export function mascotNodes(pose: MascotPose, p: Palette, shape: DotShape, ox = 0, oy = 0, scale = 1) {
  const { pixels } = mascotPixels(pose);
  const color = { body: p.ink, fin: p.fin, eye: p.eye, pupil: p.pupil, pasta: p.pasta } as const;
  return pixels
    .map((px) => {
      // Il bianco dell'occhio coincide sempre con il fondo: è un foro, non si disegna.
      if (px.kind === 'eye') return '';
      const fill = color[px.kind];
      const x = ox + px.x * scale;
      const y = oy + px.y * scale;
      if (shape === 'dot') {
        return `<circle cx="${x + scale / 2}" cy="${y + scale / 2}" r="${scale * 0.46}" fill="${fill}"/>`;
      }
      return `<rect x="${x}" y="${y}" width="${scale * 1.02}" height="${scale * 1.02}" fill="${fill}"/>`;
    })
    .join('');
}

export function mascotSvg(pose: MascotPose, p: Palette = INK_ON_LIGHT, shape: DotShape = 'square') {
  const { w, h } = mascotPixels(pose);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Seppia, la mascotte di PASTATA?!">${mascotNodes(pose, p, shape)}</svg>`;
}

/** Icona dell'app: mascotte centrata su fondo Nero Seppia. `safe` = margine per icone maskable. */
export function appIconSvg(size: number, opts: { maskable?: boolean; rounded?: boolean } = {}) {
  const pose: MascotPose = 'idle';
  const { w, h } = mascotPixels(pose);
  // Mascotte larga: sagoma maskable dentro il cerchio sicuro (raggio 40%).
  const pad = opts.maskable ? 0.13 : 0.07;
  const inner = size * (1 - pad * 2);
  const scale = inner / Math.max(w, h);
  const ox = (size - w * scale) / 2;
  const oy = (size - h * scale) / 2;
  const r = opts.rounded ? size * 0.22 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" fill="#111111"/>${mascotNodes(pose, LIGHT_ON_INK, 'dot', ox, oy, scale)}</svg>`;
}

export function faviconSvg() {
  const { w, h } = mascotPixels('mark');
  const size = 32;
  const scale = (size - 4) / Math.max(w, h);
  const ox = (size - w * scale) / 2;
  const oy = (size - h * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="6" fill="#111111"/>${mascotNodes('mark', LIGHT_ON_INK, 'square', ox, oy, scale)}</svg>`;
}
