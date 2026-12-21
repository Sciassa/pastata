# Aggiornare PASTATA?! agli account personali — guida per Pietro

Questa guida parte da dove sei **adesso**: il sito di prova è online, l'accesso con Google funziona, sei il
proprietario della prova, il dominio `pastata.it` è su Cloudflare. Il sito vero non esiste ancora.

Cosa cambia con questo aggiornamento, in tre righe:

- **chiunque** può entrare con Google e avere il suo diario, le sue foto, i suoi preferiti: privati;
- ci si può aggiungere come **amici** (per username) e **condividere un singolo ricordo** con chi c'era;
- il regalo resta com'è, ma Seppia riceve **solo** la Pastata #001, non il tuo diario.

Dove trovi scritto `<prova>` metti l'indirizzo del tuo sito di prova, quello che usi già
(`https://pastata-prova.….workers.dev`). Non è scritto qui perché il repository è pubblico.

> **PowerShell.** Tutti i comandi sono scritti con `npm.cmd` e `npx.cmd`: su Windows evitano l'errore
> «l'esecuzione di script è disabilitata». Si lanciano dalla cartella `C:\Users\Pietro\pastata`.

> **Se sei di corsa (22 dicembre).** Il minimo indispensabile è: parte 1 (10 min), parte 2 punti 1–3 (15 min),
> parte 3 (40 min), parte 4 (15 min). Le prove di amicizie e ricordi condivisi (parte 2, punti 4–6) si possono fare
> anche dopo la consegna: non toccano il regalo. E se qualcosa va storto c'è il **piano B** in fondo: consegnare
> con la versione di prima, che è completa e già collaudata.

---

## Parte 0 — Prima di cominciare (2 minuti)

```powershell
cd C:\Users\Pietro\pastata
git status
```

**Cosa aspettarti:** `On branch main` e, tra i file modificati, soltanto `wrangler.jsonc` (contiene gli
identificativi del tuo database e del tuo archivio foto: è giusto che sia modificato, e **non va perso**).

**Se vedi altri file modificati** che non ricordi di aver toccato, fermati e scrivimi l'elenco.

---

## Parte 1 — Aggiornare il sito di PROVA (10 minuti)

### 1.1 Scarica la versione nuova

Finché la pull request non è unita, la versione nuova sta nel suo ramo. Per provarla **prima** di unirla (consigliato):

```powershell
git fetch origin
```

```powershell
git checkout feature/pastata-social-personal-accounts
```

**Cosa aspettarti:** `Switched to a new branch 'feature/pastata-social-personal-accounts'` e una riga
`M wrangler.jsonc`: vuol dire che la tua configurazione è stata conservata.

Se invece hai **già unito** la pull request su GitHub:

```powershell
git checkout main
```

```powershell
git pull origin main
```

**Errore possibile:** `Your local changes to the following files would be overwritten`. Non dovrebbe succedere
(questo aggiornamento non tocca `wrangler.jsonc`). Se succede: `git stash`, ripeti il comando, poi `git stash pop`.

### 1.2 Controlla di essere sulla versione giusta

```powershell
git log -1 --oneline
```

Deve comparire l'ultimo commit indicato nella pull request (lo trovi in fondo alla sua pagina su GitHub).

```powershell
findstr /C:"DA_CONFIGURARE" wrangler.jsonc
```

**Cosa aspettarti:** al massimo le due righe dell'ambiente vero (`pastata`), che non hai ancora creato. Se compare
anche una riga con `pastata-prova`, la tua configurazione di prova si è persa: `git stash pop` oppure rilancia
`npm.cmd run cloudflare:setup -- --preview` (ritrova database e archivio esistenti, non ne crea di nuovi).

### 1.3 Aggiorna i programmi del progetto

```powershell
npm.cmd install
```

```powershell
npm.cmd run setup:check
```

