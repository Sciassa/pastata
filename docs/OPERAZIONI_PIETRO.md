# OPERAZIONI DI PIETRO — dalla prima installazione al 22 dicembre

Guida pratica per Windows (PowerShell). Si segue dall'alto in basso. Ogni comando qui sotto esiste davvero ed è stato
provato; dove un passo dipende da un servizio esterno che non ho potuto toccare (Cloudflare, Google, OVH) è scritto.

**Cosa ti serve:** un PC Windows, circa 2 ore per le fasi A e C, 30 minuti per la B, una carta solo per il dominio
(circa 3,65 €). Nessun abbonamento.

**Regola d'oro:** i comandi che toccano la versione vera finiscono con `--production` e chiedono una conferma scritta.
Quelli con `--preview` lavorano su una copia di prova separata, dove puoi sbagliare senza danni.

---

## Il calendario consigliato

| Quando | Cosa | Perché |
|---|---|---|
| **Oggi (17 dic)** | Fase A intera, Fase B fino al cambio dei nameserver, Fase C | Il cambio dei nameserver può richiedere fino a 48 ore: va avviato prima di partire |
| 18–21 dic | Niente | Il sito sta in piedi da solo |
| **22 dic, mattina** | Controllo finale (Fase D, 10 minuti) | Verifica che tutto risponda prima di consegnare |

Se oggi il dominio non fa in tempo ad attivarsi, c'è un **piano B** già pronto (Fase B, punto B8): la cartolina può
puntare all'indirizzo `workers.dev`, che funziona subito, e il dominio si aggiunge dopo senza ristampare nulla.

