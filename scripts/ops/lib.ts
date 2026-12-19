/**
 * Attrezzi comuni dei comandi operativi (npm run cloudflare:*, db:*, backup:*, gift:*, import:*).
 *
 * Tutto passa da wrangler (già installato con `npm install`): nessuna chiave amministrativa da copiare a mano,
 * l'accesso è quello di `npm run cloudflare:login`. Gli script girano uguali su Windows, macOS e Linux.
 *
 * Bersagli:
 *   --local       (predefinito) dati finti sul computer, quelli di `npm run dev:api`
 *   --preview     ambiente di prova su Cloudflare (Worker "pastata-prova")
 *   --production  ambiente vero (Worker "pastata")
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { scriptArgs } from '../lib/npm-args';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WRANGLER = join(REPO, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
export const CONFIG_PATH = join(REPO, 'wrangler.jsonc');

export type TargetName = 'local' | 'preview' | 'production';
export interface Target {
  name: TargetName;
  remote: boolean;
  /** Solo locale: cartella dei dati (per prove isolate). */
  persistTo?: string;
  /** Etichetta per i messaggi. */
  label: string;
}

export interface Args {
  target: Target;
  flags: Set<string>;
  values: Map<string, string>;
  positionals: string[];
}

const BOOLEAN_FLAGS = new Set(['photos-only', 'local', 'preview', 'production', 'dry-run', 'yes', 'force', 'cancel', 'json', 'help', 'no-rollback']);

export function parseArgs(argv: string[] = scriptArgs()): Args {
  const flags = new Set<string>();
  const values = new Map<string, string>();
  const positionals: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) {
      positionals.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    if (eq > 0) values.set(a.slice(2, eq), a.slice(eq + 1));
    else if (BOOLEAN_FLAGS.has(a.slice(2))) flags.add(a.slice(2));
    else {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Fail(`L'opzione ${a} vuole un valore.`);
      values.set(a.slice(2), v);
    }
  }
  const chosen = (['local', 'preview', 'production'] as const).filter((t) => flags.has(t));
  if (chosen.length > 1) throw new Fail('Scegli un solo ambiente: --local, --preview oppure --production.');
  const name: TargetName = chosen[0] ?? 'local';
  const persistTo = values.get('persist-to');
  if (persistTo && name !== 'local') throw new Fail('--persist-to vale solo con --local.');
  const label = name === 'local' ? 'locale (dati finti sul computer)' : name === 'preview' ? 'PROVA (pastata-prova)' : 'PRODUZIONE (pastata)';
  return { target: { name, remote: name !== 'local', persistTo, label }, flags, values, positionals };
}

/** Errore previsto: si mostra il messaggio, senza stack. */
export class Fail extends Error {}

export function main(run: () => Promise<void>): void {
  run().catch((e: unknown) => {
    if (e instanceof Fail) console.error(`\n✖ ${e.message}`);
    else console.error('\n✖ Errore inatteso:', e instanceof Error ? e.message : e);
    process.exit(1);
  });
}

// ---------------------------------------------------------------------------
// wrangler