**Cosa aspettarti:** tutte le righe con ✔ (tranne, eventualmente, l'ambiente vero non ancora configurato).

### 1.4 Backup PRIMA di aggiornare il database

Il backup funziona anche se il database è ancora quello di prima: è fatto apposta.

```powershell
npm.cmd run backup:export -- private\backup-prima-social --preview
```

```powershell
npm.cmd run backup:verify -- private\backup-prima-social
```

**Cosa aspettarti:** l'elenco delle tabelle con il numero di righe, una riga
`(database non ancora aggiornato agli account personali: … va bene così)` e alla fine
`Integro: ogni file corrisponde all'impronta del manifest.`

La cartella `private\` non finisce mai su GitHub. **Non proseguire se la verifica non dice «Integro».**

### 1.5 Prova di pubblicazione, senza pubblicare

```powershell
npm.cmd run deploy:check
```

Compila il sito e dice che cosa farebbe. Tra le migrazioni da applicare alla prova deve comparire
`0005_social.sql` (solo aggiunte). Per l'ambiente vero dirà che non è configurato: è normale.

### 1.6 Pubblica sulla prova

```powershell
npm.cmd run deploy:preview
```

Fa tutto da solo, in quest'ordine: compila, applica la migrazione `0005_social.sql` al database di prova, pubblica,
controlla. **Non ricrea** database, archivio foto o segreti: restano quelli che hai.

**Cosa aspettarti alla fine:** `✔ Pubblicato: <prova>` e l'elenco dei controlli, tutti con ✔.

**Se dice «Sono TORNATO alla versione precedente»:** online c'è di nuovo la versione di prima, funzionante. Il
database ha le tabelle nuove ma la versione di prima non le usa: nessun danno. Mandami le righe con ✖.

### 1.7 Controllo dall'esterno

```powershell
npm.cmd run health:check -- <prova>
```

**Cosa aspettarti:** 16 righe con ✔ (erano 13) e «Tutto a posto.». Le tre nuove:

- `Account personali attivi (database aggiornato)`
- `Amici, avvisi ed esportazione chiedono l'accesso`
- `Il regalo non si consuma aprendo un link`

---

## Parte 2 — Collaudo sulla prova (15–40 minuti)

Servono **due account Google** (il tuo e un secondo qualsiasi); per le prove complete, un terzo. Usa una finestra
normale per il tuo e una **in incognito** per ogni altro account.

### 1. Il tuo account è rimasto tuo

Apri `<prova>`. Se eri già entrato, lo sei ancora. La prima volta ti chiede **come ti chiamiamo in cucina** e uno
**username** (serve agli amici per trovarti). Poi controlla:

- nel **Profilo** c'è ancora il pulsante del **Pannello** (sei ancora proprietario);
- nel **Diario** ci sono le pastate che avevi scritto tu.

### 2. Un account nuovo entra senza invito, e non vede niente di tuo

In incognito: `<prova>` → **Accedi con Google** con il secondo account. **Non** deve più comparire «account non
invitato». Scegli uno username.

- Il suo **Diario** è **vuoto** (anche se nel tuo ci sono pastate e foto).
- Nel suo **Profilo** **non** c'è il Pannello.
- Aggiungi un preferito e una voce alla lista della spesa: nella tua finestra **non** devono comparire.

### 3. Stesso computer, due persone

Nella finestra normale: **Profilo → Esci**. Poi **Accedi con Google** scegliendo il **secondo** account.
Diario, preferiti, lista della spesa e foto devono essere **quelli del secondo account**, mai i tuoi. Esci e rientra
con il tuo: ritrovi i tuoi.

> Se anche una sola cosa tua compare all'altro account, **non andare avanti**: scrivimi che cosa hai visto e in quale
> pagina. È l'unico difetto che blocca la consegna.

### 4. Amicizia

Con il secondo account: **Profilo → Amici** → nel campo **Username esatto** scrivi il **tuo** username → **Cerca** → **Chiedi l'amicizia**.
Con il tuo: compare un pallino sulle **notifiche**; **Amici → «Ti hanno chiesto l'amicizia» → Accetta**.
Controlla che, da amici, il secondo account **continui a non vedere** il tuo diario.

### 5. Ricordo condiviso

Con il tuo account: **Diario → Nuova pastata**, scrivi due righe e carica una foto. Apri il ricordo →
**Invita amici** → tocca il nome dell'amico → **Salva**. Con il secondo account: arriva l'invito, con solo titolo e data; **Accetta**. Ora il
ricordo è anche nel suo diario, con la tua foto. Aggiunga una foto anche lui.

### 6. Revoca

Con il tuo account togli l'amico dal ricordo. Nel suo diario il ricordo **sparisce**, e sparisce la foto che aveva
aggiunto. Se aveva tenuto aperta la pagina della foto, ricaricandola non la vede più.

### 7. Il regalo (con un codice di prova)

Prima guarda se sulla prova un regalo è già stato scartato in passato:

```powershell
npm.cmd run gift:status -- --preview
```

- **«Nessun codice»** oppure **«ATTIVO»** o **«annullato»**: puoi fare la prova qui sotto.
- **«USATO»**: sulla prova il regalo è già stato scartato una volta (vale una volta sola nella vita di un
  ambiente). Il percorso l'hai già collaudato allora; salta al punto successivo.

La prova:

1. (facoltativo) carica la foto della #001 sulla prova: `npm.cmd run import:pastata-001 -- private\pastata-001.jpg --preview`
2. Con il tuo account: **Pannello → Regalo → Crea il codice regalo** (inizia con `TEST-`).
3. In incognito, con un account che **non** sia il tuo: `<prova>/regalo` → accedi → codice sbagliato (errore) →
   codice giusto.
4. Risultato atteso: quell'account diventa proprietario del ricettario, vede **solo** la Pastata #001 come ricordo
   condiviso (se l'hai caricata) e **nessun'altra** tua pastata; tu diventi collaboratore, e il tuo diario è intatto.

Dopo il collaudo, togli le foto di prova (prova e vero dividono lo stesso gigabyte):

```powershell
npm.cmd run storage:clean-preview -- --dry-run
```

```powershell
npm.cmd run storage:clean-preview
```

---

## Parte 3 — L'ambiente VERO (40 minuti)

Da fare **solo** dopo che la parte 2 (almeno i punti 1–3) è andata bene, e dopo aver unito la pull request su `main`
(`git checkout main`, poi `git pull origin main`).

### 3.1 Database, archivio foto, primo deploy

```powershell
npm.cmd run cloudflare:setup -- --production
```

Crea il database `pastata` e l'archivio `pastata-foto` e scrive i loro identificativi in `wrangler.jsonc`.
Ti chiede di scrivere una parola di conferma.

```powershell
npm.cmd run deploy:production
```

**Cosa aspettarti:** `✔ Pubblicato: https://pastata.….workers.dev` e l'avviso che mancano ancora i segreti. È normale.

### 3.2 Collega `www.pastata.it`

Controlla su <https://dash.cloudflare.com/> che `pastata.it` sia **Active**. Poi:

```powershell
npm.cmd run cloudflare:domain -- --production --domain www.pastata.it
```

```powershell
npm.cmd run deploy:production
```

Cloudflare crea da solo il record `www` e il certificato (qualche minuto). I record **MX** e **SPF** della posta OVH
non vengono toccati: il comando aggiunge soltanto `www`.

**Se il certificato tarda** (il browser dice «connessione non sicura»): aspetta 10–15 minuti. Se dopo mezz'ora non
va, usa il piano B del dominio in `docs/OPERAZIONI_PIETRO.md` §B8 (si consegna con l'indirizzo `workers.dev`).

### 3.3 `pastata.it` senza www → `www.pastata.it`

Cloudflare → `pastata.it`:

1. **DNS → Records → Add record**: tipo **AAAA**, nome `@`, indirizzo `100::`, **Proxied** → **Save**.
   (Se esiste già un record `A` o `AAAA` con nome `@` lasciato da OVH, modificalo invece di aggiungerne un altro.
   Non toccare i record **MX** e **TXT**: sono la posta.)
2. **Rules → Redirect Rules → Create rule** → modello **Redirect from root to WWW** → **Deploy**.
3. **SSL/TLS → Edge Certificates** → **Always Use HTTPS**: attivo.

### 3.4 Google: il client del sito vero

<https://console.cloud.google.com/> → progetto **PASTATA** → **Google Auth Platform → Clients → Create client**:

- **Application type**: Web application · **Name**: `PASTATA`
- **Authorized redirect URIs** → `https://www.pastata.it/api/auth/callback`
- **Create**, e lascia aperta la finestra con Client ID e Client secret.

Il client della prova **non si tocca**: il suo indirizzo di ritorno resta quello di adesso.

Controlla anche **Audience → Publishing status**: deve essere **In production** (altrimenti entrano solo gli account
che hai elencato come tester, e Seppia non riuscirebbe).

### 3.5 I segreti del sito vero

```powershell
npm.cmd run cloudflare:secrets -- --production
```

Genera da solo i due segreti casuali del sito vero (diversi da quelli della prova, com'è giusto) e ti chiede di
incollare Client ID e Client secret. Non vengono mostrati né scritti su file.

```powershell
npm.cmd run health:check -- --production
```

**Cosa aspettarti:** 16 ✔ su `https://www.pastata.it`. Apri anche `http://pastata.it`: deve portarti a
`https://www.pastata.it`.

### 3.6 Diventa il primo proprietario

```powershell
npm.cmd run owner:bootstrap -- --production --email LA-TUA-EMAIL
```

Poi apri `https://www.pastata.it`, **Accedi con Google**, scegli nome e username. Nel Profilo deve comparire il
Pannello. (Se eri già entrato prima di lanciare il comando: **Esci** e rientra.) Nessuno diventa proprietario solo entrando: serve questo comando.

### 3.7 Salva la configurazione

```powershell
git add wrangler.jsonc
```

```powershell
git commit -m "Configurazione Cloudflare: prova, sito vero e dominio"
```

```powershell
git push
```

Se `git push` su `main` viene rifiutato: `git checkout -b config-cloudflare`, `git push -u origin config-cloudflare`
e uniscilo da GitHub.

---

## Parte 4 — Preparare il regalo (15 minuti)

Tutto sul sito vero, con il tuo account.

### 4.1 La foto della Pastata #001

```powershell
npm.cmd run import:pastata-001 -- private\pastata-001.jpg --dry-run
```

Apri `private\pastata-001.preview.webp` e guarda com'è venuta. Poi:

```powershell
npm.cmd run import:pastata-001 -- private\pastata-001.jpg --production
```

Crea il ricordo **Pastata #001 nel tuo diario** (è tuo, privato) con la foto, e lo segna come «parte del regalo».
Finché Seppia non scarta il regalo lo vedi solo tu. Non inventa data, voti o ricetta: si completano dal sito.

### 4.2 La dedica

Sul sito: **Pannello → Contenuti**. Controlla dedica e pagina della storia.

### 4.3 Il codice regalo vero

**Pannello → Regalo → Crea il codice regalo.** Compare **una volta sola**: scrivilo subito su un foglio.
**Non provarlo** (vale una volta sola; il tuo account comunque non può usarlo).

```powershell
npm.cmd run gift:status -- --production
```

Deve dire **ATTIVO, in attesa di essere usato**.

### 4.4 La cartolina con il QR

```powershell
npm.cmd run print:postcard -- --url https://www.pastata.it/regalo
```

(La prima volta, prima di questo: `npx.cmd playwright install chromium`.) I PDF sono in `print\`.

### 4.5 Verifica il QR senza consumare il regalo

Inquadra il QR con il telefono: deve aprire `https://www.pastata.it/regalo`. **Puoi aprire la pagina quante volte
vuoi**: aprirla non consuma niente. Il regalo si consuma solo quando qualcuno, dopo essere entrato con Google,
scrive il codice e conferma. Quindi: guarda la pagina, **non scrivere il codice**.

```powershell
npm.cmd run gift:status -- --production
```

Deve dire ancora **ATTIVO**.

### 4.6 Backup finale

```powershell
npm.cmd run backup:export -- private\backup-prima-consegna --production
```

```powershell
npm.cmd run backup:verify -- private\backup-prima-consegna
```

Copia la cartella su una chiavetta. Contiene dati e foto personali: non caricarla online.

### 4.7 Che cosa succede quando Seppia scarta il regalo

1. Inquadra il QR, entra con Google (non serve che tu conosca la sua email), sceglie nome e username.
2. Scrive il codice. Da quel momento: il **ricettario è suo** (Pannello, ricette di Seppia), tu diventi collaboratore.
3. Nel suo diario trova la **Pastata #001**, condivisa da te. Siete amici nell'app, così potete invitarvi alle
   prossime.
4. Del tuo diario non riceve altro. Lo username `seppia` è riservato a lui: può sceglierlo dopo aver scartato.

---

## Tornare indietro

### Se la pubblicazione va male

Il comando di pubblicazione controlla il sito e, se qualcosa non funziona, **torna da solo alla versione
precedente**. Non tocca mai i dati.

### Tornare indietro a mano (sito di prova o vero)

```powershell
npx.cmd wrangler versions list --env preview
```

```powershell
npx.cmd wrangler rollback ID-DELLA-VERSIONE-PRECEDENTE --env preview
```

(`--env production` per il sito vero.) Ogni versione ha un'etichetta del tipo `pastata 1a2b3c4 catalogo=… schema=0005`:
quelle con `schema=0005` conoscono gli account personali. Riporta online il programma di prima. **Il database non torna indietro**, e
non serve: la migrazione ha solo aggiunto tabelle e colonne, che la versione di prima ignora.

> **Attenzione, una regola sola.** Tornare alla versione **precedente agli account personali** è sicuro **solo
> finché non si sono registrate altre persone**. Quella versione mostrava un unico diario a tutti i membri invitati:
> se nel frattempo altre persone hanno scritto i loro ricordi, chi ha un ruolo nel ricettario li vedrebbe.
> Quindi: sulla prova, oggi, nessun problema. Sul sito vero, dopo la consegna, **non tornare mai a una versione
> precedente a questa**; se serve, si torna alla versione subito prima (che conosce già gli account personali) o si
> corregge in avanti. `docs/DISASTER_RECOVERY.md` §3 spiega come.

### Ripristinare i dati da un backup

Solo se il database fosse danneggiato: `docs/DISASTER_RECOVERY.md` §4. Un backup fatto **prima** di questo
aggiornamento si ripristina anche dopo: ogni pastata torna a chi l'aveva scritta.

### Piano B per la consegna: la versione di prima

Se la parte 2 mostra un problema serio e non c'è tempo di correggerlo, il regalo si consegna con la versione
precedente, completa e già collaudata (un solo diario, accesso su invito):

```powershell
git checkout main
```

(senza unire la pull request), poi le parti 3 e 4 di questa guida funzionano allo stesso modo, con una differenza:
al posto di «sceglie nome e username» Seppia entra e basta, e dopo il regalo vede il diario comune. Gli account
personali si attivano in un secondo momento unendo la pull request e ripubblicando: la migrazione assegna ogni
pastata già scritta a chi l'ha scritta.

---

## Casi particolari

### Voci del diario senza proprietario

Se prima dell'aggiornamento qualcuno aveva scritto una pastata e poi cancellato il proprio account, quella voce non
ha più un autore. Resta nel database ma **non la vede nessuno** (meglio invisibile che assegnata alla persona
sbagliata). Per sapere se ce ne sono:

```powershell
npx.cmd wrangler d1 execute DB --env preview --remote --command "SELECT id, number, custom_title FROM diary_entries WHERE owner_id IS NULL"
```

Per assegnarne una a una persona servono l'identificativo della voce (dalla riga sopra) e l'email della persona:

```powershell
npx.cmd wrangler d1 execute DB --env preview --remote --command "UPDATE diary_entries SET owner_id = (SELECT id FROM users WHERE email = 'EMAIL'), seq = (SELECT coalesce(max(seq), 0) + 1 FROM diary_entries WHERE owner_id = (SELECT id FROM users WHERE email = 'EMAIL')) WHERE id = 'ID-DELLA-VOCE' AND owner_id IS NULL"
```

È un'operazione manuale apposta: chi riceve un ricordo deve deciderlo una persona, non un automatismo.

### Lo spazio per le foto

Ogni account ha **40 MB** (circa 130 foto compresse). Quando li finisce gli viene chiesto di eliminare qualche foto;
gli altri non ne risentono. Il totale del sito si ferma a 900 MB: oltre, si sospendono **solo i nuovi caricamenti**,
il resto continua a funzionare. Numeri e stime: `docs/SOCIAL_COSTS_AND_LIMITS.md`.

Per cambiare lo spazio per account senza toccare il codice: Cloudflare → Workers → `pastata` → **Settings →
Variables** → `PHOTO_USER_LIMIT_BYTES` (in byte), oppure nella sezione `vars` di `wrangler.jsonc`.

### Che cosa NON puoi fare (ed è voluto)

Dal sito e dal Pannello non puoi leggere i diari, le foto o gli amici degli altri account: nemmeno da proprietario.
Chi ha le chiavi dell'account Cloudflare (tu) può tecnicamente leggere il database con gli strumenti di Cloudflare:
è scritto con onestà nella pagina Privacy del sito. Non c'è cifratura «end-to-end».
