/**
 * Spazio delle foto, visto da fuori (il pannello vede solo ciò che dichiara il database).
 *
 *   npm run storage:audit -- --preview|--production   confronta database (D1) e archivio (KV); non modifica nulla.
 *                                                     Con gli ambienti su Cloudflare somma anche l'altro ambiente:
 *                                                     il gigabyte gratuito di KV è per l'intero account.
 *   npm run storage:clean-preview [-- --dry-run]      DOPO il collaudo: toglie le foto di prova dall'ambiente di PROVA
 *                                                     (archivio e righe delle foto). Non esiste per l'ambiente vero.
 *
 * Nessuno di questi comandi cancella foto dell'ambiente vero. Le chiavi orfane in produzione vengono solo segnalate.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditStorage, describeAudit, type KvKey, type PhotoRow, type StorageAudit, type TombRow } from '../lib/storage-audit';
import { Fail, confirm, d1All, d1File, envConfig, hasSchema, isConfigured, kvGet, main, parseArgs, readConfig, requireConfigured, storeFlags, wrangler, wranglerError, type Target } from './lib';

const KV_FREE_BYTES = 1_000_000_000;
const mb = (n: number) => `${(n / 1_000_000).toFixed(n < 10_000_000 ? 2 : 0)} MB`;

function listKeys(t: Target): KvKey[] {
  const r = wrangler(['kv', 'key', 'list', '--binding', 'PHOTOS', '--prefix', 'photo/', ...storeFlags(t)]);
  if (r.status !== 0) throw new Fail(`Non riesco a leggere l'elenco dell'archivio foto (${t.label}):\n  ${wranglerError(r)}`);
  const text = r.stdout.toString('utf8');
  const at = text.indexOf('[');
  return at < 0 ? [] : (JSON.parse(text.slice(at)) as KvKey[]);
}

async function audit(t: Target, measureOrphans: boolean): Promise<StorageAudit> {
  const kv = listKeys(t);
  let photos: PhotoRow[] = [];
  let tombs: TombRow[] = [];
  if (hasSchema(t)) {
    const hasBytes = d1All(t, "SELECT count(*) AS n FROM pragma_table_info('photo_tombstones') WHERE name = 'bytes'")[0]?.[0]?.n === 1;
    const res = d1All(t, `SELECT storage_key, status, bytes FROM diary_photos; SELECT storage_key, ${hasBytes ? 'bytes' : '0 AS bytes'} FROM photo_tombstones`);
    photos = (res[0] ?? []) as unknown as PhotoRow[];
    tombs = (res[1] ?? []) as unknown as TombRow[];
  }
  let a = auditStorage(kv, photos, tombs);
  if (measureOrphans && a.orphans.unknown.length) {
    // Poche e rare: si scaricano solo per pesarle (fino a 50), senza salvarle da nessuna parte.
    const sizes = new Map<string, number>();
    for (const key of a.orphans.unknown.slice(0, 50)) {
      const data = await kvGet(t, key);
      if (data) sizes.set(key, data.length);
    }
    a = auditStorage(kv, photos, tombs, sizes);
  }
  return a;
}

const other = (t: Target): Target | null =>
  t.name === 'preview'
    ? { name: 'production', remote: true, label: 'PRODUZIONE (pastata)' }
    : t.name === 'production'
      ? { name: 'preview', remote: true, label: 'PROVA (pastata-prova)' }
      : null;

async function runAudit(t: Target): Promise<void> {
  requireConfigured(t);
  const a = await audit(t, true);
  console.log(describeAudit(a, t.label).join('\n'));
  if (a.orphans.count) {
    console.log(`\n  Chiavi orfane${a.orphans.count > 10 ? ' (prime 10)' : ''}:\n    ${a.orphans.keys.slice(0, 10).join('\n    ')}`);
    console.log(
      t.name === 'production'
        ? '  In produzione non le cancello: potrebbero essere foto vere rimaste senza riga dopo un ripristino del database.\n  Fai prima un backup (npm run backup:export) e leggi docs/DISASTER_RECOVERY.md, «Foto orfane».'
        : '  In questo ambiente si tolgono con: npm run storage:clean-preview',
    );
  }
  const o = other(t);
  if (o) {
    console.log('\nQuota gratuita di KV: 1 GB per l’intero account (prova + vero insieme).');
    if (isConfigured(o)) {
      const b = await audit(o, false);
      const total = a.kvBytes + b.kvBytes;
      console.log(`  ${t.label}: ${mb(a.kvBytes)} · ${o.label}: ${mb(b.kvBytes)}${b.orphans.unknown.length ? ` (+ ${b.orphans.unknown.length} file di dimensione ignota)` : ''}`);
      console.log(`  Totale: ${mb(total)} su ${mb(KV_FREE_BYTES)} (${Math.round((total / KV_FREE_BYTES) * 100)}%).`);
      if (t.name === 'production' && b.kvKeys) console.log('  L’ambiente di prova occupa spazio dello stesso gigabyte: dopo il collaudo svuotalo con npm run storage:clean-preview');
    } else console.log(`  ${o.label} non è ancora collegato: conta solo questo ambiente (${mb(a.kvBytes)}).`);
    console.log('  L’elenco di KV può essere in ritardo di circa un minuto rispetto alle ultime modifiche.');
  }
  if (a.missing.length) throw new Fail('Ci sono foto attive senza byte nell’archivio (vedi sopra).');
}

async function cleanPreview(args: ReturnType<typeof parseArgs>): Promise<void> {
  if (args.target.name === 'production') throw new Fail('Questo comando esiste solo per l’ambiente di PROVA: sull’ambiente vero non si cancella nulla da qui.');
  // Senza opzioni il bersaglio è l'ambiente di prova su Cloudflare; --local serve solo a provare il comando sul computer.
  const t: Target = args.target.name === 'local' && args.flags.has('local') ? args.target : { name: 'preview', remote: true, label: 'PROVA (pastata-prova)' };
  requireConfigured(t);
  if (t.remote) {
    const cfg = readConfig();
    const prev = envConfig(t, cfg);
    const prod = cfg.env.production;
    if (prev.name === prod.name || prev.kv_namespaces[0]?.id === prod.kv_namespaces[0]?.id || prev.d1_databases[0]?.database_id === prod.d1_databases[0]?.database_id)
      throw new Fail('In wrangler.jsonc l’ambiente di prova e quello vero puntano allo stesso Worker, database o archivio: mi fermo, non cancello nulla.');
  }
  const keys = listKeys(t).map((k) => k.name);
  const schema = hasSchema(t);
  const rows = schema ? d1All(t, 'SELECT (SELECT count(*) FROM diary_photos) AS photos, (SELECT count(*) FROM photo_tombstones) AS tombs')[0]?.[0] : undefined;
  console.log(`Ambiente: ${t.label}`);
  console.log(`  File nell'archivio foto: ${keys.length} · righe di foto nel database: ${rows?.photos ?? 0} · cancellazioni in elenco: ${rows?.tombs ?? 0}`);
  if (!keys.length && !Number(rows?.photos ?? 0) && !Number(rows?.tombs ?? 0)) return console.log('✔ Non c’è nulla da pulire.');
  if (keys.length > 900) throw new Fail(`Ci sono ${keys.length} file: il piano gratuito permette 1.000 cancellazioni al giorno per tutto l’account. Non procedo in automatico.`);
  if (args.flags.has('dry-run')) return console.log('Prova: non ho cancellato nulla.');
  await confirm(args, 'Sto per togliere TUTTE le foto dell’ambiente di PROVA (i file e le loro righe). Pastate, voti, utenti e codici di prova restano. L’ambiente vero non viene toccato.', 'svuota');
  if (keys.length) {
    const dir = mkdtempSync(join(tmpdir(), 'pastata-kv-'));
    try {
      const file = join(dir, 'chiavi.json');
      writeFileSync(file, JSON.stringify(keys), 'utf8');
      const r = wrangler(['kv', 'bulk', 'delete', file, '--force', '--binding', 'PHOTOS', ...storeFlags(t)]);
      if (r.status !== 0) throw new Fail(`Non riesco a cancellare i file dall'archivio di prova:\n  ${wranglerError(r)}\n  Il database non è stato toccato: puoi rilanciare il comando.`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // Prima le righe delle foto (il database annota le chiavi da cancellare), poi quell'elenco: i file sono già stati tolti.
  if (schema) d1File(t, 'DELETE FROM diary_photos;\nDELETE FROM photo_tombstones;');
  console.log(`✔ Ambiente di prova svuotato dalle foto: ${keys.length} file tolti. Controllo: npm run storage:audit -- --preview`);
}

main(async () => {
  const args = parseArgs();
  const cmd = args.positionals[0];
  if (cmd === 'audit') return runAudit(args.target);
  if (cmd === 'clean-preview') return cleanPreview(args);
  throw new Fail('Uso: npm run storage:audit -- [--preview|--production]   ·   npm run storage:clean-preview [-- --dry-run]');
});
