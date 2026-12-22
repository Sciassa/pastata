/**
 * Backup completo e ripristino: dati (D1) + foto private (KV).
 *
 *   npm run backup:export  -- private/backup-2026-12-22 --production   # scarica tutto + manifest.json con le impronte
 *   npm run backup:verify  -- private/backup-2026-12-22                # ricontrolla le impronte, senza rete
 *   npm run backup:restore -- private/backup-2026-12-22 --preview --dry-run
 *   npm run backup:restore -- private/backup-2026-12-22 --preview      # su un database appena creato e VUOTO
 *   npm run backup:restore -- private/backup-2026-12-22 --production --photos-only   # rimette solo le foto mancanti
 *
 * Regole:
 * - la cartella deve stare in private/ (ignorata da git) o fuori dal repository: altrimenti lo script si ferma;
 * - non vengono esportati i segreti del Worker, né gli accessi ancora validi (tabella `sessions`);
 * - il ripristino completo parte solo su un database senza dati: non sovrascrive mai;
 * - il ripristino delle sole foto è additivo: carica ciò che manca, non cancella e non sostituisce nulla.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MUST_BE_EMPTY,
  TABLES,
  countSql,
  hasNotebook,
  assertSafeOutDir,
  insideBackup,
  parseManifest,
  photoFileFor,
  planPhotoRestore,
  restoreSql,
  insertSql,
  sha256,
  verifyBackup,
  type Manifest,
  type PhotoItem,
  type Row,
  type Table,
  SOCIAL_TABLES,
} from '../lib/backup';
import { Fail, REPO, confirm, d1, d1All, d1File, kvGet, main, parseArgs, requireConfigured, requireSchema, storeFlags, wrangler, wranglerError, type Target } from './lib';

const PAGE = 400;

/** Backup e ripristino leggono anche il quaderno di Seppia: il database deve avere le migrazioni di questa versione. */
/** `social`: serve anche lo schema degli account personali (per ripristinare); senza, basta quello del quaderno di Seppia (per esportare). */
function requireCurrentSchema(t: Target, social = false): void {
  const need = social ? ['seppia_recipes', 'memory_participants'] : ['seppia_recipes'];
  if (d1(t, `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (${need.map((n) => `'${n}'`).join(', ')})`)[0]?.n !== need.length)
    throw new Fail(`Il database ${t.label} è più vecchio di questa versione del sito: applica prima le migrazioni.\n  npm run ${t.remote ? `db:migrate:remote -- --${t.name}` : 'db:migrate:local'}`);
}

/** Prima pagina di tutte le tabelle in un solo comando; le tabelle più lunghe proseguono da sole. */
function readTables(t: Target): Record<Table, Row[]> {
  // Un database non ancora aggiornato agli account personali non ha le tabelle nuove: si esporta ciò che c'è.
  const present = new Set(d1(t, "SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => String(r.name)));
  const absent = TABLES.filter((table) => !present.has(table));
  if (absent.some((table) => !SOCIAL_TABLES.includes(table))) throw new Fail(`Nel database mancano tabelle attese (${absent.join(', ')}): non è un database di PASTATA?! aggiornato.`);
  if (absent.length) console.log('  (database non ancora aggiornato agli account personali: è il backup della versione precedente, va bene così)');
  const tables = TABLES.filter((table) => present.has(table));
  const first = d1All(t, tables.map((table) => `SELECT * FROM ${table} ORDER BY rowid LIMIT ${PAGE}`).join('; '));
  if (first.length !== tables.length) throw new Fail('Risposta incompleta dal database: riprova.');
  const out = {} as Record<Table, Row[]>;
  for (const table of absent) out[table] = [];
  tables.forEach((table, i) => {
    const rows = [...first[i]!];
    for (let offset = PAGE; rows.length === offset; offset += PAGE)
      rows.push(...d1(t, `SELECT * FROM ${table} ORDER BY rowid LIMIT ${PAGE} OFFSET ${offset}`));
    out[table] = rows;
  });
  return out;
}

const migrationsApplied = (t: Target): string[] => {
  try {
    return d1(t, 'SELECT name FROM d1_migrations ORDER BY id').map((r) => String(r.name));
  } catch {
    return [];
  }
};

async function pool<T>(items: T[], size: number, work: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        await work(items[i]!, i);
      }
    }),
  );
}

