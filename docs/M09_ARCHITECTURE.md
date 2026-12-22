# PASTATA?! — architettura (M09)

Come è fatta PASTATA?! dopo il passaggio da Supabase a Cloudflare. Stato: 17.12.2026; §5, §6 e §9 aggiornate il 22.12.2026.
Tutto ciò che è scritto qui è nel codice ed è stato provato **in locale** con l'emulatore ufficiale di Cloudflare
(`wrangler dev`). Niente è ancora stato pubblicato su un account Cloudflare vero: vedi `M09_RELEASE_STATUS.md`.

> **Aggiornamento M10 (19.12.2026).** Il limite di 215 ricette valeva solo per la preparazione iniziale del regalo
> ed è stato tolto: il catalogo può crescere senza un numero massimo. Le sezioni 8 e 9 sono state riscritte e
> descrivono il comportamento attuale; il «tetto di 215» e la «prenotazione del catalogo» di M09 non esistono più.
> Le novità di M10, comprese le ricette personali di Seppia, sono in `docs/M10_ARCHITECTURE.md`.

## 1. I pezzi

| Pezzo | Servizio | Cosa fa | Dove sta nel repository |
|---|---|---|---|
| Sito (pagine, catalogo, illustrazioni, PWA) | Cloudflare Workers **Static Assets** | Serve i file di `dist/`. Non esegue codice: aprire una pagina non consuma richieste del Worker | `src/`, build in `dist/` |
| API | Cloudflare **Worker** (uno solo) | Accesso, diario, foto, pannello, regalo. Risponde solo su `/api/*` | `worker/` |
| Dati | Cloudflare **D1** (SQLite) | Persone, ruoli, inviti, sessioni, diario, voti, raccolte, modifiche al catalogo, proposte, regalo, registro delle azioni | `worker/migrations/0001_init.sql` |
| Foto private | Cloudflare **Workers KV** | I byte delle foto del diario. Elenco e peso stanno in D1 | `worker/lib/photos.ts` |
| Accesso | **Google** OAuth 2.0 / OpenID Connect | Dice al Worker chi è la persona. Il Worker non riceve né conserva password | `worker/lib/oidc.ts` |
| Nome | **OVHcloud** (dominio) + **Cloudflare** (DNS, HTTPS) | `www.pastata.it`; `pastata.it` rimanda a `www` | `npm run cloudflare:domain` |
| Codice e automatismi | **GitHub** + GitHub Actions | Controlli a ogni modifica, pubblicazione, catalogo settimanale e mensile | `.github/workflows/` |
| Demo pubblica | GitHub Pages | Versione dimostrativa con dati nel browser. Non parla con il Worker | `npm run build:demo` |

Non ci sono: R2, cron, code, servizi a pagamento, analytics, ping per tenere sveglio qualcosa.
Nessun processo periodico serve al funzionamento: se nessuno apre il sito per sei mesi, non succede nulla ai dati
(resta la regola di Google sul client inattivo: `M09_COSTS_AND_LIMITS.md`).

## 2. Come viaggia una richiesta

```
telefono ── https://www.pastata.it/ricette ──▶ Static Assets  (file, nessun codice eseguito)
telefono ── https://www.pastata.it/api/diary ─▶ Worker ─▶ controlla origine e sessione ─▶ D1
telefono ── https://www.pastata.it/api/photos/<id> ─▶ Worker ─▶ sessione + ruolo ─▶ D1 (esiste?) ─▶ KV (byte)
```

- `wrangler.jsonc`: `run_worker_first: ["/api/*"]`. Tutto il resto è file statico, con ritorno a `index.html` per
  gli indirizzi dell'app (`not_found_handling: single-page-application`).
- Il service worker della PWA non intercetta `/api/*` e non mette in cache risposte dell'API: i dati privati non
  finiscono nella cache del telefono.
- Sito e API hanno la **stessa origine**: niente CORS, niente chiavi nel browser.

## 3. Tre ambienti separati

| Ambiente | Worker | Database D1 | Foto KV | Comandi |
|---|---|---|---|---|
| Locale (sul PC) | `pastata-locale` (emulato) | file in `.wrangler/` | file in `.wrangler/` | senza opzioni o `--local` |
| Prova | `pastata-prova` | `pastata-prova` | `pastata-prova-foto` | `--preview` |
| Vero | `pastata` | `pastata` | `pastata-foto` | `--production` (chiede conferma) |