**Novità di M10 (19 dic): Le ricette di Seppia.** Dopo il regalo, Seppia ha una sezione tutta sua dove scrive le
proprie ricette e può farsi riscrivere il procedimento «in stile PASTATA?!». Per te cambia poco: non c'è nulla di
nuovo da comprare o configurare (il collegamento all'AI di Cloudflare è già nel progetto ed è gratuito). Ci sono
solo **due prove in più** nella prova generale (A8, punti 8 e 9, circa 15 minuti) e una regola: **sul sito vero non
scrivere nulla nella sezione di Seppia e non riscattare mai il codice vero**, perché chi lo riscatta diventa Seppia.
Se hai già pubblicato prova e vero prima di M10, basta ripubblicarli (`npm run deploy:preview`, poi
`npm run deploy:production`): il database si aggiorna da solo, senza perdere nulla.

---

## FASE A — Mettere online il sito (senza dominio)

### A1. Account (10 minuti)

1. **Cloudflare**: crea un account gratuito su <https://dash.cloudflare.com/sign-up>. Non serve la carta.
   Conferma l'email.
2. Sempre nel pannello Cloudflare apri **Workers & Pages** dal menu a sinistra. La prima volta ti chiede di scegliere
   il tuo **sottodominio `workers.dev`** (per esempio `sciassa`). Sceglilo: è gratuito e comparirà negli indirizzi di
   prova. Segnalo, lo chiamo `<sub>` nel resto della guida.
3. **Google**: userai il tuo account Google per creare le credenziali di accesso (punto A6). Nessun costo.
4. **GitHub**: ce l'hai già (`Sciassa/pastata`).

> Attiva la verifica in due passaggi su Cloudflare (**My Profile → Authentication**) e su Google. Chi entra in
> questi account controlla il sito.

### A2. Programmi sul PC (10 minuti)

1. Installa **Node.js LTS** (versione 22.19 o più recente) da <https://nodejs.org>. Installazione standard.
2. Installa **Git** da <https://git-scm.com/download/win> se non c'è già.
3. Apri **PowerShell** e controlla:

```powershell
node --version
git --version
```

Risultato atteso: `v22.19.0` o superiore, e una versione di git. La versione «LTS» proposta oggi dal sito è la 26:
va bene (i comandi di questa guida sono provati in automatico su Windows sia con Node 26 sia con Node 22).

4. Controlla che PowerShell lasci partire `npm`:

```powershell
npm --version
```

Se invece di un numero compare un errore rosso che parla di **«esecuzione di script disabilitata»** (su Windows
appena installato è l'impostazione di partenza), lancia questo comando una volta sola e rispondi `S`:

```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

Vale solo per il tuo utente e non richiede i permessi di amministratore. Poi riprova `npm --version`.

> **Nota sui comandi con `--`.** Molti comandi di questa guida hanno la forma `npm run qualcosa -- --opzione`: quel
> `--` isolato va scritto, spazi compresi. Con alcune vecchie versioni di npm PowerShell lo «mangia»: i comandi di
> PASTATA?! se ne accorgono, recuperano le opzioni da soli e scrivono una riga di avviso. Ogni comando dice sempre
> su quale ambiente sta lavorando (PROVA o PRODUZIONE) prima di fare qualcosa: leggi quella riga.

### A3. Scarica il progetto

```powershell
cd $HOME\Documents
git clone https://github.com/Sciassa/pastata.git
cd pastata
git checkout main
git pull
npm install
```

`npm install` dura un paio di minuti. Poi:

```powershell
npm run setup:check
```

Risultato atteso: Node e dipendenze con ✔; «Accesso a Cloudflare» con ✖ (lo sistemi al passo dopo); il resto con «·»
(passi non ancora fatti).

### A4. Collega il PC a Cloudflare

```powershell
npm run cloudflare:login
```

Si apre il browser: premi **Allow**. Poi:

```powershell
npm run setup:check
```

Ora «Accesso a Cloudflare» deve avere ✔.

### A5. Ambiente di PROVA: database, archivio foto, primo deploy

```powershell
npm run cloudflare:setup -- --preview
```

Crea il database `pastata-prova` e l'archivio foto `pastata-prova-foto` (solo se non esistono) e scrive i loro
identificativi in `wrangler.jsonc`. Non sono segreti.

```powershell
npm run deploy:preview
```

Compila il sito, applica lo schema al database e pubblica. Alla fine stampa l'indirizzo, del tipo:

```
✔ Pubblicato: https://pastata-prova.<sub>.workers.dev
Il sito risponde. Mancano ancora i segreti (Accesso con Google configurato; Codice regalo configurato)
```

Aprilo nel browser: vedi PASTATA?! con le ricette. L'accesso ancora non funziona: è normale.

> **Se una pubblicazione va male.** Il comando controlla il sito dopo averlo pubblicato. Se qualcosa che prima
> funzionava smette di funzionare, **torna da solo alla versione precedente** e lo scrive («Sono TORNATO alla
> versione precedente»). Se si ferma con «NON ho pubblicato», online è rimasto tutto com'era. In nessun caso
> tocca i dati. I dettagli sono in `docs/DISASTER_RECOVERY.md` §3.

### A6. Credenziali Google (15 minuti)

1. Apri <https://console.cloud.google.com/> con il tuo account Google.
2. In alto, selettore dei progetti → **New project** → nome `PASTATA` → **Create**. Selezionalo.
3. Menu ☰ → **APIs & Services → OAuth consent screen** (si apre **Google Auth Platform**) → **Get started**:
   - **App name**: `PASTATA?!` · **User support email**: la tua
   - **Audience**: **External**
   - **Contact information**: la tua email
   - accetta e **Create**.
4. Nella sezione **Audience**: alla voce **Publishing status** premi **Publish app** e conferma. Deve risultare
   **In production**. (Con i soli dati base — nome ed email — Google non richiede alcuna verifica. Serve perché Seppia
   possa entrare senza che tu debba registrare prima la sua email.)
5. Nella sezione **Data Access** non aggiungere nulla: bastano gli scope predefiniti `openid`, `email`, `profile`.
6. Sezione **Clients** → **Create client**:
   - **Application type**: **Web application**
   - **Name**: `PASTATA prova`
   - **Authorized JavaScript origins**: lascia vuoto
   - **Authorized redirect URIs** → **Add URI**:
     `https://pastata-prova.<sub>.workers.dev/api/auth/callback`
   - **Create**.
7. Compare una finestra con **Client ID** e **Client secret**. Lasciala aperta: il secret si vede solo adesso.

Torna in PowerShell:

```powershell
npm run cloudflare:secrets -- --preview
```

Lo script genera da solo due segreti casuali (sessioni e codici regalo), poi ti chiede di incollare Client ID e
Client secret. Il secret non viene mostrato mentre lo incolli. Nessun segreto viene scritto su file.

```powershell
npm run health:check -- https://pastata-prova.<sub>.workers.dev
```

Risultato atteso: tutte le righe con ✔ e «Tutto a posto.»

> Le modifiche alle credenziali Google possono impiegare da 5 minuti a qualche ora per attivarsi. Se l'accesso dà
> `redirect_uri_mismatch`, controlla che l'indirizzo al punto 6 sia identico (https, niente barra finale) e riprova
> dopo qualche minuto.

### A7. Diventa il primo proprietario della PROVA

```powershell
npm run owner:bootstrap -- --preview --email TUA-EMAIL@gmail.com
```

Poi apri il sito di prova e **Accedi con Google** con quell'account. Nella pagina **Profilo** (l'omino in alto) compare
il pulsante del **Pannello**; l'indirizzo diretto è `/admin`. Nessun altro può
diventare proprietario da solo: serve questo comando, cioè l'accesso al tuo account Cloudflare.

### A8. Prova generale con due account (20 minuti) — importante

Ti servono due account Google: il tuo e uno qualsiasi altro (un secondo account tuo va benissimo) che farà «Seppia».
Da quando ci sono gli **account personali** chiunque può entrare con Google, e ognuno ha il suo diario privato: la
prova completa di riservatezza, amicizie e ricordi condivisi è in `docs/AGGIORNAMENTO_PASTATA_SOCIAL.md`, parte 2.
Qui sotto c'è la parte che riguarda il regalo.

1. Con il tuo account: **Diario → Nuova pastata**, crea una voce e carica una foto dal telefono o dal PC. Se vuoi
   provare anche la Pastata #001: `npm run import:pastata-001 -- private\pastata-001.jpg --preview`.
2. **Pannello → Regalo → Crea il codice regalo**. Compare un codice che inizia con `TEST-` (i codici di prova non
   valgono mai sul sito vero). Copialo.
3. Apri una finestra **in incognito** e vai su `https://pastata-prova.<sub>.workers.dev/regalo`.
4. **Scarta il regalo → Accedi con Google** con il secondo account → scrivi prima un codice sbagliato (deve dare
   errore), poi quello giusto.
5. Deve comparire **«Scartato. Questo ricettario adesso è tuo.»** Il secondo account ora vede il Pannello. Nel suo
   diario c'è **solo** la Pastata #001 (se l'hai caricata), come ricordo condiviso: la pastata del punto 1 **non**
   deve esserci.
