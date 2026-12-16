/**
 * Parti pure del backup delle foto del diario (testate in photo-backup.test.ts).
 * Il lavoro di rete sta in scripts/backup-photos.ts.
 */
import { createHash } from 'node:crypto';
import { isAbsolute, normalize, relative, resolve, sep } from 'node:path';

export const BUCKET = 'diary-photos';
export const PATH_RE = /^entries\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/;

export interface PhotoRow {
  id: string;
  entry_id: string;
  storage_path: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
  caption: string | null;
  created_by: string | null;
  created_at: string;
}

export interface ManifestItem extends PhotoRow {
  sha256: string;
  size: number;
}

export interface Manifest {
  kind: 'pastata-diary-photos';
  version: 1;
  exportedAt: string;
  bucket: string;
  items: ManifestItem[];
}

export const sha256 = (buf: Uint8Array) => createHash('sha256').update(buf).digest('hex');

/** Il percorso nello storage diventa un file locale solo se è nel formato atteso: niente "../" o percorsi assoluti. */
export function localFileFor(root: string, storagePath: string): string {
  if (!PATH_RE.test(storagePath)) throw new Error(`percorso storage inatteso: ${storagePath}`);
  const target = resolve(root, 'photos', normalize(storagePath));
  const rel = relative(resolve(root, 'photos'), target);
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(`percorso fuori dalla cartella: ${storagePath}`);
  return target;
}

/** Il backup contiene foto personali: deve finire in private/ (ignorata da git) o fuori dal repository. */
export function assertSafeOutDir(repoRoot: string, outDir: string): void {
  const abs = resolve(outDir);
  const rel = relative(resolve(repoRoot), abs);
  const insideRepo = !rel.startsWith('..') && !isAbsolute(rel);
  if (insideRepo && !(rel === 'private' || rel.startsWith(`private${sep}`)))
    throw new Error(
      `La cartella ${outDir} è dentro il repository pubblico: usa private/… oppure una cartella fuori dal repository.`,
    );
}

export function makeManifest(items: ManifestItem[], now = new Date()): Manifest {
  return { kind: 'pastata-diary-photos', version: 1, exportedAt: now.toISOString(), bucket: BUCKET, items };
}

export function parseManifest(raw: unknown): Manifest {
  const m = raw as Manifest;
  if (!m || m.kind !== 'pastata-diary-photos' || m.version !== 1 || !Array.isArray(m.items))
    throw new Error('File manifest.json non riconosciuto.');
  for (const it of m.items) {
    if (!PATH_RE.test(it.storage_path) || !/^[0-9a-f]{64}$/.test(it.sha256))
      throw new Error(`Voce del manifest non valida: ${it.storage_path}`);
  }
  return m;
}

export interface RestorePlan {
  upload: ManifestItem[]; // oggetto assente nello storage
  relink: ManifestItem[]; // riga diary_photos assente ma voce del diario presente
  skip: ManifestItem[]; // già presente e collegata
  orphan: ManifestItem[]; // la voce del diario non esiste più: non si ricrea nulla
}

/**
 * Il ripristino è solo additivo: carica ciò che manca, non sovrascrive e non cancella nulla.
 * Le voci del diario cancellate non vengono ricreate (le foto restano nella cartella del backup).
 */
export function planRestore(
  m: Manifest,
  existingObjects: Set<string>,
  existingRows: Set<string>,
  existingEntries: Set<string>,
): RestorePlan {
  const plan: RestorePlan = { upload: [], relink: [], skip: [], orphan: [] };
  for (const it of m.items) {
    if (!existingEntries.has(it.entry_id)) plan.orphan.push(it);
    else if (!existingObjects.has(it.storage_path)) plan.upload.push(it);
    else if (!existingRows.has(it.storage_path)) plan.relink.push(it);
    else plan.skip.push(it);
  }
  return plan;
}
