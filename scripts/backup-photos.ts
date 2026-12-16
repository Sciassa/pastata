/**
 * Backup e ripristino delle foto PRIVATE del diario (bucket "diary-photos" di Supabase).
 *
 * Si esegue solo dal computer di Seppia (o di Pietro, se lei lo chiede): mai nel browser, mai in CI.
 * Variabili d'ambiente locali, mai nel repository e mai con prefisso VITE_:
 *   SUPABASE_URL=https://xxxx.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY=...   (chiave segreta: Project Settings › API)
 *
 * Uso:
 *   npm run backup:photos -- export private/backup-2026-12-22          # scarica foto + manifest.json
 *   npm run backup:photos -- verify private/backup-2026-12-22          # controlla le impronte, niente rete
 *   npm run backup:photos -- restore private/backup-2026-12-22 --dry-run
 *   npm run backup:photos -- restore private/backup-2026-12-22
 *
 * Regole:
 * - la cartella deve stare in private/ (ignorata da git) o fuori dal repository: altrimenti lo script si ferma;
 * - ogni file ha la sua impronta SHA-256 nel manifest: export e restore la verificano;
 * - il ripristino è solo additivo: carica le foto mancanti e ricollega le righe del diario,
 *   non sovrascrive e non cancella nulla; le voci del diario cancellate non vengono ricreate;
 * - i dati testuali (voci, voti, note) si salvano dal pannello dell'app: «Backup dei dati».
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  BUCKET,
  assertSafeOutDir,
  localFileFor,
  makeManifest,
  parseManifest,
  planRestore,
  sha256,
  type ManifestItem,
  type PhotoRow,
} from './lib/photo-backup';

const REPO = resolve(dirname(new URL(import.meta.url).pathname), '..');

async function client() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Mancano SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY nell’ambiente locale.');
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

type Sb = Awaited<ReturnType<typeof client>>;

async function allRows<T>(sb: Sb, table: string, select: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select(select).order('created_at').range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

async function listObjects(sb: Sb): Promise<Set<string>> {
  const found = new Set<string>();
  const { data: dirs, error } = await sb.storage.from(BUCKET).list('entries', { limit: 1000 });
  if (error) throw error;
  for (const d of dirs ?? []) {
    const { data: files, error: e2 } = await sb.storage.from(BUCKET).list(`entries/${d.name}`, { limit: 1000 });
    if (e2) throw e2;
    for (const f of files ?? []) found.add(`entries/${d.name}/${f.name}`);
  }
  return found;
}

function readManifest(dir: string) {
  const file = join(dir, 'manifest.json');
  if (!existsSync(file)) throw new Error(`Manca ${file}`);
  return parseManifest(JSON.parse(readFileSync(file, 'utf8')));
}

function verifyLocal(dir: string) {
  const m = readManifest(dir);
  const bad: string[] = [];
  for (const it of m.items) {
    const f = localFileFor(dir, it.storage_path);
    if (!existsSync(f) || sha256(readFileSync(f)) !== it.sha256) bad.push(it.storage_path);
  }
  return { m, bad };
}

async function exportPhotos(dir: string) {
  const sb = await client();
  const rows = await allRows<PhotoRow>(
    sb,
    'diary_photos',
    'id, entry_id, storage_path, width, height, bytes, caption, created_by, created_at',
  );
  mkdirSync(dir, { recursive: true });
  const items: ManifestItem[] = [];
  const missing: string[] = [];
  for (const r of rows) {
    const { data, error } = await sb.storage.from(BUCKET).download(r.storage_path);
    if (error || !data) {
      missing.push(r.storage_path);
      continue;
    }
    const buf = new Uint8Array(await data.arrayBuffer());
    const f = localFileFor(dir, r.storage_path);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, buf);
    items.push({ ...r, sha256: sha256(buf), size: buf.length });
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(makeManifest(items), null, 2));
  const { bad } = verifyLocal(dir);
  console.log(`Backup foto: ${items.length} file salvati in ${dir}.`);
  if (missing.length) console.log(`Attenzione: ${missing.length} righe senza file nello storage:\n  ${missing.join('\n  ')}`);
  if (bad.length) throw new Error(`Verifica fallita per ${bad.length} file.`);
  console.log('Impronte SHA-256 verificate. Copia la cartella su un disco o un cloud personale, non nel repository.');
}

async function restorePhotos(dir: string, dry: boolean) {
  const { m, bad } = verifyLocal(dir);
  if (bad.length) throw new Error(`Il backup è danneggiato (${bad.length} file): ripristino annullato.`);
  const sb = await client();
  const [objects, rows, entries] = await Promise.all([
    listObjects(sb),
    allRows<{ storage_path: string }>(sb, 'diary_photos', 'storage_path'),
    allRows<{ id: string }>(sb, 'diary_entries', 'id'),
  ]);
  const plan = planRestore(
    m,
    objects,
    new Set(rows.map((r) => r.storage_path)),
    new Set(entries.map((e) => e.id)),
  );
  console.log(
    `Piano: ${plan.upload.length} da caricare, ${plan.relink.length} da ricollegare, ${plan.skip.length} già a posto, ${plan.orphan.length} di voci non più esistenti (ignorate).`,
  );
  if (dry) return console.log('Prova a secco: nessuna modifica.');
  for (const it of [...plan.upload, ...plan.relink]) {
    if (plan.upload.includes(it)) {
      const buf = readFileSync(localFileFor(dir, it.storage_path));
      const type = it.storage_path.endsWith('.jpg') ? 'image/jpeg' : 'image/webp';
      const up = await sb.storage.from(BUCKET).upload(it.storage_path, buf, { contentType: type, upsert: false });
      if (up.error) throw up.error;
    }
    const { error } = await sb.from('diary_photos').insert({
      id: it.id,
      entry_id: it.entry_id,
      storage_path: it.storage_path,
      width: it.width,
      height: it.height,
      bytes: it.bytes,
      caption: it.caption,
      created_by: it.created_by,
      created_at: it.created_at,
    });
    if (error && error.code !== '23505') throw error; // 23505: la riga c'è già
  }
  console.log('Ripristino completato.');
}

async function main() {
  const [cmd, dirArg, ...rest] = process.argv.slice(2);
  if (!cmd || !dirArg || !['export', 'verify', 'restore'].includes(cmd))
    throw new Error('Uso: backup:photos -- export|verify|restore <cartella> [--dry-run]');
  const dir = resolve(dirArg);
  assertSafeOutDir(REPO, dir);
  if (cmd === 'export') return exportPhotos(dir);
  if (cmd === 'verify') {
    const { m, bad } = verifyLocal(dir);
    if (bad.length) throw new Error(`${bad.length} file mancanti o alterati:\n  ${bad.join('\n  ')}`);
    return console.log(`Backup integro: ${m.items.length} foto, esportato il ${m.exportedAt}.`);
  }
  return restorePhotos(dir, rest.includes('--dry-run'));
}

main().catch((e: unknown) => {
  console.error('Operazione non riuscita:', e instanceof Error ? e.message : e);
  process.exit(1);
});
