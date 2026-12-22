# PASTATA?! — M10: rapporto delle prove

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

Data: 19.12.2026. Ramo `feature/m09-cloudflare-production`. Tutto ciò che segue è stato eseguito davvero, in locale
(Linux) o nei controlli automatici di GitHub (Linux e Windows). **Niente è stato eseguito su Cloudflare, Google o
Workers AI veri**: cosa manca è al §7.

## 1. Riepilogo

| Suite | Comando | Dove gira | Esito |
|---|---|---|---|
| Tipi e stile | `npm run typecheck` · `npm run lint` | locale | puliti |
| Sito e regole (unità) | `npx vitest run` | locale, senza rete | 191 / 191 |
| API del server | `npm run test:worker` | D1 e KV emulati (miniflare) | 192 / 192 |
| Browser, versione vera con dati in memoria | `npm run test:e2e` | Chromium, telefono e desktop | 78 / 78 |
| Browser, demo | `npm run test:e2e:demo` | Chromium | 20 / 20 |
| Browser, stack vero in locale | `npm run test:e2e:worker` | Worker + D1 + KV locali, accesso finto | 14 / 14 |
| Build vera e demo | `npm run build` · `npm run build:demo` | con `check-build` | riuscite |
| Prova di pubblicazione | `npm run deploy:check` | senza pubblicare | riuscita |
| QA visiva | script Playwright, 8 larghezze × 20 schermate | Chromium | nessun problema |

Rispetto a M09.1 (sito 90, API 120, browser 68, demo 18, stack 12): nessuna prova è stata tolta per far passare la
suite. Le prove che affermavano il tetto di 215 sono state **sostituite** da prove che affermano il contrario (nessun
massimo) e da prove sugli identificativi; quelle su integrità, permessi, regalo, foto e backup sono rimaste.

## 2. Cosa coprono le prove nuove

### A. Nessun numero massimo

| Prova | Dove |
|---|---|
| Si salvano ricette oltre 215 senza rifiuti; nessun «posto» da liberare | `worker/test/catalog.test.ts` («nessun numero massimo di ricette») |
| Identificativi: una ricetta nuova non prende l'id di una di base, e viceversa | `worker/test/catalog.test.ts` («identificativi») |
| La pubblicazione si ferma solo se un id è riusato; nessun rifiuto «per numero» | `scripts/ops/deploy-flow.test.ts` |
| Il sito non archivia più le «eccedenti» | `src/domain/domain.test.ts` |
| Venti ricette personali di fila, numeri e indirizzi tutti diversi; creazioni simultanee senza doppioni | `worker/test/seppia.test.ts` |
| 300, 500, 1.000 e 5.000 ricette aggiunte | `worker/test/scale.test.ts` (§5) |

### B. Solo Seppia

Ogni rotta `/api/seppia/*` provata contro: nessun accesso (401), account Google non invitato, membro, collaboratore,
proprietario iniziale (Pietro), altro proprietario nominato da Seppia (403 per tutti), prima e dopo il riscatto.
In più: nessun dato inviato dal browser fa credere di essere Seppia; le rotte generiche del catalogo non modificano
una ricetta di Seppia e non assegnano il badge; se Seppia cancella l'account nessuno eredita i suoi poteri; dopo
`account:relink` Seppia resta Seppia; un account Google diverso non diventa Seppia dal sito. Nel browser, sullo
stack vero in locale: prima del regalo nemmeno il proprietario può scrivere; dopo, solo chi ha scartato.

### C. Riscrittura

| Livello | Prove | Cosa dimostra |
|---|---|---|
| Deterministico | 68 (`src/domain/rewrite/rewrite.test.ts`) + 3 (`src/domain/personal.test.ts`, dosi fisse nei passaggi scritti a mano) | I controlli fermano tempi, temperature, quantità, ingredienti, negazioni cambiati o inventati, omissioni e testo in più, su oltre 30 racconti informali (errori di battitura, niente punteggiatura, dialetto, abbreviazioni, lavorazioni in parallelo, frazioni, forno). La sistemazione automatica non cambia le parole |
| Modello **simulato** | 26 (`worker/test/rewrite.test.ts`) + browser | Il percorso sul server: cosa viene inviato al modello (e cosa no), proposta non applicata da sola, risposta sbagliata bloccata, risposta illeggibile, formato della risposta rifiutato (secondo tentativo senza schema), quota finita, modello ritirato, occupato, tempo scaduto, doppio invio, limite giornaliero, AI spenta, nessun testo nei registri, tentativo di dare ordini dal racconto |
| Modello **vero** | 0 | Non eseguibile da qui. Procedura: `docs/M10_AI_REWRITE.md` §9 |

