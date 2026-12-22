# PASTATA?! — da dove sei adesso alla consegna, in 10 passi

La guida unica per Pietro, 22 dicembre 2026. Windows, PowerShell, cartella `C:\Users\Pietro\pastata`.

**Già fatto, da non rifare:** `pastata.it` acquistato e **Active** su Cloudflare, nameserver, posta (MX e SPF),
certificato Universal SSL, record `AAAA @ 100::` con nuvola arancione, regola «da root a www» salvata come **bozza**,
progetto Google di prova, progetto Google **PASTATA Produzione** con il suo client e l'indirizzo di ritorno
`https://www.pastata.it/api/auth/callback`, sito di prova online, il tuo account proprietario in prova.

| # | Passo | Quando si può fare | Tempo indicativo |
|---|---|---|---|
| 0 | Scaricare la versione nuova | subito | 5 min |
| 1 | Backup della prova | subito | 3 min |
| 2 | Aggiornare la prova | subito | 5 min |
| 3 | Collaudo | dopo il 2 | 20 min |
| 4 | Pubblicare il sito vero | dopo il 3 | 5 min |
| 5 | Collegare il dominio | **solo dopo il 4** | 5 min + attesa certificato (5–15) |
| 6 | Credenziali Google | **solo dopo il 4** | 5 min |
| 7 | Diventare proprietario | **solo dopo il 6** | 5 min |
| 8 | Creare il QR | **solo dopo il 7** | 2 min |
| 9 | Controllare il QR senza usarlo | **solo dopo l'8** | 3 min |
| 10 | Backup finale | **solo dopo il 7** | 3 min |

In tutto circa **un'ora e un quarto**. I passi 0–3 non toccano il sito vero: conviene farli appena possibile.

> **Come leggere i comandi.** Uno alla volta, nell'ordine. Il `--` isolato va scritto. Dove c'è `<prova>` metti
> l'indirizzo del tuo sito di prova (`https://pastata-prova.….workers.dev`), senza barra finale: non è scritto qui
> perché il repository è pubblico. Ogni comando dice prima su quale ambiente lavora.

