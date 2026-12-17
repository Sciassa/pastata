# PASTATA?! — cosa fare se qualcosa si rompe

Procedure di recupero. Stato: 17.12.2026.
I comandi `npm run …` sono stati provati in locale. I comandi `npx wrangler …` che agiscono su Cloudflare
(`rollback`, `time-travel`) esistono in questa versione di wrangler ma **non sono stati provati su un account vero**.

Tutto parte dalla cartella del progetto sul PC, in PowerShell, dopo `npm run cloudflare:login`.

## 0. La regola

Prima di toccare la produzione:

```powershell
npm run backup:export -- private\backup-prima-di-intervenire --production
npm run backup:verify -- private\backup-prima-di-intervenire
```

## 1. Il sito non si apre o dà errori

```powershell
npm run health:check -- --production
```

| Cosa dice | Causa probabile | Rimedio |
|---|---|---|
| Il sito non risponde | Dominio scaduto o DNS | §7 |
| Le pagine si aprono ma accesso e diario danno errore | Quota giornaliera superata | Aspettare la mezzanotte UTC. Il catalogo resta visibile |
| «Accesso non configurato» | Segreti mancanti nel Worker | `npm run cloudflare:secrets -- --production` |
| Errore dopo l'ultima pubblicazione | Versione difettosa | §3 |
| Google mostra un errore al posto della schermata di accesso | Client OAuth cancellato o indirizzo di ritorno sbagliato | §6 |

## 2. Nessuno riesce più a fare il proprietario

Esempi: Seppia ha perso l'account Google; il regalo è stato scartato da un estraneo.
Serve l'accesso all'account Cloudflare: è l'unico modo, e non esiste una porta di servizio nel sito.

```powershell
npm run owner:bootstrap -- --production --email NUOVA-EMAIL@gmail.com --force
```

Poi quella persona entra nel sito con Google e diventa proprietario. Da Pannello → Accessi può retrocedere o
rimuovere gli altri. Per ritirare un invito creato per sbaglio: `npm run owner:bootstrap -- --production --cancel`.

## 3. Una pubblicazione ha rotto qualcosa

Il sito e l'API sono una «versione» del Worker. Si torna alla precedente:

```powershell
npx wrangler versions list --env production
npx wrangler rollback <ID-DELLA-VERSIONE-PRECEDENTE> --env production
```

Oppure si ripubblica il codice di prima: `git checkout <commit buono>`, poi `npm run deploy:production`.
Il database non torna indietro con il Worker: se la versione difettosa ha anche rovinato dei dati, vedi §4.

Se è attivo il deploy automatico da GitHub, annulla anche il commit su `main` (`git revert`), altrimenti la
versione difettosa viene ripubblicata al prossimo aggiornamento.

## 4. Dati cancellati o rovinati (ultimi 7 giorni)

D1 conserva la storia del database per 7 giorni (piano gratuito) e può tornare a un istante preciso:

```powershell
npx wrangler d1 time-travel info pastata --env production
npx wrangler d1 time-travel restore pastata --env production --timestamp 2026-12-22T18:30:00Z
```

Attenzione: torna indietro **tutto** il database, anche le pastate scritte dopo quell'istante. Le foto non
tornano indietro: se servono foto cancellate, §5.

## 5. Ripartire da un backup

**Solo le foto mancanti** (non cancella e non sostituisce nulla):

```powershell
npm run backup:restore -- private\backup-AAAA-MM-GG --production --photos-only --dry-run
npm run backup:restore -- private\backup-AAAA-MM-GG --production --photos-only
```

**Tutto, su un database nuovo e vuoto** (account Cloudflare nuovo, database eliminato, trasloco):

1. Account Cloudflare (nuovo o lo stesso) e `npm run cloudflare:login`.
2. `npm run cloudflare:setup -- --production` (crea database e archivio foto e scrive gli identificativi).
3. `npm run deploy:production` (pubblica e crea le tabelle).
4. `npm run cloudflare:secrets -- --production` (nuovi segreti; servono le credenziali Google).
5. `npm run backup:verify -- private\backup-AAAA-MM-GG`
6. `npm run backup:restore -- private\backup-AAAA-MM-GG --production --dry-run`, poi senza `--dry-run`.
7. `npm run health:check -- --production`, poi un accesso di prova.

