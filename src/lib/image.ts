/**
 * Preparazione delle foto ricordo, tutta nel browser:
 * - orientamento corretto (EXIF applicato da createImageBitmap);
 * - ridimensionamento proporzionale;
 * - ricodifica su canvas: i metadati (EXIF, GPS, modello del telefono) non sopravvivono;
 * - lato lungo 1600 px, qualità scelta per stare di preferenza entro 300 KB e mai oltre 500 KB
 *   (lo stesso limite che il server impone: una foto più pesante verrebbe rifiutata).
 */
export const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/avif'];
export const MAX_INPUT_BYTES = 30 * 1024 * 1024;
export const TARGET_MAX_BYTES = 300 * 1024;
export const HARD_MAX_BYTES = 500 * 1024; // stesso limite del server (worker/lib/image.ts)

export interface PreparedImage {
  blob: Blob;
  width: number;
  height: number;
  ext: 'webp' | 'jpg';
  previewUrl: string;
}

export class ImageError extends Error {}

export function validateInput(file: File): void {
  if (file.type && !ACCEPTED.includes(file.type)) throw new ImageError('Formato non supportato: usa una foto JPG, PNG, WebP o HEIC.');
  if (file.size > MAX_INPUT_BYTES) throw new ImageError('Foto troppo grande (oltre 30 MB).');
  if (file.size === 0) throw new ImageError('Il file è vuoto.');
}

/** Dimensioni finali mantenendo le proporzioni, lato lungo al massimo `max`. */
export function fitSize(w: number, h: number, max: number): { width: number; height: number } {
  if (w <= max && h <= max) return { width: w, height: h };
  const k = max / Math.max(w, h);
  return { width: Math.round(w * k), height: Math.round(h * k) };
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* fallback sotto */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new ImageError('Questo browser non riesce a leggere la foto (capita con alcuni HEIC). Prova a esportarla come JPG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, q: number): Promise<Blob | null> {
  return new Promise((res) => canvas.toBlob(res, type, q));
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  validateInput(file);
  const src = await decode(file);
  const sw = 'naturalWidth' in src ? src.naturalWidth : src.width;
  const sh = 'naturalHeight' in src ? src.naturalHeight : src.height;
  const done = (blob: Blob, width: number, height: number, ext: 'webp' | 'jpg'): PreparedImage => {
    if ('close' in src) src.close();
    return { blob, width, height, ext, previewUrl: URL.createObjectURL(blob) };
  };
  for (const max of [1600, 1280, 1024, 800]) {
    const { width, height } = fitSize(sw, sh, max);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ImageError('Canvas non disponibile.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, width, height);
    // La prima (qualità più alta) che sta nel peso preferito; altrimenti la migliore entro il limite, a questa misura.
    let fallback: { blob: Blob; ext: 'webp' | 'jpg' } | null = null;
    for (const q of [0.82, 0.74, 0.66, 0.58, 0.5]) {
      let blob = await toBlob(canvas, 'image/webp', q);
      let ext: 'webp' | 'jpg' = 'webp';
      if (!blob || blob.type !== 'image/webp') {
        // Il JPEG non ha la trasparenza e il canvas la renderebbe nera: sotto l'immagine si mette il bianco.
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'source-over';
        blob = await toBlob(canvas, 'image/jpeg', q);
        ext = 'jpg';
      }
      if (!blob) continue;
      if (blob.size <= TARGET_MAX_BYTES) return done(blob, width, height, ext);
      if (!fallback && blob.size <= HARD_MAX_BYTES) fallback = { blob, ext };
    }
    if (fallback) return done(fallback.blob, width, height, fallback.ext);
  }
  if ('close' in src) src.close();
  throw new ImageError('Foto troppo pesante anche dopo la riduzione. Provane un’altra.');
}

export function formatBytes(n: number): string {
  return n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}
