# PASTATA?! — account personali, amici, ricordi condivisi: rapporto delle prove

Data: 21–22.12.2026 · Ramo: `feature/pastata-social-personal-accounts` · Base: `main` a `b6cbf18`

**Tutte le prove qui sotto sono state fatte in locale**: emulatore ufficiale di Cloudflare (Worker, D1, KV), accesso
Google finto, browser Chromium. **Nessuna** è stata fatta sul sito di prova vero, su Google vero o su un telefono
vero: quelle le fa Pietro con `docs/AGGIORNAMENTO_PASTATA_SOCIAL.md` (elenco al §5).

## 0. Revisione finale del 22.12.2026

I numeri del §1 valgono per il commit `4c43874`; questi per la versione dopo la revisione (gestione trasferita con il
solo QR, contenuti personali tolti, testi riscritti, ritorno indietro bloccato prima dei diari personali).

| Che cosa | Esito |
|---|---|
| Tipi, lint, catalogo | nessun errore; 228 ricette valide (213 attive) |
| Sito e script (unità) | **221 su 221** |
| Server: Worker + D1 + KV emulati | **275 su 275** (di cui 26 sul QR) |
| Browser, sito con backend di prova | **119 superate, 1 saltata di proposito** |
| Browser, demo | **22 su 22** |
| Browser, stack vero in locale | **23 su 23** |
| Build, build demo, `deploy:check` (prova e produzione) | ok; nulla è stato pubblicato |
| QR | creato con `gift:qr`, riletto da PNG e SVG, verificato con `gift:check` senza usarlo, poi usato: tutto sul database locale con un codice `TEST` |
| QA visiva | 22 pagine × 8 formati (320×568 → 3440×1440, compresi 390×844, 412×915, 768×1024, 1440×900, 1920×1080): 176 controlli, 0 problemi. Prima/dopo in `docs/qa/revisione-finale/` |

La CI (Linux e Windows) ripete tipi, lint, unità, server, build e prove della demo. Le prove del sito e dello stack
vero girano in locale.

Ritocchi dopo il collaudo della prova (solo interfaccia, schermate `ritocchi-*.webp`): tolti i filtri «Ricettario
originale», «Solo spesa semplice» e «Niente sperimentali», lo «Stato del servizio» dal profilo e la spiegazione nel
diario vuoto; le attribuzioni stanno in `/crediti`. I filtri tolti si ignorano anche se arrivano da un vecchio indirizzo
o dalle preferenze salvate sul dispositivo. Un avviso nel profilo compare solo se il server non risponde.

Seconda correzione dopo il collaudo (solo interfaccia, schermate `ricordi-*.webp`): profilo e diario contano gli stessi
ricordi, miei e condivisi accettati, mai gli inviti in attesa; il profilo mostra gli ultimi tre; se l'accesso viene
revocato, le pagine già aperte si aggiornano tornando in primo piano. Contatori concordati al singolare e al plurale.
Le foto trasparenti hanno sempre dietro un fondo chiaro (`--c-photo`): il file non cambia. Dove il browser non sa
scrivere WebP, la conversione in JPEG mette il bianco al posto della trasparenza, che prima diventava nera.

Difetti trovati dalle prove e corretti durante la revisione:

- una migrazione per ripulire il testo della ricetta di esempio non sarebbe passata su D1 e avrebbe toccato dati
  esistenti: **tolta**. Il testo si sostituisce in lettura (`src/domain/example-text.ts`), il database non cambia;
- *Le ricette di Seppia* mostrava per un attimo «0 ricette» prima che il database rispondesse;
- «Ricordo salvato» compariva due volte;
- toccando un collegamento subito dopo aver salvato un ricordo, a volte la pagina non cambiava.

**Non provato**: Cloudflare e Google veri, la lettura del QR con un telefono vero, la stampa.

## 1. Risultati (commit `4c43874`)

