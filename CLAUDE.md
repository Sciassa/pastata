# PASTATA?! — istruzioni per Claude Code

Regalo di Natale di Pietro per Seppia (consegna 22.12.2026). Web app di ricette di pasta, PWA.
Il nome è sempre e solo **PASTATA?!**.

## Regole non negoziabili
- Il repository è **pubblico**: nessuna foto personale, nessun dato personale, nessun segreto. Le foto private stanno in `private/` (ignorata da git) e vanno solo nello storage privato Supabase.
- Non inventare ricordi, voti, date o ricette delle pastate reali. Solo Pastata #001 esiste (foto autentica; ingredienti noti: crema di peperoni, speck croccante, robiola; procedimento ignoto).
- Niente prezzi in euro. Rating 1–5 con etichette (vedi `docs/RECIPE_RATING_METHODOLOGY.md`).
- Niente servizi a pagamento, niente funzionalità finte in produzione.

## Comandi
- `npm run dev` · `npm run build` · `npm test` · `npm run test:e2e` · `npm run test:db` (Postgres locale)
- Demo nel browser (GitHub Pages, IndexedDB): `npm run dev:demo` · `npm run build:demo` · `npm run preview:demo` · `npm run test:e2e:demo`.
  `__DEMO__` è sostituito al build: nel build live il codice demo non c'è. Mai variabili Supabase nella demo.
- `npm run catalog:build` rigenera `data/recipes.json` da `data/raw/*.json`; `npm run catalog:report` il report qualità.

## Dove sta cosa
- Brief e decisioni: `docs/PROJECT_BRIEF.md`, `docs/DECISIONS.md`, stato: `docs/PROGRESS.md`
- Design system: `docs/DESIGN_SYSTEM.md` · Prodotto: `PRODUCT.md`
- Dati: `data/` (catalogo statico versionato), schema in `src/domain/schema.ts`
- Backend: `supabase/migrations/`, test RLS in `supabase/tests/`
- Deploy e consegna: `docs/DEPLOYMENT_GUIDE.md`, `docs/OWNER_HANDOVER.md`, prima del live `docs/LIVE_RELEASE_CHECKLIST.md`, lista corta `docs/RILASCIO_PASSO_PASSO.md`
- Demo: `docs/DEMO_GUIDE.md` · QA visiva: `docs/DESIGN_QA_M3.md` (ultima), `docs/DESIGN_QA_RESTYLE.md`, screenshot in `docs/qa/`
- Mascotte: `src/assets/mascots/` via `<Mascot name>`; usi e regole in `docs/DESIGN_SYSTEM.md` §6