async function exportBackup(t: Target, dir: string): Promise<void> {
  if (existsSync(dir) && readdirSync(dir).length > 0) throw new Fail(`La cartella ${dir} non è vuota: scegline una nuova, così un backup non ne copre un altro.`);
  requireConfigured(t);
  requireSchema(t);
  mkdirSync(join(dir, 'data'), { recursive: true });
  mkdirSync(join(dir, 'photos'), { recursive: true });
  console.log(`Backup da: ${t.label}`);

  const manifest: Manifest = {
    kind: 'pastata-backup',
    version: 2,
    exportedAt: new Date().toISOString(),
    environment: t.name,
    migrations: migrationsApplied(t),
    tables: {},
    photos: [],
    missingPhotos: [],
  };

  let photoRows: Row[] = [];
  requireCurrentSchema(t);
  const all = readTables(t);
  for (const table of TABLES) {
    const rows = all[table];
    const body = JSON.stringify(rows, null, 1);
    writeFileSync(join(dir, 'data', `${table}.json`), body);
    manifest.tables[table] = { file: `data/${table}.json`, rows: rows.length, sha256: sha256(body) };
    if (table === 'diary_photos') photoRows = rows.filter((r) => r.status === 'ready');
    console.log(`  ${table}: ${rows.length} righe`);
  }

  let done = 0;
  const items: (PhotoItem | null)[] = new Array<PhotoItem | null>(photoRows.length).fill(null);
  await pool(photoRows, 4, async (r, i) => {
    const key = String(r.storage_key);
    const mime = r.mime as PhotoItem['mime'];
    const file = photoFileFor(key, mime);
    const bytes = await kvGet(t, key);
    if (!bytes || bytes.length === 0 || sha256(bytes) !== r.sha256) manifest.missingPhotos.push(key);
    else {
      writeFileSync(insideBackup(dir, file), bytes);
      items[i] = { id: String(r.id), key, file, mime, bytes: bytes.length, sha256: sha256(bytes) };
    }
    done++;
    if (done % 10 === 0 || done === photoRows.length) console.log(`  foto: ${done}/${photoRows.length}`);
  });
  manifest.photos = items.filter((p): p is PhotoItem => p !== null);
  manifest.missingPhotos.sort();
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1));

  const total = manifest.photos.reduce((n, p) => n + p.bytes, 0);
  console.log(`\nBackup scritto in ${dir}: ${TABLES.length} tabelle, ${manifest.photos.length} foto (${(total / 1024 / 1024).toFixed(1)} MB).`);
  if (manifest.missingPhotos.length)
    throw new Fail(`${manifest.missingPhotos.length} foto non sono state recuperate o non corrispondono all'impronta: riprova tra qualche minuto in una cartella nuova.`);
  console.log('Tienine una copia fuori dal computer (chiavetta o disco). Controllo: npm run backup:verify -- ' + dir);
}

function loadBackup(dir: string): { manifest: Manifest; read: (file: string) => Buffer | null } {
  const path = join(dir, 'manifest.json');
  if (!existsSync(path)) throw new Fail(`In ${dir} non c'è manifest.json: non è una cartella di backup.`);
  let manifest: Manifest;
  try {
    manifest = parseManifest(JSON.parse(readFileSync(path, 'utf8')));
  } catch (e) {
    throw new Fail(e instanceof Error ? e.message : 'manifest.json non valido');
  }
  const read = (file: string) => {
    const target = insideBackup(dir, file);
    return existsSync(target) ? readFileSync(target) : null;
  };
  return { manifest, read };
}

