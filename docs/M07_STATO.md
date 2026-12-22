# Milestone 07 — ricognizione e matrice dei requisiti (16.12.2026)

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

> **Documento storico.** Descrive lo stato prima di M09 (17.12.2026), quando il backend previsto era Supabase.
> Oggi il backend è su Cloudflare: vedi `M09_ARCHITECTURE.md` e `M09_MIGRATION_AUDIT.md`. I comandi e i file
> citati qui con «Supabase» o `test:db` non esistono più.
>
> **Aggiornamento M10 (19.12.2026).** Il «max 215» della matrice era il limite per la preparazione iniziale del
> regalo ed è stato tolto: il catalogo può crescere senza un numero massimo. Lo stato attuale è in
> `docs/M10_ARCHITECTURE.md`.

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

## Matrice (aggiornata a fine milestone, 16.12 sera)

Legenda: **FATTO** esiste e funziona, con test · **PARZIALE** fatto in parte, il resto è scritto qui · **BLOCCATO** serve un intervento esterno.

| Requisito | Stato | Dove / note |
|---|---|---|
| Catalogo 210, max 215, riserve fuori | **PARZIALE: 158 attive** | 93 storiche + 65 nuove M06. Le nuove entrano solo se `verified`. Le altre 76 candidate (riserve, stime dichiarate, fonti non lette) restano nella coda della proprietaria. Non ho pubblicato ricette non validate per arrivare a 210. (Il massimo di 215 è superato in M10: non esiste più) |
| Audit puntuale di ogni ricetta contro la fonte | FATTO | 235 record in `data/audit/m07/`: 148 da dati strutturati della pagina, 61 dal testo, 1 da fonte alternativa, 25 non lette (403/404/429/502, nessun aggiramento). 9 riserve non ancora esaminate |
| Stati workflow e gate di pubblicazione | FATTO | `verified` / `corrected_pending_review` / `needs_review`; decisione `publish` / `archive` / `reserve`; impronta che lega l'esito alla versione esatta |
| Storiche con fonte illeggibile | FATTO | 10 archiviate: non compaiono, ma diario e preferiti che le citano le ritrovano |
| Nuovi formati | FATTO | ravioli, culurgiones, tortellini, agnolotti, lorighittas, anelletti, cannelloni nel generatore di illustrazioni |
| Selettore persone 1–8, default 2, lineare | FATTO | slider e pulsanti, `?porzioni=`, lista spesa e modalità cucina. Uova contate al mezzo uovo, pezzi interi dove serve, impasti a lotti, note quando si esagera |
| Catalogo vivo | FATTO (non provato su GitHub) | scoperta settimanale da 10 feed, coda, approvazione della proprietaria legata all'impronta, pubblicazione mensile solo degli approvati, no-op senza approvazioni, rollback |
| Solo la proprietaria modifica il catalogo | FATTO | migrazione `20261217000001`, test RLS di regressione; gli invitati propongono |
| Backup | FATTO | ricette, impostazioni, diario, raccolte, accessi, proposte, decisioni; le foto no, ed è scritto nel pannello |
| Banner home "Pastata #001 — Dove tutto è iniziato" | FATTO | |
| Guida alla pastata | FATTO | `/guida`, link in menu e piè di pagina |
| Deploy reale, Supabase, Google OAuth, dominio | BLOCCATO | servono account di Pietro o Seppia (`DEPLOYMENT_GUIDE.md`) |
| Lighthouse ≥ 90 | **non raggiunto** | vedi sotto |

## Test eseguiti a fine milestone

| Comando | Esito |
|---|---|
| `npx tsc -b` · `npx eslint .` | ok |
| `npx vitest run` | 59/59 |
| `npm run catalog:check` | 168 ricette valide (158 attive + 10 archiviate) |
| `npm run test:db` | tutti i test RLS superati, anche proposte, decisioni e catalogo riservato alla proprietaria |
| `npm run test:e2e` | 68/68 (il test dei 160 g ora passa grazie all'audit, senza modifiche al test) |
| `npm run test:e2e:demo` | 18/18 |
| `npm run build` · `npm run build:demo` | ok, controlli degli artifact superati (niente foto, segreti, codice demo nel live, Supabase nella demo) |
| `node scripts/qa-m7-shots.mjs` | 6 viewport (320–1440): overflow 0, errori in console 0; slider 80/160/320 g per 1/2/4 persone; screenshot in `docs/qa/m7/` |

## Lighthouse (registrato, non stimato)

Lighthouse 12.8.2, preset mobile, Chromium headless, `vite preview` della build demo, 16.12.

| Pagina | M03 | M07 prima | **M07 dopo** | Access. | Best pr. | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|
| / | 87 | 77 / 80 / 81 | **82 / 83** | 100 | 100 | 4,3 s | 150–180 ms | 0 |
| /ricette | 80–83 | 72 | **72** | 100 | 100 | 4,9 s | 390 ms | 0 |
| /guida | — | 82 | — | 100 | 100 | 4,3 s | 180 ms | 0 |
| /ricette/… (scheda) | 85 | 82 | **80** | 100 | 100 | 5,0 s | 120 ms | 0 |

"Prima" e "dopo" si riferiscono al catalogo servito come file JSON con `fetch` invece che come modulo JS da 784 kB. La home ha guadagnato 3–5 punti. La pagina Ricette perde circa 10 punti rispetto alla M03: con 158 ricette invece di 103 i rendering di React sono più lunghi (attività da 100–200 ms). L'obiettivo ≥ 90 non è raggiunto. Accessibilità e best practices sono a 100.

## Limiti noti

- Le fonti che bloccano le richieste automatiche (403/429) non sono state lette. Le loro ricette sono archiviate o in riserva, e possono rientrare dopo una lettura manuale.
- 34 ricette attive sono `corrected_pending_review`: fonte letta, ma con stime dichiarate nella scheda (tazze di solidi convertite in grammi, porzioni non dichiarate, dose della pasta assente). Meritano un'ultima occhiata di Pietro.
- Il costo resta stimato da un listino interno: nessun prezzo misurato sui siti dei supermercati.
- I due workflow del catalogo vivo non sono ancora girati su GitHub con un database vero.

## Decisioni di metodo

- Le pagine delle fonti si leggono con `scripts/audit/fetch-sources.mts` (rispetto di robots.txt, una richiesta per sito alla volta). Testi integrali solo in `.cache/` locale, mai nel repository.
- Una ricetta diventa `verified` solo dopo il confronto con la fonte: porzioni, ogni quantità, metodo, tempi, sicurezza. Lo script prepara il confronto, non approva.
- `owner_approved` non viene mai impostato in automatico: per il catalogo del regalo serve l'autorizzazione esplicita di Pietro, poi quella di Seppia.
