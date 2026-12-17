/**
 * `npm run gift:status -- --preview|--production`   stato del codice regalo (mai il codice: non è salvato da nessuna parte)
 * `npm run gift:revoke -- --preview|--production`   annulla il codice non ancora usato
 *
 * Il codice si GENERA dal sito: Pannello → Regalo → «Genera il codice» (viene mostrato una volta sola).
 * Questi due comandi servono da riserva, per chi ha accesso all'account Cloudflare.
 */
import { Fail, confirm, d1, main, nowIso, parseArgs, q, requireConfigured, requireSchema } from './lib';

main(async () => {
  const args = parseArgs();
  const t = args.target;
  const command = args.positionals[0];
  if (command !== 'status' && command !== 'revoke') throw new Fail('Uso: npm run gift:status|gift:revoke -- --preview|--production');
  requireConfigured(t);
  requireSchema(t);
  console.log(`Ambiente: ${t.label}\n`);
  const now = nowIso();
  const codes = d1(t, 'SELECT created_at, expires_at, revoked_at, redeemed_at FROM gift_codes ORDER BY created_at');

  if (command === 'status') {
    if (!codes.length) console.log('Nessun codice regalo generato finora.');
    for (const c of codes) {
      const state = c.redeemed_at ? `USATO il ${String(c.redeemed_at).slice(0, 10)}` : c.revoked_at ? `annullato il ${String(c.revoked_at).slice(0, 10)}` : c.expires_at && String(c.expires_at) <= now ? 'scaduto' : 'ATTIVO, in attesa di essere usato';
      console.log(`  creato il ${String(c.created_at).slice(0, 10)} · ${c.expires_at ? `scade il ${String(c.expires_at).slice(0, 10)}` : 'senza scadenza'} · ${state}`);
    }
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const tries = d1(t, `SELECT count(*) AS n FROM gift_attempts WHERE ok = 0 AND at > ${q(hourAgo)}`)[0]?.n ?? 0;
    console.log(`\nTentativi sbagliati nell'ultima ora: ${tries}.`);
    const owners = d1(t, "SELECT count(*) AS n FROM members WHERE role = 'owner'")[0]?.n ?? 0;
    console.log(`Proprietari del ricettario: ${owners}.`);
    return;
  }

  const active = codes.filter((c) => !c.redeemed_at && !c.revoked_at).length;
  if (!active) {
    console.log('Nessun codice attivo da annullare.');
    return;
  }
  await confirm(args, 'Sto per ANNULLARE il codice regalo non ancora usato. Quello stampato sulla cartolina smetterà di funzionare:\ndovrai generarne uno nuovo dal pannello e ristampare.', 'annulla');
  d1(
    t,
    `UPDATE gift_codes SET revoked_at = ${q(now)} WHERE redeemed_at IS NULL AND revoked_at IS NULL;
     INSERT INTO audit_log (at, actor, action, detail) VALUES (${q(now)}, NULL, 'gift.revoked.cli', NULL)`,
  );
  console.log('✔ Codice annullato. Generane uno nuovo dal pannello del sito (Regalo).');
});
