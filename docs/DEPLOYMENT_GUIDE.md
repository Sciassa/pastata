# PASTATA?! — guida al deploy (riferimento tecnico)

Stato: 22.12.2026. PASTATA?! gira su **Cloudflare** (Workers + D1 + KV, e Workers AI per la riscrittura
delle ricette di Seppia), con accesso **Google**.
Supabase non serve più; le vecchie istruzioni sono nella cronologia di git e lo schema in `legacy/supabase/`.

- Vuoi **fare** il rilascio, passo passo, da Windows? → `AGGIORNAMENTO_PASTATA_SOCIAL.md`. Questa pagina è il riferimento.
- PC nuovo e tabella dei comandi → `OPERAZIONI_PIETRO.md`. Controlli prima del via → `LIVE_RELEASE_CHECKLIST.md`.
- Come è fatto il sistema → `M09_ARCHITECTURE.md`. Costi e limiti → `M09_COSTS_AND_LIMITS.md`.
- Le ricette di Seppia e la riscrittura con l'AI → `M10_ARCHITECTURE.md`, `M10_AI_REWRITE.md`, `M10_COSTS.md`.
- La demo su GitHub Pages è separata da tutto questo: `DEMO_GUIDE.md`.

Niente di quanto segue è stato eseguito su un account vero: i comandi sono stati provati in locale, con
l'emulatore ufficiale e con `--dry-run`. Dove un passo dipende da Cloudflare, Google o OVH è scritto.

## 0. Prerequisiti

- Node.js **22.19 o più recente**, npm, git. `npm run setup:check` controlla tutto e non modifica nulla.
- Account gratuiti: Cloudflare, Google (per Google Cloud Console), GitHub. OVHcloud solo per il dominio.
- Nessuna carta di credito su Cloudflare: i piani gratuiti non la chiedono, e senza carta non possono partire addebiti.

```bash
git clone https://github.com/Sciassa/pastata.git
```

```bash
cd pastata && npm ci
```

```bash
npm run setup:check
```

## 1. Provare tutto sul PC, senza Cloudflare

```bash
npm run setup:local
```

```bash
npm run dev:stack
```

`setup:local` crea `.dev.vars` (segreti finti, ignorato da git) e il database locale. `dev:stack` compila il sito
e avvia Worker, D1, KV e un provider di accesso finto su `http://localhost:8788`: si entra come «Pietro (prova)»
o «Seppia (prova)» senza Google. Serve per le prove e per `npm run test:e2e:worker`.

## 2. Ambienti

| | Prova | Vero |
|---|---|---|
| Opzione dei comandi | `--preview` | `--production` (chiede una conferma scritta) |
| Worker | `pastata-prova` | `pastata` |
| Indirizzo iniziale | `https://pastata-prova.<sub>.workers.dev` | `https://pastata.<sub>.workers.dev`, poi `https://www.pastata.it` |
| QR del trasferimento | prefisso `TEST`, file `pastata-qr-prova` | file `pastata-qr`, solo con il dominio collegato |

I due ambienti hanno database, foto e segreti separati. Tutto ciò che si prova in «prova» non tocca il vero.

## 3. Prima pubblicazione di un ambiente

Nell'ordine (esempio per la prova; per il vero si sostituisce `--preview` con `--production`):

| # | Comando | Cosa fa |
|---|---|---|
| 1 | `npm run cloudflare:login` | Apre il browser e collega il PC all'account Cloudflare |
| 2 | `npm run cloudflare:setup -- --preview` | Crea il database D1 e l'archivio KV se non esistono, e scrive i loro identificativi in `wrangler.jsonc`. Rilanciarlo non crea doppioni |
| 3 | `npm run deploy:preview` | Build, controlli della build, migrazioni D1, pubblicazione, controllo di salute |
| 4 | Credenziali Google (§4) | |
| 5 | `npm run cloudflare:secrets -- --preview` | Genera `SESSION_SECRET` se manca; chiede Client ID e Client secret di Google senza mostrarli |
| 6 | `npm run health:check -- https://pastata-prova.<sub>.workers.dev` | Controlla da fuori sito, API, intestazioni e configurazione. Con `--production` al posto dell'indirizzo funziona dopo aver collegato il dominio |
| 7 | `npm run owner:bootstrap -- --preview --email TUA-EMAIL@gmail.com` | Registra l'invito da proprietario. Poi si entra nel sito con quell'account |