### D. Interfaccia (browser)

Sezione pubblica e ricetta di esempio; filtro «Provenienza»; nessuno strumento di scrittura per chi non è Seppia;
percorso completo di Seppia (bozza, ripresa, ingredienti, sistemazione automatica dichiarata, proposta bloccata,
proposta buona con conferma, tempi calcolati e scelti a mano, disegno, anteprima, pubblicazione, slider 1–8, lista
della spesa, modalità cucina, lettura senza accesso, modifica privata finché non pubblicata, indirizzo che non
cambia, archivio, ripristino, eliminazione); esempio modificabile ed eliminabile che non torna; conflitto fra due
dispositivi; backup dal pannello con il quaderno e ripristino che non tocca le ricette di Seppia.

### E. Non regressione

Tutte le suite di M09.1 girano ancora: accesso, ruoli, regalo, diario, foto, quote, backup, pubblicazione e ritorno
alla versione precedente, catalogo mensile, demo isolata, controlli Windows.

## 3. QA visiva

Venti schermate (home, catalogo con filtro, sezione da ospite e da Seppia, scheda, estrazione, i sei passi
dell'editor, racconto, sistemazione automatica, proposta bloccata, proposta buona, anteprima, eliminazione, ricetta
pubblicata) a **320, 360, 390, 412, 430, 768, 1024 e 1440 px**, con controlli automatici su: scorrimento
orizzontale, elementi fuori dal contenitore, badge sopra titolo o minuti, testi tagliati nei pulsanti. Esito
finale: nessun problema. Rilette a occhio a 320, 390, 412 e 1440.

Difetti trovati e corretti durante la QA: un pulsante che doveva essere nascosto restava visibile; quantità
dell'anteprima scritte in modo diverso dalla scheda; menu a tendina troppo stretto a 320; badge troppo largo nelle
card strette (ora «di Seppia»).

Schermate: `docs/qa/m10/` (390 e 1440 px, dati di prova, nessun dato personale).

## 4. Esempi prima/dopo

**Nessuno di questi è una risposta di Workers AI.** Sono etichettati uno per uno.

Racconto usato (scritto apposta per la prova):

> allora taglio i peperoni a pezzi e li faccio andare in padella con un filo d'olio x 15 minuti finche sono morbidi,
> poi li frullo con la robiola e viene una crema. lo speck lo faccio diventare croccante in un altra padella senza
> olio. intanto cuocio la pasta, la scolo e la butto nella crema, mescolo bene e sopra ci metto lo speck

### 4.1 Sistemazione automatica, senza AI — risultato **reale** del codice

1. Allora taglio i peperoni a pezzi e li faccio andare in padella con un filo d'olio x 15 minuti finche sono
   morbidi. *(durata e timer: 15 minuti)*
2. Poi li frullo con la robiola e viene una crema.
3. Lo speck lo faccio diventare croccante in un altra padella senza olio.
4. Intanto cuocio la pasta, la scolo e la butto nella crema, mescolo bene e sopra ci metto lo speck.

Con l'avviso: «Questa è una sistemazione automatica semplice (a capo, maiuscole, punteggiatura): non è una
riscrittura. Rileggi e sistema a mano dove serve.» Le parole restano quelle di chi scrive: è il comportamento voluto.

### 4.2 Risposta fedele — **simulata** (scritta a mano per la prova, poi passata dai controlli veri)

1. Taglia i peperoni a pezzi e cuocili in padella con un filo d'olio per 15 minuti, finché sono morbidi. *(15 minuti)*
2. Frulla i peperoni con la robiola fino a ottenere una crema.
3. In un'altra padella, senza olio, rendi croccante lo speck.
4. Intanto cuoci la pasta, scolala e versala nella crema; mescola bene.
5. Completa con lo speck.

Esito dei controlli: nessuna differenza, proposta applicabile.

### 4.3 Risposta infedele — **simulata** (la stessa, manomessa a mano)

Modifiche introdotte: «15 minuti» → «20 minuti», aggiunto «uno spicchio d'aglio», aggiunta «una spolverata di
parmigiano». Esito **reale** dei controlli: proposta **bloccata**, con questi messaggi:

- Nel racconto c'è "15 minuti", nella riscrittura "20 minuti".
- Nella riscrittura compare "uno spicchio", che non è nel racconto né tra gli ingredienti.
- Nella riscrittura compare «aglio», che non è nel racconto né tra gli ingredienti.
- Nella riscrittura compare «parmigiano», che non è nel racconto né tra gli ingredienti.
- Il passaggio 5 ("Completa con lo speck e una spolverata di parmigiano.") non viene dal racconto.
- (avvisi) Tolti il timer e la durata di 20 minuti, perché nel racconto quel tempo non c'è.

