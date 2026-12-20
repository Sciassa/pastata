/**
 * `npm run health:check -- https://indirizzo-del-sito`   (oppure --production se il dominio è già impostato, o --local)
 * Controlla dall'esterno che sito e API rispondano come devono. Non serve alcun accesso e non modifica nulla.
 */
import { healthCheck } from './health';
import { Fail, envConfig, main, parseArgs } from './lib';

main(async () => {
  const args = parseArgs();
  let base = args.positionals[0] ?? '';
  if (!base && args.target.name === 'local') base = 'http://localhost:8787';
  if (!base) base = (envConfig(args.target).vars?.APP_ORIGINS ?? '').split(',')[0]!.trim();
  if (!/^https?:\/\/[^\s/]+$/.test(base.replace(/\/$/, ''))) throw new Fail('Indica l’indirizzo del sito, per esempio: npm run health:check -- https://pastata-prova.tuonome.workers.dev');
  base = base.replace(/\/$/, '');
  console.log(`Controllo di ${base}\n`);
  const checks = await healthCheck(base);
  for (const c of checks) console.log(`  ${c.ok ? '✔' : '✖'} ${c.what}${c.note ? ` (${c.note})` : ''}`);
  const bad = checks.filter((c) => !c.ok).length;
  if (bad) throw new Fail(`${bad} controlli non superati.`);
  console.log('\nTutto a posto.');
});
