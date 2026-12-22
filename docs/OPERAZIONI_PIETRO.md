# OPERAZIONI — riferimento per Pietro (Windows, PowerShell)

Stato: 22.12.2026.

> **Devi aggiornare la prova, pubblicare il sito vero o preparare il QR?** I passi, nell'ordine e con i comandi, sono
> in un posto solo: **`AGGIORNAMENTO_PASTATA_SOCIAL.md`**. Qui restano l'installazione di un PC nuovo, le operazioni
> che capitano dopo la consegna e la tabella di tutti i comandi.

I comandi che toccano il sito vero finiscono con `--production`; quelli con `--preview` lavorano su una copia di prova
separata. Se PowerShell rifiuta `npm`, scrivi `npm.cmd` (e `npx.cmd` al posto di `npx`): è lo stesso programma.

---

## 1. Preparare un PC nuovo

### 1.1 Programmi (10 minuti)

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

### 1.2 Scaricare il progetto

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

### 1.3 Collegare il PC a Cloudflare

```powershell
npm run cloudflare:login
```

Si apre il browser: premi **Allow**. Poi:

```powershell
npm run setup:check
```

Ora «Accesso a Cloudflare» deve avere ✔.

`wrangler.jsonc` deve contenere gli identificativi dei tuoi ambienti (sono su GitHub, se li hai salvati). Se risultano
ancora `DA_CONFIGURARE`, `npm run cloudflare:setup -- --preview` (o `--production`) ritrova database e archivio foto
esistenti senza crearne di nuovi.

---

## 2. Configurare un ambiente da zero

Serve solo se si riparte da un account Cloudflare o Google nuovo. L'ambiente di oggi è già configurato.

1. **Database, archivio foto, pubblicazione, dominio, credenziali, proprietario**: passi 4–7 di
   `AGGIORNAMENTO_PASTATA_SOCIAL.md`. Per la prova si usa `--preview` e si salta il dominio.
2. **Google** (<https://console.cloud.google.com/>): un progetto → **Google Auth Platform → Get started**, nome
   `PASTATA?!`, **External**, la tua email di contatto. **Audience → Publish app**, deve risultare **In production**.
   **Data Access**: niente da aggiungere. **Clients → Create client → Web application**, con *Authorized redirect URI*
   `https://www.pastata.it/api/auth/callback` (per la prova: l'indirizzo di prova seguito da `/api/auth/callback`).
   Le modifiche possono impiegare qualche minuto.
3. **Dominio**: Cloudflare → **Add a domain**, piano **Free**; su OVH, **Server DNS**, i due nameserver indicati da
   Cloudflare (DNSSEC spento). Record `AAAA`, nome `@`, `100::`, **Proxied**, e **Rules → Redirect Rules → Redirect
   from root to WWW**. I record **MX** e **TXT** della posta non si toccano.

DNSSEC è facoltativo: Cloudflare → **DNS → Settings → DNSSEC → Enable**, poi si copia il record **DS** su OVH.

Attiva la verifica in due passaggi su Cloudflare, Google, GitHub e OVH: chi entra in quegli account controlla il sito.

---

## 3. Dopo la consegna

**Niente di settimanale o mensile.** Il sito non ha server da tenere accesi e non «si addormenta».

| Ogni quanto | Cosa | Chi |
|---|---|---|
| **Una volta l'anno** | Rinnovare `pastata.it` su OVH (circa 11 €). Se scade, `www.pastata.it` smette di rispondere | Chi ha l'account OVH |
| Quando capita | Un backup completo: `npm run backup:export` dal PC. Dal sito: **Pannello → Dati e backup → Scarica backup** (solo il ricettario) e **Profilo → Scarica i miei dati** (i propri ricordi) | Tu · chi gestisce il ricettario · ciascuno |
| Solo se arriva un'email | Google cancella le credenziali di accesso se per **6 mesi** nessuno entra con Google (restare collegati non conta). Avvisa 30 giorni prima. **Basta che una persona esca e rientri.** Procedura: `GOOGLE_OAUTH_RECOVERY.md` | Chi ha l'account Google |
| Solo se arriva un'email | Cloudflare o OVH segnalano problemi all'account | Chi ha l'account |

**Limiti gratuiti, in parole semplici** (dettagli e fonti in `docs/M09_COSTS_AND_LIMITS.md`):

- Le pagine del ricettario sono file statici: su Cloudflare sono gratuiti e senza limite.
- L'API (accesso, diario, foto) ha 100.000 richieste al giorno. Un uso normale ne fa poche centinaia. Se si superano,
  l'API si ferma fino a mezzanotte UTC; **non parte nessun addebito** (non c'è una carta collegata).
- Le foto hanno 1 GB di spazio in tutto l'account (prova e vero insieme: per questo dopo il collaudo si svuota la
  prova): a 300 KB l'una sono circa 3.000 foto. Con due pastate a settimana e tre foto l'una
  bastano per oltre nove anni. Il sito avvisa al 70% e all'85% e blocca i nuovi caricamenti a 900 MB; non cancella
  mai le foto vecchie da solo.
