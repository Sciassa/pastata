# PASTATA?! — cosa fare se qualcosa si rompe

Procedure di recupero. Stato: 21.12.2026 (aggiornate per gli account personali).
Su Windows scrivi `npm.cmd` e `npx.cmd` al posto di `npm` e `npx` se PowerShell rifiuta di eseguire gli script.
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

### Cosa fa già da solo `npm run deploy:production`

Dopo aver pubblicato, il comando controlla il sito dall'esterno (fino a quattro tentativi in mezzo minuto). Se un
controllo che **prima** passava ora non passa, **torna da solo alla versione precedente** del Worker (sito + API),
ricontrolla e te lo dice: «Sono TORNATO alla versione precedente». Il comando finisce comunque con un errore, perché
la versione nuova non è online. I dati non vengono mai toccati.

Torna indietro da solo **solo quando è sicuro**. Non lo fa, e spiega perché, in questi casi:

| Caso | Perché | Cosa fare |
|---|---|---|
| È la prima pubblicazione | Non esiste una versione precedente | Correggere e ripubblicare |
| Il guasto c'era già prima di pubblicare | Tornare indietro non lo sistemerebbe | Vedi §1 |
| La pubblicazione ha applicato una migrazione **non compatibile** con la versione precedente | Il codice vecchio non funzionerebbe con il database nuovo | Correggere e ripubblicare; per i dati, §4 |
| Hai usato `--no-rollback` | L'hai chiesto tu, per indagare | Procedura manuale qui sotto |

Oggi tutte le migrazioni sono «solo aggiunte» (lo verifica un test): la versione precedente funziona anche con il
database aggiornato, quindi il ritorno automatico è disponibile. Una migrazione futura che toglie o rinomina
qualcosa va dichiarata `-- compat: breaking` nella prima riga del file: da quel momento il ritorno automatico si
disattiva per quella pubblicazione.

### Fin dove si può tornare indietro, ora che ci sono gli account personali

La migrazione `0005_social.sql` ha solo aggiunto tabelle e colonne, quindi la versione precedente del programma
**funziona** ancora con il database aggiornato. Ma quella versione aveva un diario unico, visibile a tutti i membri
invitati: se la rimetti online **dopo** che altre persone hanno scritto i loro ricordi, chi ha un ruolo nel
ricettario li vedrebbe. Quindi:

| Situazione | Tornare a una versione precedente agli account personali |
|---|---|
| Primo aggiornamento, nessun altro si è ancora registrato | **Sicuro.** È ciò che fa da solo il ritorno automatico |
| Dopo, quando ci sono ricordi di altre persone | **Non farlo.** Torna alla versione subito prima (etichetta `schema=0005` o successiva), oppure correggi e ripubblica |

Come riconoscerle: `npx wrangler versions list --env production` mostra per ogni versione l'etichetta
`pastata <commit> catalogo=… schema=…`. Le versioni con `schema=0004` o meno sono quelle da **non** rimettere online
una volta aperte le registrazioni. Il ritorno automatico di `npm run deploy:*` torna sempre e solo alla versione
immediatamente precedente: dopo la prima pubblicazione con gli account personali, quella è già una versione sicura.

Se per errore fosse tornata online una versione vecchia: ripubblica subito quella giusta (`npm run
deploy:production` da `main` aggiornato). Nessun dato viene perso o modificato dal passaggio; resta da considerare
che, in quell'intervallo, chi aveva un ruolo nel ricettario poteva leggere i ricordi altrui.

### Tornare indietro a mano (metodo consigliato)

Si ripubblica il codice di prima, con tutti i controlli della pubblicazione normale e
**senza cambiare i segreti**:

```powershell
git log --oneline -5
```

```powershell
git checkout <commit buono>
```

```powershell
npm install
```

```powershell
npm run deploy:production
```

```powershell
git checkout main
```

### Emergenza: il PC non compila, serve tornare indietro subito

```powershell
npx wrangler versions list --env production
```

```powershell
npx wrangler rollback <ID-DELLA-VERSIONE-PRECEDENTE> --env production
```

Ogni versione pubblicata con `npm run deploy:*` ha un'etichetta del tipo `pastata 1a2b3c4 catalogo=… schema=0003`
(codice, catalogo, ultima migrazione): serve a riconoscerla nell'elenco. Lo stesso si può fare dal sito di
Cloudflare: *Workers & Pages → pastata → Deployments → Rollback*. Tre avvertenze per questa strada, che salta i
controlli:

1. **I segreti tornano quelli di quella versione.** Se dopo quella data hai cambiato le credenziali Google,
   ricaricale: `npm run cloudflare:secrets -- --production --force`.
2. **Gli identificativi del catalogo non vengono ricontrollati.** Se la versione vecchia contiene una ricetta di
   base con lo stesso identificativo di una creata nel frattempo nell'app, quella dell'app non si vedrebbe finché
   non si torna a una pubblicazione normale. Nessun dato viene perso.
3. Cloudflare permette di tornare solo alle ultime 100 versioni, e può eliminare quelle più vecchie di 30 giorni.

Il database non torna indietro con il Worker: se la versione difettosa ha anche rovinato dei dati, vedi §4.

Se è attivo il deploy automatico da GitHub, annulla anche il commit su `main` (`git revert`), altrimenti la
versione difettosa viene ripubblicata al prossimo aggiornamento.

### La pubblicazione si rifiuta: una ricetta del catalogo nuovo ha lo stesso identificativo di una creata nell'app

