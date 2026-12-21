# PASTATA?!

Un ricettario di pasta installabile come app, con un diario privato delle pastate cucinate davvero, da tenere per sé
o da condividere, un ricordo alla volta, con gli amici che c'erano. È nato come regalo di Pietro per Seppia.

- **Demo pubblica** (dati di prova, tutto nel browser): https://sciassa.github.io/pastata/
- **Versione vera**: `https://www.pastata.it` (in preparazione; stato in `docs/M09_RELEASE_STATUS.md` e `docs/M10_PROGRESS.md`)

Questo repository è **pubblico**: non contiene foto personali, dati personali, segreti o codici regalo.

## Cosa fa

- 213 ricette di pasta verificate sulla fonte, con costo, velocità e complessità da 1 a 5, reperibilità degli
  ingredienti, abbinamenti, porzioni da 1 a 8 persone.
- Ricerca, filtri, estrazione casuale, lista della spesa, modalità cucina. Il catalogo funziona anche offline.
- **Account personali**: chiunque entra con Google e ha il suo diario con foto e voti, la sua Hall of Fame, i suoi
  preferiti, le sue raccolte e la sua lista della spesa. Tutto privato: nemmeno chi gestisce il ricettario lo legge.
- **Amici e ricordi condivisi**: ci si trova per username; l'amicizia da sola non mostra nulla. Si condivide un
  singolo ricordo invitando chi c'era, e l'invito si può sempre ritirare.
- Avvisi dentro l'app (richieste di amicizia, inviti), esportazione ed eliminazione dei propri dati.
- **Le ricette di Seppia**: una sezione pubblica con le ricette scritte da chi ha ricevuto il regalo. Solo quell'account
  le scrive; racconta il procedimento con parole sue e il sito propone di riscriverlo nello stile del ricettario
  (Workers AI, sempre con la sua approvazione; senza AI c'è una sistemazione automatica dichiarata).
- Il catalogo non ha un numero massimo di ricette.
- Pannello del proprietario: ricette, contenuti, accessi, candidate, backup.
- Pagina regalo: un QR e un codice monouso passano il ricettario a chi lo riceve, insieme a un solo ricordo
  condiviso (la Pastata #001). Il diario di chi regala resta suo.

## Com'è fatto

| Parte | Tecnologia |
|---|---|
| Sito | React, Vite, TypeScript, PWA. Servito come file statici (Cloudflare Workers Static Assets) |
| API | Un Worker di Cloudflare su `/api/*` (`worker/`) |
| Dati | Cloudflare D1 (`worker/migrations/`) |
| Foto private | Cloudflare Workers KV, servite solo dal Worker dopo il controllo dei permessi |
| Riscrittura del procedimento | Cloudflare Workers AI (collegamento nativo, quota gratuita), con controlli sulla risposta (`src/domain/rewrite/`) |
| Accesso | Google OAuth 2.0 / OpenID Connect, lato server |
| Demo | Build separata su GitHub Pages, dati in IndexedDB, nessun backend |

Tutto nei piani gratuiti; l'unico costo è il dominio. Dettagli: `docs/M09_ARCHITECTURE.md`,
`docs/M09_COSTS_AND_LIMITS.md`, e per le ricette di Seppia `docs/M10_ARCHITECTURE.md`, `docs/M10_COSTS.md`.

## Provarlo sul proprio computer

Serve Node.js 22.19 o più recente.

```bash
npm ci
```

Solo il ricettario, senza backend:

```bash
npm run dev
```

La demo, con diario e pannello finti nel browser:

```bash
npm run dev:demo
```

Tutto lo stack (Worker, database, foto, accesso finto) su `http://localhost:8788`:

```bash
npm run setup:local
```

```bash
npm run dev:stack
```

## Controlli

| Comando | Cosa controlla |
|---|---|
| `npm run typecheck` · `npm run lint` | Tipi e stile |
| `npm test` | Test del sito e dell'API (D1 e KV emulati) |
| `npm run test:e2e` · `npm run test:e2e:demo` · `npm run test:e2e:worker` | Prove nel browser: backend in memoria, demo, stack vero in locale |
| `npm run build` · `npm run build:demo` | Build con controllo automatico di segreti, foto e codice fuori posto |
| `npm run deploy:check` | Prova di pubblicazione senza pubblicare |
| `npm run storage:audit` | Confronta foto dichiarate e foto archiviate (non cambia nulla) |

## Documentazione

| Per… | Leggi |
|---|---|
| Mettere online il sito, passo passo (Windows) | `docs/OPERAZIONI_PIETRO.md` |
| Lista corta del rilascio e controlli | `docs/RILASCIO_PASSO_PASSO.md`, `docs/LIVE_RELEASE_CHECKLIST.md` |
| Riferimento tecnico del deploy | `docs/DEPLOYMENT_GUIDE.md` |
| Il regalo e il passaggio di proprietà | `docs/GIFT_REDEMPTION.md`, `docs/OWNER_HANDOVER.md` |
| Guasti, backup, ripristino | `docs/DISASTER_RECOVERY.md` |
| Accesso Google che smette di funzionare (credenziali cancellate per inattività) | `docs/GOOGLE_OAUTH_RECOVERY.md` |
| Le ricette di Seppia: come funzionano, riscrittura con l'AI, costi, prove | `docs/M10_ARCHITECTURE.md`, `docs/M10_AI_REWRITE.md`, `docs/M10_COSTS.md`, `docs/M10_TEST_REPORT.md` |
| Sicurezza e privacy | `docs/SECURITY.md`, `docs/M09_SECURITY_AUDIT.md` |
| Stato dei lavori e dei test | `docs/M10_PROGRESS.md`, `docs/M10_TEST_REPORT.md`, `docs/M09_RELEASE_STATUS.md`, `docs/M09_TEST_REPORT.md` |
| Catalogo, fonti e metodo dei voti | `docs/DATA_QUALITY_REPORT.md`, `docs/RECIPE_RATING_METHODOLOGY.md` |
| Grafica | `docs/DESIGN_SYSTEM.md` |
| Demo | `docs/DEMO_GUIDE.md` |

## Ricette e attribuzioni

Ogni ricetta indica fonte e autore; i testi sono riscritti, le illustrazioni sono originali e generate dal codice.
I voti sono editoriali, da 1 a 5, e non sono prezzi.
