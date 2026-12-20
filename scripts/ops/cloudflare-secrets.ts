/**
 * `npm run cloudflare:secrets -- --preview|--production`
 *
 * Carica nel Worker i quattro segreti. Non li scrive in nessun file e non li mostra mai:
 * - GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET: li incolli tu (Google Cloud Console → Google Auth Platform → Clients);
 * - SESSION_SECRET e GIFT_PEPPER: li genera lo script, casuali, solo se non ci sono già.
 *   GIFT_PEPPER non viene MAI sostituito: cambiarlo renderebbe inutilizzabile il codice regalo già stampato.
 *
 * Il Worker deve esistere: prima `npm run deploy:preview` (o deploy:production).
 */
import { randomBytes } from 'node:crypto';
import { Fail, ask, main, parseArgs, requireConfigured, wrangler, wranglerError, type Target } from './lib';

function existing(t: Target): Set<string> {
  const r = wrangler(['secret', 'list', '--env', t.name]);
  if (r.status !== 0) {
    if (/10007|not found|does not exist|doesn't exist/i.test(r.stderr + r.stdout.toString()))
      throw new Fail(`Il Worker dell'ambiente ${t.label} non esiste ancora.\n  Esegui prima: npm run deploy:${t.name}`);
    throw new Fail(`Non riesco a leggere i segreti:\n  ${wranglerError(r)}`);
  }
  const text = r.stdout.toString('utf8');
  return new Set((JSON.parse(text.slice(text.indexOf('['))) as { name: string }[]).map((s) => s.name));
}

function put(t: Target, name: string, value: string): void {
  const r = wrangler(['secret', 'put', name, '--env', t.name], { input: value });
  if (r.status !== 0) throw new Fail(`Non riesco a salvare ${name}:\n  ${wranglerError(r).replaceAll(value, '•••')}`);
  console.log(`✔ ${name} salvato.`);
}

main(async () => {
  const args = parseArgs();
  const t = args.target;
  if (!t.remote) throw new Fail('In locale i segreti stanno in .dev.vars (npm run setup:local). Qui indica --preview oppure --production.');
  requireConfigured(t);
  const have = existing(t);
  console.log(`Segreti dell'ambiente ${t.label}\n`);

  for (const name of ['SESSION_SECRET', 'GIFT_PEPPER']) {
    if (have.has(name)) console.log(`✔ ${name} c'è già: non lo tocco.`);
    else put(t, name, randomBytes(32).toString('base64url'));
  }

  const hasGoogle = have.has('GOOGLE_CLIENT_ID') && have.has('GOOGLE_CLIENT_SECRET');
  if (hasGoogle && !args.flags.has('force')) {
    console.log('✔ Le credenziali Google ci sono già. Per sostituirle rilancia con --force.');
    return;
  }
  const fromEnv = process.env.PASTATA_GOOGLE_CLIENT_ID && process.env.PASTATA_GOOGLE_CLIENT_SECRET;
  const id = (fromEnv ? process.env.PASTATA_GOOGLE_CLIENT_ID! : await ask('\nIncolla il Client ID di Google (finisce con .apps.googleusercontent.com): ')).trim();
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) throw new Fail('Non sembra un Client ID di Google: deve finire con .apps.googleusercontent.com. Non ho salvato nulla.');
  const secret = (fromEnv ? process.env.PASTATA_GOOGLE_CLIENT_SECRET! : await ask('Incolla il Client secret di Google (non verrà mostrato): ', { hidden: true })).trim();
  if (secret.length < 16 || /\s/.test(secret)) throw new Fail('Il Client secret sembra incompleto. Non ho salvato nulla.');
  put(t, 'GOOGLE_CLIENT_ID', id);
  put(t, 'GOOGLE_CLIENT_SECRET', secret);
  console.log(`\nFatto. Controlla con: npm run health:check -- --${t.name}`);
});
