/**
 * `npm run cloudflare:setup -- --preview|--production`
 *   Crea (solo se non esistono già) il database D1 e l'archivio KV dell'ambiente e scrive i loro
 *   identificativi in wrangler.jsonc. Gli identificativi non sono segreti: vanno salvati su GitHub con un commit.
 *
 * `npm run cloudflare:domain -- --production --domain www.esempio.it`
 *   Collega il Worker al dominio definitivo: indirizzo unico ammesso per l'API, niente più indirizzo workers.dev.
 *   Vale dal deploy successivo. `--domain none` torna all'indirizzo workers.dev.
 *   Con `--keep-workers-dev https://pastata.<nome>.workers.dev` restano validi entrambi gli indirizzi
 *   (serve solo se un QR già stampato punta all'indirizzo workers.dev).
 *
 * Entrambi si possono rilanciare: non creano doppioni e non cancellano nulla.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { CONFIG_PATH, Fail, envConfig, main, parseArgs, readConfig, setInEnvBlock, wrangler, wranglerError, type Target } from './lib';

const KV_TITLE = { preview: 'pastata-prova-foto', production: 'pastata-foto' } as const;

function jsonAfter(stdout: Buffer, open: '[' | '{'): unknown {
  const text = stdout.toString('utf8');
  const at = text.indexOf(open);
  if (at < 0) throw new Fail('Risposta inattesa da Cloudflare.');
  return JSON.parse(text.slice(at));
}

function requireLogin(): void {
  const who = wrangler(['whoami']);
  if (who.status !== 0 || /not authenticated|You are not/i.test(who.stdout.toString() + who.stderr))
    throw new Fail('Non hai ancora fatto l’accesso a Cloudflare.\n  Esegui prima: npm run cloudflare:login');
}

function findDb(name: string): string | null {
  const r = wrangler(['d1', 'list', '--json']);
  if (r.status !== 0) throw new Fail(`Non riesco a leggere i database:\n  ${wranglerError(r)}`);
  const list = jsonAfter(r.stdout, '[') as { name: string; uuid: string }[];
  return list.find((d) => d.name === name)?.uuid ?? null;
}

function findKv(title: string): string | null {
  const r = wrangler(['kv', 'namespace', 'list']);
  if (r.status !== 0) throw new Fail(`Non riesco a leggere gli archivi:\n  ${wranglerError(r)}`);
  const list = jsonAfter(r.stdout, '[') as { id: string; title: string }[];
  return list.find((n) => n.title === title || n.title.endsWith(`-${title}`))?.id ?? null;
}

function setup(t: Target & { name: 'preview' | 'production' }): void {
  requireLogin();
  const cfg = envConfig(t, readConfig());
  const dbName = cfg.d1_databases[0]!.database_name;

  let dbId = findDb(dbName);
  if (dbId) console.log(`✔ Il database «${dbName}» esiste già: lo riuso.`);
  else {
    const r = wrangler(['d1', 'create', dbName, '--location', 'weur']);
    if (r.status !== 0) throw new Fail(`Non riesco a creare il database:\n  ${wranglerError(r)}`);
    dbId = findDb(dbName);
    if (!dbId) throw new Fail('Database creato ma non lo ritrovo nell’elenco: rilancia il comando tra un minuto.');
    console.log(`✔ Creato il database «${dbName}» (Europa occidentale).`);
  }

  const title = KV_TITLE[t.name];
  let kvId = findKv(title);
  if (kvId) console.log(`✔ L'archivio foto «${title}» esiste già: lo riuso.`);
  else {
    const r = wrangler(['kv', 'namespace', 'create', title]);
    if (r.status !== 0) throw new Fail(`Non riesco a creare l'archivio foto:\n  ${wranglerError(r)}`);
    kvId = findKv(title);
    if (!kvId) throw new Fail('Archivio creato ma non lo ritrovo nell’elenco: rilancia il comando tra un minuto.');
    console.log(`✔ Creato l'archivio foto «${title}».`);
  }

  let src = readFileSync(CONFIG_PATH, 'utf8');
  src = setInEnvBlock(src, t.name, /"database_id": "[^"]*"/, `"database_id": "${dbId}"`);
  src = setInEnvBlock(src, t.name, /("kv_namespaces": \[\{ "binding": "PHOTOS", "id": )"[^"]*"/, `$1"${kvId}"`);
  writeFileSync(CONFIG_PATH, src);
  const check = envConfig(t, readConfig());
  if (check.d1_databases[0]!.database_id !== dbId || check.kv_namespaces[0]!.id !== kvId) throw new Fail('wrangler.jsonc non si è aggiornato come previsto: non toccarlo a mano e segnalalo.');
  console.log(`✔ wrangler.jsonc aggiornato per l'ambiente ${t.label}.`);
  console.log(`\nProssimi passi:\n  npm run db:migrate:remote -- --${t.name}\n  npm run deploy:${t.name}`);
}

const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

function domain(t: Target & { name: 'preview' | 'production' }, value: string, keep: string | undefined): void {
  let src = readFileSync(CONFIG_PATH, 'utf8');
  const off = value === 'none';
  if (!off && !DOMAIN_RE.test(value)) throw new Fail(`«${value}» non è un nome di dominio valido (esempio: www.esempio.it, senza https://).`);
  if (keep !== undefined && !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(keep))
    throw new Fail('Con --keep-workers-dev indica l’indirizzo workers.dev completo, per esempio https://pastata.tuonome.workers.dev');
  const origins = off ? '' : [`https://${value}`, ...(keep ? [keep] : [])].join(',');
  src = setInEnvBlock(src, t.name, /"APP_ORIGINS": "[^"]*"/, `"APP_ORIGINS": "${origins}"`);
  // Con il dominio vero l'indirizzo workers.dev si spegne (un solo indirizzo), a meno che non serva tenerlo:
  // per esempio se il QR già stampato punta lì.
  src = setInEnvBlock(
    src,
    t.name,
    /"workers_dev": (true|false),(\s*"routes": \[[^\]]*\],)?/,
    off ? '"workers_dev": true,' : `"workers_dev": ${keep ? 'true' : 'false'},\n      "routes": [{ "pattern": "${value}", "custom_domain": true }],`,
  );
  writeFileSync(CONFIG_PATH, src);
  const check = envConfig(t, readConfig());
  if ((check.vars?.APP_ORIGINS ?? '') !== origins) throw new Fail('wrangler.jsonc non si è aggiornato come previsto.');
  console.log(off ? `✔ ${t.label}: tolto il dominio, torna l'indirizzo workers.dev.` : `✔ ${t.label}: il sito risponderà su https://${value}${keep ? ` e continuerà a rispondere su ${keep}` : ' (e solo lì)'}`);
  console.log(`  Vale dal prossimo deploy: npm run deploy:${t.name}`);
}

main(async () => {
  const args = parseArgs();
  const t = args.target;
  if (t.name === 'local') throw new Fail('Indica l’ambiente: --preview (prova) oppure --production (vero).');
  const d = args.values.get('domain');
  if (args.positionals[0] === 'domain') {
    if (!d) throw new Fail('Indica il dominio: --domain www.esempio.it');
    domain(t as Target & { name: 'preview' | 'production' }, d.toLowerCase(), args.values.get('keep-workers-dev')?.toLowerCase().replace(/\/$/, ''));
  } else setup(t as Target & { name: 'preview' | 'production' });
});
