/**
 * Parti pure del backup completo (dati + foto private), testate in backup.test.ts.
 * Il lavoro con Cloudflare sta in scripts/ops/backup.ts.
 */
import { createHash } from 'node:crypto';
import { isAbsolute, relative, resolve, sep } from 'node:path';

/**
 * Tabelle esportate, nell'ordine in cui si possono reinserire (prima le tabelle a cui le altre puntano).
 * Restano fuori di proposito: `sessions` (accessi ancora validi), `gift_attempts` (tentativi, inutili altrove),
 * `photo_tombstones` (lavori di pulizia in sospeso), `ai_usage` (contatori giornalieri della riscrittura) e
 * `catalog_rev` (si ricalcola da solo), `notifications` (avvisi: passeggeri) e `rate_counters` (contatori del giorno).
 * `seppia_recipes` è il quaderno di Seppia: bozze, racconti originali e i segnaposto delle ricette eliminate, che
 * impediscono a una ricetta tolta (esempio compreso) di tornare.
 * Il backup contiene i dati personali di TUTTI gli account (diari, foto, amicizie): è un'operazione di chi amministra
 * l'infrastruttura, si fa da riga di comando con le credenziali Cloudflare e non esiste nell'app né nel pannello.
 */
export const TABLES = [
  'users',
  'members',
  'invites',
  'recipes',
  'seppia_recipes',
  'site_settings',
  'collections',
  'diary_entries',
  'diary_ratings',
  'diary_photos',
  'memory_participants',
  'friendships',
  'user_blocks',
  'blocked_identities',
  'user_state',
  'recipe_proposals',
  'catalog_decisions',
  'gift_codes',
  'audit_log',
] as const;
export type Table = (typeof TABLES)[number];

/**
 * Tabelle nate con gli account personali (migrazione 0005). Un database non ancora aggiornato non le ha: il backup si
 * fa lo stesso (è proprio quello da fare PRIMA di aggiornare) e per queste tabelle scrive un elenco vuoto.
 */
export const SOCIAL_TABLES: readonly Table[] = ['memory_participants', 'friendships', 'user_blocks', 'blocked_identities', 'user_state'];

/** Se una di queste ha righe, il database non è vuoto e il ripristino si rifiuta di partire. */
export const MUST_BE_EMPTY: Table[] = ['users', 'members', 'invites', 'recipes', 'seppia_recipes', 'diary_entries', 'diary_photos', 'collections', 'site_settings', 'gift_codes'];

/**
 * La ricetta di esempio che le migrazioni mettono in ogni database nuovo (0004_seppia.sql). Finché nessuno l'ha
 * toccata non conta come «dato»: un database appena creato resta «vuoto» per il ripristino, che la sostituisce con
 * lo stato scritto nel backup (pubblicata, modificata oppure eliminata).
 */
export const SEED_EXAMPLE = { id: 'spaghetti-aglio-olio-e-peperoncino-esempio', at: '2026-12-19T00:00:00.000Z' } as const;
const SEED_WHERE: Partial<Record<Table, string>> = {
  recipes: `id = '${SEED_EXAMPLE.id}' AND author = 'seppia' AND updated_at = '${SEED_EXAMPLE.at}'`,
  seppia_recipes: `id = '${SEED_EXAMPLE.id}' AND example = 1 AND rev = 1 AND draft IS NULL AND deleted_at IS NULL AND updated_at = '${SEED_EXAMPLE.at}'`,
};

/**
 * Un backup fatto prima degli account personali (migrazione 0005) non sa di chi è ogni voce del diario: dopo averlo
 * ripristinato si rifà ciò che fece la migrazione, cioè ogni voce diventa di chi l'ha scritta, con il numero che aveva.
 * Senza questo passo le voci resterebbero senza proprietario e nessuno le vedrebbe.
 */
export const SOCIAL_MIGRATION = '0005_social.sql';
export const beforeSocial = (m: Pick<Manifest, 'migrations'>): boolean => !m.migrations.includes(SOCIAL_MIGRATION);
export const SOCIAL_BACKFILL_SQL = [
  `UPDATE diary_entries SET owner_id = created_by, seq = number WHERE created_by IS NOT NULL AND owner_id IS NULL;`,
  `UPDATE users SET display_name = nullif(substr(trim(coalesce((SELECT m.display_name FROM members m WHERE m.user_id = users.id), users.name, '')), 1, 40), '') WHERE display_name IS NULL;`,
];