- La riscrittura delle ricette usa l'AI di Cloudflare, gratuita fino a 10.000 «Neurons» al giorno: una riscrittura
  ne usa circa 25, e il sito si ferma da solo molto prima del limite. Oltre il limite l'aiutante va «in pausa» fino
  al giorno dopo; **non parte nessun addebito**. Dettagli in `docs/M10_COSTS.md`.
- Il ricettario non ha un numero massimo di ricette: può crescere liberamente.
- Nessuno di questi servizi promette di restare gratuito per sempre: se Cloudflare cambiasse le condizioni, il
  backup (dati + foto) permette di spostarsi altrove.

**Pubblicare una modifica.** `git pull`, `npm install`, `npm run deploy:production`. Usa sempre questo comando e non
`wrangler deploy` a mano: controlla il catalogo e, se la versione nuova non funziona, rimette online la precedente
(quando è sicuro: `DISASTER_RECOVERY.md` §3). Le ricette scritte dall'app non hanno bisogno di pubblicazioni.
Il deploy automatico da GitHub è facoltativo: `DEPLOYMENT_GUIDE.md` §6.

**Chi possiede cosa.** Il QR trasferisce la gestione del ricettario nell'app. Gli account tecnici restano tuoi finché
non decidi diversamente: `OWNER_HANDOVER.md` §2.

---

## 4. Tutti i comandi

| Comando | A cosa serve |
|---|---|
| `npm run setup:check` | Controlla che PC e progetto siano pronti (non cambia nulla) |
| `npm run cloudflare:login` | Collega il PC al tuo account Cloudflare |
| `npm run cloudflare:setup -- --preview\|--production` | Crea, o ritrova, database e archivio foto |
| `npm run cloudflare:secrets -- --preview\|--production` | Carica le credenziali Google e genera il segreto delle sessioni. `--force` per sostituire quelle di Google |
| `npm run cloudflare:domain -- --production --domain www.pastata.it` | Collega il dominio. Vale dalla pubblicazione successiva |
| `npm run deploy:check` | Prova di pubblicazione a vuoto |
| `npm run deploy:preview` · `npm run deploy:production` | Compila, aggiorna il database, controlla il catalogo, pubblica, verifica. `-- --no-rollback` per non tornare indietro da solo |
| `npm run db:migrate:remote -- --preview\|--production` | Aggiorna solo lo schema del database (lo fa già il deploy) |
| `npm run health:check -- <indirizzo>` | Controlla sito e API dall'esterno. `-- --production` dopo aver collegato il dominio |
| `npm run owner:bootstrap -- --production --email …` | Prepara il primo proprietario (una volta) |
| `npm run gift:qr -- --production` | Crea il QR che trasferisce la gestione (`GIFT_REDEMPTION.md`) |
| `npm run gift:check -- --production` | Rilegge il QR e controlla che sia valido, senza usarlo |
| `npm run gift:status -- --production` · `npm run gift:revoke -- --production` | Stato del QR · annullarlo |
| `npm run backup:export -- <cartella> --production` | Scarica dati e foto di tutti: è un documento privato |
| `npm run backup:verify -- <cartella>` | Controlla che un backup sia integro |
| `npm run backup:restore -- <cartella> --preview [--dry-run]` | Ripristina su un database vuoto |
| `npm run storage:audit -- --preview\|--production` | Confronta le foto dichiarate con quelle archiviate (non cambia nulla) |
| `npm run storage:clean-preview [-- --dry-run]` | Toglie le foto di prova. Solo ambiente di prova |
| `npm run account:relink -- --production --email … [--dry-run]` | Dopo un cambio di credenziali Google, se una persona ha perso il ruolo (`GOOGLE_OAUTH_RECOVERY.md`) |
| `npm run setup:local` · `npm run dev:stack` | Prova tutto sul PC, senza Cloudflare |

Se un comando si ferma con un messaggio che inizia con ✖, leggi la riga sotto: dice quale passo manca.
