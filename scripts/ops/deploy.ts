/**
 * `npm run deploy:preview` · `npm run deploy:production`   (il sito viene prima compilato da `npm run build`)
 *
 * In ordine (scripts/ops/deploy-flow.ts): annota la versione online, applica le migrazioni mancanti, controlla che
 * il catalogo nuovo non copra una ricetta creata nell'app (stesso identificativo: in quel caso si ferma senza
 * pubblicare), pubblica il Worker (sito + API), controlla dall'esterno. Se dopo la pubblicazione qualcosa che prima funzionava non funziona più,
 * torna da solo alla versione precedente del Worker, quando è sicuro farlo: mai a una versione anteriore agli account
 * personali (schema 0005), che mostrerebbe i diari privati. I dati non si toccano mai.
 * La produzione chiede una conferma scritta.
 *
 * `--dry-run`      compila e controlla il pacchetto senza pubblicare nulla (non serve l'accesso a Cloudflare).
 * `--no-rollback`  non tornare indietro da solo se i controlli falliscono (per indagare su una versione rotta).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrationCompat, schemaOfMessage } from '../lib/migrations';
import { runDeploy, type DeployIO } from './deploy-flow';
import { healthCheck } from './health';
import { Fail, REPO, confirm, d1, envConfig, main, parseArgs, requireConfigured, wrangler, wranglerError, type Target } from './lib';

const MIGRATIONS = join(REPO, 'worker', 'migrations');

/** I comandi veri dietro la sequenza di pubblicazione. */
function realIO(t: Target): DeployIO {
  const env = ['--env', t.name];
  return {
    log: (line) => console.log(line),
    now: () => new Date().toISOString(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    currentVersion: () => {
      const r = wrangler(['deployments', 'status', ...env, '--json']);
      const text = r.stdout.toString('utf8');
      if (r.status !== 0) {
        // Worker mai pubblicato: non c'è una versione precedente.
        if (/no deployments|does not exist|not found|10007|10090/i.test(text + r.stderr)) return null;
        throw new Fail(`Non riesco a leggere la versione online:\n  ${wranglerError(r)}`);
      }
      const at = text.indexOf('{');
      const dep = JSON.parse(at >= 0 ? text.slice(at) : '{}') as { versions?: { version_id: string; percentage: number }[] };
      const top = [...(dep.versions ?? [])].sort((a, b) => b.percentage - a.percentage)[0];
      if (!top) return null;
      // L'etichetta messa da questo script (versionMessage) dice con quale schema è stata pubblicata quella versione.
      const v = wrangler(['versions', 'view', top.version_id, ...env, '--json']);
      let schema: string | null = null;
      if (v.status === 0) {
        try {
          const vt = v.stdout.toString('utf8');
          schema = schemaOfMessage((JSON.parse(vt.slice(vt.indexOf('{'))) as { annotations?: Record<string, string> }).annotations?.['workers/message']);
        } catch {
          /* etichetta illeggibile: lo schema resta sconosciuto, quindi niente ritorno automatico */
        }
      }
      return { id: top.version_id, schema };
    },
    pendingMigrations: () => {
      const r = wrangler(['d1', 'migrations', 'list', 'DB', ...env, '--remote']);
      if (r.status !== 0) throw new Fail(`Non riesco a leggere lo stato delle migrazioni:\n  ${wranglerError(r)}`);
      const files = [...new Set(r.stdout.toString('utf8').match(/\b\d{4}_[A-Za-z0-9_-]+\.sql\b/g) ?? [])].sort();
      return files.map((file) => ({ file, compat: migrationCompat(readFileSync(join(MIGRATIONS, file), 'utf8')) }));
    },
    applyMigrations: () => {
      const r = wrangler(['d1', 'migrations', 'apply', 'DB', ...env, '--remote'], { inherit: true });
      if (r.status !== 0) throw new Error('leggi il messaggio qui sopra.');
    },
    query: (sql) => d1(t, sql),
    publish: (message) => {
      const dep = wrangler(['deploy', ...env, '--message', message]);
      const output = dep.stdout.toString('utf8');
      if (dep.status !== 0) {
        const text = output + dep.stderr;
        if (/workers\.dev subdomain|register a workers\.dev/i.test(text))
          throw new Error('Il tuo account Cloudflare non ha ancora un indirizzo workers.dev.\n  Apri https://dash.cloudflare.com → Workers & Pages: la prima volta ti fa scegliere il nome (es. «tuonome»). Poi rilancia questo comando.');
        if (/Authentication error|not authenticated|10000/i.test(text)) throw new Error('Cloudflare non riconosce l’accesso.\n  Esegui: npm run cloudflare:login  (su GitHub: controlla il token e l’ID dell’account).');
        throw new Error(`Pubblicazione non riuscita:\n  ${wranglerError(dep)}`);
      }
      return { url: /https:\/\/[a-z0-9.-]+\.workers\.dev/.exec(output)?.[0] };
    },
    // wrangler chiede conferma solo in una finestra interattiva: con CI=1 (impostato sotto) procede da solo.
    rollback: (versionId, reason) => {
      const r = wrangler(['rollback', versionId, ...env, '--message', reason, '--yes']);
      if (r.status !== 0) throw new Error(wranglerError(r));
    },
    health: (url, expectCatalog) => healthCheck(url, expectCatalog),
  };
}

const list = (checks: { what: string; note?: string }[]) => checks.map((c) => `${c.what}${c.note ? ` (${c.note})` : ''}`).join('\n  - ');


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
  if (t.name === 'production') await confirm(args, 'Sto per PUBBLICARE la versione vera del sito (www.pastata.it).', 'pubblica');
  console.log(`Deploy su: ${t.label}\n`);

  process.env.CI = process.env.CI ?? '1';
  const catalog = JSON.parse(readFileSync(join(REPO, 'worker', 'static-catalog.json'), 'utf8')) as { version: string; activeIds: string[]; archivedIds: string[] };
  const schema = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort().at(-1)?.slice(0, 4) ?? '0000';
  const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO });
  const commit = git.status === 0 ? git.stdout.toString().trim() : undefined;
  const origin = (envConfig(t).vars?.APP_ORIGINS ?? '').split(',')[0]!.trim();

  const res = await runDeploy(realIO(t), { list: catalog, schema, commit, url: origin || undefined, autoRollback: !args.flags.has('no-rollback') });
  const manual = (previous: string | null, unsafe: string | null = null) =>
    [
      'Cosa puoi fare (i dati non sono stati toccati):',
      `  1. aspettare e ricontrollare:  npm run health:check -- ${origin || '<indirizzo del sito>'}`,
      '     Se hai appena collegato il dominio è normale: il certificato può richiedere 5–15 minuti. Non tornare indietro.',
      unsafe
        ? `  2. correggere e ripubblicare. NON usare «wrangler rollback»: ${unsafe}`
        : previous
          ? `  2. tornare alla versione di prima:  npx wrangler rollback ${previous} --env ${t.name}`
          : '  2. correggere e ripubblicare: non esiste una versione precedente a cui tornare',
      '  3. la procedura completa è in docs/DISASTER_RECOVERY.md (§3, «Una pubblicazione ha rotto qualcosa»).',
    ].join('\n');

  switch (res.status) {
    case 'published':
      console.log(
        !res.url
          ? '\n✔ Pubblicato. (Non conosco l’indirizzo: controlla con npm run health:check -- <indirizzo>.)'
          : res.missing.length
            ? `\nIl sito risponde. Mancano ancora i segreti (${res.missing.map((c) => c.what).join('; ')}):\n  npm run cloudflare:secrets -- --${t.name}`
            : '\n✔ Controlli superati: sito, API, database e foto rispondono.',
      );
      return;
    case 'refused':
      throw new Fail(`NON ho pubblicato: il catalogo nuovo va in conflitto con ricette create nell’app.\n  ${res.reason}\n  Online è rimasta la versione precedente.`);
    case 'not_published':
      throw new Fail(`NON ho pubblicato. ${res.reason}`);
    case 'rolled_back': {
      const still = res.after?.filter((c) => !c.ok && !/Google/.test(c.what)) ?? [];
      throw new Fail(
        `La versione nuova non superava i controlli:\n  - ${list(res.failed)}\n` +
          `Sono TORNATO alla versione precedente (${res.to}). I dati non sono stati toccati.\n` +
          (still.length ? `Attenzione: anche la versione precedente ora non supera:\n  - ${list(still)}\n${manual(null)}` : '✔ La versione precedente risponde di nuovo. Correggi il problema e ripubblica quando vuoi.'),
      );
    }
    case 'unhealthy':
      throw new Fail(`Pubblicato, ma alcuni controlli non passano:\n  - ${list(res.failed)}\nNon sono tornato indietro da solo: ${res.why}.\n${manual(res.previous, res.unsafe)}`);
  }
});