/** Un backup fatto prima che esistesse il quaderno di Seppia non ne parla: l'esempio del database nuovo resta dov'è. */
export const hasNotebook = (m: Pick<Manifest, 'tables'>): boolean => 'seppia_recipes' in m.tables;

/** Conta le righe per tabella, senza la ricetta di esempio intatta quando `ignoreSeed` è vero. */
export function countSql(tables: readonly Table[], ignoreSeed: boolean): string {
  return `SELECT ${tables.map((n) => `(SELECT count(*) FROM ${n}${ignoreSeed && SEED_WHERE[n] ? ` WHERE NOT (${SEED_WHERE[n]})` : ''}) AS ${n}`).join(', ')}`;
}

export const KEY_RE = /^photo\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type Value = string | number | null;
export type Row = Record<string, Value>;

export interface PhotoItem {
  id: string;
  key: string;
  file: string;
  mime: 'image/webp' | 'image/jpeg';
  bytes: number;
  sha256: string;
}

export interface Manifest {
  kind: 'pastata-backup';
  version: 2;
  exportedAt: string;
  environment: string;
  migrations: string[];
  tables: Record<string, { file: string; rows: number; sha256: string }>;
  photos: PhotoItem[];
  /** Foto presenti nel database ma non recuperate dall'archivio al momento dell'export. */
  missingPhotos: string[];
}

export const sha256 = (buf: Uint8Array | string) => createHash('sha256').update(buf).digest('hex');

/** Il nome del file locale deriva dalla chiave solo se è nel formato atteso: niente "../" o percorsi assoluti. */
export function photoFileFor(key: string, mime: string): string {
  if (!KEY_RE.test(key)) throw new Error(`chiave inattesa: ${key}`);
  if (mime !== 'image/webp' && mime !== 'image/jpeg') throw new Error(`formato inatteso: ${mime}`);
  return `photos/${key.slice('photo/'.length)}.${mime === 'image/webp' ? 'webp' : 'jpg'}`;
}

/** Risolve un percorso del manifest dentro la cartella del backup e rifiuta qualsiasi uscita. */
export function insideBackup(root: string, file: string): string {
  const target = resolve(root, file);
  const rel = relative(resolve(root), target);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`percorso fuori dalla cartella: ${file}`);
  return target;
}

/** Il backup contiene dati e foto personali: deve finire in private/ (ignorata da git) o fuori dal repository. */
export function assertSafeOutDir(repoRoot: string, outDir: string): void {
  const abs = resolve(outDir);
  const rel = relative(resolve(repoRoot), abs);
  const insideRepo = !rel.startsWith('..') && !isAbsolute(rel);
  if (insideRepo && !(rel === 'private' || rel.startsWith(`private${sep}`)))
    throw new Error(`La cartella ${outDir} è dentro il repository pubblico: usa private/… oppure una cartella fuori dal repository.`);
}

export function parseManifest(raw: unknown): Manifest {
  const m = raw as Manifest;
  if (!m || m.kind !== 'pastata-backup' || m.version !== 2 || !m.tables || !Array.isArray(m.photos))
    throw new Error('File manifest.json non riconosciuto.');
  for (const [name, t] of Object.entries(m.tables)) {
    if (!(TABLES as readonly string[]).includes(name)) throw new Error(`Tabella non prevista nel manifest: ${name}`);
    if (t.file !== `data/${name}.json` || !/^[0-9a-f]{64}$/.test(t.sha256) || !Number.isInteger(t.rows)) throw new Error(`Voce del manifest non valida: ${name}`);
  }
  for (const p of m.photos) {
    if (!KEY_RE.test(p.key) || !/^[0-9a-f]{64}$/.test(p.sha256) || p.file !== photoFileFor(p.key, p.mime))
      throw new Error(`Foto del manifest non valida: ${p.key}`);
  }
  return m;
}

const COLUMN_RE = /^[a-z_][a-z0-9_]{0,40}$/;

export function sqlValue(v: Value): string {
  if (v === null) return 'NULL';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('numero non valido');
    return String(v);
  }
  if (typeof v !== 'string') throw new Error('valore non previsto');
  if (v.includes('\0')) throw new Error('carattere non ammesso');
  return `'${v.replace(/'/g, "''")}'`;
}

