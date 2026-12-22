# M09 — stato dei lavori

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

Migrazione da Supabase a Cloudflare (Workers + D1 + KV), accesso Google lato server, codice regalo monouso.
Per riprendere dopo un'interruzione: «Riprendi da docs/M09_PROGRESS.md».

- Branch: `feature/m09-cloudflare-production` (da `main` = `4f8226b`).
- Pull request: Sciassa/pastata, numero 4, verso `main`. **Non unita**: decide Pietro.
- Aggiornato: 17.12.2026.

> **Aggiornamento M10 (19.12.2026).** Il limite di 215 ricette valeva solo per la preparazione iniziale del regalo
> ed è stato tolto: il catalogo può crescere senza un numero massimo. Dove questo documento parla del «tetto di 215»
> o della prenotazione del catalogo (`catalog_lists`) descrive il lavoro di M09; lo stato attuale è in
> `docs/M10_ARCHITECTURE.md`, il dettaglio di cosa è cambiato in `docs/M10_PROGRESS.md`.

## Stato delle attività

| Fase | Attività | Stato |
|---|---|---|
| M09.0 | Ricognizione, baseline dei test, limiti ufficiali dei servizi | fatto |
| M09.1 | Architettura e configurazione (`wrangler.jsonc`, tre ambienti) | fatto |
| M09.2 | Schema D1 (`worker/migrations/0001_init.sql`) e autorizzazioni lato server | fatto |
| M09.3 | API del Worker (`worker/`) | fatto, 120 test |
| M09.4 | Accesso Google (OIDC + PKCE, sessioni in D1) | fatto; **non provato con Google vero** |
| M09.5 | Codice regalo e passaggio di proprietà | fatto |
| M09.6 | Foto in KV e diario | fatto |
| M09.7 | Catalogo (tetto di 215 nel Worker) e automazioni | fatto; workflow non provati contro il sito vero. Tetto tolto in M10 |
| M09.8 | Backup e ripristino | fatto, andata e ritorno provata in locale |
| M09.9 | PWA, prestazioni, QA | fatto; Lighthouse sotto 90 in locale |
| M09.10 | Documentazione e procedura di rilascio | fatto |
| M09.11 | Revisione di sicurezza indipendente, audit finale, pull request | fatto |

## Revisione M09.1 (prima del merge, 17.12.2026)

Passaggio mirato chiesto da Pietro dopo la sua revisione. Niente architettura nuova, niente grafica.

| Punto | Cosa c'era | Cosa c'è ora | Stato |
|---|---|---|---|
| 1. Tetto di 215 durante il deploy | Il tetto valeva solo per le scritture dal pannello: 213 di base + 2 del pannello, pubblicando 215 di base, dava 217 | `deploy` prenota l'elenco nuovo in D1 (`catalog_lists`, migrazione 0002) con una sola istruzione condizionale; il Worker rispetta il proprio elenco e quelli in vigore; il ripristino di un backup rifiuta oltre 215 | fatto; **superato in M10**: tetto, prenotazione e rifiuto del backup oltre 215 non esistono più; `catalog_lists` resta nel database, inutilizzata |
| 2. Deploy e rollback | Dopo la pubblicazione, se i controlli fallivano restava online la versione difettosa | `scripts/ops/deploy-flow.ts`: ritorno automatico alla versione precedente quando è sicuro; migrazioni dichiarate `additive`/`breaking`; procedura manuale in `DISASTER_RECOVERY.md` §3 | fatto; **non provato su Cloudflare vero** |
| 3. Inattività Google OAuth | Una riga nella guida | `GOOGLE_OAUTH_RECOVERY.md` con la regola ufficiale, ripristino, credenziali nuove, verifica dell'identità, valutazione passkey; comando `account:relink` | fatto; identità con credenziali nuove **dedotta, non provata** |
| 4. Quota fotografie | Le foto eliminate ma non ancora ripulite non contavano | Conto di attive + in caricamento + da ripulire (migrazione 0003); `storage:audit` (orfane, mancanti, prova + vero sullo stesso GB); `storage:clean-preview` | fatto |
| 5. Windows | Comandi provati solo su Linux | Job `windows` nella CI (PowerShell 5.1 + Node 26, PowerShell 7 + Node 22) da una cartella con spazi; `.gitattributes`; note nella guida | fatto |
| 6. Verifica finale | — | Vedi «Test eseguiti» | fatto |

Commit: `234e0cd`, `df5078e` (Windows) · `2dec483` (tetto) · `06fdb6a` (deploy, foto) · `2b8deaa` (identità Google) ·
`7e18bfc` · `eb7cadc` (recupero Google) · `45b8991` (documentazione) e successivi.

## Decisioni

Elenco completo in `DECISIONS.md` (voci del 17.12.2026). Le principali:

- Un solo Worker serve sito (file statici) e API `/api/*`. Le pagine non eseguono il Worker.
- Permessi solo nel Worker; ruolo riletto dal database a ogni richiesta.
- Sessioni: valore casuale in cookie HttpOnly `__Host-`, in D1 solo l'impronta; durata fissa 90 giorni.
- Codice regalo: 100 bit, in D1 solo l'HMAC con un segreto del Worker; riscatto in una transazione; creato dal pannello.
- Foto: byte in KV, metadati e spazio in D1; servite solo dal Worker dopo il controllo della sessione.
- Primo proprietario: solo con `npm run owner:bootstrap`. Nessun indirizzo dell'API lo crea.
- Tetto di 215: elenco delle ricette di base dentro il Worker, stesso deploy del sito. (Superato in M10: il tetto
  non esiste più; l'elenco resta nel Worker per le regole sugli identificativi, vedi `docs/M10_ARCHITECTURE.md`.)
- Niente R2, niente cron, niente ping: nessun processo periodico serve al funzionamento.
- Deploy automatico da GitHub spento finché Pietro non lo accende.

## File principali

| Area | File |
|---|---|
| API | `worker/index.ts`, `worker/routes/*.ts`, `worker/lib/*.ts`, `worker/migrations/0001_init.sql`, `worker/static-catalog.json` |
| Configurazione | `wrangler.jsonc`, `.dev.vars.example`, `tsconfig.worker.json`, `vitest.worker.config.ts`, `playwright.worker.config.ts` |
| Sito | `src/lib/backend/cloudflare.ts`, `src/state/auth.tsx`, `src/pages/Gift.tsx`, `Privacy.tsx`, `Admin.tsx`, `Profile.tsx`, `public/_headers` |
| Comandi | `scripts/ops/*.ts`, `scripts/lib/backup.ts`, `scripts/dev/fake-oidc.ts`, `scripts/dev/e2e-stack.ts`, `scripts/generate-print.mts`, `scripts/check-build.mjs` |
| Test | `worker/test/*.test.ts`, `e2e-worker/regalo.spec.ts`, `scripts/catalog/workflows.test.ts`, `scripts/lib/backup.test.ts` |
| Automatismi | `.github/workflows/ci.yml`, `deploy-production.yml`, `catalog-monthly.yml`, `catalog-weekly.yml`, `deploy-demo.yml` |
| Archivio | `legacy/supabase/` |

## Commit

| Commit | Contenuto |
|---|---|
| `64943c1` | Worker con D1 e KV, accesso Google lato server, regalo monouso |
| `3c945a2` | Test dell'API su regalo, foto, tetto di 215, diario, schema |
| `b27a502` | Il sito usa l'API al posto di Supabase; pagina regalo, privacy, spazio foto |
| `7f51f52` | Supabase archiviato in `legacy/` |
| `47cb0cf` | Comandi operativi (setup, segreti, migrazioni, deploy, proprietario, regalo, Pastata #001, backup) |
| `b5a4aac` | Prove nel browser sullo stack vero in locale |
| `d764ca7` | Workflow senza Supabase; deploy su Cloudflare (spento); catalogo mensile via API |
| `bdd041f` | Cartolina con caselle per il codice e rilettura del QR |
| `eca948b` | QA visiva su 8 larghezze e correzioni |
| `56c957f` | Guida operativa per Pietro; piano B senza dominio |
| `a0b9c12` | Correzioni dalla revisione di sicurezza indipendente |
| `df9672e`, `0025b18` e successivi | Documentazione |

## Test eseguiti (ultimo giro completo, 17.12.2026)

| Suite | Esito |
|---|---|
| Tipi e stile | 0 errori |
| Test del sito e degli script | 117/117 |
| Test dell'API (D1 e KV emulati) | 133/133 |
| Prove nel browser, versione vera (backend in memoria) | 68/68 |
| Prove nel browser, demo | 18/18 |
| Prove nel browser, stack vero in locale | 12/12 |
| Build vera e demo con controllo | ok (90 e 96 file) |
| Prova di deploy senza pubblicare, due ambienti | ok |
| Controlli su GitHub (Linux + due job Windows) | vedi la pull request per l'ultimo commit |

Dettaglio: `M09_TEST_REPORT.md`.

## Test ancora mancanti

Tutto ciò che richiede account veri: deploy, D1 e KV remoti, Google, dominio, telefono reale, token di deploy,
`wrangler rollback`, Time Travel. Su Windows i comandi senza account sono provati in CI; resta la prima
esecuzione sul PC di Pietro. Elenco: `M09_RELEASE_STATUS.md` §3.

## Problemi aperti

- Lighthouse mobile sotto 90 nelle misure locali (Home 78–80, Ricette 70). Da rimisurare sul sito vero.
- Insieme minimo di permessi del token Cloudflare per il deploy automatico: non verificato.
- Il ritorno automatico alla versione precedente non è mai stato eseguito su Cloudflare vero: la logica è provata
  con Cloudflare simulato. Alla prima pubblicazione sopra una versione pre-M09.1 non scatta (per scelta).
- Nessun problema bloccante noto nel codice.

## Prossimo passo esatto

Il lavoro di sviluppo è concluso. Tocca a Pietro:

1. leggere la pull request 4 e decidere se unirla;
2. seguire `OPERAZIONI_PIETRO.md` dalla fase A1.

Se dalla prova generale (A8) emergono problemi: riportarli qui sotto «Problemi aperti», correggere sul branch
`feature/m09-cloudflare-production` (o su un branch nuovo da `main`, se la pull request è già unita), rilanciare
`npm run typecheck && npm test && npm run test:e2e:worker`, poi `npm run deploy:preview`.
