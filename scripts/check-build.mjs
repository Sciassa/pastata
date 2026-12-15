#!/usr/bin/env node
/**
 * Controllo del build prima della pubblicazione. Uso: node scripts/check-build.mjs <cartella> <demo|live>
 *
 * Fallisce (exit 1) se nel build trova:
 * - fotografie JPEG o file "privati" (le foto vere non devono mai finire in un build pubblico);
 * - segreti: chiavi service_role, chiavi segrete Supabase, token GitHub/AWS, chiavi private, email personali;
 * - demo: qualunque traccia di Supabase o del backend di test, CSP/noindex mancanti, PWA senza scope /pastata/;
 * - live: codice della demo o del backend di test.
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
  [/SUPABASE_SERVICE_ROLE_KEY/, 'nome della variabile service role'],
  [/gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/, 'token GitHub'],
  [/AKIA[0-9A-Z]{16}/, 'chiave AWS'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'chiave privata'],
  [/[A-Za-z0-9._%+-]+@(gmail|googlemail|icloud|hotmail|outlook|yahoo|libero)\.[a-z]{2,}/i, 'indirizzo email personale'],
];
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;

const texts = files.filter((f) => TEXT.test(f)).map((f) => [relative(dir, f), readFileSync(f, 'utf8')]);
for (const [rel, src] of texts) {
  for (const [re, what] of SECRET_PATTERNS) if (re.test(src)) fail(`${what} in ${rel}`);
  for (const m of src.matchAll(JWT)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
      if (payload.role !== 'anon') fail(`JWT con ruolo "${payload.role}" in ${rel}`);
      else if (mode === 'demo') fail(`chiave Supabase (anon) nel build demo: ${rel}`);
    } catch {
      /* non è un JWT */
    }
  }
}

const all = texts.map(([, s]) => s).join('\n');

// 3. Niente importi in euro (M04): il listino interno e il report dei costi restano fuori dal bundle.
if (/eur_for_2|first_shopping_eur|perKg/.test(all)) fail('dati di prezzo del listino interno nel build');
const has = (re) => re.test(all);
const E2E_MARKERS = [/__pastataE2E/, /pastata:e2e-db/];

if (mode === 'demo') {
  if (has(/[a-z0-9-]+\.supabase\.co(?![a-z])/i)) fail('il build demo contiene un indirizzo di progetto supabase.co');
  if (has(/GoTrueClient|PostgrestClient|supabase-js/)) fail('il build demo contiene la libreria Supabase');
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
  const man = JSON.parse(readFileSync(join(dir, 'manifest.webmanifest'), 'utf8'));
  if (man.scope !== '/') fail('manifest live: scope deve essere /');
}

if (problems.length) {
  console.error(`check-build (${mode}): ${problems.length} problemi`);
  for (const p of problems) console.error('  ✗ ' + p);
  process.exit(1);
}
console.log(`check-build (${mode}): ok — ${files.length} file controllati, nessuna foto, nessun segreto${mode === 'demo' ? ', nessuna traccia di Supabase' : ', nessun codice demo'}.`);