/** Una INSERT per riga: semplice da leggere e sotto i limiti di lunghezza di D1. */
export function insertSql(table: Table, rows: Row[]): string[] {
  return rows.map((row) => {
    const cols = Object.keys(row);
    for (const c of cols) if (!COLUMN_RE.test(c)) throw new Error(`colonna non valida: ${c}`);
    return `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => sqlValue(row[c]!)).join(', ')});`;
  });
}

/**
 * Script di ripristino per un database appena creato (migrazioni applicate, nessun dato).
 * Le foto il cui file manca nel backup vengono saltate: nel database non restano righe senza immagine.
 */
export function restoreSql(data: Partial<Record<Table, Row[]>>, m: Manifest): string {
  const have = new Set(m.photos.map((p) => p.key));
  const out: string[] = ['PRAGMA defer_foreign_keys = true;'];
  // Il backup dice com'era il quaderno di Seppia: l'esempio intatto del database nuovo lascia il posto a quello stato.
  if (hasNotebook(m)) out.push(`DELETE FROM seppia_recipes WHERE ${SEED_WHERE.seppia_recipes};`, `DELETE FROM recipes WHERE ${SEED_WHERE.recipes};`);
  for (const table of TABLES) {
    let rows = data[table] ?? [];
    if (table === 'diary_photos') rows = rows.filter((r) => r.status === 'ready' && have.has(String(r.storage_key)));
    out.push(...insertSql(table, rows));
  }
  if (beforeSocial(m)) out.push(...SOCIAL_BACKFILL_SQL);
  return out.join('\n') + '\n';
}

export interface VerifyReport {
  ok: boolean;
  problems: string[];
  tables: number;
  rows: number;
  photos: number;
  bytes: number;
}

/** Controllo d'integrità senza rete: ogni file c'è e ha l'impronta scritta nel manifest. */
export function verifyBackup(m: Manifest, read: (file: string) => Uint8Array | null): VerifyReport {
  const problems: string[] = [];
  let rows = 0;
  let bytes = 0;
  for (const [name, t] of Object.entries(m.tables)) {
    const buf = read(t.file);
    if (!buf) problems.push(`manca ${t.file}`);
    else if (sha256(buf) !== t.sha256) problems.push(`${t.file}: impronta diversa (file modificato o rovinato)`);
    else {
      const parsed = JSON.parse(Buffer.from(buf).toString('utf8')) as unknown[];
      if (!Array.isArray(parsed) || parsed.length !== t.rows) problems.push(`${name}: numero di righe diverso dal manifest`);
      rows += t.rows;
    }
  }
  for (const p of m.photos) {
    const buf = read(p.file);
    if (!buf) problems.push(`manca ${p.file}`);
    else if (buf.length !== p.bytes || sha256(buf) !== p.sha256) problems.push(`${p.file}: impronta diversa (file modificato o rovinato)`);
    else bytes += buf.length;
  }
  if (m.missingPhotos.length) problems.push(`${m.missingPhotos.length} foto non erano state recuperate al momento del backup`);
  return { ok: problems.length === 0, problems, tables: Object.keys(m.tables).length, rows, photos: m.photos.length, bytes };
}

export interface PhotoPlan {
  upload: PhotoItem[]; // riga presente, byte assenti nell'archivio
  relink: PhotoItem[]; // voce del diario presente ma riga della foto assente
  skip: PhotoItem[]; // già presente e collegata
  orphan: PhotoItem[]; // la voce del diario non esiste più: non si ricrea nulla
}

/**
 * Ripristino delle sole foto su un database che ha già i suoi dati: è solo additivo.
 * Carica ciò che manca, non sovrascrive e non cancella nulla; le voci del diario cancellate non vengono ricreate.
 */
export function planPhotoRestore(
  m: Manifest,
  entryOf: Map<string, string>,
  existingObjects: Set<string>,
  existingRows: Set<string>,
  existingEntries: Set<string>,
): PhotoPlan {
  const plan: PhotoPlan = { upload: [], relink: [], skip: [], orphan: [] };
  for (const p of m.photos) {
    const entry = entryOf.get(p.key);
    if (!entry || !existingEntries.has(entry)) plan.orphan.push(p);
    else if (!existingRows.has(p.key)) plan.relink.push(p);
    else if (!existingObjects.has(p.key)) plan.upload.push(p);
    else plan.skip.push(p);
  }
  return plan;
}
