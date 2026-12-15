/**
 * Genera gli asset del brand a partire da src/assets/brand (wordmark e mascotte generati da script):
 * favicon SVG/ICO, apple-touch-icon, icone PWA (anche maskable), logo SVG per chiaro e scuro.
 * Uso: npm run brand:assets
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appIconSvg, faviconSvg, logoSvg, mascotSvg, wordmarkSvg, INK, RED } from './brand.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const brand = join(root, 'brand');
mkdirSync(join(pub, 'icons'), { recursive: true });
mkdirSync(brand, { recursive: true });

const png = (svg: string, size: number) =>
  sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/** ICO con immagini PNG incorporate (formato supportato da tutti i browser moderni). */
function ico(images: Array<{ size: number; data: Buffer }>): Buffer {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((img, i) => {
    const o = 6 + i * 16;
    header.writeUInt8(img.size >= 256 ? 0 : img.size, o);
    header.writeUInt8(img.size >= 256 ? 0 : img.size, o + 1);
    header.writeUInt8(0, o + 2);
    header.writeUInt8(0, o + 3);
    header.writeUInt16LE(1, o + 4);
    header.writeUInt16LE(32, o + 6);
    header.writeUInt32LE(img.data.length, o + 8);
    header.writeUInt32LE(offset, o + 12);
    offset += img.data.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.data)]);
}

const fav = faviconSvg();
writeFileSync(join(pub, 'favicon.svg'), fav);
writeFileSync(
  join(pub, 'favicon.ico'),
  ico([
    { size: 32, data: await png(fav, 32) },
    { size: 16, data: await png(fav, 16) },
  ]),
);
writeFileSync(join(pub, 'apple-touch-icon.png'), await png(appIconSvg(180), 180));
for (const s of [192, 512]) {
  writeFileSync(join(pub, 'icons', `icon-${s}.png`), await png(appIconSvg(s, { rounded: false }), s));
  writeFileSync(
    join(pub, 'icons', `icon-maskable-${s}.png`),
    await png(appIconSvg(s, { maskable: true }), s),
  );
}

// Logo vettoriali per usi esterni (stampa, presentazioni, README).
writeFileSync(join(brand, 'pastata-wordmark-red.svg'), wordmarkSvg({ color: RED, title: true }));
writeFileSync(join(brand, 'pastata-wordmark-ink.svg'), wordmarkSvg({ color: INK, title: true }));
writeFileSync(join(brand, 'pastata-wordmark-white.svg'), wordmarkSvg({ color: '#FFFFFF', title: true }));
for (const m of ['seppia', 'scimmia', 'cucinano'] as const) writeFileSync(join(brand, `${m}.svg`), mascotSvg(m));
// Logo completo: la seppia accanto al wordmark, come nell'intestazione del sito.
writeFileSync(join(brand, 'pastata-logo.svg'), logoSvg({}));
writeFileSync(join(brand, 'pastata-logo-scuro.svg'), logoSvg({ dark: true }));
writeFileSync(join(brand, 'pastata-logo-mono.svg'), logoSvg({ mono: INK }));
writeFileSync(join(brand, 'app-icon.svg'), appIconSvg(512));
writeFileSync(join(brand, 'app-icon-1024.png'), await png(appIconSvg(1024), 1024));
console.log('Asset del brand generati in public/ e brand/.');
