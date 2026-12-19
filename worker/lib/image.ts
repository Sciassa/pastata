/**
 * Controllo delle foto lato server. Non ci si fida né dell'estensione né del tipo dichiarato dal browser:
 * si leggono i byte. Sono ammessi solo WebP e JPEG già compressi dall'app, senza metadati (EXIF, GPS, XMP).
 */
import { HttpError } from './http';

export const MAX_PHOTO_BYTES = 512_000; // 500 KB
export const MAX_PHOTO_SIDE = 4096;

export interface ImageInfo {
  mime: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
}

const ascii = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));
const bad = (msg: string) => new HttpError('invalid', msg);
const METADATA = 'La foto contiene ancora i dati della fotocamera. Ricaricala dalla pagina del diario: l’app li rimuove da sola.';

function webp(b: Uint8Array): ImageInfo {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (view.getUint32(4, true) + 8 > b.length + 1) throw bad('File WebP incompleto.');
  let width = 0;
  let height = 0;
  let at = 12;
  while (at + 8 <= b.length) {
    const tag = ascii(b, at, 4);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (body + size > b.length) throw bad('File WebP incompleto.');
    if (tag === 'EXIF' || tag === 'XMP ') throw bad(METADATA);
    if (tag === 'ANIM' || tag === 'ANMF') throw bad('Le immagini animate non sono ammesse.');
    if (tag === 'VP8X' && size >= 10) {
      const flags = b[body]!;
      if (flags & 0x0c) throw bad(METADATA);
      if (flags & 0x02) throw bad('Le immagini animate non sono ammesse.');
      width = 1 + (b[body + 4]! | (b[body + 5]! << 8) | (b[body + 6]! << 16));
      height = 1 + (b[body + 7]! | (b[body + 8]! << 8) | (b[body + 9]! << 16));
    } else if (tag === 'VP8 ' && size >= 10 && !width) {
      if (b[body + 3] !== 0x9d || b[body + 4] !== 0x01 || b[body + 5] !== 0x2a) throw bad('File WebP non valido.');
      width = view.getUint16(body + 6, true) & 0x3fff;
      height = view.getUint16(body + 8, true) & 0x3fff;
    } else if (tag === 'VP8L' && size >= 5 && !width) {
      if (b[body] !== 0x2f) throw bad('File WebP non valido.');
      const bits = view.getUint32(body + 1, true);
      width = 1 + (bits & 0x3fff);
      height = 1 + ((bits >>> 14) & 0x3fff);
    }
    at = body + size + (size & 1);
  }
  if (!width || !height) throw bad('File WebP non valido.');
  return { mime: 'image/webp', width, height };
}

/**
 * Scorre tutti i segmenti fino alla fine dell'immagine, non solo fino alle dimensioni: un blocco di metadati messo
 * dopo l'intestazione (o tra una passata e l'altra di un JPEG progressivo) verrebbe altrimenti accettato.
 */
function jpeg(b: Uint8Array): ImageInfo {
  let at = 2;
  let width = 0;
  let height = 0;
  while (at + 2 <= b.length) {
    if (b[at] !== 0xff) throw bad('File JPEG non valido.');
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9) break;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      at += 2;
      continue;
    }
    if (at + 4 > b.length) throw bad('File JPEG incompleto.');
    const len = (b[at + 2]! << 8) | b[at + 3]!;
    if (len < 2 || at + 2 + len > b.length) throw bad('File JPEG incompleto.');
    // APP1 = EXIF o XMP, APP13 = IPTC: metadati che non devono arrivare qui.
    if (marker === 0xe1 || marker === 0xed) throw bad(METADATA);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof && len >= 7 && !width) {
      height = (b[at + 5]! << 8) | b[at + 6]!;
      width = (b[at + 7]! << 8) | b[at + 8]!;
      if (!width || !height) throw bad('File JPEG non valido.');
    }
    at += 2 + len;
    if (marker === 0xda) {
      // Dati compressi della passata: si salta fino al prossimo segmento vero (FF00 e i marcatori di ripresa sono dati).
      while (at + 1 < b.length && !(b[at] === 0xff && b[at + 1] !== 0x00 && !(b[at + 1]! >= 0xd0 && b[at + 1]! <= 0xd7) && b[at + 1] !== 0xff)) at += 1;
      if (at + 1 >= b.length) break;
    }
  }
  if (!width || !height) throw bad('File JPEG non valido.');
  return { mime: 'image/jpeg', width, height };
}

export function inspectImage(bytes: Uint8Array): ImageInfo {
  if (bytes.length > MAX_PHOTO_BYTES) throw new HttpError('quota', 'Foto troppo grande: il limite è 500 KB dopo la compressione.');
  if (bytes.length < 32) throw bad('File vuoto o troppo piccolo per essere una foto.');
  let info: ImageInfo;
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') info = webp(bytes);
  else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) info = jpeg(bytes);
  else throw bad('Formato non ammesso: servono foto WebP o JPEG.');
  if (info.width > MAX_PHOTO_SIDE || info.height > MAX_PHOTO_SIDE) throw bad('Foto troppo grande in pixel.');
  return info;
}
