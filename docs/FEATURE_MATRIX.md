# Feature matrix

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

> **Documento storico.** Descrive lo stato prima di M09 (17.12.2026), quando il backend previsto era Supabase.
> Oggi il backend è su Cloudflare: vedi `M09_ARCHITECTURE.md` e `M09_MIGRATION_AUDIT.md`. I comandi e i file
> citati qui con «Supabase» o `test:db` non esistono più.

**Legenda**
- **✓ E2E**: implementata e verificata con Playwright nel browser (mobile Pixel 7 + desktop 1440×900).
- **✓ unit**: coperta da test Vitest.
- **✓ SQL**: coperta dai test RLS su Postgres.
- **⚠ mock**: verificata solo con il backend in memoria (build `--mode e2e`); va riverificata su Supabase reale.
- **✗**: non fatta.

| Priorità | Funzione | Stato | Verifica | Dove |
| --- | --- | --- | --- | --- |
| P0 | Brand "Sporty editorial": wordmark, mascotte seppia e scimmietta, swoosh, icone (restyle 16.12) | fatto | screenshot `docs/qa/restyle/`, manifest E2E | `src/components/Brand.tsx`, `brand/`, `public/icons/` |
| P0 | Home editoriale (consigliata, estrai, diario, sezioni, conteggio reale) | fatto | ✓ E2E | `src/pages/Home.tsx` |
| P0 | ≥ 100 ricette da ≥ 100 fonti verificate | 108 ricette, 108 fonti, 100 domini; verifica dai risultati di ricerca, non pagina letta (vedi DATA_QUALITY_REPORT) | report automatico | `data/` |
| P0 | Visual per ogni ricetta (illustrazione originale dichiarata) | fatto | report: 0 senza visual | `src/visual/`, `RecipeVisual.tsx` |
| P0 | Procedimenti, rating 1–5 con etichette, 3 abbinamenti | fatto | ✓ unit (rating), schema Zod | `src/domain/` |
| P0 | Catalogo: ricerca testo/ingrediente, filtri combinabili, ordinamento, reset, conteggio, vuoto, URL condivisibili, stato salvato | fatto | ✓ E2E, ✓ unit (filtri) | `Catalog.tsx`, `filters.ts` |
| P0 | Estrazione casuale (tutte / con filtri, animazione, no ripetizioni, nessun risultato) | fatto | ✓ E2E, ✓ unit | `Draw.tsx`, `draw.ts` |
| P0 | Login Google (Supabase, PKCE, callback, errori, logout) | codice completo | ⚠ mock; **login Google reale non provato** (mancano le credenziali) | `lib/backend/supabase.ts`, `AuthCallback.tsx` |
| P0 | Ruoli guest / autenticato / membro / collaboratore / owner nel DB | fatto | ✓ SQL, ⚠ mock per l'interfaccia | `supabase/migrations/` |
| P0 | Diario: ricetta o personalizzata o ignota, data con precisione, partecipanti, voti 1–10 separati, note, modifiche, rifarla, modifica, eliminazione | fatto | ✓ E2E ⚠ mock | `Diary*.tsx` |
| P0 | Pastata #001 con foto autentica nello storage privato | script pronto, eseguito in dry-run | serve Supabase reale (Pietro) | `scripts/import-private-photo.ts` |
| P0 | Upload foto: galleria, fotocamera, anteprima, compressione, orientamento, EXIF/GPS rimossi, progresso, retry, eliminazione, download | fatto | ✓ E2E ⚠ mock (upload di un'immagine generata) | `lib/image.ts`, `DiaryEditor.tsx` |
| P0 | Preferiti, da provare, cucinate (locale + sync + migrazione al login) | fatto | ✓ E2E (locale), ⚠ sync | `state/collections.tsx` |
| P0 | Pannello owner: ricette (crea/modifica/archivia/elimina), contenuti, accessi, backup/ripristino | fatto | ✓ E2E ⚠ mock | `Admin.tsx`, `RecipeEditor.tsx` |
| P0 | Responsive 320 → 1920 senza overflow | fatto | ✓ E2E (320×568, 360×800, 390×844, 412×915, 844×390, 768×1024, 1024×768, 1440×900, 1920×1080) | `app.css` |
| P0 | PWA: manifest, icone, SW, offline del catalogo, aggiornamenti, nessun dato privato in cache | fatto | ✓ E2E (manifest, SW senza Supabase, offline) | `vite.config.ts` |
| P0 | Sicurezza: RLS, storage privato, CSP e header, nessun segreto | fatto | ✓ SQL, ✓ E2E (header) | `SECURITY.md` |
| P0 | Esportazione dati (backup JSON, catalogo, dati locali) | fatto | ✓ E2E (download) | `Admin.tsx`, `Profile.tsx` |
| P0 | Pagina regalo `/regalo` (noindex, dedica modificabile, transizione) | fatto | ✓ E2E | `Gift.tsx` |
| P0 | Build, deploy e handover documentati | fatto | `npm run build` | `DEPLOYMENT_GUIDE.md`, `OWNER_HANDOVER.md` |
| P1 | Porzioni dinamiche (q.b., pezzi, frazioni) | fatto | ✓ E2E, ✓ unit | `scaling.ts` |
| P1 | Lista della spesa (più ricette, porzioni, aggregazione, categorie, manuale, spunta, condividi/WhatsApp/copia) | fatto | ✓ E2E, ✓ unit | `Shopping.tsx`, `shopping.ts` |
| P1 | Modalità cucina (passo per passo, checklist, timer da timestamp, wake lock + fallback, uscita protetta) | fatto | ✓ E2E | `CookMode.tsx`, `timers.ts`, `wakeLock.ts` |
| P1 | Cosa abbiamo in casa? | fatto | ✓ E2E, ✓ unit | `Pantry.tsx`, `pantry.ts` |
| P1 | Hall of Fame (solo dati reali, stato vuoto) | fatto | ✓ E2E (vuoto) ⚠ mock | `HallOfFame.tsx` |
| P1 | Tema scuro | fatto | ✓ E2E (persistenza) | `state/theme.tsx` |
| P1 | Materiali stampabili (cartolina f/r, fascetta, certificato, QR rigenerabile) | fatto | PDF e PNG generati e controllati | `scripts/generate-print.mts`, `print/` |
| P2 | Easter egg Smash Bros (solo testo, discreto) | fatto | manuale | `Gift.tsx` (3 tocchi sulla seppia) |
| P2 | Statistiche avanzate, Pastata Wrapped | ✗ | — | — |
| P1 | Pagina "La nostra storia" (testo modificabile, tappe solo dal diario reale, foto #001 solo ai membri) | fatto | ✓ E2E | `Story.tsx` |
| P0 | Versione demo nel browser (IndexedDB, persone di prova, export/import/azzeramento, offline) | fatto | ✓ E2E demo (18 test sulla build GitHub Pages) | `lib/backend/demo.ts`, `Demo.tsx`, `DEMO_GUIDE.md` |
| P0 | Pubblicazione demo su GitHub Pages | workflow pronto | build passato su GitHub; **deploy fermo: Pages da attivare a mano** | `.github/workflows/deploy-demo.yml` |
| P0 | Controllo automatico dei build (niente foto, segreti, codice demo nel live, Supabase nella demo) | fatto | eseguito a ogni `build` | `scripts/check-build.mjs` |
| P1 | CI su pull request (lint, unit, build live e demo) | fatto | — | `.github/workflows/ci.yml` |
| P2 | Capacitor | ✗ (codice predisposto: SPA statica, nessuna API solo-browser obbligatoria) | — | — |