> **Una regola sola se qualcosa va male.** Non usare `wrangler rollback`. La versione che c'è ora in prova è
> precedente agli account personali: rimetterla online sul database aggiornato mostrerebbe i diari di tutti a chi ha un
> ruolo nel ricettario. Si corregge e si ripubblica. Vedi [Se qualcosa va male](#se-qualcosa-va-male).

---

## 0. Scaricare la versione nuova

```powershell
cd C:\Users\Pietro\pastata
```

```powershell
git status
```

Deve comparire modificato soltanto `wrangler.jsonc`: contiene gli identificativi del tuo database e non va perso.
Se vedi altri file modificati, fermati e mandami l'elenco.

```powershell
git stash
```

```powershell
git fetch origin
```

```powershell
git checkout feature/pastata-social-personal-accounts
```

```powershell
git pull
```

```powershell
git stash pop
```

`git stash` mette da parte la tua configurazione, `git stash pop` la rimette. Se `stash pop` segnala un **CONFLICT**,
fermati e scrivimi.

```powershell
npm.cmd install
```

```powershell
npm.cmd run setup:check
```

```powershell
findstr /C:"DA_CONFIGURARE" wrangler.jsonc
```

Devono comparire solo le righe del sito vero, che non esiste ancora. Se ne compare una della prova, la configurazione
non è tornata al suo posto: `npm.cmd run cloudflare:setup -- --preview` ritrova database e foto esistenti.

---

## 1. Backup

```powershell
npm.cmd run backup:export -- private\backup-prima-social --preview
```

```powershell
npm.cmd run backup:verify -- private\backup-prima-social
```

Alla fine deve dire **«Integro: ogni file corrisponde all'impronta del manifest.»** Se non lo dice, non proseguire.
La riga «database non ancora aggiornato agli account personali» è normale. La cartella di destinazione deve essere
nuova o vuota.

---

## 2. Aggiornare la prova

```powershell
npm.cmd run deploy:check
```

Compila tutto e fa una prova a vuoto: non pubblica e non tocca il database.

```powershell
npm.cmd run deploy:preview
```

Compila, aggiorna il database (solo aggiunte), pubblica e controlla. Database, foto e credenziali restano quelli che
hai. Vedrai **«Attenzione: se qualcosa va storto NON tornerò indietro da solo»**: è previsto, solo per questo primo
aggiornamento.

```powershell
npm.cmd run health:check -- <prova>
```

Deve dare 15 righe con ✔ e «Tutto a posto.»

---

## 3. Collaudo

Due account Google: il tuo nella finestra normale, un secondo in una finestra **in incognito**.

**Indispensabile (10 minuti)**

1. **Il tuo account.** Apri `<prova>`: scegli nome e username se te li chiede. Nel **Profilo** c'è il Pannello, nel
   **Diario** ci sono i ricordi che avevi scritto.
2. **Un account nuovo.** In incognito, **Accedi con Google** con il secondo account. Entra senza invito, il Diario è
   **vuoto**, non c'è il Pannello.
3. **Stesso computer, due persone.** Nella finestra normale esci e rientra con il secondo account: diario, preferiti,
   lista della spesa e foto non devono essere i tuoi. Poi torna al tuo account.

> Se una sola cosa tua compare all'altro account, **fermati** e dimmi in quale pagina. È il difetto che blocca tutto.

**Il QR di prova (5 minuti)**

```powershell
npm.cmd run gift:status -- --preview
```

Se dice **USATO**, in prova il trasferimento è già avvenuto e non si ripete: salta ai punti facoltativi. Altrimenti:

```powershell
npm.cmd run gift:qr -- --preview --url <prova>
```

```powershell
npm.cmd run gift:check -- --preview --url <prova>
```

4. Inquadra `private\pastata-qr-prova.png` con il telefono ed entra con il **secondo** account. Leggi la pagina e tocca
   **Conferma**.
5. Il secondo account ha il Pannello, tu sei diventato collaboratore. Controlla che **non** siate diventati amici, che
   non sia partito nessun avviso e che il suo Diario sia ancora vuoto.
6. Inquadra di nuovo lo stesso QR: «Questo QR è già stato usato o non è più attivo.»

**Facoltativo, anche dopo la consegna**

- Amicizia: **Profilo → Amici**, username esatto, **Aggiungi amico**; l'altro accetta. Il diario resta chiuso.
- Ricordo condiviso: **Diario → Nuovo ricordo** con una foto, **Condividi**; l'altro accetta e lo vede. Togli
  l'invitato: il ricordo sparisce dal suo diario.
- *Le ricette di Seppia* con il secondo account, e la riscrittura con l'AI: `docs/M10_AI_REWRITE.md` §9.

Finito il collaudo, togli le foto di prova (prova e sito vero dividono lo stesso gigabyte):

```powershell
npm.cmd run storage:clean-preview -- --dry-run
```

```powershell
npm.cmd run storage:clean-preview
```

---

## 4. Pubblicare il sito vero

Prima unisci la pull request su GitHub, poi:

```powershell
git stash
```

```powershell
git checkout main
```

```powershell
git pull origin main
```

```powershell
git stash pop
```

```powershell
npm.cmd install
```

```powershell
npm.cmd run cloudflare:setup -- --production
```

Crea il database e l'archivio foto del sito vero e scrive i loro identificativi in `wrangler.jsonc`.

```powershell
npm.cmd run deploy:production
```

Chiede di scrivere `pubblica`. Alla fine deve comparire **«✔ Pubblicato»** con un indirizzo `workers.dev` e l'avviso che
mancano le credenziali: le metti al passo 6.

---

## 5. Collegare il dominio — solo dopo il passo 4

```powershell
npm.cmd run cloudflare:domain -- --production --domain www.pastata.it
```

```powershell
npm.cmd run deploy:production
```

Il primo comando scrive il dominio nella configurazione, il secondo lo rende effettivo. Cloudflare crea da solo il
record `www` e il certificato. La posta OVH non viene toccata.

**Se il secondo comando finisce con «alcuni controlli non passano»**, quasi sempre è il certificato che non è ancora
pronto: non è un guasto. Non rilanciare e non tornare indietro: vai avanti con il passo 6 e ricontrolla dopo 5–15 minuti.

Poi, su <https://dash.cloudflare.com/> → `pastata.it`:

1. **Rules → Redirect Rules** → apri la regola in bozza «da root a www» → **Deploy**.
2. **SSL/TLS → Edge Certificates** → **Always Use HTTPS** acceso.

---

## 6. Credenziali Google — solo dopo il passo 4

Su <https://console.cloud.google.com/>, progetto **PASTATA Produzione** → **Google Auth Platform**:

- **Audience → Publishing status** deve essere **In production**. In «Testing» entrerebbero solo gli account elencati.
- **Clients** → il tuo client: qui trovi Client ID e Client secret. Se il secret non è più visibile, creane uno nuovo
  nello stesso client con **Add secret**.

```powershell
npm.cmd run cloudflare:secrets -- --production
```

Ti chiede Client ID e Client secret (il secret non si vede mentre lo incolli) e genera da solo il segreto delle
sessioni. Niente viene scritto su file.

```powershell
npm.cmd run health:check -- --production
```

Deve dare 15 ✔ e «Tutto a posto.» su `https://www.pastata.it`. Se il sito non risponde ancora, aspetta qualche minuto e
rilancia questo comando. Apri anche `http://pastata.it`: deve portarti a `https://www.pastata.it`.

---

## 7. Diventare proprietario — solo dopo il passo 6

```powershell
npm.cmd run owner:bootstrap -- --production --email LA-TUA-EMAIL
```

Chiede di scrivere `proprietario`. Poi apri `https://www.pastata.it`, **Accedi con Google** con quell'account e scegli
nome e username. Nel **Profilo** deve comparire il Pannello. Se eri già entrato: **Esci** e rientra.

Salva la configurazione (sono identificativi, non segreti):

```powershell
git add wrangler.jsonc
```

```powershell
git commit -m "Configurazione Cloudflare: sito vero e dominio"
```

```powershell
git push
```

Se il push su `main` viene rifiutato: `git checkout -b config-cloudflare`, `git push -u origin config-cloudflare`, e
unisci da GitHub. Si può fare anche dopo la consegna.

---

## 8. Creare il QR — solo dopo il passo 7

```powershell
npm.cmd run gift:qr -- --production
```

Crea `private\pastata-qr.png` e `private\pastata-qr.svg`. Il codice non viene mostrato: è solo nell'immagine.

**È una chiave.** Chi inquadra e conferma prende la gestione del ricettario. Non mandarlo in chat, non caricarlo su
siti, non metterlo su GitHub. Se lo perdi o lo vede qualcuno, rilancia il comando: il vecchio smette di valere.

---

## 9. Controllare il QR senza usarlo — solo dopo il passo 8

```powershell
npm.cmd run gift:check -- --production
```

```powershell
npm.cmd run gift:status -- --production
```

Il primo rilegge i file e controlla indirizzo e validità; il secondo deve dire **«ATTIVO, in attesa di essere usato»**.
Puoi anche inquadrarlo con il telefono e guardare la pagina: aprirla non lo consuma. **Non premere Conferma.** Se lo
stampi, inquadra la stampa.

---

## 10. Backup finale — solo dopo il passo 7

```powershell
npm.cmd run backup:export -- private\backup-prima-consegna --production
```

```powershell
npm.cmd run backup:verify -- private\backup-prima-consegna
```

Copia la cartella su una chiavetta. Contiene dati personali: non caricarla online.

---

## La consegna

Seppia inquadra il QR, entra con Google, legge a che cosa serve, tocca **Conferma**. Da quel momento gestisce il
ricettario e può scrivere *Le ricette di Seppia*; tu diventi collaboratore. Ognuno ha il proprio diario, che parte
vuoto, e non siete amici nell'app finché uno non lo chiede e l'altro accetta. Messaggi e casi particolari:
`GIFT_REDEMPTION.md`. Guida da lasciargli: `OWNER_HANDOVER.md`.

---

## Se qualcosa va male

| Che cosa vedi | Che cosa fare |
|---|---|
| «NON ho pubblicato» | Online è rimasto tutto com'era. Leggi la riga sotto, correggi, rilancia |
| «Pubblicato, ma alcuni controlli non passano» **in prova** | La versione nuova è online. Rilancia `health:check` dopo un minuto; se una ✖ resta, mandamela. Si corregge e si rilancia `deploy:preview` |
| Lo stesso messaggio **subito dopo il passo 5** | Certificato in arrivo: aspetta e rilancia `npm.cmd run health:check -- --production` |
| Il messaggio suggerisce `wrangler rollback` | Non farlo dalla prova di oggi, né subito dopo il passo 5 |
| `redirect_uri_mismatch` all'accesso | Nel client di Google l'indirizzo deve essere identico a `https://www.pastata.it/api/auth/callback`, senza barra finale |
| Google dice che l'app non è disponibile per l'account | **Audience** non è **In production** |
| «Il dominio non è ancora collegato» creando il QR | Manca il passo 5 |
| `www.pastata.it` non risponde dopo mezz'ora | Cloudflare → Workers & Pages → `pastata` → **Settings → Domains & Routes**: guarda lo stato di `www.pastata.it`. Il QR vero si crea solo con il dominio funzionante |

**Perché il ritorno automatico è bloccato proprio oggi.** Le versioni precedenti agli account personali (schema prima
di `0005`) mostravano un diario comune. Dal prossimo aggiornamento in poi, quando la versione online li conosce già, un
controllo che smette di passare riporta da solo online la versione precedente. Il database non viene mai riportato
indietro. Dettagli: `DISASTER_RECOVERY.md` §3.

**Ripristinare i dati** serve solo se il database fosse danneggiato: `DISASTER_RECOVERY.md` §5. Anche il backup del
passo 1 si ripristina sulla versione nuova: ogni ricordo torna a chi l'aveva scritto.

---

## Casi particolari

### Voci del diario senza proprietario

Se prima dell'aggiornamento qualcuno aveva scritto un ricordo e poi cancellato il proprio account, quella voce resta
nel database ma **non la vede nessuno**. Per sapere se ce ne sono:

```powershell
npx.cmd wrangler d1 execute DB --env preview --remote --command "SELECT id, number, custom_title FROM diary_entries WHERE owner_id IS NULL"
```

Per assegnarne una servono l'identificativo della voce e l'email della persona:

```powershell
npx.cmd wrangler d1 execute DB --env preview --remote --command "UPDATE diary_entries SET owner_id = (SELECT id FROM users WHERE email = 'EMAIL'), seq = (SELECT coalesce(max(seq), 0) + 1 FROM diary_entries WHERE owner_id = (SELECT id FROM users WHERE email = 'EMAIL')) WHERE id = 'ID-DELLA-VOCE' AND owner_id IS NULL"
```

È manuale apposta: a chi appartiene un ricordo lo decide una persona.

### Lo spazio per le foto

Ogni account ha **40 MB** (circa 130 foto compresse); il sito si ferma a 900 MB, sospendendo solo i nuovi caricamenti.
Per cambiare lo spazio per account: `PHOTO_USER_LIMIT_BYTES` (in byte) nella sezione `vars` di `wrangler.jsonc`, poi si
ripubblica. Stime: `SOCIAL_COSTS_AND_LIMITS.md`.

### Che cosa non si può fare, ed è voluto

Dal sito e dal Pannello nessuno legge diari, foto o amici degli altri account, nemmeno il proprietario. Chi ha le chiavi
dell'account Cloudflare può tecnicamente leggere il database con gli strumenti di Cloudflare: è scritto nella pagina
Privacy. Non c'è cifratura «end-to-end».
