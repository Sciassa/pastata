# Implementation plan

| # | Fase | Contenuto | Stato |
|---|------|-----------|-------|
| 1 | Setup | Audit ambiente, skill, documenti persistenti, configurazioni | fatto |
| 2 | Ricerca | 4 ricercatori paralleli con partizioni di fonti disgiunte (IT editoriali, internazionali, creator social, fusion/vegan), ~160 candidati | in corso |
| 3 | Pipeline dati | Schema Zod, build deterministico, dedup (URL, fonte, titolo, Jaccard ingredienti), rating velocità calcolato, report qualità | |
| 4 | Brand | Wordmark dot-matrix, mascotte seppia (pupilla a W), icone PWA, favicon, illustrazioni procedurali per ricetta | |
| 5 | Frontend | Shell, home, catalogo, scheda, estrazione, cucina, spesa, dispensa, diario, Hall of Fame, admin, regalo | |
| 6 | Backend | Migrazioni Supabase, RLS, storage privato, inviti/ruoli, test RLS su Postgres locale | |
| 7 | PWA | Manifest, SW con precache del catalogo, niente cache di dati privati, aggiornamenti | |
| 8 | Test | Vitest (dominio), Playwright E2E con backend in memoria (solo build e2e), test SQL RLS | |
| 9 | QA visuale | Screenshot 8 viewport, 2 iterazioni di revisione, Lighthouse | |
| 10 | Stampa | Cartolina, fascetta, certificato simbolico; script per QR quando c'è il dominio | |
| 11 | Docs | DEPLOYMENT_GUIDE, OWNER_HANDOVER, SECURITY, COSTS, DATA_QUALITY_REPORT | |

## Architettura in breve
- `data/recipes.json` (catalogo statico versionato) → importato lazy dal frontend e precache dal service worker.
- Supabase: tabella `recipes` di override/tombstone/ricette nuove, riconciliata con il catalogo statico lato client
  (`src/domain/reconcile.ts`): eliminate = tombstone (non riappaiono con aggiornamenti del catalogo), modificate = override completo.
- Adattatori dati (`src/lib/backend/`): `supabase` in produzione, `memory` solo per build `--mode e2e`.