Il ripristino completo si rifiuta di partire se il database contiene già dati: non sovrascrive mai.
Dopo un ripristino tutti devono rifare l'accesso (le sessioni non sono nel backup), e un codice regalo non ancora
usato non vale più (il segreto `GIFT_PEPPER` è nuovo): se ne crea un altro dal pannello.

**Senza backup**: restano le ricette e le impostazioni che Seppia ha scaricato dal pannello («Scarica backup»,
«Scarica le foto»). Il pannello reimporta ricette e impostazioni; diario e foto si reinseriscono a mano.

## 6. Problemi con l'accesso Google

| Problema | Rimedio |
|---|---|
| Google ha cancellato il client perché nessuno è entrato per 6 mesi | Entro 30 giorni: Google Cloud Console → Google Auth Platform → Clients → ripristina. Dopo: crea un client nuovo (`OPERAZIONI_PIETRO.md` A6) e ricarica le credenziali con `npm run cloudflare:secrets -- --production --force` |
| «redirect_uri_mismatch» | In Google Cloud l'indirizzo di ritorno deve essere esattamente `https://www.pastata.it/api/auth/callback` |
| Il *client secret* è finito dove non doveva | Google Cloud → client → genera un nuovo secret, poi `npm run cloudflare:secrets -- --production --force` |

Senza `--force` lo script non tocca le credenziali Google già presenti; in ogni caso non le mostra mai. `SESSION_SECRET` firma solo il
passaggio di accesso (dura 10 minuti): cambiarlo non fa uscire nessuno. `GIFT_PEPPER` non va mai cambiato finché
c'è un codice regalo da usare.

## 7. Il dominio

| Problema | Rimedio |
|---|---|
| `pastata.it` è scaduto da meno di 13 giorni | Rinnovo normale su OVHcloud |
| Scaduto da più tempo | Ripristino a pagamento (49,99 € + IVA nel listino del 17.12.2026) entro i termini indicati da OVHcloud; oppure piano B |
| Piano B, senza dominio | `npm run cloudflare:domain -- --production --domain none`, `npm run deploy:production`. Il sito torna su `https://pastata.<sub>.workers.dev`. In Google Cloud va aggiunto quell'indirizzo di ritorno. Il QR della cartolina non funziona più: si condivide il nuovo indirizzo |

## 8. Account persi o chiusi

| Account | Effetto | Rimedio |
|---|---|---|
| Cloudflare | Sito, dati e foto irraggiungibili | Recupero dell'account presso Cloudflare; altrimenti account nuovo e §5 con l'ultimo backup |
| Google Cloud (progetto OAuth) | Nessuno riesce più a entrare; dati intatti | Progetto e client nuovi, poi `npm run cloudflare:secrets -- --production --force` |
| GitHub | Si fermano controlli e automatismi del catalogo; il sito continua a funzionare | Il codice è anche sul PC: nuovo repository, `git push` |
| OVHcloud | Alla scadenza il dominio non si rinnova | §7 |

Per questo il backup va tenuto **fuori** da tutti questi servizi: una chiavetta o un disco.

## 9. Tornare alla versione precedente a M09

La versione con Supabase è nella cronologia di git (`main` prima dell'unione di questa PR) e lo schema è in
`legacy/supabase/`. Non era mai stata messa in produzione, quindi non ci sono dati da riportare indietro.
La demo su GitHub Pages non dipende da nulla di tutto questo.

## 10. Quanto spesso fare il backup

Dopo ogni pastata importante, e comunque ogni due o tre mesi:
`npm run backup:export -- private\backup-AAAA-MM-GG --production`, poi `backup:verify`, poi una copia su chiavetta.
Seppia, senza PC: Pannello → Dati e backup → «Scarica backup» e «Scarica le foto».