## 5. Crescita del catalogo

Ricette di prova inserite solo nei database dei test, mai nel catalogo.

### Server e regole (`worker/test/scale.test.ts`, macchina di prova, tempi indicativi)

| Ricette aggiunte | Risposta | Elenco completo | «Nulla è cambiato» | Righe lette (nulla cambiato / elenco) | Unione con il catalogo | Prima ricerca | Ricerche successive | Filtro · ordine · estrazione |
|---|---|---|---|---|---|---|---|---|
| 300 | 1,0 MB | 68 ms | 8 ms | 1 / 301 | 22 ms | 103 ms | 1 ms | < 1 ms |
| 500 | 1,7 MB | 88 ms | 9 ms | 1 / 501 | 27 ms | 72 ms | 3 ms | < 1 ms |
| 1.000 | 3,3 MB | 168 ms | 7 ms | 1 / 1.001 | 49 ms | 118 ms | 3 ms | < 1 ms |
| 5.000 | 16,6 MB | 990 ms | 6 ms | 1 / 5.001 | 200 ms | 574 ms | 6 ms | < 3 ms |

### Nel browser (Worker vero in locale, Chromium a 412 px, processore rallentato 4 volte)

| Ricette aggiunte | Prime card | Sezione di Seppia | Scheda | Memoria | Seconda visita |
|---|---|---|---|---|---|
| 0 | 1,4 s | 0,5 s | 0,5 s | 28 MB | risposta vuota (304) |
| 300 | 1,7 s | 1,0 s | 0,9 s | 28 MB | risposta vuota (304) |
| 1.000 | 1,9–2,5 s | 2,0 s | 1,3 s | 65 MB | risposta vuota (304) |
| 5.000 | 2,5 s (le ricette di base; quelle aggiunte arrivano dopo alcuni secondi) | 4,9 s | 3,3 s | 141 MB | riscarica tutto: la copia locale non entra nel browser |

Correzioni nate da queste misure: la risposta «nulla è cambiato» leggeva tutte le righe (ora una); la sezione di
Seppia disegnava tutte le card insieme (a 1.000: 8,1 s, ora 2,0 s); l'elaborazione di elenchi lunghi partiva prima
del primo disegno (a 1.000: prime card a 3,5–4,1 s, ora 1,9–2,5 s).

Lettura: fino a qualche centinaio di ricette aggiunte nessun effetto percepibile; a 1.000 il sito resta comodo; a
5.000 funziona ma è pesante e perde la copia offline delle ricette aggiunte (il limite della copia locale si
incontra intorno a 1.400). Cosa si farebbe a quel punto e perché non è stato fatto ora: `M10_ARCHITECTURE.md` §8.

## 6. Backup e ripristino

- `worker/test/backup.test.ts` (6 prove): una ricetta pubblicata, una bozza, una archiviata, l'esempio eliminato e una
  pastata che cita la ricetta pubblicata, esportate da un database e ripristinate in uno nuovo. Risultato: righe
  pubbliche identiche, esempio non risorto, numeri unici, Seppia di nuovo Seppia rientrando con lo stesso account,
  bozza e racconto originali intatti e non pubblici, riferimento del diario valido, prossimo numero corretto,
  secondo ripristino rifiutato. Più: esempio intatto (uno solo dopo il ripristino), esempio modificato (torna la
  versione di Seppia), backup precedente a M10.
- Comandi veri in locale: `backup:export`, `backup:verify`, `backup:restore --dry-run` e ripristino reale su un
  database appena creato: riusciti.

## 7. Cosa non è stato provato

| Cosa | Perché | Come si prova |
|---|---|---|
| Riscrittura con Workers AI vero: qualità dell'italiano, formato della risposta accettato, tempi | Serve un account Cloudflare | `M10_AI_REWRITE.md` §9 |
| Consumo reale in Neurons | Idem | Sito di Cloudflare, *AI → Workers AI* |
| Migrazione 0004 su D1 remoto | Idem | Avviene con `npm run deploy:preview`; è solo aggiunte |
| Accesso Google vero, riscatto vero, sezione di Seppia sul sito pubblicato | Servono account veri | Prova generale, `OPERAZIONI_PIETRO.md` A8 (punti 8 e 9) |
| Nothing Phone reale | Non disponibile | Durante la prova generale |
| Comando di spostamento del riscatto (`GOOGLE_OAUTH_RECOVERY.md` §6) con `wrangler` su un account vero | Serve un account Cloudflare | L'istruzione SQL è provata sul database emulato |