Dopo il passo 2 sul vero, `wrangler.jsonc` va salvato su GitHub: contiene identificativi, non segreti.

## 4. Google: credenziali di accesso

Google Cloud Console → **Google Auth Platform** (schermate in `OPERAZIONI_PIETRO.md` §2):

- Tipo di pubblico: **External**; stato: **In production** (in «Testing» gli accessi scadono dopo 7 giorni).
- Dati richiesti: solo `openid`, `email`, `profile`. Con questi non serve la verifica dell'app da parte di Google.
- Client di tipo **Web application**. *Authorized redirect URIs*, uno per indirizzo usato:
  - `https://pastata-prova.<sub>.workers.dev/api/auth/callback`
  - `https://pastata.<sub>.workers.dev/api/auth/callback`
  - `https://www.pastata.it/api/auth/callback`
- Il *Client secret* va solo in `npm run cloudflare:secrets`. Mai in un file, in GitHub o in chat.

Google cancella i client che nessuno usa per 6 mesi (avvisa via email 30 giorni prima): `DISASTER_RECOVERY.md` §6.

## 5. Dominio

1. Acquisto di `pastata.it` su OVHcloud (solo il dominio, nessun servizio aggiuntivo).
2. Cloudflare → *Add a domain* → piano **Free** → Cloudflare indica due nameserver.
3. OVHcloud → dominio → *Server DNS* → si mettono i due nameserver di Cloudflare. Può servire fino a 48 ore.
4. `npm run cloudflare:domain -- --production --domain www.pastata.it`, poi `npm run deploy:production`.
   Il Worker risponde su `www.pastata.it` e l'API accetta solo quell'indirizzo (`APP_ORIGINS`).
5. Google: aggiungere `https://www.pastata.it/api/auth/callback`.
6. Cloudflare → *Rules → Redirect Rules* → modello **Redirect from root to WWW**; un record DNS per `pastata.it`
   con la nuvola arancione; *SSL/TLS → Edge Certificates → Always Use HTTPS* acceso.
7. `npm run health:check -- https://www.pastata.it`

Se il dominio non è pronto in tempo: `npm run cloudflare:domain -- --production --domain www.pastata.it
--keep-workers-dev https://pastata.<sub>.workers.dev` tiene validi entrambi gli indirizzi.
Per tornare al solo `workers.dev`: `--domain none`.

## 6. Pubblicare un aggiornamento

Dal PC:

```bash
git pull
```

```bash
npm run deploy:production
```

Cosa fa, in ordine (`scripts/ops/deploy-flow.ts`):

1. compila il sito e ne controlla il contenuto (foto, segreti, header);
2. annota la versione online e, se l'indirizzo è già noto, come stanno i controlli **prima** di pubblicare;
3. applica le migrazioni mancanti del database (solo aggiunte);
4. **controlla gli identificativi del catalogo**: se una ricetta di base della versione nuova ha lo stesso
   identificativo di una ricetta creata nell'app, si ferma (pubblicando, quella dell'app sparirebbe dal sito):
   niente pubblicazione, nessuna ricetta archiviata. Non esiste un numero massimo di ricette;
5. pubblica il Worker, con un'etichetta che dice codice, catalogo e ultima migrazione;
6. controlla dall'esterno, compreso che online ci sia proprio la versione nuova;
7. se un controllo che prima passava non passa più, **torna da solo alla versione precedente** quando è sicuro
   (i casi sono in `DISASTER_RECOVERY.md` §3). Mai a una versione con schema anteriore a `0005` o sconosciuto: quelle
   mostravano un diario comune. In quel caso lo dice prima di pubblicare e, se serve, si corregge in avanti. Il database non viene mai riportato indietro.

`npm run deploy:production -- --no-rollback` pubblica senza tornare indietro da solo (per indagare).
Non usare `npx wrangler deploy` direttamente: salta il controllo degli identificativi e tutti gli altri controlli.

Automatico da GitHub (facoltativo): il workflow `deploy-production.yml` pubblica a ogni modifica su `main`.
Resta spento finché non si fanno queste tre cose in *Settings → Secrets and variables → Actions*:

| Tipo | Nome | Valore |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | Token **dedicato**: Cloudflare → *My Profile → API Tokens → Create Token* → modello **Edit Cloudflare Workers**, limitato al proprio account, con in più il permesso **D1: Edit**. Mai la *Global API Key* |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | L'identificativo dell'account (Cloudflare → Workers & Pages, colonna di destra) |
| Variable | `CLOUDFLARE_DEPLOY` | `true` |

**Non verificato**: l'insieme minimo di permessi del token va confermato al primo deploy automatico. Se manca un
permesso il workflow si ferma con l'errore di Cloudflare: prima della pubblicazione online resta la versione
precedente; dopo, lo script prova a tornarci da solo (serve lo stesso permesso che serve per pubblicare).
L'integrazione «Workers Builds» di Cloudflare non va attivata: ci sarebbero due sistemi di pubblicazione.

Per gli automatismi del catalogo serve una sola variabile (non segreta): `PASTATA_API_URL` =
`https://www.pastata.it`. Senza, il mensile non trova approvazioni e non pubblica nulla.

## 7. Il QR che trasferisce la gestione

```bash
npm run gift:qr -- --production
```

```bash
npm run gift:check -- --production
```

Solo dopo aver collegato il dominio e dopo il primo accesso del proprietario. I file finiscono in `private/`; nel
database resta solo l'impronta del codice. Regole, messaggi, revoca: `GIFT_REDEMPTION.md`.

## 8. Backup e ripristino

```bash
npm run backup:export -- private/backup-2026-12-17 --production
```

```bash
npm run backup:verify -- private/backup-2026-12-17
```

La cartella contiene i dati (un file per tabella), le foto e `manifest.json` con le impronte SHA-256. Da M10
contiene anche il quaderno di Seppia: ricette pubblicate, **bozze private**, racconti originali, stato della
ricetta di esempio e chi è Seppia. Non contiene segreti, sessioni né contatori dell'AI. Deve stare in `private/` o
fuori dal repository. Ripristino: `DISASTER_RECOVERY.md` §5.

## 8 bis. Workers AI (riscrittura delle ricette di Seppia)

- Il collegamento è già dichiarato in `wrangler.jsonc` per prova e produzione: `"ai": { "binding": "AI" }`. Non
  servono chiavi né segreti. In locale e nei test non è dichiarato: lì si usa la sistemazione automatica.
- È dentro la quota gratuita (10.000 Neurons al giorno); oltre, le chiamate falliscono e l'aiutante va «in pausa».
- Variabili facoltative, in `vars` dell'ambiente: `AI_MODEL` (cambia modello), `AI_REWRITE` = `"off"` (spegne
  l'aiutante e lascia acceso tutto il resto), `AI_DAILY_REQUESTS`, `AI_DAILY_NEURONS`.
- Se alla prima pubblicazione Cloudflare chiede una carta o un piano a pagamento per l'AI: **non accettare**.
  Metti `"AI_REWRITE": "off"` oppure togli la riga del collegamento, e ripubblica.
- Come provarla davvero in anteprima e come leggere il consumo: `M10_AI_REWRITE.md` §9.

## 9. Controlli prima di ogni pubblicazione

| Comando | Cosa controlla |
|---|---|
| `npm run typecheck` · `npm run lint` | Tipi e stile |
| `npm test` | Test del sito e dell'API (D1 e KV emulati) |
| `npm run test:e2e` · `npm run test:e2e:demo` | Prove nel browser (backend in memoria; demo) |
| `npm run test:e2e:worker` | Prove nel browser sullo stack vero in locale |
| `npm run build` | Build vera con `check-build`: niente segreti, niente foto, niente codice demo |
| `npm run deploy:check` | Prova di deploy dei due ambienti senza pubblicare |

## 10. Cosa non fare

- Non mettere una carta di credito su Cloudflare e non attivare Workers Paid o R2: è ciò che rende possibili gli addebiti
  (vale anche per Workers AI: sul piano gratuito oltre la quota si ferma, non fattura).
- Non salvare segreti in `wrangler.jsonc`, in GitHub o in file del progetto.
- Non usare `wrangler rollback` verso versioni con schema anteriore a `0005`.
- Non mettere il QR nel repository, in una chat o in un servizio online.
- Non pubblicare a mano la cartella della demo su Cloudflare: `deploy:preview` e `deploy:production` ricompilano sempre la versione vera prima di pubblicare, e conviene usare solo quelli.