const wranglerEnv = () => ({ ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', NO_COLOR: '1', FORCE_COLOR: '0' });

export interface RunResult {
  status: number;
  stdout: Buffer;
  stderr: string;
}

export function wrangler(args: string[], opts: { input?: string | Buffer; inherit?: boolean } = {}): RunResult {
  if (!existsSync(WRANGLER)) throw new Fail('wrangler non è installato: esegui prima `npm install`.');
  const r = spawnSync(process.execPath, [WRANGLER, ...args], {
    cwd: REPO,
    env: wranglerEnv(),
    input: opts.input,
    stdio: opts.inherit ? 'inherit' : ['pipe', 'pipe', 'pipe'],
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  });
  if (r.error) throw new Fail(`Non riesco ad avviare wrangler: ${r.error.message}`);
  return { status: r.status ?? 1, stdout: r.stdout ?? Buffer.alloc(0), stderr: (r.stderr ?? '').toString() };
}

export function wranglerAsync(args: string[]): Promise<RunResult> {
  return new Promise((done) => {
    const p = spawn(process.execPath, [WRANGLER, ...args], { cwd: REPO, env: wranglerEnv(), windowsHide: true });
    const out: Buffer[] = [];
    let err = '';
    p.stdout.on('data', (d: Buffer) => out.push(d));
    p.stderr.on('data', (d: Buffer) => (err += d.toString()));
    p.on('error', (e) => done({ status: 1, stdout: Buffer.alloc(0), stderr: e.message }));
    p.on('close', (code) => done({ status: code ?? 1, stdout: Buffer.concat(out), stderr: err }));
  });
}

/** Ultime righe utili di un errore di wrangler, senza rumore e senza dati sensibili. */
export function wranglerError(r: RunResult): string {
  const text = `${r.stderr}\n${r.stdout.toString('utf8')}`
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/Proxy environment|update available|^─|^⛅|wrangler \d/.test(l));
  return text.slice(-6).join('\n  ');
}

export function storeFlags(t: Target): string[] {
  if (t.remote) return ['--env', t.name, '--remote'];
  return ['--local', ...(t.persistTo ? ['--persist-to', resolve(t.persistTo)] : [])];
}

// ---------------------------------------------------------------------------
// Configurazione (wrangler.jsonc)

export function stripJsonc(src: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    const n = src[i + 1];
    if (inString) {
      out += c;
      if (c === '\\') out += src[++i] ?? '';
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
      out += c;
    } else if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i++;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

interface EnvConfig {
  name: string;
  vars?: Record<string, string>;
  d1_databases: { binding: string; database_name: string; database_id: string }[];
  kv_namespaces: { binding: string; id: string }[];
  routes?: unknown[];
  workers_dev?: boolean;
}
export interface WranglerConfig extends EnvConfig {
  env: Record<'preview' | 'production', EnvConfig>;
}

export const readConfig = (path = CONFIG_PATH): WranglerConfig => JSON.parse(stripJsonc(readFileSync(path, 'utf8'))) as WranglerConfig;

export const envConfig = (t: Target, cfg = readConfig()): EnvConfig => (t.name === 'local' ? cfg : cfg.env[t.name]);

const D1_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KV_ID = /^[0-9a-f]{32}$/;

export function isConfigured(t: Target, cfg = readConfig()): boolean {
  if (!t.remote) return true;
  const e = envConfig(t, cfg);
  return D1_ID.test(e.d1_databases[0]?.database_id ?? '') && KV_ID.test(e.kv_namespaces[0]?.id ?? '');
}

export function requireConfigured(t: Target): void {
  if (!isConfigured(t))
    throw new Fail(`L'ambiente ${t.label} non è ancora collegato a Cloudflare.\n  Esegui prima: npm run cloudflare:setup -- --${t.name}`);
}

/** Sostituisce il primo valore di `key` dentro il blocco dell'ambiente, lasciando intatti commenti e formattazione. */
export function setInEnvBlock(src: string, env: 'preview' | 'production', pattern: RegExp, replacement: string): string {
  const start = src.indexOf(`"${env}": {`);
  if (start < 0) throw new Fail(`Non trovo il blocco "${env}" in wrangler.jsonc.`);
  const head = src.slice(0, start);
  const tail = src.slice(start);
  if (!pattern.test(tail)) throw new Fail(`Non trovo il punto da aggiornare in wrangler.jsonc (blocco "${env}").`);
  return head + tail.replace(pattern, replacement);
}

// ---------------------------------------------------------------------------
// D1

export type Row = Record<string, string | number | null>;

/** Letterale SQL sicuro: i comandi di wrangler non hanno parametri, quindi ogni valore passa da qui. */
export function q(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Fail('Numero non valido in una query.');
    return String(v);
  }
  if (v.includes('\0')) throw new Fail('Carattere non ammesso in una query.');
  return `'${v.replace(/'/g, "''")}'`;
}

function parseD1Json(stdout: Buffer): Row[][] {
  const text = stdout.toString('utf8');
  const at = text.indexOf('[');
  if (at < 0) throw new Fail('Risposta inattesa dal database.');
  const parsed = JSON.parse(text.slice(at)) as { results?: Row[]; success?: boolean }[];
  return parsed.map((p) => p.results ?? []);
}

/** Esegue più istruzioni brevi in un solo comando e restituisce le righe di ognuna. */
export function d1All(t: Target, sql: string): Row[][] {
  const r = wrangler(['d1', 'execute', 'DB', '--json', '--command', sql, ...storeFlags(t)]);
  if (r.status !== 0) throw new Fail(`Il database (${t.label}) ha rifiutato l'operazione:\n  ${wranglerError(r)}`);
  return parseD1Json(r.stdout);
}

/** Esegue una query breve e restituisce le righe dell'ultima istruzione. */
export const d1 = (t: Target, sql: string): Row[] => d1All(t, sql).at(-1) ?? [];

/** Esegue un file SQL (istruzioni lunghe o numerose). */
export function d1File(t: Target, sql: string): void {
  const dir = mkdtempSync(join(tmpdir(), 'pastata-sql-'));
  const file = join(dir, 'run.sql');
  try {
    writeFileSync(file, sql, 'utf8');
    const r = wrangler(['d1', 'execute', 'DB', '--yes', '--file', file, ...storeFlags(t)]);
    if (r.status !== 0) throw new Fail(`Il database (${t.label}) ha rifiutato l'operazione:\n  ${wranglerError(r)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function hasSchema(t: Target): boolean {
  return d1(t, "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'diary_entries'")[0]?.n === 1;
}

export function requireSchema(t: Target): void {
  if (!hasSchema(t))
    throw new Fail(`Il database ${t.label} è vuoto: applica prima le migrazioni.\n  npm run ${t.remote ? `db:migrate:remote -- --${t.name}` : 'db:migrate:local'}`);
}

// ---------------------------------------------------------------------------
// KV

export async function kvGet(t: Target, key: string): Promise<Buffer | null> {
  const r = await wranglerAsync(['kv', 'key', 'get', key, '--binding', 'PHOTOS', ...storeFlags(t)]);
  if (r.status !== 0) {
    if (/not found|404|Value not found/i.test(r.stderr + r.stdout.toString('utf8'))) return null;
    throw new Fail(`Non riesco a leggere ${key} dall'archivio foto (${t.label}):\n  ${wranglerError(r)}`);
  }
  return r.stdout;
}

export function kvPutFile(t: Target, key: string, path: string, metadata: Record<string, string>): void {
  const r = wrangler(['kv', 'key', 'put', key, '--path', path, '--metadata', JSON.stringify(metadata), '--binding', 'PHOTOS', ...storeFlags(t)]);
  if (r.status !== 0) throw new Fail(`Non riesco a scrivere nell'archivio foto (${t.label}):\n  ${wranglerError(r)}`);
}

// ---------------------------------------------------------------------------
// Conferme

export function ask(question: string, opts: { hidden?: boolean } = {}): Promise<string> {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    if (opts.hidden && process.stdin.isTTY) {
      // Non mostra ciò che si digita o si incolla (segreti).
      const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput;
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
        if (s.includes(question)) write.call(rl, s);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (opts.hidden && process.stdin.isTTY) process.stdout.write('\n');
      done(answer.trim());
    });
  });
}

/** Per le operazioni sull'ambiente vero o che cambiano dati: si conferma scrivendo una parola. */
export async function confirm(args: Args, what: string, word: string): Promise<void> {
  if (args.flags.has('yes')) return;
  console.log(`\n${what}`);
  const answer = await ask(`Per confermare scrivi «${word}» e premi Invio: `);
  if (answer.toLowerCase() !== word.toLowerCase()) throw new Fail('Operazione annullata: non è cambiato nulla.');
}

export const nowIso = () => new Date().toISOString();
