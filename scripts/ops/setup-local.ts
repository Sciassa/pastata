/**
 * `npm run setup:local` — prepara la prova sul computer: segreti finti in .dev.vars e database locale.
 * Non tocca Cloudflare. Si può rilanciare: non riscrive un .dev.vars esistente.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Fail, REPO, main, wrangler, wranglerError } from './lib';

main(async () => {
  const vars = join(REPO, '.dev.vars');
  if (existsSync(vars)) console.log('✔ .dev.vars esiste già: lo lascio com’è.');
  else {
    const secret = () => randomBytes(32).toString('base64url');
    writeFileSync(
      vars,
      [
        '# Segreti SOLO per la prova sul computer (file ignorato da git). Generato da `npm run setup:local`.',
        '# Accesso finto: `npm run dev:oidc` simula Google con account di prova. Per usare Google vero in locale,',
        '# togli OIDC_TEST_ISSUER e compila GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET.',
        'OIDC_TEST_ISSUER=http://localhost:8790',
        'GOOGLE_CLIENT_ID=pastata-locale',
        'GOOGLE_CLIENT_SECRET=pastata-locale',
        `SESSION_SECRET=${secret()}`,
        `GIFT_PEPPER=${secret()}`,
        '',
      ].join('\n'),
    );
    console.log('✔ Creato .dev.vars con segreti casuali validi solo su questo computer.');
  }
  const r = wrangler(['d1', 'migrations', 'apply', 'DB', '--local']);
  if (r.status !== 0) throw new Fail(`Non riesco a preparare il database locale:\n  ${wranglerError(r)}`);
  console.log('✔ Database locale pronto (migrazioni applicate).');
  console.log('\nPer provare: in tre finestre del terminale\n  npm run dev:oidc\n  npm run dev:api\n  npm run dev\npoi apri http://localhost:5173');
});
