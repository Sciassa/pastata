# PASTATA?! — istruzioni per Claude Code

Regalo di Natale di Pietro per Seppia (consegna 22.12.2026). Web app di ricette di pasta, PWA.
Il nome è sempre e solo **PASTATA?!**.

## Regole non negoziabili
- Il repository è **pubblico**: nessuna foto personale, nessun dato personale, nessun segreto. Le foto private stanno in `private/` (ignorata da git) e vanno solo nell'archivio privato (Cloudflare KV, dietro l'API). Mai committare `.dev.vars`, `.wrangler/`, backup o codici regalo.
- Non inventare ricordi, voti, date o ricette delle pastate reali. Solo Pastata #001 esiste (foto autentica; ingredienti noti: crema di peperoni, speck croccante, robiola; procedimento ignoto).
- Niente prezzi in euro. Rating 1–5 con etichette (vedi `docs/RECIPE_RATING_METHODOLOGY.md`).
- Niente servizi a pagamento, niente funzionalità finte in produzione. Niente ping o traffico finto per tenere acceso qualcosa.
- Si pubblica solo con `npm run deploy:*` (`scripts/ops/deploy.ts`): controlla gli identificativi del catalogo e torna alla versione precedente se i controlli falliscono. Il catalogo non ha un numero massimo di ricette (il 215 valeva solo per la preparazione iniziale del regalo). Le migrazioni D1 sono solo aggiunte e dichiarano `-- compat:` nella prima riga.
- Permessi solo nel Worker (`worker/lib/authz.ts`): ogni rotta nuova ha il suo controllo di ruolo e il suo test. Nessuno diventa proprietario facendo solo l'accesso.
- Account personali: chiunque entra con Google ed è padrone dei propri contenuti. Il ruolo nel ricettario (`members.role`) non dà mai accesso a diario, foto, amici o liste altrui: ogni lettura è filtrata in SQL sull'utente della sessione (`canRead` in `worker/routes/diary.ts`), chi non può leggere riceve 404. Si condivide solo un ricordo alla volta, con un invito accettato. Agli altri utenti non escono mai email o identificativi interni: solo `Person {username, displayName, avatar}`. Sul dispositivo, i dati personali si svuotano al cambio di account.
- Le ricette di Seppia le scrive solo chi ha riscattato il regalo (`requireSeppia`), non il ruolo di proprietario. La riscrittura con l'AI non inventa e non si applica da sola: ogni risposta passa da `src/domain/rewrite/check.ts` e dall'approvazione di Seppia. Nessun fornitore AI a pagamento.

## Comandi
- `npm run dev` · `npm run build` · `npm test` (sito + API) · `npm run test:e2e` · `npm run test:e2e:worker` (stack vero in locale) · `npm run typecheck`
- Backend in locale: `npm run setup:local`, poi `npm run dev:stack` (Worker + D1 + KV + accesso finto su `localhost:8788`). Comandi operativi (`cloudflare:*`, `deploy:*`, `owner:bootstrap`, `gift:*`, `backup:*`, `storage:*`, `account:relink`, `import:pastata-001`, `print:postcard`): tabella in `docs/OPERAZIONI_PIETRO.md`.
- Demo nel browser (GitHub Pages, IndexedDB): `npm run dev:demo` · `npm run build:demo` · `npm run preview:demo` · `npm run test:e2e:demo`.
  `__DEMO__` è sostituito al build: nel build live il codice demo non c'è. La demo non parla mai con l'API (`check-build` lo verifica).
- `npm run catalog:build` rigenera `data/recipes.json` da `data/raw/*.json`; `npm run catalog:report` il report qualità.

## Dove sta cosa
- Brief e decisioni: `docs/PROJECT_BRIEF.md`, `docs/DECISIONS.md`, stato: `docs/PROGRESS.md`
- Design system: `docs/DESIGN_SYSTEM.md` · Prodotto: `PRODUCT.md`
- Dati: `data/` (catalogo statico versionato), schema in `src/domain/schema.ts`
- Backend (da M09): Cloudflare Worker in `worker/` (API `/api/*`, D1, KV), schema in `worker/migrations/`, test in `worker/test/`, configurazione `wrangler.jsonc`, script in `scripts/ops/`. Architettura: `docs/M09_ARCHITECTURE.md`. Supabase non si usa più: `legacy/supabase/` è solo archivio.
- Account personali, amici, ricordi condivisi: stato e decisioni `docs/SOCIAL_IMPLEMENTATION_STATUS.md`, guida all'aggiornamento `docs/AGGIORNAMENTO_PASTATA_SOCIAL.md`, costi e limiti `docs/SOCIAL_COSTS_AND_LIMITS.md`, revisione di sicurezza `docs/SOCIAL_SECURITY_REVIEW.md`, prove `docs/SOCIAL_TEST_REPORT.md`. Codice: `worker/migrations/0005_social.sql`, `worker/routes/{diary,social,auth}.ts`, `worker/lib/{people,rate}.ts`, `src/domain/social.ts`, `src/state/{auth,privacy,sync}.ts`, `src/pages/{Welcome,Friends,Notifications,Profile}.tsx`, prove `worker/test/{social,hardening,upgrade}.test.ts`, `e2e/social.spec.ts`, `e2e-worker/regalo.spec.ts`
- Le ricette di Seppia (M10): `docs/M10_ARCHITECTURE.md`, riscrittura con l'AI `docs/M10_AI_REWRITE.md`, costi `docs/M10_COSTS.md`, prove `docs/M10_TEST_REPORT.md`, stato `docs/M10_PROGRESS.md`. Codice: `worker/routes/seppia.ts`, `worker/lib/ai.ts`, `src/domain/personal.ts`, `src/domain/rewrite/`, `src/pages/Seppia*.tsx`
- Rilascio: guida passo passo `docs/OPERAZIONI_PIETRO.md`, riferimento `docs/DEPLOYMENT_GUIDE.md`, lista corta `docs/RILASCIO_PASSO_PASSO.md`, controlli `docs/LIVE_RELEASE_CHECKLIST.md`, stato `docs/M09_RELEASE_STATUS.md`
- Regalo e consegna: `docs/GIFT_REDEMPTION.md`, `docs/OWNER_HANDOVER.md` · Guasti: `docs/DISASTER_RECOVERY.md`, accesso Google: `docs/GOOGLE_OAUTH_RECOVERY.md` · Costi: `docs/M09_COSTS_AND_LIMITS.md` · Sicurezza: `docs/M09_SECURITY_AUDIT.md`
- Demo: `docs/DEMO_GUIDE.md` · QA visiva: `docs/DESIGN_QA_DESKTOP.md` (ultima: grandi schermi, contenitori `--maxw-read`/`--maxw`/`--maxw-wide`), `docs/DESIGN_QA_M3.md`, `docs/DESIGN_QA_RESTYLE.md`, screenshot in `docs/qa/`
- Mascotte: `src/assets/mascots/` via `<Mascot name>`; usi e regole in `docs/DESIGN_SYSTEM.md` §6
