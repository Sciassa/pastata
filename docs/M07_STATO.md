# Milestone 07 — ricognizione e matrice dei requisiti (16.12.2026)

Brief: megaprompt operativo di Pietro (15.12) con i pacchetti M06 (catalogo 210) e checkpoint audit.
Branch di lavoro: `claude/stoic-edison-67l0pd`, partito da `f784fd8` (= baseline del pacchetto M06, 103 ricette attive).
`main` è a `edd0588` (demo pubblicata con 108 ricette); il branch è 13 commit avanti, nessuna PR aperta.

## Test di partenza (eseguiti il 16.12 su `f784fd8`)

| Comando | Esito |
|---|---|
| `npm run typecheck` | ok |
| `npm run lint` | ok |
| `npm test` | 44/44 |
| `npm run catalog:check` | catalogo valido, 103 ricette |
| `npm run test:db` | tutti i test RLS superati (Postgres 16 locale) |
| `npm run test:e2e` | 64 passati, **2 falliti**: `dettaglio: porzioni dinamiche…` (mobile e desktop) attende 160 g di pasta nella #1, il catalogo ha 180 g. Il 180 g viene dalla revisione M04; la fonte (320 g per 4) dà ragione al test: si corregge con l'audit, il test resta com'è. |

## Matrice

Legenda: **FATTO** esiste e funziona · **VERIFICARE** esiste ma va controllato contro il nuovo brief · **DA FARE** · **BLOCCATO** serve un intervento esterno.

| Requisito | Stato | Dove / note |
|---|---|---|
| Catalogo 210 (103 + 107), max 215, riserve fuori | DA FARE | M06 in `data/staging/m06/`; pipeline `scripts/build-catalog.ts` |
| Audit puntuale di ogni ricetta contro la fonte | DA FARE | `scripts/audit/` (fetch JSON-LD, confronto, record per ID); rete aperta il 16.12 |
| Stati workflow (candidate → verified → published) e gate di pubblicazione | DA FARE | oggi esiste solo `verification` della fonte |
| Nuovi formati (ravioli, culurgiones, tortellini, agnolotti, lorighittas, anelletti, cannelloni) | DA FARE | `src/domain/constants.ts`, `labels.ts`, `src/visual/plate.ts` |
| Rating costo/velocità/complessità/reperibilità | FATTO, VERIFICARE | velocità derivata; costo da listino stimato (`scripts/lib/prices.ts`); prezzi da rilevare sui siti dei supermercati |
| Selettore persone | VERIFICARE | esiste (1–12, pulsanti ±, `?porzioni=`); arrotondamenti non lineari per le spezie e a 5/10 g; manca slider, politiche per ingrediente, quantità nei passaggi |
| Lista spesa con porzioni scelte | FATTO, VERIFICARE | `addToShopping(r.id, servings)` |
| Cook mode con porzioni e timer | FATTO, VERIFICARE | `?porzioni=` passato; quantità nei passaggi non scalate |
| Catalogo vivo (coda settimanale, publish mensile) | DA FARE | nessun workflow; `recipes` in Supabase esiste per le modifiche |
| Solo l'owner modifica il catalogo ufficiale | DA FARE | oggi `recipes_editor_insert/update` consente anche al collaboratore; serve migrazione + proposte |
| Proposte di ricette dagli invitati | DA FARE | |
| Owner unico, protezione ultimo owner, inviti con email confermata | FATTO, VERIFICARE | migrazioni 2026121600000x, test RLS |
| Backup | VERIFICARE | `Admin` scarica JSON di ricette e impostazioni; diario e foto no: non è un backup completo |
| Banner home "Pastata #001 — Dove tutto è iniziato" → storia | VERIFICARE | oggi titolo "Dove tutto è iniziato." |
| Guida alla pastata | DA FARE | nessuna pagina guida |
| Diario, Hall of Fame, storia, regalo, PWA, dark mode | FATTO | M01–M03 |
| Foto #001 privata, import con dry-run | FATTO, VERIFICARE | `scripts/import-private-photo.ts` |
| Cartolina A6 e QR | FATTO | `print/`, QR solo con `--url` reale |
| Deploy reale, Supabase, Google OAuth, dominio | BLOCCATO | servono account e credenziali di Pietro/Seppia |
| Lighthouse ≥90/95/90 | VERIFICARE | ultima misura: prestazioni 78–93 a seconda della pagina e del metodo |

## Decisioni di metodo

- Le pagine delle fonti si leggono con `scripts/audit/fetch-sources.mts` (rispetto di robots.txt, una richiesta per sito alla volta). Testi integrali solo in `.cache/` locale, mai nel repository.
- Una ricetta diventa `verified` solo dopo il confronto con la fonte: porzioni, ogni quantità, metodo, tempi, sicurezza. Lo script prepara il confronto, non approva.
- `owner_approved` non viene mai impostato in automatico: per il catalogo del regalo serve l'autorizzazione esplicita di Pietro, poi quella di Seppia.
