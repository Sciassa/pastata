#!/usr/bin/env node
/**
 * Controllo del build prima della pubblicazione. Uso: node scripts/check-build.mjs <cartella> <demo|live>
 *
 * Fallisce (exit 1) se nel build trova:
 * - fotografie JPEG o file "privati" (le foto vere non devono mai finire in un build pubblico);
 * - segreti: credenziali Google o Cloudflare, nomi dei segreti del server, token GitHub/AWS, chiavi private, JWT, email personali;
 * - qualunque traccia di servizi esterni di backend (Supabase): il sito parla solo con la propria API;
 * - demo: chiamate all'API vera o backend di test, CSP/noindex mancanti, PWA senza scope /pastata/;
 * - live: codice della demo o del backend di test, header di sicurezza mancanti, file di Cloudflare Pages rimasti.
 * Solo Node, nessuna dipendenza.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const [dir, mode] = process.argv.slice(2);
if (!dir || !['demo', 'live'].includes(mode)) {
  console.error('Uso: node scripts/check-build.mjs <cartella> <demo|live>');
  process.exit(2);
}

const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
})(dir);

const problems = [];
const fail = (msg) => problems.push(msg);
const TEXT = /\.(js|mjs|css|html|json|webmanifest|txt|svg|map)$/i;

// 1. Niente foto vere e niente file privati.
for (const f of files) {
  const rel = relative(dir, f);
  if (/\.(jpe?g|heic|heif)$/i.test(f)) fail(`foto JPEG/HEIC nel build: ${rel}`);
  if (/(^|\/)private(\/|$)|pastata-001\.(jpe?g|webp|png)$|whatsapp/i.test(rel)) fail(`file privato nel build: ${rel}`);
  if (/\.map$/i.test(f)) fail(`sourcemap nel build: ${rel}`);
}

// 2. Segreti e dati personali.
const SECRET_PATTERNS = [
  [/service_role/i, 'riferimento a service_role'],
  [/sb_secret_[A-Za-z0-9_-]{10,}/, 'chiave segreta Supabase'],
  [/GOCSPX-[A-Za-z0-9_-]{10,}/, 'client secret di Google'],
  [/GOOGLE_CLIENT_SECRET|SESSION_SECRET|GIFT_PEPPER|CLOUDFLARE_API_TOKEN/, 'nome di un segreto del server'],
  [/[0-9]{8,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com/, 'client ID di Google (deve stare solo nel server)'],
  [/gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/, 'token GitHub'],
  [/AKIA[0-9A-Z]{16}/, 'chiave AWS'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'chiave privata'],
  [/[A-Za-z0-9._%+-]+@(gmail|googlemail|icloud|hotmail|outlook|yahoo|libero)\.[a-z]{2,}/i, 'indirizzo email personale'],
];
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;

const texts = files.filter((f) => TEXT.test(f)).map((f) => [relative(dir, f), readFileSync(f, 'utf8')]);
for (const [rel, src] of texts) {
  for (const [re, what] of SECRET_PATTERNS) if (re.test(src)) fail(`${what} in ${rel}`);
  if (JWT.test(src)) fail(`token JWT in ${rel}`);
  JWT.lastIndex = 0;
}

const all = texts.map(([, s]) => s).join('\n');

// 3. Niente importi in euro (M04): il listino interno e il report dei costi restano fuori dal bundle.
if (/eur_for_2|first_shopping_eur|perKg/.test(all)) fail('dati di prezzo del listino interno nel build');
const has = (re) => re.test(all);
const E2E_MARKERS = [/__pastataE2E/, /pastata:e2e-db/];

// 4. Nessun backend esterno: né la demo né la versione vera parlano con Supabase.
if (has(/[a-z0-9-]+\.supabase\.co(?![a-z])/i)) fail('il build contiene un indirizzo supabase.co');
if (has(/GoTrueClient|PostgrestClient|supabase-js/)) fail('il build contiene la libreria Supabase');

const API_MARKERS = [/\/api\/auth\/login/, /x-pastata/i];
if (mode === 'demo') {
  for (const re of API_MARKERS) if (has(re)) fail(`il build demo contiene il client dell'API vera (${re})`);
  for (const re of E2E_MARKERS) if (has(re)) fail(`il build demo contiene il backend di test (${re})`);
  if (!has(/pastata-demo/)) fail('il build demo non contiene il backend demo');
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  if (!/http-equiv="Content-Security-Policy"[^>]*connect-src 'self'/.test(html)) fail('index.html demo senza CSP restrittiva nel meta tag');
  if (!/name="robots" content="noindex/.test(html)) fail('index.html demo senza noindex');
  if (/href="\/(?!pastata\/)[^"/]/.test(html) || /src="\/(?!pastata\/)[^"/]/.test(html)) fail('index.html demo con percorsi fuori da /pastata/');
  const man = JSON.parse(readFileSync(join(dir, 'manifest.webmanifest'), 'utf8'));
  if (man.scope !== '/pastata/' || man.start_url !== '/pastata/' || man.id !== '/pastata/') fail('manifest demo: id/scope/start_url devono essere /pastata/');
} else {
  if (has(/pastata-demo|demo\.invalid|Modalità demo/)) fail('il build live contiene codice della demo');
  for (const re of E2E_MARKERS) if (has(re)) fail(`il build live contiene il backend di test (${re})`);
  for (const re of API_MARKERS) if (!has(re)) fail(`il build live non contiene il client dell'API (${re})`);
  const man = JSON.parse(readFileSync(join(dir, 'manifest.webmanifest'), 'utf8'));
  if (man.scope !== '/') fail('manifest live: scope deve essere /');
  // Header dei file statici: CSP senza host esterni, pagine private non indicizzabili.
  const headersFile = files.find((f) => relative(dir, f) === '_headers');
  const headers = headersFile ? readFileSync(headersFile, 'utf8') : '';
  const csp = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? '';
  if (!csp) fail('_headers senza Content-Security-Policy');
  if (/https?:\/\//.test(csp)) fail('la CSP ammette host esterni');
  for (const d of ["default-src 'self'", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "object-src 'none'"]) if (!csp.includes(d)) fail(`CSP senza ${d}`);
  for (const path of ['/regalo', '/diario', '/admin']) if (!new RegExp(`^${path}\\*?\\n  X-Robots-Tag: noindex`, 'm').test(headers)) fail(`_headers senza noindex per ${path}`);
  if (files.some((f) => relative(dir, f) === '_redirects')) fail('_redirects nel build: le rotte dell’app le gestisce la configurazione del Worker');
  if (files.some((f) => /(^|\/)\.dev\.vars|wrangler\.jsonc?$/.test(relative(dir, f)))) fail('file di configurazione del server nel build');
}

if (problems.length) {
  console.error(`check-build (${mode}): ${problems.length} problemi`);
  for (const p of problems) console.error('  ✗ ' + p);
  process.exit(1);
}
console.log(`check-build (${mode}): ok — ${files.length} file controllati, nessuna foto, nessun segreto, nessun backend esterno${mode === 'demo' ? ', nessuna API' : ', nessun codice demo'}.`);
