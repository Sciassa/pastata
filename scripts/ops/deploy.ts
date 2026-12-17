/**
 * `npm run deploy:preview` · `npm run deploy:production`   (il sito viene prima compilato da `npm run build`)
 *
 * In ordine: controlla la configurazione, applica le migrazioni mancanti, pubblica il Worker (sito + API),
 * poi controlla dall'esterno che risponda. La produzione chiede una conferma scritta.
 *
 * `--dry-run` compila e controlla il pacchetto senza pubblicare nulla (non serve l'accesso a Cloudflare).
 */
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { healthCheck } from './health';
import { Fail, REPO, confirm, envConfig, main, parseArgs, requireConfigured, wrangler, wranglerError } from './lib';

main(async () => {
  const args = parseArgs();
  const t = args.target;
  if (!t.remote) throw new Fail('Indica l’ambiente: --preview (prova) oppure --production (vero).');
  if (!existsSync(join(REPO, 'dist', 'index.html'))) throw new Fail('Manca il sito compilato (dist/): usa npm run deploy:preview o deploy:production, che lo compilano da soli.');

  if (args.flags.has('dry-run')) {
    const out = mkdtempSync(join(tmpdir(), 'pastata-deploy-'));
    try {
      const r = wrangler(['deploy', '--env', t.name, '--dry-run', '--outdir', out]);
      if (r.status !== 0) throw new Fail(`Il pacchetto non si compila:\n  ${wranglerError(r)}`);
      console.log(`✔ Prova di deploy riuscita per ${t.label}: il Worker si compila e la configurazione è valida. Nulla è stato pubblicato.`);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
    return;
  }

  requireConfigured(t);
  if (t.name === 'production') await confirm(args, 'Sto per PUBBLICARE la versione vera del sito (quella che aprirà Seppia).', 'pubblica');
  console.log(`Deploy su: ${t.label}\n`);

  process.env.CI = process.env.CI ?? '1';
  const mig = wrangler(['d1', 'migrations', 'apply', 'DB', '--env', t.name, '--remote'], { inherit: true });
  if (mig.status !== 0) throw new Fail('Migrazioni non applicate: mi fermo prima di pubblicare. Il sito online è rimasto com’era.');

  const dep = wrangler(['deploy', '--env', t.name]);
  const output = dep.stdout.toString('utf8');
  if (dep.status !== 0) {
    const text = output + dep.stderr;
    if (/workers\.dev subdomain|register a workers\.dev/i.test(text))
      throw new Fail('Il tuo account Cloudflare non ha ancora un indirizzo workers.dev.\n  Apri https://dash.cloudflare.com → Workers & Pages: la prima volta ti fa scegliere il nome (es. «tuonome»). Poi rilancia questo comando.');
    if (/Authentication error|not authenticated|10000/i.test(text)) throw new Fail('Cloudflare non riconosce l’accesso.\n  Esegui: npm run cloudflare:login  (su GitHub: controlla il token e l’ID dell’account).');
    throw new Fail(`Pubblicazione non riuscita:\n  ${wranglerError(dep)}`);
  }
  const origin = (envConfig(t).vars?.APP_ORIGINS ?? '').split(',')[0]!.trim();
  const url = origin || /https:\/\/[a-z0-9.-]+\.workers\.dev/.exec(output)?.[0] || '';
  console.log(`✔ Pubblicato${url ? `: ${url}` : '.'}`);
  if (!url) return;

  // Un nuovo indirizzo può metterci qualche istante a rispondere: fino a tre tentativi.
  for (let i = 0; i < 3; i++) {
    const checks = await healthCheck(url);
    const bad = checks.filter((c) => !c.ok);
    const blocking = bad.filter((c) => !/Google|Codice regalo/.test(c.what));
    if (!blocking.length) {
      console.log(bad.length ? `\nIl sito risponde. Mancano ancora i segreti (${bad.map((c) => c.what).join('; ')}):\n  npm run cloudflare:secrets -- --${t.name}` : '\n✔ Controlli superati: sito, API, database e foto rispondono.');
      return;
    }
    if (i === 2) throw new Fail(`Pubblicato, ma alcuni controlli non passano:\n  - ${blocking.map((c) => `${c.what}${c.note ? ` (${c.note})` : ''}`).join('\n  - ')}`);
    await new Promise((r) => setTimeout(r, 8000));
  }
});
