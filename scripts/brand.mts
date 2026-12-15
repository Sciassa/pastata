/**
 * Asset del marchio come stringhe SVG, per gli script (icone, favicon, stampa).
 * Sorgenti: src/assets/brand/wordmark.svg (scripts/generate-wordmark.py) e src/assets/mascots/*.svg (scripts/generate-mascots.mts).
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

const mascotDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'mascots');
const MASCOT_FILES = {
  cucinano: '01-cucinano.svg',
  'cucinano-hero': '01-cucinano-hero.svg',
  seppia: '02-seppia.svg',
  scimmia: '03-scimmia.svg',
  ricordo: '07-ricordo.svg',
  riuscita: '10-riuscita.svg',
  testa: 'seppia-testa.svg',
  'prima-pastata': 'prima-pastata.svg',
} as const;
export const mascotSvg = (name: keyof typeof MASCOT_FILES) => readFileSync(join(mascotDir, MASCOT_FILES[name]), 'utf8');

/** Icona dell'app: la seppia (posa iconica) su fondo bianco caldo, con il colpo rosso in basso. */
export function appIconSvg(size: number, opts: { maskable?: boolean; rounded?: boolean } = {}) {
  const S = 512;
  const scale = opts.maskable ? 0.66 : 0.84;
  const w = S * scale;
  const head = place(mascotSvg('seppia'), (S - w) / 2, (S - w) / 2 - (opts.maskable ? 4 : 10), w);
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

/** Favicon: la seppia, ingrandita sul mantello e sugli occhi, ritagliata nel tondo bianco caldo. */
export function faviconSvg() {
  const sep = place(mascotSvg('seppia'), -9, 3, 80);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><clipPath id="c"><circle cx="32" cy="32" r="32"/></clipPath><circle cx="32" cy="32" r="32" fill="${WARM}"/><g clip-path="url(#c)">${sep.markup}</g></svg>`;
}

/**
 * Logo completo: seppia + wordmark, nelle proporzioni dell'intestazione (seppia alta circa il doppio delle lettere).
 * dark: wordmark bianco per fondi scuri (la seppia resta bianca e rossa); mono: tutto in un colore, per timbri e incisioni.
 */
export function logoSvg(opts: { dark?: boolean; mono?: string }) {
  const wm = parts(brandFile('wordmark.svg'));
  const sep = parts(mascotSvg('seppia'));
  const H = 100;
  const sepW = (H * sep.w) / sep.h;
  const wmH = H * 0.5;
  const wmW = (wmH * wm.w) / wm.h;
  const gap = 16;
  const W = sepW + gap + wmW;
  const wmColor = opts.mono ?? (opts.dark ? '#FFFFFF' : RED);
  let sepInner = sep.inner;
  if (opts.mono) sepInner = sepInner.replace(/fill="#FFFFFF"/g, 'fill="none"').replace(/fill="#E50914"/g, `fill="${opts.mono}"`);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(W)} ${H}" role="img" aria-label="PASTATA?!"><title>PASTATA?!</title>` +
    `<svg x="0" y="0" width="${sepW.toFixed(1)}" height="${H}" viewBox="${sep.viewBox}">${sepInner}</svg>` +
    `<svg x="${(sepW + gap).toFixed(1)}" y="${((H - wmH) / 2 + 4).toFixed(1)}" width="${wmW.toFixed(1)}" height="${wmH}" viewBox="${wm.viewBox}">${wm.inner.replace('fill="currentColor"', `fill="${wmColor}"`)}</svg>` +
    `</svg>`
  );
}
