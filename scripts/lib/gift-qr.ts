/**
 * Il QR che trasferisce la gestione del ricettario: disegno, rilettura e registrazione nel database.
 * Tutto avviene su questo computer: nessun servizio esterno vede il codice. Nel database va solo l'impronta.
 */
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { GIFT_PATH, giftHash, readGiftCode } from '../../src/domain/gift-code';
import { q } from '../ops/lib';

/** Bordo bianco, in moduli: la norma ne chiede 4. */
export const QUIET_ZONE = 5;
/** Pixel per modulo: circa 2000 px di lato, più di 16 cm a 300 dpi. */
const SCALE = 40;
const DPI = 300;

// Livello Q: si legge anche con un quarto del disegno rovinato (pieghe, macchie).
const OPTIONS = { errorCorrectionLevel: 'Q', margin: QUIET_ZONE, color: { dark: '#000000', light: '#ffffff' } } as const;

/** Solo il QR: nero su bianco, senza logo né scritte. */
export async function renderQr(url: string): Promise<{ png: Buffer; svg: string }> {
  const raw = await QRCode.toBuffer(url, { ...OPTIONS, type: 'png', scale: SCALE });
  return {
    png: await sharp(raw).withMetadata({ density: DPI }).png().toBuffer(),
    svg: await QRCode.toString(url, { ...OPTIONS, type: 'svg' }),
  };
}

/** Rilegge un'immagine (PNG o SVG) come farebbe un telefono. `side`: a quanti pixel ridurla prima di leggerla. */
export async function decodeQr(image: Buffer, side: number): Promise<string | null> {
  const { data, info } = await sharp(image).resize({ width: side }).flatten({ background: '#fff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height)?.data ?? null;
}

/** PNG e SVG devono dare lo stesso indirizzo, da grandi e da piccoli. */
export async function readsBack(url: string, files: { png: Buffer; svg: string }): Promise<boolean> {
  for (const image of [files.png, Buffer.from(files.svg)]) for (const side of [1000, 300]) if ((await decodeQr(image, side)) !== url) return false;
  return true;
}

/** Il codice dentro un indirizzo letto da un QR, solo se è quello del sito e dell'ambiente giusti. */
export function codeFromUrl(url: string, origin: string, env: string): string | null {
  const start = `${origin}${GIFT_PATH}#`;
  return url.startsWith(start) ? readGiftCode({ ENVIRONMENT: env }, url.slice(start.length)) : null;
}

/** Annulla l'eventuale QR precedente non usato e registra il nuovo. Dopo un trasferimento già avvenuto non fa nulla. */
export async function registerSql(o: { env: string; code: string; createdBy: string | null; now: string; id: string }): Promise<string[]> {
  const hash = await giftHash({ ENVIRONMENT: o.env }, o.code);
  return [
    `UPDATE gift_codes SET revoked_at = ${q(o.now)} WHERE redeemed_at IS NULL AND revoked_at IS NULL`,
    `INSERT INTO gift_codes (id, code_hmac, created_at, created_by) SELECT ${q(o.id)}, ${q(hash)}, ${q(o.now)}, ${q(o.createdBy)} WHERE NOT EXISTS (SELECT 1 FROM gift_codes WHERE redeemed_at IS NOT NULL)`,
    `INSERT INTO audit_log (at, actor, action, detail) VALUES (${q(o.now)}, ${q(o.createdBy)}, 'gift.created', NULL)`,
  ];
}
