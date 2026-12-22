/**
 * Il QR che trasferisce la gestione del ricettario a un altro account.
 *
 *   npm run gift:qr -- --production       crea il QR (e annulla quello precedente, se non è stato usato)
 *   npm run gift:check -- --production    rilegge il file e controlla che sia valido, senza usarlo
 *   npm run gift:status -- --production   dice se il QR è attivo, usato o annullato
 *   npm run gift:revoke -- --production   annulla il QR non ancora usato
 *
 * In prova: --preview --url https://<indirizzo di prova>.  Il file di prova ha un altro nome.
 *
 * Il codice nasce su questo computer, finisce solo nell'immagine (cartella private/, ignorata da git) e nel database ne
 * resta soltanto l'impronta. Non viene mai mostrato a video né mandato ad altri servizi. Chi ha l'immagine può
 * prendere in mano il ricettario: va trattata come una chiave.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { GIFT_PATH, generateGiftCode, giftHash, giftUrl } from '../../src/domain/gift-code';
import { codeFromUrl, decodeQr, readsBack, registerSql, renderQr } from '../lib/gift-qr';
import { Fail, REPO, confirm, d1, d1All, envConfig, main, nowIso, parseArgs, q, requireConfigured, requireSchema, type Args, type Target } from './lib';

const files = (t: Target) => {
  const name = t.name === 'production' ? 'pastata-qr' : `pastata-qr-${t.name === 'preview' ? 'prova' : 'locale'}`;
  return { png: join(REPO, 'private', `${name}.png`), svg: join(REPO, 'private', `${name}.svg`) };
};
const shown = (path: string) => relative(REPO, path);

/** L'indirizzo che il QR apre. In produzione è sempre quello del dominio collegato: non si può sbagliare a mano. */
function originOf(args: Args): string {
  const t = args.target;
  const configured = (envConfig(t).vars?.APP_ORIGINS ?? '').split(',')[0]!.trim().replace(/\/$/, '');
  if (t.name === 'production') {
    if (args.values.has('url')) throw new Fail('In produzione l’indirizzo è quello del dominio collegato: togli --url.');
    if (!/^https:\/\/[a-z0-9.-]+$/.test(configured)) throw new Fail('Il dominio non è ancora collegato: il QR porterebbe a un indirizzo provvisorio.\n  Esegui prima: npm run cloudflare:domain -- --production --domain www.pastata.it');
    return configured;
  }
  const url = (args.values.get('url') ?? configured).replace(/\/$/, '');
  if (!url) throw new Fail(`Indica l’indirizzo da aprire, per esempio: npm run gift:qr -- --${t.name} --url ${t.remote ? 'https://<indirizzo di prova>' : 'http://localhost:8788'}`);
  if (!(t.remote ? /^https:\/\/[a-z0-9.-]+$/ : /^http:\/\/localhost:\d+$/).test(url)) throw new Fail(`Indirizzo non valido: ${url}`);
  return url;
}

const env = (t: Target) => ({ ENVIRONMENT: t.name });

async function create(args: Args): Promise<void> {
  const t = args.target;
  const origin = originOf(args);
  const [owners, codes] = d1All(
    t,
    `SELECT user_id FROM members WHERE role = 'owner' ORDER BY created_at;
     SELECT redeemed_at, revoked_at FROM gift_codes`,
  ) as [{ user_id: string }[], { redeemed_at: string | null; revoked_at: string | null }[]];
  if (codes.some((c) => c.redeemed_at)) throw new Fail('Il trasferimento è già avvenuto: non si creano altri QR.');
  const owner = owners[0]?.user_id;
  if (!owner) throw new Fail(`Nessuno gestisce ancora il ricettario in questo ambiente.\n  Esegui prima: npm run owner:bootstrap -- --${t.name} --email <la tua email>  e accedi al sito una volta.`);
  if (t.remote) await confirmPage(origin);
  if (codes.some((c) => !c.redeemed_at && !c.revoked_at)) await confirm(args, 'Esiste già un QR non ancora usato: creandone uno nuovo smetterà di funzionare.', 'nuovo');

  const code = generateGiftCode(env(t));
  const url = giftUrl(origin, code);
  const image = await renderQr(url);
  // Prima si controlla che si legga, poi si registra, e solo alla fine si sostituisce il file precedente.
  if (!(await readsBack(url, image))) throw new Fail('Il QR generato non si rilegge: non ho registrato nulla. Rilancia il comando.');
  const sql = await registerSql({ env: t.name, code, createdBy: owner, now: nowIso(), id: randomUUID() });
  d1(t, sql.join(';\n'));
  if (!(await isActive(t, code))) throw new Fail('Il QR non risulta registrato nel database. Rilancia il comando.');
  const out = files(t);
  mkdirSync(join(REPO, 'private'), { recursive: true });
  writeFileSync(out.png, image.png);
  writeFileSync(out.svg, image.svg);
  console.log(`✔ QR creato e riletto. Apre ${origin}${GIFT_PATH} e vale una volta sola.\n\n  ${shown(out.png)}\n  ${shown(out.svg)}\n`);
  console.log('Chi inquadra il QR e conferma con il proprio account Google prende la gestione del ricettario: non pubblicarlo e non inviarlo.');
  console.log(`Per controllarlo senza usarlo: npm run gift:check -- --${t.name}${t.name === 'production' ? '' : ` --url ${origin}`}`);
}