6. Torna nella prima finestra e ricarica: il tuo account è diventato **collaboratore** (niente Pannello). Il tuo
   diario è intatto ed è rimasto tuo.
7. Prova anche dal **telefono**: apri l'indirizzo di prova, accedi, e dal menu del browser scegli **Installa app**.
8. **Le ricette di Seppia.** Con il **tuo** account apri *Le ricette di Seppia* (dalla home o dal catalogo): vedi la
   ricetta di esempio e **non** vedi «Scrivi una ricetta» (giusto: non sei Seppia). Con il **secondo** account (quello
   che ha scartato il regalo di prova) il pulsante c'è: crea una ricetta, pubblicala, poi aprila da una finestra in
   incognito senza accedere: si deve vedere, con il badge «Ricetta di Seppia».
9. **La riscrittura vera.** Sempre con il secondo account, nel passo «Procedimento» dell'editor prova i sei racconti
   di `docs/M10_AI_REWRITE.md` §9 e premi **Riscrivi in stile PASTATA?!**. È l'unica prova possibile della qualità
   dell'italiano: da chi ha scritto il codice non poteva essere fatta. Tre esiti:
   - scrive bene e non inventa nulla → a posto;
   - scrive male → prova l'altro modello (stessa pagina, punto 6);
   - risponde sempre «Oggi il nostro aiutante è in pausa» → spegnilo (`docs/M10_AI_REWRITE.md` §11) e scrivimi
     l'errore che vedi con `npx wrangler tail --env preview`. Il resto del sito funziona comunque: Seppia può
     scrivere le ricette a mano.

Se tutto questo funziona, la parte difficile è fatta. Se qualcosa non va, fermati qui e scrivimi cosa vedi.

