# Implementation plan

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

> **Documento storico.** Descrive lo stato prima di M09 (17.12.2026), quando il backend previsto era Supabase.
> Oggi il backend è su Cloudflare: vedi `M09_ARCHITECTURE.md` e `M09_MIGRATION_AUDIT.md`. I comandi e i file
> citati qui con «Supabase» o `test:db` non esistono più.

| # | Fase | Contenuto | Stato |
|---|------|-----------|-------|
| 1 | Setup | Audit ambiente, skill, documenti persistenti, configurazioni | fatto |
| 2 | Ricerca | 4 ricercatori paralleli con partizioni di fonti disgiunte (IT editoriali, internazionali, creator social, fusion/vegan), ~160 candidati | fatto: 108 ricette, 108 fonti (vedi DATA_QUALITY_REPORT) |
| 3 | Pipeline dati | Schema Zod, build deterministico, dedup (URL, fonte, titolo, Jaccard ingredienti), rating velocità calcolato, report qualità | fatto |
| 4 | Brand | Wordmark dot-matrix, mascotte seppia (pupilla a W), icone PWA, favicon, illustrazioni procedurali per ricetta | fatto |
| 5 | Frontend | Shell, home, catalogo, scheda, estrazione, cucina, spesa, dispensa, diario, Hall of Fame, admin, regalo | fatto |
| 6 | Backend | Migrazioni Supabase, RLS, storage privato, inviti/ruoli, test RLS su Postgres locale | fatto |
| 7 | PWA | Manifest, SW con precache del catalogo, niente cache di dati privati, aggiornamenti | fatto |
| 8 | Test | Vitest (dominio), Playwright E2E con backend in memoria (solo build e2e), test SQL RLS | fatto |
| 9 | QA visuale | Screenshot 8 viewport, 2 iterazioni di revisione, Lighthouse | fatto |
| 10 | Stampa | Cartolina, fascetta, certificato simbolico; script per QR quando c'è il dominio | fatto |
| 11 | Docs | DEPLOYMENT_GUIDE, OWNER_HANDOVER, SECURITY, COSTS, DATA_QUALITY_REPORT | fatto |

## Architettura in breve
- `data/recipes.json` (catalogo statico versionato) → importato lazy dal frontend e precache dal service worker.
- Supabase: tabella `recipes` di override/tombstone/ricette nuove, riconciliata con il catalogo statico lato client
  (`src/domain/reconcile.ts`): eliminate = tombstone (non riappaiono con aggiornamenti del catalogo), modificate = override completo.
- Adattatori dati (`src/lib/backend/`): `supabase` in produzione, `memory` solo per build `--mode e2e`.