| Che cosa | Comando | Esito |
|---|---|---|
| Tipi (sito, script, Worker) | `npx tsc -b`, `npx tsc -p tsconfig.worker.json` | nessun errore |
| Lint | `npx eslint .` | nessun errore |
| Sito e script (unità) | `npx vitest run` | **214 su 214** (15 file) |
| Server: Worker + D1 + KV emulati | `npx vitest run -c vitest.worker.config.ts` | **274 su 274** (12 file; prima dell'aggiornamento erano 192) |
| — di cui: regressioni dalla revisione di sicurezza | `worker/test/hardening.test.ts` | 25 su 25 |
| — di cui: aggiornamento di un database già in uso | `worker/test/upgrade.test.ts` | 8 su 8 |
| Browser, sito con backend di prova (telefono + desktop) | `npm run test:e2e` | **99 superate, 1 saltata di proposito**, 0 fallite |
| Browser, demo | `npm run test:e2e:demo` | **22 su 22** |
| Browser, **stack vero in locale** (Worker, D1, KV, accesso finto) | `npm run test:e2e:worker` | **23 su 23** |
| Build del sito | `npm run build` | ok; `check-build`: 105 file, nessuna foto, nessun segreto, nessun codice demo |
| Build della demo | `npm run build:demo` | ok; `check-build`: 111 file, nessuna chiamata all'API |
| Prova di deploy senza pubblicare (prova e produzione) | `npm run deploy:check` | riuscita per entrambi; **nulla è stato pubblicato** |

La prova saltata (`e2e/social.spec.ts`, larghezze dello schermo) gira solo nel progetto desktop perché imposta da sé
le larghezze: nel progetto telefono sarebbe un doppione.

Durante l'integrazione tre prove nel browser fallivano a caso: gli aiutanti di prova (`logout`, `hooks`, `seedGift`)
non aspettavano che il backend di prova fosse caricato dopo un cambio di pagina. Corretto negli aiutanti, non nel
sito; nessuna asserzione è stata tolta o indebolita. Dopo la correzione: 8 ripetizioni su 8 della prova interessata
e suite intera pulita.

## 2. Che cosa coprono (identità: A = Pietro, gestisce il ricettario · B = Seppia · C = Giorgio · D = estraneo)

| Requisito | Dove è provato |
|---|---|
| Chiunque si registra con Google senza invito; nessuno diventa proprietario accedendo | `auth.test.ts`, `regalo.spec.ts` |
| Ognuno vede solo il proprio diario, foto, raccolte, lista; chi non può leggere riceve 404 | `social.test.ts`, `diary.test.ts`, `photos.test.ts`, `regalo.spec.ts` |
| Chi gestisce il ricettario non legge diari e foto altrui: né dal pannello, né dalle copie, né dalle statistiche | `social.test.ts`, `regalo.spec.ts` («non legge i diari degli altri») |
| Amicizie: richiesta, accetta, rifiuta, annulla, togli, blocca, sblocca; l'amicizia da sola non apre niente | `social.test.ts`, `e2e/social.spec.ts` |
| Ricordi condivisi: invito, accettazione, foto e voto del partecipante, uscita, rimozione | `social.test.ts`, `e2e/social.spec.ts`, `regalo.spec.ts` |
| Revoca: dopo rimozione, uscita o blocco, vecchi indirizzi e foto rispondono 404 | `social.test.ts`, `hardening.test.ts` |
| Agli altri non escono email né identificativi interni | `social.test.ts`, `hardening.test.ts` |
| Stesso dispositivo: A esce, entra C, di A non resta niente (schermo, memoria del browser, server) | `e2e/social.spec.ts`, `regalo.spec.ts` |
| QR: codice monouso; chi conferma riceve solo la gestione. Nessuna amicizia, richiesta, notifica, ricordo, foto o raccolta; aprire l'indirizzo non consuma nulla | `gift.test.ts`, `e2e/qr.spec.ts`, `regalo.spec.ts` |
| Database già in uso: l'aggiornamento conserva account, ruolo di Pietro, diario, foto | `upgrade.test.ts` |
| Database nuovo: lo schema si installa da zero | ogni prova del server parte da zero |
| Scaricare i propri dati, eliminare l'account (e ciò che resta agli altri) | `social.test.ts`, `hardening.test.ts`, `regalo.spec.ts` |
| Limiti anti-abuso e quote per account | `social.test.ts`, `hardening.test.ts`, `photos.test.ts` |
| Copia di sicurezza e ripristino con le tabelle nuove | `backup.test.ts`, `scripts/lib/backup.test.ts` |
| Ricettario, ricette di Seppia, riscrittura, modalità cucina, spesa, estrazione, PWA | suite precedenti, tutte ancora verdi |

## 3. QA visiva

Le pagine nuove (profilo, diario, ricordo, editor, amici, notifiche, benvenuto, pannello, privacy, regalo, anche viste
da un invitato e da un account appena nato) sono state aperte con il layout desktop nuovo a **15 larghezze**
(320, 360, 390, 412, 430, 768, 1024, 1280, 1366, 1440, 1536, 1920, 2560, 3440, 3840 px): 17 pagine × 15 = 255
controlli automatici di scorrimento orizzontale, elementi fuori schermo ed errori JavaScript, **0 problemi**.
Gli screenshot a 320, 390, 768, 1366, 1920 e 3440 px sono stati guardati uno per uno.

Trovato e corretto: nel diario, su schermo largo, un solo invito occupava mezzo riquadro e andava a capo in otto
righe; ora prende lo spazio che gli serve.

Screenshot finali: `docs/qa/social/` (telefono 390, desktop 1920, ultrawide 3440). Prima e dopo del layout desktop
sulle pagine del ricettario, con altri 288 controlli automatici: `docs/DESIGN_QA_DESKTOP.md`, `docs/qa/desktop/`.

## 4. Lighthouse (valori reali, misurati)

Lighthouse 12.8, stack vero in locale (Worker che serve il sito compresso), pagine pubbliche senza accesso.
Per avere un confronto alla pari, la versione precedente (`b6cbf18`) è stata misurata nello stesso modo, sulla
stessa macchina, subito dopo.

| Pagina | Desktop: prestazioni / accessibilità / buone pratiche | Mobile, nuova (due misure) | Mobile, versione precedente |
|---|---|---|---|
| Home | 98 / 100 / 100 | 74 e 83 | 78 |
| Catalogo | 98 / 100 / 100 | 64 e 65 | 63 |
| Scheda ricetta | 98 / 100 / 100 | 78 | 78 |
| Privacy | 99 / 100 / 100 | 81 e 87 | 83 |

Accessibilità e buone pratiche: 100 anche su mobile, in tutte le misure. Spostamento del layout (CLS): 0 su mobile,
0,05 sulla home desktop (soglia «buono»: 0,1).

**Lettura onesta.** Obiettivi desktop (≥ 95) raggiunti. **L'obiettivo mobile ≥ 90 sulle prestazioni non è
raggiunto**, e non lo era nemmeno prima: l'aggiornamento non ha peggiorato (le differenze sono dentro l'oscillazione
tra una misura e l'altra), ma nemmeno migliorato. Il punteggio mobile di Lighthouse simula un telefono lento su rete
lenta e pesa soprattutto il primo caricamento; da installata, la PWA parte dalla copia sul dispositivo. Misurare sul
sito di prova vero darà numeri diversi (rete e server veri): questa misura non li sostituisce.

## 5. Che cosa NON è stato provato, e perché

| Che cosa | Perché | Chi lo fa |
|---|---|---|
| Migrazione 0005 sul database di prova vero | Vietato toccare le risorse Cloudflare remote | Pietro, `AGGIORNAMENTO_PASTATA_SOCIAL.md` parte 1 |
| Accesso Google vero con un secondo account | Servono credenziali reali | Pietro, passo 3 della guida |
| Amicizia e ricordo condiviso tra due account veri | Come sopra | Pietro, passo 3 della guida (anche dopo la consegna) |
| Foto vere dal Nothing Phone (peso, rotazione, HEIC) | Serve il telefono | Pietro |
| Conferma del QR vero | Non va mai consumato in prova | nessuno: lo fa Seppia |
| Dominio `www.pastata.it`, HTTPS, redirect dalla radice | Il sito vero non esiste ancora | Pietro, parte 3 |
| Workers AI vero (riscrittura delle ricette di Seppia) | Già così in M10: serve l'account | Pietro |
| Limiti gratuiti di Cloudflare sotto carico reale | Non simulabili in locale; stime in `SOCIAL_COSTS_AND_LIMITS.md` | — |
| Job Windows e CI di GitHub | Partono solo con la pull request | esito nella pull request |
| Safari / iOS | Non disponibile qui; provato solo Chromium (telefono e desktop emulati) | chi ha un iPhone |

## 6. Limiti noti dell'interfaccia

- Voti salvati da due persone nello stesso istante: il server lascia a ciascuno solo i propri voti (un partecipante
  non sovrascrive e non cancella quelli altrui), ma chi ha la pagina già aperta vede i voti degli altri solo
  riaprendo il ricordo.
- L'icona dell'account porta alle notifiche quando ce ne sono da leggere, al profilo altrimenti.
- Il contatore delle notifiche si aggiorna quando si apre o si riprende l'app (al massimo ogni due minuti), non in
  tempo reale: è una scelta, per non interrogare il server di continuo. Non ha una prova automatica dedicata.
- Oltre i 1920 px l'intestazione è più larga delle pagine di lettura (profilo, privacy): voluto, i testi non si
  allungano.
- Nella lista della spesa su due colonne l'ordine visivo non coincide con l'ordine di lettura da tastiera.
- Commenti, reazioni e statistiche tra amici (P2) non ci sono: non sono stati nascosti, non sono stati costruiti.
