# M09 — stato dei lavori

Migrazione da Supabase a Cloudflare (Workers + D1 + KV), accesso Google lato server, codice regalo monouso.
Per riprendere dopo un'interruzione: «Riprendi da docs/M09_PROGRESS.md».

- Branch: `feature/m09-cloudflare-production` (da `main` = `4f8226b`).
- Pull request: Sciassa/pastata, numero 4, verso `main`. **Non unita**: decide Pietro.
- Aggiornato: 17.12.2026.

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
| M09.7 | Catalogo (tetto di 215 nel Worker) e automazioni | fatto; workflow non provati contro il sito vero |
| M09.8 | Backup e ripristino | fatto, andata e ritorno provata in locale |
| M09.9 | PWA, prestazioni, QA | fatto; Lighthouse sotto 90 in locale |
| M09.10 | Documentazione e procedura di rilascio | fatto |
| M09.11 | Revisione di sicurezza indipendente, audit finale, pull request | fatto |

## Decisioni

Elenco completo in `DECISIONS.md` (voci del 17.12.2026). Le principali:

- Un solo Worker serve sito (file statici) e API `/api/*`. Le pagine non eseguono il Worker.
- Permessi solo nel Worker; ruolo riletto dal database a ogni richiesta.
- Sessioni: valore casuale in cookie HttpOnly `__Host-`, in D1 solo l'impronta; durata fissa 90 giorni.
- Codice regalo: 100 bit, in D1 solo l'HMAC con un segreto del Worker; riscatto in una transazione; creato dal pannello.
- Foto: byte in KV, metadati e spazio in D1; servite solo dal Worker dopo il controllo della sessione.
- Primo proprietario: solo con `npm run owner:bootstrap`. Nessun indirizzo dell'API lo crea.
- Tetto di 215: elenco delle ricette di base dentro il Worker, stesso deploy del sito.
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
| Test del sito e degli script | 90/90 |
| Test dell'API (D1 e KV emulati) | 120/120 |
| Prove nel browser, versione vera (backend in memoria) | 68/68 |
| Prove nel browser, demo | 18/18 |
| Prove nel browser, stack vero in locale | 12/12 |
| Build vera e demo con controllo | ok (90 e 96 file) |
| Prova di deploy senza pubblicare, due ambienti | ok |
| Controlli su GitHub | riusciti sull'ultimo commit controllato |

Dettaglio: `M09_TEST_REPORT.md`.

## Test ancora mancanti

Tutto ciò che richiede account veri: deploy, D1 e KV remoti, Google, dominio, telefono reale, Windows, token di
deploy, `wrangler rollback`, Time Travel. Elenco: `M09_RELEASE_STATUS.md` §3.

## Problemi aperti

- Lighthouse mobile sotto 90 nelle misure locali (Home 78–80, Ricette 70). Da rimisurare sul sito vero.
- Insieme minimo di permessi del token Cloudflare per il deploy automatico: non verificato.
- Nessun problema bloccante noto nel codice.

## Prossimo passo esatto

Il lavoro di sviluppo è concluso. Tocca a Pietro:

1. leggere la pull request 4 e decidere se unirla;
2. seguire `OPERAZIONI_PIETRO.md` dalla fase A1.

Se dalla prova generale (A8) emergono problemi: riportarli qui sotto «Problemi aperti», correggere sul branch
`feature/m09-cloudflare-production` (o su un branch nuovo da `main`, se la pull request è già unita), rilanciare
`npm run typecheck && npm test && npm run test:e2e:worker`, poi `npm run deploy:preview`.