**Dopo la prova: togli le foto di prova.** L'ambiente di prova e quello vero dividono lo stesso gigabyte gratuito
per le foto. Finito il collaudo:

```powershell
npm run storage:clean-preview -- --dry-run
```

```powershell
npm run storage:clean-preview
```

Il primo mostra cosa verrebbe tolto, il secondo lo toglie (chiede di scrivere `svuota`). Lavora **solo**
sull'ambiente di prova: rifiuta `--production`, e si ferma se prova e vero avessero per errore lo stesso archivio.
Toglie le foto di prova; pastate, voti e utenti di prova restano. Controllo:

```powershell
npm run storage:audit -- --preview
```

**Facoltativo (5 minuti): la prova «credenziali Google sostituite».** Serve a sapere in anticipo cosa succede se un
giorno Google cancellasse le credenziali per inattività. È descritta in `docs/GOOGLE_OAUTH_RECOVERY.md` §5: si crea
un secondo client nello stesso progetto, lo si carica sulla PROVA e si controlla che il tuo account ritrovi il suo
ruolo e il suo diario.

### A9. Ambiente VERO

Stessi passi, con `--production`. Ti verrà chiesto di scrivere una parola di conferma.

```powershell
npm run cloudflare:setup -- --production
npm run deploy:production
```

Indirizzo temporaneo: `https://pastata.<sub>.workers.dev`.

In Google (**Clients → Create client**) crea un **secondo** client: tipo **Web application**, nome `PASTATA`,
redirect URI `https://pastata.<sub>.workers.dev/api/auth/callback`. Poi:

```powershell
npm run cloudflare:secrets -- --production
npm run health:check -- https://pastata.<sub>.workers.dev
npm run owner:bootstrap -- --production --email TUA-EMAIL@gmail.com
```

Apri `https://pastata.<sub>.workers.dev`, accedi con Google: sei il proprietario del sito vero (lo resterai finché
Seppia non scarta il regalo).

### A10. Salva la configurazione su GitHub

`wrangler.jsonc` ora contiene gli identificativi di database e archivi. Vanno salvati:

```powershell
git add wrangler.jsonc
git commit -m "Configurazione Cloudflare: identificativi di D1 e KV"
git push
```

> Se `git push` su `main` viene rifiutato, crea un ramo (`git checkout -b config-cloudflare`, poi `git push -u origin
> config-cloudflare`) e uniscilo da GitHub.

---

## FASE B — Il dominio `pastata.it`

### B1. Compra SOLO il dominio su OVHcloud

1. Vai su <https://www.ovhcloud.com/it/domains/> e cerca `pastata.it`.
2. Aggiungi al carrello **solo** `pastata.it`, durata **1 anno**.
3. Nel carrello **togli tutto il resto**. Voci da rifiutare se compaiono: hosting web, DNS Anycast, caselle email a
   pagamento, certificati SSL, «Protezione», pacchetti. (Non ho potuto vedere il carrello: controlla tu il totale.)
4. **Totale atteso: 2,99 € + IVA, cioè circa 3,65 €.** Se è più alto, c'è ancora un'opzione da togliere.
5. Per i domini `.it` servono i tuoi dati anagrafici e il codice fiscale. Completa il pagamento.

Dal secondo anno il rinnovo costa 8,99 € + IVA (circa 10,97 €) all'anno. È l'unico costo ricorrente del progetto.
Decidi tu se lasciare attivo il **rinnovo automatico** (comodo, ma addebita la carta) o rinnovare a mano: OVH manda
avvisi via email a 60, 30, 15, 7 e 3 giorni dalla scadenza.

### B2. Porta il dominio su Cloudflare (gratis)

1. Pannello Cloudflare → **Add a domain** (o **Onboard a domain**) → scrivi `pastata.it` → **Continue**.
2. Scegli il piano **Free** (0 $).
3. Cloudflare mostra i record DNS trovati: prosegui.
4. Alla fine ti dà **due nameserver** (del tipo `xxx.ns.cloudflare.com`). Tieni aperta la pagina.

### B3. Cambia i nameserver su OVH

