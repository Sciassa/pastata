/**
 * Asset del marchio come stringhe SVG, per gli script (icone, favicon, stampa).
 * Sorgenti: src/assets/brand/*.svg (wordmark e mascotte, generati da scripts/generate-wordmark.py e generate-mascots.mts).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'brand');
export const RED = '#E50914';
export const WARM = '#F9F6F1';
export const INK = '#161616';

export const brandFile = (name: string) => readFileSync(join(dir, name), 'utf8');

/** Parti di un SVG: viewBox e contenuto interno, per annidarlo in un altro SVG. */
export function parts(svg: string) {
  const viewBox = /viewBox="([^"]+)"/.exec(svg)![1]!;
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title>[\s\S]*?<\/title>/, '');
  const [x, y, w, h] = viewBox.split(/\s+/).map(Number) as [number, number, number, number];
  return { viewBox, inner, x, y, w, h };
}

/** Annida un SVG del marchio in un riquadro (x, y, larghezza) mantenendo le proporzioni. */
export function place(svg: string, x: number, y: number, width: number) {
  const p = parts(svg);
  const height = (width * p.h) / p.w;
  return { markup: `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="${p.viewBox}">${p.inner}</svg>`, height };
}

export function wordmarkSvg(opts: { color?: string; title?: boolean } = {}) {
  const p = parts(brandFile('wordmark.svg'));
  const inner = p.inner.replace('fill="currentColor"', `fill="${opts.color ?? RED}"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${p.viewBox}" width="${Math.round(p.w / 10)}" height="${Math.round(p.h / 10)}"${opts.title ? ' role="img" aria-label="PASTATA?!"' : ''}>${opts.title ? '<title>PASTATA?!</title>' : ''}${inner}</svg>`;
}

export const mascotSvg = (name: 'seppia' | 'seppia-cheer' | 'scimmia' | 'scimmia-cheer' | 'cucinano' | 'head') => brandFile(`${name}.svg`);

/** Icona dell'app: la testa della seppia su fondo bianco caldo, con il colpo rosso in basso. */
export function appIconSvg(size: number, opts: { maskable?: boolean; rounded?: boolean } = {}) {
  const S = 512;
  const scale = opts.maskable ? 0.64 : 0.82;
  const w = S * scale;
  const head = place(mascotSvg('head'), (S - w) / 2, (S - w) / 2 + (opts.maskable ? 6 : 14), w);
  const r = opts.rounded === false || opts.maskable ? 0 : 112;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${size}" height="${size}">` +
    `<rect width="${S}" height="${S}" rx="${r}" fill="${WARM}"/>` +
    `<path d="M0,420 C120,380 260,470 512,360 L512,${S} L0,${S}Z" fill="${RED}"/>` +
    `<path d="M0,440 C130,400 270,490 512,384" stroke="#fff" stroke-width="6" fill="none"/>` +
    head.markup +
    `</svg>`
  );
}

/** Favicon: la testa della seppia, tagliata stretta, su tondo bianco caldo (leggibile a 16 px). */
export function faviconSvg() {
  const head = place(mascotSvg('head'), 2, 3, 60);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="${WARM}"/>${head.markup}</svg>`;
}
