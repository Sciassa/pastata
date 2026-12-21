import type { Backend, DiaryEntry, DiaryPhoto } from '@/lib/backend';
import { downloadBlob, dayStamp } from './download';
import { buildZip, sha256Hex, type ZipEntry } from './zip';

const ZIP_PART_BYTES = 150_000_000;

/**
 * Le MIE foto in un archivio ZIP (più parti se sono tante), con l'elenco e l'impronta di ogni file.
 * `mineOnly`: solo le foto che ho caricato io (nei ricordi miei e in quelli a cui partecipo); altrimenti anche
 * le foto che gli altri hanno aggiunto ai ricordi che vedo. In ogni caso, solo ciò che il mio diario contiene già.
 * Restituisce quante foto ha scaricato.
 */
export async function downloadMyPhotos(backend: Backend, onProgress: (text: string) => void, opts: { mineOnly?: boolean } = {}): Promise<number> {
  onProgress('Preparo l’elenco…');
  const diary = await backend.listDiary();
  const photos: Array<{ entry: DiaryEntry; photo: DiaryPhoto }> = diary.flatMap((e) => e.photos.filter((p) => !opts.mineOnly || p.mine).map((p) => ({ entry: e, photo: p })));
  if (!photos.length) return 0;
  const stamp = dayStamp();
  const manifest: Array<Record<string, unknown>> = [];
  let part: ZipEntry[] = [];
  let partBytes = 0;
  let partNo = 1;
  const parts = Math.max(1, Math.ceil(photos.reduce((n, x) => n + (x.photo.bytes ?? 0), 0) / ZIP_PART_BYTES));
  const flush = (last: boolean) => {
    if (last) part.push({ name: 'manifest.json', bytes: new TextEncoder().encode(JSON.stringify({ format: 'pastata-foto', version: 2, exportedAt: new Date().toISOString(), photos: manifest }, null, 2)) });
    if (!part.length) return;
    downloadBlob(`pastata-foto-${stamp}${parts > 1 ? `-${partNo}-di-${parts}` : ''}.zip`, buildZip(part));
    part = [];
    partBytes = 0;
    partNo++;
  };
  let i = 0;
  for (const { entry, photo } of photos) {
    onProgress(`Scarico ${++i} di ${photos.length}…`);
    const res = await fetch(await backend.photoUrl(photo.path), { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error('foto');
    const bytes = new Uint8Array(await res.arrayBuffer());
    const ext = (res.headers.get('content-type') ?? '').includes('jpeg') || photo.path.endsWith('.jpg') ? 'jpg' : 'webp';
    // La numerazione è per persona: nei ricordi altrui il nome della cartella dice di chi è.
    const folder = `pastata-${String(entry.number).padStart(3, '0')}${entry.mine || !entry.owner ? '' : `-di-${entry.owner.username}`}`;
    const name = `foto/${folder}/${photo.id}.${ext}`;
    if (partBytes + bytes.length > ZIP_PART_BYTES) flush(false);
    part.push({ name, bytes });
    partBytes += bytes.length;
    manifest.push({ file: name, photoId: photo.id, entryId: entry.id, entryNumber: entry.number, mine: photo.mine, bytes: bytes.length, sha256: await sha256Hex(bytes), width: photo.width, height: photo.height, createdAt: photo.createdAt });
  }
  flush(true);
  return photos.length;
}