1. Area clienti OVH → **Web Cloud → Nomi di dominio → pastata.it**.
2. Scheda **Server DNS** → **Modifica i server DNS**.
3. Sostituisci quelli di OVH con i **due nameserver di Cloudflare** → conferma.
4. **Non** attivare DNSSEC su OVH in questa fase (se è attivo, disattivalo prima del cambio).

Ora si aspetta: di solito meno di un'ora, al massimo 48. Cloudflare ti scrive un'email quando `pastata.it` è
**Active**. Nel frattempo puoi fare la Fase C.

### B4. Collega il sito al dominio

Quando il dominio è **Active** su Cloudflare:

```powershell
npm run cloudflare:domain -- --production --domain www.pastata.it
npm run deploy:production
```

Cloudflare crea da solo il record DNS e il certificato HTTPS per `www.pastata.it` (può volerci qualche minuto).
Da questo momento il sito vero risponde **solo** su `https://www.pastata.it`: l'indirizzo `workers.dev` si spegne.

### B5. Aggiorna Google

**Google Auth Platform → Clients → PASTATA** → **Authorized redirect URIs** → **Add URI**:
`https://www.pastata.it/api/auth/callback` → **Save**. Puoi togliere quello `workers.dev`.

### B6. `pastata.it` senza www → `www.pastata.it`

1. Cloudflare → `pastata.it` → **DNS → Records → Add record**: tipo **AAAA**, nome `@`, indirizzo `100::`,
   **Proxied** (nuvola arancione) → **Save**. È un indirizzo «segnaposto»: serve solo a far passare la richiesta da
   Cloudflare, che la reindirizza.
2. **Rules → Redirect Rules → Create rule** → modello **Redirect from root to WWW** → **Deploy**.
3. **SSL/TLS → Edge Certificates** → attiva **Always Use HTTPS**.

### B7. Controllo

```powershell
npm run health:check -- --production
```

Deve dare «Tutto a posto.» su `https://www.pastata.it`. Apri anche `http://pastata.it` nel browser: deve portarti a
`https://www.pastata.it`. Poi salva la configurazione:

```powershell
git add wrangler.jsonc
git commit -m "Dominio definitivo"
git push
```

DNSSEC è facoltativo e si può fare dopo Natale: Cloudflare → **DNS → Settings → DNSSEC → Enable**, poi copia il
record **DS** in OVH (scheda **DS Records** del dominio).

### B8. Piano B — se il dominio non si attiva in tempo

Non comprare o stampare nulla di diverso: usa l'indirizzo che già funziona.

- Genera la cartolina con `https://pastata.<sub>.workers.dev/regalo` (Fase C, punto C5).
- Quando il dominio sarà attivo, collegalo **tenendo vivo anche il vecchio indirizzo**, così il QR stampato continua
  a funzionare:

```powershell
npm run cloudflare:domain -- --production --domain www.pastata.it --keep-workers-dev https://pastata.<sub>.workers.dev
npm run deploy:production
```

  e aggiungi (senza togliere l'altro) il redirect URI `https://www.pastata.it/api/auth/callback` in Google.

---

## FASE C — Preparare il regalo

Tutto sull'ambiente vero, con il tuo account da proprietario.

### C1. La dedica e i contenuti

Sul sito: **Pannello → Contenuti**. Controlla la dedica, il nome del proprietario e la pagina della storia.

### C2. La foto della Pastata #001

La foto resta nella cartella `private\` del progetto, che git ignora: non finisce mai su GitHub.

```powershell
mkdir private -Force
copy "C:\percorso\della\foto.jpg" private\pastata-001.jpg
npm run import:pastata-001 -- private\pastata-001.jpg --dry-run
```

La prova crea `private\pastata-001.preview.webp`: aprila e guarda com'è venuta (ridotta, compressa, senza dati GPS).
Se va bene:

```powershell
npm run import:pastata-001 -- private\pastata-001.jpg --production
```

Crea la voce **Pastata #001** nel **tuo** diario, senza data, voti o ricetta (non si inventa nulla: si completano dal
sito), ci collega la foto e la segna come parte del regalo: quando Seppia lo scarta diventa un ricordo condiviso tra
voi due. Fino ad allora la vedi solo tu. Si può rilanciare: non crea doppioni.

Se nel tuo diario esiste già una pastata numero 1 (per esempio scritta dal sito), il comando usa quella: te lo dice,
e sul sito vero chiede conferma prima di segnarla come parte del regalo. Il ricordo che verrà condiviso lo riconosci nel
tuo **Diario**: aprendolo c'è scritto «Fa parte del regalo: chi lo scarta lo riceve condiviso». Un ricordo creato solo dal sito, senza questo comando, **non** viene condiviso da solo con
il regalo: dopo che Seppia l'ha scartato puoi comunque invitarlo tu, dal ricordo.

### C3. Backup prima della consegna

```powershell
npm run backup:export -- private\backup-prima-consegna --production
npm run backup:verify -- private\backup-prima-consegna
```

Copia la cartella `private\backup-prima-consegna` su una chiavetta. Contiene dati e foto personali: non caricarla
online.

### C4. Il codice regalo vero

1. Sul sito vero: **Pannello → Regalo → Crea il codice regalo** (scadenza consigliata: **Nessuna scadenza** o **90
   giorni**).
2. Il codice (quattro gruppi di cinque caratteri, per esempio `K7QW2-9MHTX-…`) compare **una volta sola**. Nel
   database non c'è: nemmeno io o te possiamo rileggerlo.
3. **Scrivilo subito** su un foglio. Lo metterai sulla cartolina.
4. **Non provarlo**: vale una volta sola. Il percorso l'hai già provato in A8 con un codice di prova. (Peraltro il sito
   rifiuta il tuo account: chi crea il codice non può usarlo per sé.)

Se lo perdi: **Crea un codice nuovo** dallo stesso pannello (quello vecchio smette di valere).
Controllo dal PC, senza vedere il codice: `npm run gift:status -- --production`.

### C5. La cartolina con il QR

La prima volta scarica il browser che disegna i PDF (circa 150 MB, una volta sola):

```powershell
npx playwright install chromium
```

Poi:

```powershell
npm run print:postcard -- --url https://www.pastata.it/regalo
```

(con il piano B: `--url https://pastata.<sub>.workers.dev/regalo`)

Crea nella cartella `print\` i PDF pronti per la stampa: `cartolina-fronte.pdf`, `cartolina-retro.pdf` (A6,
148 × 105 mm), `fascetta-pasta.pdf`, `certificato.pdf`. Il comando **rilegge il QR** dall'immagine e si ferma se non
porta all'indirizzo giusto. Sul retro ci sono **quattro caselle vuote**: scrivici il codice a mano, in stampatello.

Se preferisci il codice stampato:

```powershell
npm run print:postcard -- --url https://www.pastata.it/regalo --with-code
```

Ti chiede il codice e salva i file in `private\stampa\` (cartella privata). Il codice non entra mai nel QR.

**Prima di stampare:** inquadra il QR sullo schermo con il telefono: deve aprire la pagina del regalo.
**Stampa:** al 100% (senza «adatta alla pagina»), su cartoncino. Inquadra di nuovo il QR stampato.

### C6. Lista finale prima di partire

- [ ] `npm run health:check -- --production` → «Tutto a posto.»
- [ ] Sei entrato sul sito vero con Google dal telefono
- [ ] La Pastata #001 si vede nel tuo diario, con la foto
- [ ] Con un secondo account Google il sito ti fa entrare e il diario è **vuoto** (non vede la tua #001)
- [ ] La dedica è quella giusta
- [ ] Sul sito vero, *Le ricette di Seppia* mostra solo la ricetta di esempio e a te non offre «Scrivi una ricetta»
- [ ] `npm run gift:status -- --production` dice **ATTIVO, in attesa di essere usato**
- [ ] Cartolina stampata, codice scritto, QR provato dal telefono
- [ ] Backup su chiavetta
- [ ] `wrangler.jsonc` salvato su GitHub

---

## FASE D — 22 dicembre

**La mattina (10 minuti, anche dal telefono):**

1. Apri `https://www.pastata.it`: il sito si apre.
2. Apri `https://www.pastata.it/api/health`: deve contenere `"ok":true`.
3. Entra con Google e controlla che la Pastata #001 sia nel **tuo** diario (finché il regalo non è scartato la vedi
   solo tu).

