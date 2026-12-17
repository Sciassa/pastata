# M09 — stato dei lavori

Migrazione da Supabase a Cloudflare (Workers + D1 + KV), accesso Google lato server, codice regalo monouso.
Per riprendere dopo un'interruzione: «Riprendi da docs/M09_PROGRESS.md».

Branch: `feature/m09-cloudflare-production` (da `main` = `4f8226b`). Non unire a `main` senza l'ok di Pietro.

## Stato delle attività

| Fase | Attività | Stato |
|---|---|---|
| M09.0 | Ricognizione, baseline dei test, limiti ufficiali (docs/M09_COSTS_AND_LIMITS.md) | fatto |
| M09.1 | Architettura e configurazione (`wrangler.jsonc`, tre ambienti) | fatto |
| M09.2 | Schema D1 (`worker/migrations/0001_init.sql`) e autorizzazioni lato server | fatto |
| M09.3 | API del Worker (`worker/`) | fatto, test in corso |
| M09.4 | Accesso Google (OIDC + PKCE, sessioni in D1) | fatto, 35 test |
| M09.5 | Codice regalo e passaggio di proprietà | API fatta; test e pagina regalo da fare |
| M09.6 | Foto in KV e diario | API fatta; test e frontend da fare |
| M09.7 | Catalogo (limite 215 nel Worker) e automazioni | API fatta; workflow da migrare |
| M09.8 | Backup e ripristino | da fare |
| M09.9 | PWA, prestazioni, QA | da fare |
| M09.10 | Documentazione e procedura di rilascio | da fare |
| M09.11 | Audit finale e pull request | da fare |

## Decisioni

- Un solo Worker serve sito (asset statici) e API `/api/*`. Le pagine non invocano il Worker.
- Il limite di 215 è nel Worker: l'elenco delle statiche attive (`worker/static-catalog.json`) è generato da
  `catalog:build`, verificato da `catalog:check` e pubblicato con il sito nello stesso deploy.
- Sessioni: token casuale in cookie HttpOnly `__Host-`, in D1 solo l'impronta; durata fissa 90 giorni.
- Codice regalo: 100 bit, in D1 solo HMAC con segreto del Worker; riscatto in una transazione.
- Foto: byte in KV, metadati e spazio in D1; servite solo dal Worker dopo il controllo della sessione.
- Primo proprietario: solo con `npm run owner:bootstrap` (serve l'accesso all'account Cloudflare). Nessun endpoint.
- Niente R2, niente cron, niente ping: nessun processo periodico serve al funzionamento.

## Test eseguiti (ultimo giro)

| Suite | Esito |
|---|---|
| Baseline `main`: unit 79, E2E live 68, E2E demo 18 | passati prima di iniziare |
| API Worker — accesso, sessioni, ruoli (`npm run test:worker`) | 35/35 |

## Da fare, nell'ordine

1. Test API: regalo, foto, catalogo e concorrenza, diario, database.
2. Frontend: `src/lib/backend/cloudflare.ts`, pagina regalo, pannello (spazio, regalo), privacy; via Supabase.
3. Script: setup Cloudflare, segreti, bootstrap, backup/ripristino, import Pastata #001, cartolina.
4. Workflow GitHub: deploy, CI, catalogo mensile.
5. Documentazione (guida Windows), QA, PR.

## Problemi aperti

Nessuno bloccante.