function verify(dir: string): Manifest {
  const { manifest, read } = loadBackup(dir);
  const report = verifyBackup(manifest, read);
  console.log(`Backup del ${manifest.exportedAt.slice(0, 10)} (${manifest.environment}): ${report.tables} tabelle, ${report.rows} righe, ${report.photos} foto, ${(report.bytes / 1024 / 1024).toFixed(1)} MB.`);
  if (!report.ok) throw new Fail(`Il backup NON è integro:\n  - ${report.problems.join('\n  - ')}`);
  console.log('Integro: ogni file corrisponde all’impronta del manifest.');
  return manifest;
}

function listKeys(t: Target): Set<string> {
  const r = wrangler(['kv', 'key', 'list', '--binding', 'PHOTOS', '--prefix', 'photo/', ...storeFlags(t)]);
  if (r.status !== 0) throw new Fail(`Non riesco a elencare l'archivio foto:\n  ${wranglerError(r)}`);
  const text = r.stdout.toString('utf8');
  return new Set((JSON.parse(text.slice(text.indexOf('['))) as { name: string }[]).map((k) => k.name));
}

/** Carica le foto a gruppi (un solo comando per gruppo), ognuna con le sue informazioni. */
function uploadPhotos(t: Target, dir: string, photos: PhotoItem[]): void {
  const tmp = mkdtempSync(join(tmpdir(), 'pastata-kv-'));
  try {
    let group: PhotoItem[] = [];
    let size = 0;
    const flush = () => {
      if (!group.length) return;
      const file = join(tmp, 'foto.json');
      writeFileSync(
        file,
        JSON.stringify(group.map((p) => ({ key: p.key, value: readFileSync(insideBackup(dir, p.file)).toString('base64'), base64: true, metadata: { mime: p.mime, sha256: p.sha256, bytes: String(p.bytes) } }))),
      );
      const r = wrangler(['kv', 'bulk', 'put', file, '--binding', 'PHOTOS', ...storeFlags(t)]);
      if (r.status !== 0) throw new Fail(`Caricamento delle foto non riuscito:\n  ${wranglerError(r)}`);
      group = [];
      size = 0;
    };
    for (const p of photos) {
      group.push(p);
      size += p.bytes;
      if (size > 20 * 1024 * 1024 || group.length >= 200) flush();
    }
    flush();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

async function restore(t: Target, dir: string, args: ReturnType<typeof parseArgs>): Promise<void> {
  const manifest = verify(dir);
  const { read } = loadBackup(dir);
  requireConfigured(t);
  requireSchema(t);
  const dry = args.flags.has('dry-run');
  const data: Partial<Record<Table, Row[]>> = {};
  for (const table of TABLES) data[table] = JSON.parse(read(`data/${table}.json`)?.toString('utf8') ?? '[]') as Row[];
  console.log(`\nRipristino verso: ${t.label}${dry ? ' — PROVA, non scrivo nulla' : ''}`);

  if (args.flags.has('photos-only')) {
    const entryOf = new Map((data.diary_photos ?? []).map((r) => [String(r.storage_key), String(r.entry_id)]));
    const rows = new Set(d1(t, "SELECT storage_key FROM diary_photos WHERE status = 'ready'").map((r) => String(r.storage_key)));
    const entries = new Set(d1(t, 'SELECT id FROM diary_entries').map((r) => String(r.id)));
    const plan = planPhotoRestore(manifest, entryOf, listKeys(t), rows, entries);
    console.log(`  da caricare: ${plan.upload.length} · da ricollegare: ${plan.relink.length} · già a posto: ${plan.skip.length} · di voci cancellate (lasciate nel backup): ${plan.orphan.length}`);
    if (dry || plan.upload.length + plan.relink.length === 0) return;
    await confirm(args, `Sto per aggiungere ${plan.upload.length + plan.relink.length} foto a ${t.label}. Non cancello e non sostituisco nulla.`, 'ripristina');
    uploadPhotos(t, dir, [...plan.upload, ...plan.relink]);
    if (plan.relink.length) {
      const keys = new Set(plan.relink.map((p) => p.key));
      const users = new Set(d1(t, 'SELECT id FROM users').map((r) => String(r.id)));
      const relinkRows = (data.diary_photos ?? [])
        .filter((r) => keys.has(String(r.storage_key)))
        .map((r) => ({ ...r, status: 'ready', created_by: r.created_by && users.has(String(r.created_by)) ? r.created_by : null }));
      d1File(t, insertSql('diary_photos', relinkRows).join('\n'));
    }
    // Una foto rimessa al suo posto non deve restare nella coda delle cancellazioni.
    const restored = [...plan.upload, ...plan.relink].map((p) => `'${p.key}'`);
    for (let i = 0; i < restored.length; i += 50) d1(t, `DELETE FROM photo_tombstones WHERE storage_key IN (${restored.slice(i, i + 50).join(', ')})`);
    console.log('Fatto: foto mancanti ripristinate.');
    return;
  }

  requireCurrentSchema(t, true);
  // La ricetta di esempio che ogni database nuovo contiene non conta: è il ripristino a decidere che fine fa.
  const counts = d1(t, countSql(MUST_BE_EMPTY, true))[0] ?? {};
  const busy = MUST_BE_EMPTY.filter((n) => Number(counts[n]) > 0);
  if (busy.length)
    throw new Fail(
      `Il database ${t.label} contiene già dati (${busy.join(', ')}): il ripristino completo parte solo su un database vuoto, per non sovrascrivere nulla.\n  Per rimettere soltanto le foto mancanti aggiungi --photos-only.`,
    );
  const sql = restoreSql(data, manifest);
  const rowsToWrite = sql.split('\n').filter((l) => l.startsWith('INSERT')).length;
  console.log(`  righe da scrivere: ${rowsToWrite} · foto da caricare: ${manifest.photos.length}`);
  const applied = d1(t, 'SELECT name FROM d1_migrations ORDER BY id').map((r) => String(r.name));
  const missing = manifest.migrations.filter((m) => !applied.includes(m));
  if (missing.length) throw new Fail(`Il database di destinazione è più vecchio del backup (mancano: ${missing.join(', ')}): applica prima le migrazioni.`);
  if (dry) {
    console.log('Prova terminata: il backup è leggibile e il database di destinazione è vuoto e pronto.');
    return;
  }
  await confirm(args, `Sto per scrivere ${rowsToWrite} righe e ${manifest.photos.length} foto in ${t.label}.`, 'ripristina');
  uploadPhotos(t, dir, manifest.photos);
  d1File(t, sql);
  // Con un backup precedente al quaderno di Seppia l'esempio del database nuovo resta: non va contato tra le righe attese.
  const after = d1(t, countSql(TABLES, !hasNotebook(manifest)))[0] ?? {};
  const have = new Set(manifest.photos.map((p) => p.key));
  for (const table of TABLES) {
    const expected = table === 'diary_photos' ? (data[table] ?? []).filter((r) => r.status === 'ready' && have.has(String(r.storage_key))).length : (data[table] ?? []).length;
    if (Number(after[table]) !== expected) throw new Fail(`Dopo il ripristino ${table} ha ${after[table]} righe, ne aspettavo ${expected}.`);
  }
  console.log('Fatto: righe e foto ripristinate e ricontate. Tutti devono rifare l’accesso (gli accessi non fanno parte del backup).');
}

main(async () => {
  const args = parseArgs();
  const [command, dir] = args.positionals;
  if (!command || !dir || !['export', 'verify', 'restore'].includes(command))
    throw new Fail('Uso: npm run backup:export|backup:verify|backup:restore -- <cartella> [--local|--preview|--production] [--dry-run] [--photos-only]');
  try {
    assertSafeOutDir(REPO, dir);
  } catch (e) {
    throw new Fail(e instanceof Error ? e.message : String(e));
  }
  if (command === 'export') await exportBackup(args.target, dir);
  else if (command === 'verify') verify(dir);
  else await restore(args.target, dir, args);
});
