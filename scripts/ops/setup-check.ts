/**
 * `npm run setup:check` — controlla che il computer e il progetto siano pronti, senza cambiare nulla.
 * Non mostra mai segreti: dice solo se una cosa c'è o manca, e quale comando la sistema.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, envConfig, isConfigured, main, readConfig, wrangler, type Target } from './lib';

const rows: [string, boolean | null, string][] = [];
const add = (what: string, ok: boolean | null, hint = '') => rows.push([what, ok, hint]);

main(async () => {
  const [major, minor] = process.versions.node.split('.').map(Number) as [number, number];
  add(`Node.js ${process.versions.node}`, major > 22 || (major === 22 && minor >= 19), 'serve la versione 22.19 o più recente: https://nodejs.org (LTS)');
  add('Dipendenze installate (node_modules)', existsSync(join(REPO, 'node_modules', 'wrangler')), 'esegui: npm install');
  add('Catalogo ricette (data/recipes.json)', existsSync(join(REPO, 'data', 'recipes.json')), 'il repository è incompleto: riscaricalo');
  add('Sito compilato (dist/)', existsSync(join(REPO, 'dist', 'index.html')) ? true : null, 'si crea da solo con npm run deploy:preview');
  add('Segreti locali (.dev.vars)', existsSync(join(REPO, '.dev.vars')) ? true : null, 'solo per provare sul computer: npm run setup:local');
  add('Foto della Pastata #001 (private/pastata-001.jpg)', existsSync(join(REPO, 'private', 'pastata-001.jpg')) ? true : null, 'copiala in private/ quando vuoi importarla (git la ignora)');

  let logged = false;
  if (existsSync(join(REPO, 'node_modules', 'wrangler'))) {
    const who = wrangler(['whoami']);
    logged = who.status === 0 && !/not authenticated|You are not/i.test(who.stdout.toString() + who.stderr);
    add('Accesso a Cloudflare', logged, 'esegui: npm run cloudflare:login');
  }
  const cfg = readConfig();
  for (const name of ['preview', 'production'] as const) {
    const t: Target = { name, remote: true, label: name === 'preview' ? 'prova' : 'produzione' };
    const ready = isConfigured(t, cfg);
    add(`Ambiente di ${t.label}: database e archivio foto collegati`, ready ? true : null, `esegui: npm run cloudflare:setup -- --${name}`);
    if (name === 'production') {
      const origins = envConfig(t, cfg).vars?.APP_ORIGINS ?? '';
      add('Produzione: indirizzo definitivo impostato', origins ? true : null, 'dopo aver collegato il dominio: npm run cloudflare:domain -- --production --domain www.<dominio>');
    }
  }

  console.log('\nPASTATA?! — controllo dell’installazione\n');
  for (const [what, ok, hint] of rows) console.log(`  ${ok === true ? '✔' : ok === null ? '·' : '✖'} ${what}${ok === true || !hint ? '' : `\n      → ${hint}`}`);
  const failed = rows.filter(([, ok]) => ok === false).length;
  console.log(failed ? `\n${failed} cose da sistemare (✖). I punti «·» sono passi non ancora fatti, non errori.` : '\nNessun errore. I punti «·» sono passi non ancora fatti.');
  if (failed) process.exit(1);
});
