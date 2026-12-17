/**
 * `npm run db:migrate:local` · `npm run db:migrate:remote -- --preview|--production`
 * Applica al database le migrazioni non ancora applicate (worker/migrations). Si può rilanciare senza danni.
 */
import { Fail, confirm, main, parseArgs, requireConfigured, wrangler } from './lib';

main(async () => {
  const args = parseArgs();
  const t = args.target;
  const wantRemote = args.positionals[0] === 'remote';
  if (wantRemote && !t.remote) throw new Fail('Indica l’ambiente: --preview (prova) oppure --production (vero).');
  if (!wantRemote && t.remote) throw new Fail('Per gli ambienti su Cloudflare usa: npm run db:migrate:remote -- --preview|--production');
  requireConfigured(t);
  if (t.name === 'production') await confirm(args, 'Sto per aggiornare lo schema del database VERO. Le migrazioni aggiungono soltanto: non cancellano dati.', 'migra');
  console.log(`Migrazioni su: ${t.label}`);
  const flags = t.remote ? ['--env', t.name, '--remote'] : ['--local', ...(t.persistTo ? ['--persist-to', t.persistTo] : [])];
  // CI=1: wrangler applica senza fermarsi a chiedere (la conferma, quando serve, l'abbiamo già chiesta qui sopra).
  process.env.CI = process.env.CI ?? '1';
  const r = wrangler(['d1', 'migrations', 'apply', 'DB', ...flags], { inherit: true });
  if (r.status !== 0) throw new Fail('Migrazioni non applicate: leggi il messaggio qui sopra. Il database è rimasto com’era.');
  console.log('✔ Schema aggiornato.');
});