**La consegna.** Seppia inquadra il QR → pagina del regalo → **Scarta il regalo** → **Accedi con Google** con il
suo account → scrive il codice → **«Scartato. Questo ricettario adesso è tuo.»** → la pagina gli spiega come metterla
sulla schermata Home (sul Nothing Phone: menu ⋮ di Chrome → **Installa app**).

Da quel momento **il ricettario è di Seppia**, tu diventi **collaboratore**: il Pannello è suo. Può cambiare il tuo
ruolo o togliertelo da **Pannello → Ruoli nel ricettario** (perdi il ruolo, non il tuo account). Ognuno tiene il proprio diario:
nel suo trova la **Pastata #001**, che gli hai condiviso con il regalo; il resto del tuo diario resta tuo. Siete già
amici nell'app: per le prossime pastate basta invitarsi dal ricordo.

Da quel momento, inoltre, **solo quell'account** può scrivere in *Le ricette di Seppia*: non tu, non altri
proprietari che Seppia dovesse nominare. La ricetta di esempio diventa sua: può modificarla o eliminarla.

**Se qualcosa va storto:**

| Cosa succede | Cosa fare |
|---|---|
| «Il codice non è giusto» | Ricontrolla i caratteri: non esistono `0`, `1`, `O`, `I`. Maiuscole/minuscole indifferenti |
| «Troppi tentativi» | Dopo 5 errori si aspetta 15 minuti. Il codice resta valido |
| Codice perso o illeggibile | Entra tu (sei ancora proprietario) → **Pannello → Regalo → Crea un codice nuovo** |
| L'accesso con Google non parte | Controlla il redirect URI (B5). Nel frattempo il ricettario si consulta lo stesso |
| Il sito non si apre | `npm run health:check -- --production` dal PC; vedi `docs/DISASTER_RECOVERY.md` |

---

## FASE E — Dopo: cosa resta da fare (poco)

**Niente di settimanale o mensile.** Il sito non ha server da tenere accesi e non «si addormenta».

| Ogni quanto | Cosa | Chi |
|---|---|---|
| **Una volta l'anno** | Rinnovare `pastata.it` su OVH (circa 11 €). Se scade, il sito su `www.pastata.it` smette di rispondere | Chi ha l'account OVH |
| Quando capita | Un backup: `npm run backup:export` dal PC, oppure, dal sito, **Pannello → Dati e backup → Scarica backup** (solo il ricettario) e **Profilo → Scarica i miei dati** (i propri ricordi e le proprie foto) | Seppia o tu |
| Solo se arriva un'email | Google cancella le credenziali di accesso se per **6 mesi** nessuno entra sul sito con Google (restare collegati non conta: serve un nuovo accesso). Avvisa per email 30 giorni prima, all'indirizzo di contatto del progetto Google. **Basta che una persona esca e rientri con Google.** Se venissero cancellate, per 30 giorni si ripristinano con un clic; dopo se ne creano di nuove. I dati non si perdono. Procedura: `docs/GOOGLE_OAUTH_RECOVERY.md` | Chi ha l'account Google |
| Solo se arriva un'email | Cloudflare o OVH segnalano problemi all'account | Chi ha l'account |

**Limiti gratuiti, in parole semplici** (dettagli e fonti in `docs/M09_COSTS_AND_LIMITS.md`):

- Le pagine del ricettario sono file statici: su Cloudflare sono gratuiti e senza limite.
- L'API (accesso, diario, foto) ha 100.000 richieste al giorno. Un uso normale ne fa poche centinaia. Se si superano,
  l'API si ferma fino a mezzanotte UTC; **non parte nessun addebito** (non c'è una carta collegata).
- Le foto hanno 1 GB di spazio in tutto l'account (prova e vero insieme: per questo dopo il collaudo si svuota la
  prova, A8): a 300 KB l'una sono circa 3.000 foto. Con due pastate a settimana e tre foto l'una
  bastano per oltre nove anni. Il sito avvisa al 70% e all'85% e blocca i nuovi caricamenti a 900 MB; non cancella
  mai le foto vecchie da solo.
