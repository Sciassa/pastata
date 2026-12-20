/**
 * `npm run owner:bootstrap -- --preview|--production --email tuo@gmail.com`
 *
 * Prepara il PRIMO proprietario: registra un invito «owner» per quell'indirizzo Google.
 * Nessuno diventa proprietario da solo: serve questo comando (quindi l'accesso all'account Cloudflare)
 * e poi un accesso al sito con quell'account Google.
 *
 * - Se un proprietario esiste già il comando si rifiuta: è il modo in cui il bootstrap «si spegne».
 *   Solo per un recupero d'emergenza (proprietario che ha perso l'account Google) esiste --force.
 * - `--cancel` ritira gli inviti da proprietario non ancora usati.
 */
import { Fail, confirm, d1, main, nowIso, parseArgs, q, requireConfigured, requireSchema } from './lib';

const EMAIL_RE = /^[^\s@']{1,64}@[^\s@']{1,255}\.[a-z]{2,24}$/;

main(async () => {
  const args = parseArgs();
  const t = args.target;
  requireConfigured(t);
  requireSchema(t);
  console.log(`Ambiente: ${t.label}`);

  if (args.flags.has('cancel')) {
    const pending = d1(t, "SELECT count(*) AS n FROM invites WHERE role = 'owner' AND accepted_at IS NULL")[0]?.n ?? 0;
    d1(t, "DELETE FROM invites WHERE role = 'owner' AND accepted_at IS NULL");
    console.log(`✔ Inviti da proprietario ritirati: ${pending}.`);
    return;
  }

  const email = (args.values.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Fail('Indica l’indirizzo Google del primo proprietario: --email nome@gmail.com');
  const owners = Number(d1(t, "SELECT count(*) AS n FROM members WHERE role = 'owner'")[0]?.n ?? 0);
  if (owners > 0 && !args.flags.has('force'))
    throw new Fail(
      'Un proprietario esiste già: il primo avvio è concluso e questo comando è spento.\n  I ruoli ora si gestiscono dal pannello del sito (Persone). Recupero d’emergenza: vedi docs/DISASTER_RECOVERY.md.',
    );
  if (owners > 0)
    await confirm(args, `ATTENZIONE: esiste già un proprietario. Con --force ${email} diventerà un SECONDO proprietario al suo prossimo accesso.\nUsalo solo se il proprietario ha perso il suo account Google.`, 'recupero');
  else if (t.name === 'production') await confirm(args, `${email} diventerà proprietario del ricettario VERO al suo primo accesso.`, 'proprietario');

  const now = nowIso();
  d1(
    t,
    `INSERT INTO invites (email, role, created_at) VALUES (${q(email)}, 'owner', ${q(now)})
     ON CONFLICT (email) DO UPDATE SET role = 'owner', accepted_at = NULL, accepted_by = NULL, created_at = excluded.created_at;
     INSERT INTO audit_log (at, actor, action, detail) VALUES (${q(now)}, NULL, ${q(owners > 0 ? 'owner.recovery.cli' : 'owner.bootstrap.cli')}, NULL)`,
  );
  // Se quell'account era già entrato come ospite, al prossimo accesso l'invito lo promuove.
  console.log(`✔ Invito da proprietario registrato per ${email}.`);
  console.log('  Ora apri il sito, scegli «Accedi con Google» con quell’account: entrerai come proprietario.');
});