/** La pagina deve già rispondere, altrimenti il QR porterebbe a un errore. È una semplice apertura: non usa nulla. */
async function confirmPage(origin: string): Promise<void> {
  const res = await fetch(origin + GIFT_PATH, { redirect: 'manual' }).catch(() => null);
  if (res?.status !== 200) throw new Fail(`${origin}${GIFT_PATH} non risponde ancora (${res ? `HTTP ${res.status}` : 'nessuna risposta'}): pubblica il sito e collega il dominio prima di creare il QR.`);
}

async function isActive(t: Target, code: string): Promise<boolean> {
  const hash = await giftHash(env(t), code);
  return d1(t, `SELECT count(*) AS n FROM gift_codes WHERE code_hmac = ${q(hash)} AND redeemed_at IS NULL AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ${q(nowIso())})`)[0]?.n === 1;
}

async function check(args: Args): Promise<void> {
  const t = args.target;
  const origin = originOf(args);
  const out = files(t);
  for (const path of [out.png, out.svg]) {
    if (!existsSync(path)) throw new Fail(`Non trovo ${shown(path)}. Crealo con: npm run gift:qr -- --${t.name}`);
    const read = await decodeQr(readFileSync(path), 600);
    if (!read) throw new Fail(`${shown(path)}: il QR non si legge.`);
    const code = codeFromUrl(read, origin, t.name);
    if (!code) throw new Fail(`${shown(path)}: il QR non apre ${origin}${GIFT_PATH}, oppure è di un altro ambiente.`);
    if (!(await isActive(t, code))) throw new Fail(`${shown(path)}: questo QR è già stato usato, annullato o sostituito. Creane uno nuovo con: npm run gift:qr -- --${t.name}`);
    console.log(`✔ ${shown(path)}: si legge e apre ${origin}${GIFT_PATH}`);
  }
  if (t.remote) {
    await confirmPage(origin);
    console.log('✔ La pagina risponde');
  }
  console.log('✔ Il codice è attivo e non è stato usato (questo controllo non lo consuma)');
}

function status(t: Target): void {
  const now = nowIso();
  const codes = d1(t, 'SELECT created_at, expires_at, revoked_at, redeemed_at FROM gift_codes ORDER BY created_at');
  if (!codes.length) console.log('Nessun QR creato finora.');
  for (const c of codes) {
    const state = c.redeemed_at ? `USATO il ${String(c.redeemed_at).slice(0, 10)}` : c.revoked_at ? `annullato il ${String(c.revoked_at).slice(0, 10)}` : c.expires_at && String(c.expires_at) <= now ? 'scaduto' : 'ATTIVO, in attesa di essere usato';
    console.log(`  creato il ${String(c.created_at).slice(0, 10)} · ${state}`);
  }
  const owners = d1(t, "SELECT count(*) AS n FROM members WHERE role = 'owner'")[0]?.n ?? 0;
  console.log(`Proprietari del ricettario: ${owners}.`);
}

async function revoke(args: Args): Promise<void> {
  const t = args.target;
  if (!d1(t, 'SELECT count(*) AS n FROM gift_codes WHERE redeemed_at IS NULL AND revoked_at IS NULL')[0]?.n) {
    console.log('Nessun QR attivo da annullare.');
    return;
  }
  await confirm(args, 'Sto per ANNULLARE il QR non ancora usato. Se è già stampato, smetterà di funzionare.', 'annulla');
  const now = q(nowIso());
  d1(
    t,
    `UPDATE gift_codes SET revoked_at = ${now} WHERE redeemed_at IS NULL AND revoked_at IS NULL;
     INSERT INTO audit_log (at, actor, action, detail) VALUES (${now}, NULL, 'gift.revoked', NULL)`,
  );
  console.log(`✔ QR annullato. Per crearne uno nuovo: npm run gift:qr -- --${t.name}`);
}

main(async () => {
  const args = parseArgs();
  const t = args.target;
  const command = args.positionals[0];
  if (!command || !['qr', 'check', 'status', 'revoke'].includes(command)) throw new Fail('Uso: npm run gift:qr|gift:check|gift:status|gift:revoke -- --preview|--production');
  requireConfigured(t);
  requireSchema(t);
  console.log(`Ambiente: ${t.label}\n`);
  if (command === 'qr') await create(args);
  else if (command === 'check') await check(args);
  else if (command === 'status') status(t);
  else await revoke(args);
});