Non è un guasto: è una protezione. Pubblicando, la ricetta creata nell'app (dal pannello o da Seppia nella sua
sezione) sparirebbe dal sito. Il comando **non ha pubblicato e non ha archiviato nulla**; online c'è la versione di
prima. Il messaggio dice quali ricette sono in conflitto. Si risolve cambiando l'identificativo della ricetta nuova
nel catalogo (`data/raw/`, poi `npm run catalog:build`), oppure ritirando l'ultima pubblicazione mensile (*Actions →
Catalogo: pubblicazione mensile → Run workflow*, campo «rollback»). Non esiste più un numero massimo di ricette: la
pubblicazione non si rifiuta mai «perché sono troppe».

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

Il ripristino completo si rifiuta di partire se il database contiene già dati: non sovrascrive mai. La ricetta di
esempio che ogni database nuovo contiene non conta come «dato»: viene sostituita da ciò che dice il backup.

Cosa torna con il ripristino, per le ricette di Seppia (M10): le ricette pubblicate, le bozze private, i racconti
originali, le archiviate, e il fatto che l'esempio fosse stato eliminato (non risorge). Numeri e indirizzi delle
ricette restano gli stessi. Chi era Seppia resta Seppia: deve solo rientrare con lo stesso account Google.
Un backup fatto prima di M10 si ripristina comunque; in quel caso la ricetta di esempio resta quella nuova.
Se il database è più vecchio di M10 (manca la tabella del quaderno), il comando si ferma e chiede prima una
pubblicazione normale, che aggiorna il database.
Dopo un ripristino tutti devono rifare l'accesso (le sessioni non sono nel backup), e un codice regalo non ancora
usato non vale più (il segreto `GIFT_PEPPER` è nuovo): se ne crea un altro dal pannello.

Con gli account personali il backup contiene **i dati di tutte le persone** (diari, foto, amicizie, inviti, blocchi,
liste): tornano ognuno al suo account, con le stesse regole di riservatezza di prima (c'è un test:
`worker/test/backup.test.ts`). Non contiene gli avvisi né i contatori giornalieri, che si ricreano da soli. Per questo
il backup si fa solo da riga di comando, con le credenziali Cloudflare, e va custodito come un documento privato:
dal sito e dal Pannello non esiste alcun modo di scaricare i dati degli altri.

Un backup fatto **prima** degli account personali si ripristina anche su un database aggiornato: ogni pastata torna
a chi l'aveva scritta, con il numero che aveva. Le voci senza autore restano senza proprietario (invisibili) finché
non vengono assegnate a mano: `docs/AGGIORNAMENTO_PASTATA_SOCIAL.md`, «Voci del diario senza proprietario».
Se il database di destinazione non è ancora aggiornato (manca lo schema degli account personali), il comando si
ferma e chiede prima una pubblicazione normale.

**Senza backup**: restano le ricette e le impostazioni che Seppia ha scaricato dal pannello («Scarica backup») e ciò
che ogni persona ha scaricato dal proprio profilo («Scarica i miei dati»). Il pannello reimporta ricette e
impostazioni; diari e foto, che sono personali, li reinserisce ciascuno a mano.

## 6. Problemi con l'accesso Google

La procedura completa, con le regole ufficiali di Google e la verifica dell'identità delle persone, è in
**`docs/GOOGLE_OAUTH_RECOVERY.md`**. In breve:

| Problema | Rimedio |
|---|---|
| «Accedi con Google» mostra `Error 401: deleted_client`: Google ha cancellato le credenziali perché nessuno è entrato per 6 mesi | Entro 30 giorni: <https://console.cloud.google.com/apis/credentials/deleted> → **Restore**. Dopo: credenziali nuove nello stesso progetto e `npm run cloudflare:secrets -- --production --force`. I dati non si perdono |
| Dopo aver cambiato credenziali una persona non ha più il suo ruolo | `npm run account:relink -- --production --email persona@gmail.com` (prima con `--dry-run`) |
| «redirect_uri_mismatch» | In Google Cloud l'indirizzo di ritorno deve essere esattamente `https://www.pastata.it/api/auth/callback` |
| Il *client secret* è finito dove non doveva | Google Cloud → client → genera un nuovo secret, poi `npm run cloudflare:secrets -- --production --force` |

Senza `--force` lo script non tocca le credenziali Google già presenti; in ogni caso non le mostra mai. `SESSION_SECRET` firma solo il
passaggio di accesso (dura 10 minuti): cambiarlo non fa uscire nessuno. `GIFT_PEPPER` non va mai cambiato finché
c'è un codice regalo da usare.

### Foto orfane o mancanti

```powershell
npm run storage:audit -- --production
```

Confronta le foto che il database dichiara con i file davvero presenti nell'archivio, senza modificare nulla.

| Cosa segnala | Significato | Rimedio |
|---|---|---|
| Eliminate, ancora nell'archivio | Foto cancellate i cui file non sono ancora stati tolti | *Pannello → Foto del diario → Pulisci* |
| Foto attive senza file | Il database le elenca, l'archivio non le ha | `npm run backup:restore -- <cartella> --production --photos-only` |
| Orfane | File che il database non conosce. Occupano spazio che il pannello non vede | In produzione non vengono cancellate da nessun comando: possono essere foto vere rimaste senza riga dopo un ripristino del database (§4). Fai un backup, poi `--photos-only` le ricollega se appartengono a quel backup |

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
