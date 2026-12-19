/**
 * `npm run account:relink -- --preview|--production --email persona@gmail.com`
 *
 * Solo per un caso raro, dopo aver SOSTITUITO le credenziali Google (docs/GOOGLE_OAUTH_RECOVERY.md): una persona
 * entra e il sito non la riconosce più (profilo nuovo e vuoto, ruolo sparito). Il comando rimette l'identificativo
 * nuovo sul profilo di prima: diario, foto, preferiti, ruolo e proprietà restano dove sono. Non sposta dati.
 * Serve l'accesso all'account Cloudflare; chiede sempre conferma; `--dry-run` mostra soltanto cosa farebbe.
 */
import { candidatesSql, planRelink, relinkSql, type Candidate } from '../lib/relink';
import { Fail, confirm, d1, d1File, main, nowIso, parseArgs, requireConfigured, requireSchema } from './lib';

const EMAIL_RE = /^[^\s@']{1,64}@[^\s@']{1,255}\.[a-z]{2,24}$/;

main(async () => {
  const args = parseArgs();
  const t = args.target;
  requireConfigured(t);
  requireSchema(t);
  const email = (args.values.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Fail('Indica l’indirizzo Google della persona: --email nome@gmail.com');
  console.log(`Ambiente: ${t.label}`);
  const rows = d1(t, candidatesSql(email)) as unknown as Candidate[];
  for (const r of rows) console.log(`  profilo del ${r.created_at.slice(0, 10)} · ultimo accesso ${r.last_login_at.slice(0, 10)} · ruolo: ${r.role ?? 'nessuno'} · contenuti collegati: ${r.data}`);
  const plan = planRelink(rows);
  if (!plan.ok) throw new Fail(plan.reason);
  console.log(`\nIl profilo del ${plan.old.created_at.slice(0, 10)} (${plan.old.role ?? 'senza ruolo'}, ${plan.old.data} contenuti) riceverà l'identificativo Google del profilo vuoto del ${plan.fresh.created_at.slice(0, 10)}, che viene tolto.`);
  if (args.flags.has('dry-run')) return console.log('Prova: non ho cambiato nulla.');
  await confirm(args, `Sto per ricollegare ${email} al suo profilo di prima in ${t.label}. Dovrà rifare l'accesso.`, 'ricollega');
  d1File(t, relinkSql(plan.old, plan.fresh, nowIso()).join(';\n') + ';');
  const after = d1(t, candidatesSql(email)) as unknown as Candidate[];
  if (after.length !== 1 || after[0]!.id !== plan.old.id || after[0]!.google_sub !== plan.fresh.google_sub)
    throw new Fail('Il ricollegamento non è completo: rilancia il comando (non ha fatto danni) o vedi docs/GOOGLE_OAUTH_RECOVERY.md.');
  console.log(`✔ Fatto. ${email} ora rientra con «Accedi con Google» e ritrova ruolo, diario, foto e preferiti.`);
});