- La riscrittura delle ricette usa l'AI di Cloudflare, gratuita fino a 10.000 «Neurons» al giorno: una riscrittura
  ne usa circa 25, e il sito si ferma da solo molto prima del limite. Oltre il limite l'aiutante va «in pausa» fino
  al giorno dopo; **non parte nessun addebito**. Dettagli in `docs/M10_COSTS.md`.
- Il ricettario non ha un numero massimo di ricette: può crescere quanto volete.
- Nessuno di questi servizi promette di restare gratuito per sempre: se Cloudflare cambiasse le condizioni, il
  backup (dati + foto) permette di spostarsi altrove.

**Aggiornamenti del sito.** Per pubblicare una modifica dal PC: `git pull`, `npm install`, poi
`npm run deploy:production`. Usa sempre questo comando e non `wrangler deploy` a mano: è lui che controlla il
catalogo e che torna indietro da solo se la versione nuova non funziona. Le ricette che Seppia scrive nella sua
sezione **non** hanno bisogno di nessuna pubblicazione: compaiono sul sito appena le pubblica dall'app.
In alternativa puoi attivare il deploy automatico da GitHub a ogni modifica su `main`: è descritto in
`docs/DEPLOYMENT_GUIDE.md` (serve creare un token Cloudflare dedicato). Non è necessario per il regalo.

**Chi possiede cosa.** Il regalo trasferisce il **ricettario** (proprietà nell'app). Gli **account tecnici**
restano tuoi finché non decidi diversamente: Cloudflare (sito, dati, foto), Google Cloud (accesso), GitHub (codice),
OVH (dominio). Come passarli a Seppia, se e quando vorrete, è in `docs/OWNER_HANDOVER.md`.

---

## Tutti i comandi, in breve

| Comando | A cosa serve |
|---|---|
| `npm run setup:check` | Controlla che PC e progetto siano pronti (non cambia nulla) |
| `npm run cloudflare:login` | Collega il PC al tuo account Cloudflare |
| `npm run cloudflare:setup -- --preview\|--production` | Crea database e archivio foto (una volta) |
| `npm run cloudflare:secrets -- --preview\|--production` | Carica i segreti (Google, sessioni, regalo) |
| `npm run cloudflare:domain -- --production --domain www.pastata.it` | Collega il dominio definitivo |
| `npm run db:migrate:remote -- --preview\|--production` | Aggiorna lo schema del database (lo fa già il deploy) |
| `npm run deploy:preview` · `npm run deploy:production` | Compila, controlla gli identificativi del catalogo, pubblica, verifica; se la versione nuova non funziona torna alla precedente (`-- --no-rollback` per non farlo) |
| `npm run deploy:check` | Prova di deploy senza pubblicare |
| `npm run health:check -- <indirizzo>` | Controlla sito e API dall'esterno |
| `npm run owner:bootstrap -- --production --email …` | Prepara il primo proprietario (una volta) |
| `npm run gift:status -- --production` · `npm run gift:revoke -- --production` | Stato del codice regalo · annullarlo |
| `npm run import:pastata-001 -- private\pastata-001.jpg --production` | Carica la foto della Pastata #001 |
| `npm run backup:export -- <cartella> --production` | Scarica dati e foto |
| `npm run backup:verify -- <cartella>` | Controlla che un backup sia integro |
| `npm run backup:restore -- <cartella> --preview [--dry-run]` | Ripristina su un database vuoto |
| `npm run storage:audit -- --preview\|--production` | Confronta le foto dichiarate con quelle davvero archiviate (non cambia nulla) |
| `npm run storage:clean-preview [-- --dry-run]` | Dopo il collaudo: toglie le foto di prova. Solo ambiente di PROVA |
| `npm run account:relink -- --production --email … [--dry-run]` | Solo dopo un cambio di credenziali Google, se una persona ha perso il ruolo (`docs/GOOGLE_OAUTH_RECOVERY.md`) |
| `npx playwright install chromium` | Una volta, prima della cartolina |
| `npm run print:postcard -- --url https://…/regalo` | Genera la cartolina con il QR |
| `npm run setup:local` · `npm run dev:stack` | Prova tutto sul PC, senza Cloudflare (facoltativo) |

Se un comando si ferma con un messaggio che inizia con ✖, leggi la riga sotto: dice quale passo manca.
