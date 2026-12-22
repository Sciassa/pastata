# M10 — stato dei lavori (Le ricette di Seppia)

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

Promemoria per riprendere il lavoro: cosa è fatto, cosa manca, dove guardare. Si aggiorna a ogni checkpoint.
Ramo `feature/m09-cloudflare-production`, PR 4 (aperta, non unita). Nessuna pubblicazione su Cloudflare, nessun acquisto.

## Checkpoint

| # | Cosa | Stato |
| --- | --- | --- |
| M10.1 | Via il limite di 215 ricette (codice, test, workflow) | fatto |
| M10.2 | Server: identità di Seppia, tabelle, API `/api/seppia/*`, ricetta di esempio | fatto |
| M10.3 | Riscrittura del procedimento: guida di stile, Workers AI, controlli, ripiego senza AI | fatto (modello vero non provato: serve l'account Cloudflare) |
| M10.4 | Interfaccia: pagina «Le ricette di Seppia», badge, filtro di provenienza, editor | fatto, con prove nel browser e QA visiva a 8 larghezze |
| M10.5 | Backup e ripristino, recupero dell'account, prove a 300–5.000 ricette | fatto |
| M10.6 | Test completi, QA visiva, demo, documentazione, PR | fatto; resta la prova con Workers AI vero (`M10_AI_REWRITE.md` §9) |

## M10.1 — cosa è cambiato

Il 215 era il tetto della preparazione iniziale del regalo, non un limite per il futuro: è stato tolto ovunque.

- `worker/lib/catalog-guard.ts` eliminato (prenotazione dei posti). `writeRecipe` è una scrittura semplice: restano
  solo le regole sugli identificativi (`catalog` vale per le ricette di base, `custom` non può prenderne l'id).
- `/api/catalog/status` e `/api/health` dicono quante ricette sono attive, senza massimo né posti liberi.
- Pubblicazione (`scripts/ops/deploy-flow.ts`): al posto della prenotazione c'è un controllo degli identificativi
  (`idClashes`): se il catalogo nuovo riusa l'id di una ricetta creata nell'app non si pubblica. Il ritorno
  automatico alla versione precedente non dipende più dal catalogo «in vigore».
- App: `reconcile` non archivia più le ricette «in eccesso»; l'editor non ha più il blocco «catalogo pieno»; la coda
  delle candidate non conta più i posti. Pubblicazione mensile e `catalog:build` senza tetto.
- Ripristino del backup: non rifiuta più oltre 215.
- La tabella `catalog_lists` (migrazione 0002) resta nel database ma nessuno la legge o la scrive: toglierla sarebbe
  una migrazione incompatibile con la versione precedente, e una tabella vuota non costa nulla.

Test che lo dimostrano: `worker/test/catalog.test.ts` («nessun numero massimo di ricette», «identificativi»),
`scripts/ops/deploy-flow.test.ts`, `src/domain/domain.test.ts`, `scripts/catalog/lib.test.ts`.

## M10.2–M10.4 — dove sta cosa

- Identità: `worker/lib/authz.ts` (`seppiaUserId`, `isSeppia`, `requireSeppia`): è Seppia chi ha riscattato il
  regalo (`gift_codes.redeemed_by`), qualunque ruolo abbia. `/api/me` risponde anche `seppia: true|false`.
- Dati: migrazione `worker/migrations/0004_seppia.sql` (colonna `recipes.author`, tabelle `seppia_recipes`,
  `ai_usage`, `catalog_rev`, ricetta di esempio inserita una volta sola).
- API: `worker/routes/seppia.ts` (bozze, pubblicazione, archivio, eliminazione, riscrittura, consumo AI). Test:
  `worker/test/seppia.test.ts`.
- Regole comuni a sito e server: `src/domain/personal.ts` (bozza → ricetta, valori calcolati o scelti a mano),
  `src/domain/personal-example.ts` (ricetta di esempio), `src/domain/rewrite/` (regole di stile, messaggi per il
  modello, controlli sulla risposta, riordino senza AI), `src/domain/illustration.ts` (proposta del disegno).
- AI: `worker/lib/ai.ts` (modello, limiti, chiamata). Collegamento `AI` dichiarato in `wrangler.jsonc` solo per
  prova e produzione: in locale, nei test e nella demo non c'è e si usa il riordino automatico, dichiarandolo.
- Sito: `src/pages/SeppiaRecipes.tsx` (pagina pubblica + quaderno privato), `src/pages/SeppiaEditor.tsx` (editor,
  riscrittura, anteprima, pubblicazione), `src/components/RecipeFields.tsx` (campi condivisi con l'editor del
  pannello), `SeppiaBadge`/`RecipeMark` in `src/components/Brand.tsx`, filtro «Provenienza» in
  `src/domain/filters.ts`. Demo e test dell'interfaccia: `src/lib/backend/seppia-local.ts`.
- Catalogo: `/api/catalog/rows` risponde con un'etichetta (ETag); il sito la rimanda e, se nulla è cambiato, riceve
  una risposta vuota (`src/lib/rows-cache.ts`).

## M10.5 — cosa è cambiato

- Backup (`scripts/lib/backup.ts`, `scripts/ops/backup.ts`): c'è anche `seppia_recipes`. Un database nuovo contiene
  già la ricetta di esempio: non conta come dato esistente, e il ripristino la sostituisce con lo stato del backup
  (intatta, modificata o eliminata). Test: `worker/test/backup.test.ts`.
- Backup dal pannello (`src/pages/Admin.tsx`): Seppia scarica anche il suo quaderno; «Ripristina» salta le ricette
  di Seppia invece di fermarsi (il server le rifiuta da quella strada). Test: `e2e/seppia.spec.ts`.
- `/api/catalog/rows`: se nulla è cambiato legge una riga sola; la risposta piena non rielabora ogni ricetta.
- Card disegnate 12 alla volta anche nella sezione di Seppia e nell'elenco del pannello (`src/lib/useProgressive.ts`);
  l'elaborazione di elenchi lunghi parte dopo il primo disegno (`src/state/catalog.tsx`).
- Misure a 300, 500, 1.000 e 5.000 ricette: `worker/test/scale.test.ts` e `docs/M10_TEST_REPORT.md` §5.

## Da ricordare

- Workers AI: verificato sui documenti ufficiali il 19.12.2026 (10.000 Neurons al giorno nel piano gratuito, oltre
  la soglia le chiamate falliscono). Nessuna chiamata vera è possibile da qui: la qualità del modello va provata in
  anteprima con l'account Cloudflare.

## Documenti (limite di 215)

Corretti il 19.12.2026: guide operative riscritte dove descrivevano il tetto (`DEPLOYMENT_GUIDE`,
`DISASTER_RECOVERY`, `LIVE_RELEASE_CHECKLIST`, `OPERAZIONI_PIETRO`, `PROGRESS`, `README`); documenti storici di M07 e
M09 annotati senza riscrivere la storia; `DECISIONS` con le decisioni vecchie marcate «superata» e le nuove in fondo.
`M09_COSTS_AND_LIMITS.md` non ne parlava.