Gli identificativi di D1 e KV li scrive `npm run cloudflare:setup` in `wrangler.jsonc`. Non sono segreti.
I tre segreti (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`) stanno solo nel
Worker (`npm run cloudflare:secrets`) e, in locale, in `.dev.vars` (ignorato da git).

## 4. Accesso con Google

1. `GET /api/auth/login` crea `state`, `nonce` e la coppia PKCE (S256), li mette in un cookie firmato che dura
   10 minuti e manda il browser da Google.
2. `GET /api/auth/callback` controlla `state`, scambia il codice con Google usando il *client secret* (che resta
   nel Worker) e verifica firma, emittente, destinatario, scadenza e `nonce` dell'ID token.
3. La persona è riconosciuta dal suo identificativo Google (`sub`), non dall'email. L'email deve risultare
   verificata da Google.
4. Il Worker crea una **sessione**: un valore casuale nel cookie `__Host-pastata_session` (HttpOnly, Secure,
   SameSite=Lax); in D1 c'è solo la sua impronta SHA-256. Dura 90 giorni, poi si rientra con Google.
5. Niente token in `localStorage`. «Esci» cancella la sessione; «Esci da tutti i dispositivi» le cancella tutte.

## 5. Permessi

D1 non ha regole per riga come Postgres. I permessi sono **solo nel Worker** (`worker/lib/authz.ts`) e vengono
riletti dal database a ogni richiesta. Quello che mostra l'interfaccia non conta.

| Azione | Senza accesso | Account personale (qualunque ruolo) | Proprietario |
|---|---|---|---|
| Sfogliare ricette, guida, privacy; leggere modifiche e impostazioni pubbliche | sì | sì | sì |
| Avere diario, foto, preferiti, raccolte, liste, amici propri | — | sì | sì |
| Leggere un ricordo altrui, aggiungere foto e voto | — | solo se invitato e dopo aver accettato | come gli altri |
| Modificare o eliminare un ricordo | — | solo chi l'ha scritto | come gli altri |
| Proporre una ricetta, accettare un invito, confermare il QR, cancellare il proprio account | — | sì | sì |
| Catalogo, candidate, proposte, impostazioni | — | — | sì |
| Inviti e ruoli nel ricettario | — | — | sì |
| Spazio foto (numeri), pulizia, registro, backup del ricettario | — | — | sì |
| Scrivere *Le ricette di Seppia* | — | solo l'account che ha confermato il QR | no, se non è quell'account |

Regole che il database fa rispettare da solo (trigger): non si può togliere o retrocedere l'**ultimo
proprietario**; una foto cancellata lascia un segno, così i suoi byte vengono tolti anche da KV.

**Primo proprietario.** Nessuna pagina e nessun indirizzo dell'API lo crea. Serve
`npm run owner:bootstrap -- --production --email …`, cioè l'accesso all'account Cloudflare. Il primo visitatore
che fa l'accesso ha un account personale come tutti, senza poteri sul ricettario.

## 6. Il trasferimento della gestione

Dettagli e messaggi in `GIFT_REDEMPTION.md`. In breve:

- `npm run gift:qr` crea sul PC un codice di 32 caratteri (160 bit), lo scrive in un QR e ne registra in D1 solo
  l'impronta SHA-256. Nessuna rotta dell'API crea codici.
- Il codice sta nel frammento dell'indirizzo (`/regalo#…`). La pagina lo affida a `POST /api/gift/hold`, che lo
  restituisce in un cookie HttpOnly cifrato (AES-GCM, 30 minuti): sopravvive all'accesso con Google.
- `POST /api/gift/redeem` è una sola transazione D1: codice consumato, chi conferma diventa proprietario, chi lo era
  diventa collaboratore. **Nient'altro**: nessuna amicizia, avviso o ricordo. Due richieste insieme: ne passa una.
- Chi ha creato il codice non può usarlo. Dopo il trasferimento non si creano altri codici.
- Tentativi sbagliati: 5 per persona ogni 15 minuti, 40 in tutto ogni ora.

## 7. Foto

- Il telefono ridimensiona e comprime prima di caricare (obiettivo 300 KB, massimo 500 KB) e toglie i metadati.
- Il Worker ricontrolla tipo e peso (massimo 512.000 byte), poi: riga `pending` in D1 → byte in KV → riga `ready`.
  Se il secondo passo fallisce, la prenotazione scade e viene ripulita.
- Si leggono solo da `GET /api/photos/<id>`, con sessione, da chi può leggere quel ricordo. Non esistono indirizzi pubblici o firmati.
- Spazio: avviso al 70%, avviso forte all'85%, blocco dei caricamenti a 900 MB (il piano gratuito ne dà 1.000,
  **per l'intero account**: prova e produzione dividono lo stesso gigabyte).
- Il conto distingue tre voci, e le somma tutte per avvisi e blocco: foto attive, caricamenti in corso (spazio
  prenotato), foto eliminate i cui file sono ancora in KV (`photo_tombstones.bytes`, M09.1). Quello che il
  database non può vedere — file orfani in KV e lo spazio dell'altro ambiente — lo misura `npm run storage:audit`.
- KV è «a consistenza finale»: una foto appena caricata può metterci fino a un minuto a comparire ovunque.
  L'app riprova da sola. Per questo motivo permessi e codice del QR **non** passano da KV ma da D1.

## 8. Catalogo

- Il catalogo di base (213 ricette attive) è dentro il sito: funziona anche offline e senza Worker.
- Le modifiche di chi gestisce il ricettario (ricette nuove, correzioni, archiviazioni) stanno in D1 e si sovrappongono.
- Non c'è un numero massimo di ricette (da M10): il 215 era il tetto della preparazione iniziale del regalo.
  `GET /api/catalog/status` e `GET /api/health` dicono quante ricette sono attive, senza massimo né posti liberi.
- Il Worker fa rispettare solo le regole sugli identificativi. `worker/static-catalog.json` elenca le ricette di
  base, lo genera `catalog:build`, lo verifica `catalog:check` e viaggia con il sito nello stesso deploy: una
  scrittura con origine `catalog` vale solo per una ricetta di quell'elenco, e una ricetta nuova (`custom`) non può
  prenderne l'identificativo (`worker/lib/catalog.ts`).
- Durante una pubblicazione `deploy` controlla gli identificativi (`idClashes` in `scripts/ops/deploy-flow.ts`): se
  il catalogo nuovo riusa l'identificativo di una ricetta creata nell'app, quella ricetta sparirebbe dal sito, quindi
  la pubblicazione si ferma. Nessuna ricetta viene archiviata o eliminata in automatico.
- La tabella `catalog_lists` (migrazione 0002, la «prenotazione del catalogo» di M09.1) resta nel database ma nessuno
  la legge o la scrive: toglierla sarebbe una migrazione incompatibile con la versione precedente.
- Le ricette personali di Seppia hanno rotte e regole proprie: `docs/M10_ARCHITECTURE.md`.
- Automatismi: `catalog-weekly.yml` cerca candidate; `catalog-monthly.yml` pubblica solo quelle approvate, leggendo
  le approvazioni da `GET /api/catalog/decisions` (pubblico, senza note), senza un numero massimo. Nessuna chiave nei
  workflow del catalogo.

## 9. Pubblicazione e ritorno indietro

- `npm run deploy:preview` / `deploy:production`: build, controlli della build, migrazioni D1 (solo aggiunte),
  controllo degli identificativi del catalogo (§8), deploy, controllo di salute. In produzione chiede conferma.
- Se dopo la pubblicazione un controllo che prima passava non passa più, lo script torna da solo alla versione
  precedente del Worker (`wrangler rollback`), quando è sicuro: una versione precedente esiste, il suo
  schema è `0005` o successivo e nessuna migrazione applicata è incompatibile con essa. Le versioni anteriori agli
  account personali mostravano un diario comune: non tornano mai online (`rollbackProblem` in
  `scripts/lib/migrations.ts`). Non dipende più da un catalogo «in vigore» né da come era stata pubblicata la
  versione precedente. Il database non si riporta mai indietro.
- Ogni migrazione dichiara `-- compat: additive` o `-- compat: breaking`; un test verifica che le «additive»
  aggiungano soltanto.
- Automatica (facoltativa): `deploy-production.yml`, solo da `main` e solo se la variabile del repository
  `CLOUDFLARE_DEPLOY` vale `true`, con un token Cloudflare dedicato.
- Tornare indietro: `DISASTER_RECOVERY.md` (versione precedente del Worker, Time Travel di D1, backup completo).
- La versione con Supabase resta nella cronologia di git (`main` prima di questa PR) e in `legacy/supabase/`.
