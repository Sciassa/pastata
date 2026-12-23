# Stato del lavoro

Aggiornato: 23.12.2026. Il sito è online su `www.pastata.it`. `main` contiene le milestone 01–10, gli account personali e
la revisione finale. La correzione della ricerca e i filtri a stelle sono sul branch `fix/ricerca-e-filtri-stelle`.

## Ricerca con gli spazi, filtri a stelle a scelta multipla (23.12.2026)

- **Ricerca**: la casella rileggeva il testo dall'indirizzo, già ripulito, e perdeva lo spazio appena digitato. Ora il
  testo resta in `SearchField` e nell'indirizzo va la versione ripulita. Vale per Ricette e Le ricette di Seppia.
- **Costo, velocità, complessità**: cinque pulsanti indipendenti al posto delle soglie; una qualsiasi delle stelle scelte
  nello stesso filtro, tutte le condizioni tra filtri diversi. Catalogo, estrazione e Le ricette di Seppia.
- **Vecchi collegamenti e preferenze**: le soglie diventano le stelle equivalenti, visibili (`filters.ts`, `LEGACY_STARS`).
- Solo interfaccia: ricette, database e Worker non cambiano. Schermate prima/dopo: `docs/qa/filtri-stelle/`.

## Revisione finale prima della pubblicazione (22.12.2026)

- **Contenuti personali tolti**: Pastata #001 speciale, «La nostra storia» (il vecchio indirizzo porta alla home), dediche,
  materiali di stampa, scheda «Regalo» del pannello. Ogni diario parte vuoto.
- **Trasferimento della gestione con un QR monouso** (`gift:qr`, `gift:check`): cambia solo i ruoli, senza amicizie, avvisi
  o ricordi automatici. `GIFT_PEPPER` non esiste più. `GIFT_REDEMPTION.md`.
- **Ritorno indietro bloccato** verso versioni anteriori agli account personali. `DISASTER_RECOVERY.md` §3.
- **Guida unica in 10 passi** per aggiornare la prova, pubblicare e creare il QR: `AGGIORNAMENTO_PASTATA_SOCIAL.md`.

Prove: `SOCIAL_TEST_REPORT.md` §0. **Non verificato**: niente è stato eseguito su Cloudflare o Google veri, né su un
telefono vero: lo fa Pietro nel collaudo (passo 3 della guida).

## Account personali, amici, ricordi condivisi (21.12.2026)

Stato: `SOCIAL_IMPLEMENTATION_STATUS.md`. Sicurezza: `SOCIAL_SECURITY_REVIEW.md`. Costi: `SOCIAL_COSTS_AND_LIMITS.md`.

## Milestone 10 — Le ricette di Seppia, editor personale, riscrittura (19.12.2026)

Stato dettagliato: `M10_PROGRESS.md`. Architettura: `M10_ARCHITECTURE.md`. Prove: `M10_TEST_REPORT.md`.

**Fatto**

- **Il tetto di 215 ricette non esiste più**: era il limite della preparazione iniziale, non del futuro. Tolto da
  sito, server, pubblicazione, automatismi, test e documenti; restano identificativi unici e controlli di qualità.
- **Le ricette di Seppia**: pagina pubblica, badge, filtro «Provenienza» nel catalogo. Scrive solo l'account che ha
  riscattato il regalo (non il ruolo di proprietario, non Pietro, nessuno prima del riscatto).
- **Editor personale** a sei passi, con bozze private, valori calcolati o scelti a mano, anteprima, pubblicazione
  immediata senza deploy, archivio, eliminazione definitiva, conflitti fra dispositivi segnalati.
- **«Riscrivi in stile PASTATA?!»**: regole di stile misurate sul catalogo, Workers AI nella quota gratuita,
  controlli fissi sulla risposta (tempi, temperature, quantità, ingredienti, negazioni, omissioni, testo in più),
  approvazione sempre manuale, sistemazione automatica dichiarata quando l'AI non c'è.
- **Una ricetta di esempio** nel database: Seppia la può modificare o eliminare, e non torna.
- **Backup e ripristino** con il quaderno di Seppia; prove di crescita a 300, 500, 1.000 e 5.000 ricette.

**Non fatto / non verificato**

- Nessuna chiamata vera a Workers AI: la qualità dell'italiano del modello va provata in anteprima
  (`M10_AI_REWRITE.md` §9). Niente è stato pubblicato su Cloudflare.
- Oltre circa 1.400 ricette aggiunte nell'app la copia offline non contiene più quelle aggiunte.

## Milestone 09 — Cloudflare al posto di Supabase, regalo con codice, rilascio (17.12.2026)

Stato dettagliato: `M09_PROGRESS.md`. Verdetto e criteri: `M09_RELEASE_STATUS.md`.

**Fatto**

- Backend nuovo: un Worker di Cloudflare (`worker/`) con D1 per i dati e KV per le foto private. Supabase non serve
  più; il vecchio schema è in `legacy/supabase/`.
- Accesso con Google gestito dal server (PKCE, sessioni in D1, cookie HttpOnly). Nessun token nel browser.
- Codice regalo monouso: Seppia inquadra il QR, entra con il suo Google, scrive il codice e diventa proprietario;
  Pietro diventa collaboratore. Pietro non deve conoscere la sua email.
- Tetto di 215 ricette imposto dal Worker (tolto in M10); foto compresse e servite solo a chi è invitato; soglie di spazio.
- Comandi per Windows: setup, segreti, deploy, primo proprietario, Pastata #001, backup e ripristino, cartolina.
- Backup completo (dati + foto) con impronte; ripristino provato in locale, andata e ritorno identica.
- Workflow aggiornati; deploy automatico su Cloudflare presente ma spento finché Pietro non lo accende.
- Revisione di sicurezza indipendente: 2 problemi medi e 8 bassi, tutti corretti con test (`M09_SECURITY_AUDIT.md`).
- Documentazione: guida passo passo (`OPERAZIONI_PIETRO.md`), architettura, costi, recupero, regalo, checklist.

**Test (17.12.2026)**: sito 90/90, API 120/120, browser 68/68, demo 18/18, stack vero in locale 12/12, build vera
e demo, prova di deploy senza pubblicare. Dettaglio: `M09_TEST_REPORT.md`.

**Non fatto / non verificato**

- Niente è stato pubblicato o provato su Cloudflare, Google o OVHcloud veri. Lo fa Pietro con la guida.
- Lighthouse mobile sotto 90 in locale (Home 78–80, Ricette 70).
- Comandi provati su Linux, non su Windows.

## Milestone 08 — Catalogo definitivo, catalogo vivo blindato, rilascio (16.12.2026)

- **Catalogo: 213 ricette attive, tutte `verified`** (lette sulla fonte o su una fonte alternativa letta), nessuna
  `corrected_pending_review`. `npm run catalog:check` ora fallisce se una ricetta attiva non è verificata, se un
  passaggio contiene una dose assoluta (non seguirebbe le persone) o se le attive superano 215 (quest'ultimo
  controllo è stato tolto in M10).
  - Le 34 pendenti: 29 confermate, 5 archiviate (restano consultabili da diario e preferiti).
  - Nuove: 60 (15 candidate già verificate + 45 recuperate dalle riserve con fonte letta o fonte alternativa).
  - 16 candidate restano in riserva (`needs_review`): fonte non leggibile, dose della pasta assente o ricetta diversa.
  - Conversioni ammesse e dichiarate nei findings: pesi da tabelle King Arthur / USDA, porzioni = pasta/100 g,
    "una notte" = 8 h, elenco ingredienti prevale sul procedimento.
  - Ricette da 5 di complessità: 6 (recuperati raviolone al tuorlo e lorighittas).
  - 21 ricette hanno porzioni dedotte dalla quantità di pasta (la fonte non le dichiara): la scheda lo dice accanto
    allo slider e nel blocco Fonte, con il calcolo; le quantità restano quelle della fonte.
  - Entro 25 minuti 69 (32%, prima 65 su 158), entro 35 minuti 137 (64%, prima 114). Tempi non ritoccati.
- **Prezzi**: 30 voci del listino rilevate a scaffale (catalogo online ALDI Italia, 16.12, con URL e data); 92
  restano stime dichiarate. Carrefour, Esselunga, Conad, Coop non leggibili senza aggirare protezioni.
- **Catalogo vivo**:
  - (tolto in M10) tetto di 215 attive con un solo conteggio in app, database e pubblicazione mensile (archiviare o eliminare libera
    un posto, riattivare lo occupa); trigger con lock e test con due scritture concorrenti;
  - rollback: le ricette tolte restano `archived`, non spariscono;
  - il workflow settimanale avvia il deploy della demo quando cambia la coda;
  - l'impronta di approvazione copre ricetta grezza, revisione e audit completo: ogni modifica richiede una nuova
    approvazione;
  - il database rifiuta ricette senza titolo, ingredienti, passaggi o porzioni valide, anche da modifiche dirette.
- **Backup foto**: `npm run backup:photos -- export|verify|restore` (manifest con SHA-256, solo in `private/` o fuori
  dal repository, ripristino solo additivo).
- **Prestazioni** (Lighthouse mobile simulato, demo locale): home 82–86, catalogo 76 (era 72), scheda 86 (era 80),
  guida 83 (era 82). Shell statica della home, card memoizzate, catalogo precaricato e compatto. 90 non è raggiunto:
  il contenuto più grande è disegnato da React; servirebbe prerendering (cambio di architettura, non fatto).
- **Test**: unit 79/79, E2E live 68/68, E2E demo 18/18, RLS + concorrenza ok, build live e demo ok, QA 6 viewport
  senza overflow né errori console.

## Milestone 07 — Audit delle fonti, persone 1–8, catalogo vivo (16.12.2026)

Dettagli e numeri: `docs/M07_STATO.md`, `docs/DATA_QUALITY_REPORT.md`.

- **Audit ricetta per ricetta** contro la fonte letta: 235 record in `data/audit/m07/`. Dosi della fonte con le sue
  porzioni, metodo riscritto con parole nostre, tempi realistici, allergeni e sicurezza ricontrollati.
- **Catalogo: 158 ricette attive** (93 storiche + 65 nuove dal pacchetto M06), 10 storiche archiviate perché la fonte
  non si legge. Altre 76 candidate restano in coda per la proprietaria. L'obiettivo di 210 non è raggiunto: le
  ricette non verificate non sono state pubblicate.
- **Persone da 1 a 8**, default 2, con slider: dosi lineari dalla base della fonte, uova al mezzo, impasti a lotti.
  Valgono anche per la lista della spesa e la modalità cucina.
- **Catalogo vivo**:
  - scoperta settimanale da 10 feed di siti di ricette;
  - Seppia approva o scarta nel pannello;
  - pubblicazione mensile solo delle ricette approvate, con rollback.
- **Ruoli**: solo la proprietaria modifica il catalogo, gli invitati propongono ricette. È imposto dal database e
  coperto da test RLS.
- **Home, guida, backup**:
  - banner "Pastata #001 — Dove tutto è iniziato";
  - nuova pagina "Guida alla pastata";
  - backup con etichetta onesta: le foto non sono incluse.
- **Prestazioni**: il catalogo è servito come file JSON, e la home passa da 77–81 a 82–83 su Lighthouse mobile.
- **Test**:

  | Suite | Esito |
  | --- | --- |
  | unit | 59/59 |
  | E2E live | 68/68 |
  | E2E demo | 18/18 |
  | RLS | ok |
  | build live e demo | ok |
  | QA su 6 viewport | overflow 0 |

## Correzioni dopo la revisione della milestone 03 (15.12.2026)

- Prima pastata: **robiola, non burrata** (testo della storia, ingredienti, illustrazioni).
- Tolta "Una riga di Pietro" dalla pagina storia.
- Home: la padella non è più coperta dal banner #001 né dal pulsante su mobile; la fascia rossa di sinistra esce in
  diagonale invece di finire con un taglio verticale; scena contenuta su tablet.
- Banner #001: etichetta "Illustrazione" non più coperta (768 px) o tagliata (320 px).
- Storia desktop: la scena arriva al bordo sinistro, niente seppia tagliata a metà pagina.
- Dettagli: `DESIGN_QA_M3.md`, giro 3. Test: unit 37/37 · E2E live 64/64 · E2E demo 18/18 · build live e demo ok.

## Milestone 03 — Marchio, mascotte e racconto (15.12.2026)

- **Wordmark** ricostruito sul mockup (Archivo stretto, IoU ~0,89); logo con la seppia, versioni scura e mono,
  favicon e icone PWA nuove.
- **Mascotte fedeli alle reference approvate**, tracciate in vettoriale. Seppia con bandana e fiocco; scimmietta rossa
  a busto con forchetta.
- **12 pose + 5 elementi di supporto** in `src/assets/mascots/`, usate con `<Mascot name>`. Character sheet:
  `docs/qa/m3/character-sheet.png`.
- **Home:** la coppia che cucina con le fasce rosse a vivo; banner #001 con l'illustrazione di crema di peperoni,
  speck e robiola; "Tutte →".
- **La nostra storia:** testo di Pietro, impaginazione editoriale, trio di ingredienti della #001, foto vera solo ai
  membri. I testi già personalizzati non vengono toccati.
- **Pose nei contesti:** estrazione, modalità cucina, diario (con "Pastata registrata." dopo il salvataggio), lista,
  preferiti, stati vuoti, 404, regalo.
- **Stampa** rigenerata con il nuovo logo e la coppia; spazio QR ancora vuoto.
- **Codex:** `Sciassa/pastata-openai` contiene solo un README, nessun asset recuperato.
- Dettagli, scostamenti dalle reference, revisione in due giri e Lighthouse: `DESIGN_QA_M3.md`.

Test del 15.12: tsc e lint puliti · unit 36/36 · E2E live 64/64 · E2E demo 18/18 · `npm run build` e
`npm run build:demo` con `check-build` ok · overflow 0 su 9 viewport. Lighthouse mobile: performance 80–90
(home live 90), accessibilità e best practices 100.

Aperto dopo la milestone 03:
- Unire la pull request: il deploy della demo parte da `main`.
- Lighthouse performance sotto 90 su quasi tutte le pagine: il catalogo è nel percorso critico (`DESIGN_QA_M3.md`).
- Le pose 04–12 riusano le stesse espressioni: un illustratore potrebbe variarle.
- Tutto ciò che richiede Supabase e Google veri: `LIVE_RELEASE_CHECKLIST.md` §B.

---

## Milestone 02 — Visual rebirth (16.12.2026)

- **Nuova identità** "Sporty editorial": rosso `#E50914`, bianco caldo, nero per il testo, giallo pasta; Archivo
  italico; wordmark nuovo; mascotte seppia (Seppia) e scimmietta (Pietro), da script. Il tema Nothing è stato tolto.
  Dettagli: `DESIGN_SYSTEM.md`.
- **Tutte le pagine ridisegnate**, nessuna funzione tolta. Home come nei mockup (mobile e desktop).
- **108 illustrazioni dei piatti** nuove (`src/visual/plate.ts`), tutte diverse, dichiarate come illustrazioni.
- **Pagina `/la-nostra-storia`**: testo modificabile dal pannello, tappe prese solo dal diario reale, foto #001 solo ai
  membri, dedica.
- **Versione demo** tutta nel browser (IndexedDB), persone di prova, esportazione, importazione, azzeramento; build per
  GitHub Pages sotto `/pastata/` con router a hash, PWA e CSP proprie. Guida: `DEMO_GUIDE.md`.
- **Workflow** `deploy-demo.yml` e `ci.yml`; controllo automatico dei build (`scripts/check-build.mjs`).
- **Sicurezza:** 5 problemi trovati e chiusi con test, tra cui uno serio sugli inviti (`LIVE_RELEASE_CHECKLIST.md` §A).
- **Materiali stampabili** ridisegnati.
- **QA visiva:** 2 giri, 43 screenshot in `docs/qa/restyle/`, confronto con i mockup (`DESIGN_QA_RESTYLE.md`).

Test del 16.12: tsc e lint puliti · unit 32/32 · E2E live 64/64 · E2E demo 18/18 (build demo vera sotto `/pastata/`) ·
RLS tutti superati · `npm run build` e `npm run build:demo` con `check-build` ok · workflow GitHub: install, test e
build demo passati, deploy fermo perché GitHub Pages non è ancora attivo (passo manuale, `DEMO_GUIDE.md`).

Aperto dopo la milestone 02:
- GitHub Pages da attivare a mano (Settings → Pages → GitHub Actions; ambiente `github-pages` aperto a `restyle-demo`).
- Lighthouse performance 83–89 (prima 88–91): sotto l'obiettivo di 90, cause e misure in `DESIGN_QA_RESTYLE.md`.
- Tutto ciò che richiede Supabase e Google veri: `LIVE_RELEASE_CHECKLIST.md` §B.

---

Storico della milestone 01 (15.12.2026):

## Completato

- Fondamenta: documenti, skill installate nel progetto (`SKILLS_AUDIT.md`), design system "Etichetta", brand dot-matrix (wordmark, numeri, mascotte, icone PWA, favicon).
- Pipeline dati: schema Zod, build deterministico (`npm run catalog:build`), dedup (URL, fonte, Jaccard ingredienti/titolo/tecniche), rating velocità calcolato, report automatico (`npm run catalog:report` → `DATA_QUALITY_REPORT.md`).
- Frontend completo:
  - home, catalogo con filtri e URL, scheda ricetta con porzioni dinamiche, estrazione, modalità cucina, spesa, "Cosa abbiamo in casa?";
  - diario con upload foto, Hall of Fame, pannello owner con procedura guidata per le ricette, profilo, pagina regalo, 404, errori.
- Backend:
  - 3 migrazioni Supabase con RLS e storage privato;
  - inviti e ruoli;
  - test RLS su Postgres locale;
  - script di import sicuro per la foto di Pastata #001 (provato in dry-run).
- PWA: manifest, icone (anche maskable), service worker senza dati privati, offline del catalogo, avviso di aggiornamento.
- Sicurezza: CSP e header, nessun segreto, noindex sulle pagine private.
- Materiali stampabili: cartolina fronte/retro, fascetta, certificato simbolico (`print/`). QR reale con `npm run print:postcard -- --url …`.
- Documentazione: `DEPLOYMENT_GUIDE`, `OWNER_HANDOVER`, `SECURITY`, `COSTS`, `FEATURE_MATRIX`, `DECISIONS`.

## Test eseguiti (15.12.2026, in questo ambiente)

| Suite | Comando | Risultato |
| --- | --- | --- |
| Type-check | `npx tsc -b` | pulito |
| Lint | `npx eslint .` | pulito |
| Unit (dominio) | `npm test` | 26/26 |
| E2E Playwright (Pixel 7 + desktop 1440; responsive su 9 viewport, anche orizzontale) | `npm run test:e2e` | 58/58 |
| RLS su Postgres 16 locale | `npm run test:db` | tutti superati |
| Build di produzione | `npm run build` | ok |

Gli E2E su diario, ruoli, upload e pannello usano il **backend in memoria**. Il login Google reale e Supabase reale **non sono stati provati**: servono credenziali (vedi `DEPLOYMENT_GUIDE.md` §5).

## Lighthouse (registrato, non stimato)

**Condizioni**
- Lighthouse 12.8.2, preset mobile predefinito (Moto G Power emulato, rete 4G lenta simulata, CPU 4×).
- Chromium headless.
- Build di produzione servito da `vite preview` su localhost, senza backend configurato.
- Il deploy su Cloudflare (HTTP/2–3, brotli) darà numeri diversi: vanno rimisurati sull'URL pubblico.

Misura finale con il catalogo da 108 ricette:

| Pagina | Perf | Access. | Best pr. | SEO | FCP | LCP | TBT | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| / | 91 | 100 | 100 | 100 | 2.4 s | 3.1 s | 40 ms | 0.002 |
| /ricette | 91 | 100 | 100 | 100 | 2.3 s | 3.1 s | 60 ms | 0 |
| /ricette/mezze-maniche-… | 91 | 100 | 100 | 100 | 1.9 s | 3.3 s | 80 ms | 0 |
| /estrai | 88 | 100 | 100 | 100 | 2.3 s | 3.1 s | 190 ms | 0 |
| /regalo | 91 | 100 | 100 | 63 (noindex voluto) | 2.3 s | 3.2 s | 60 ms | 0 |

La prima misura della scheda ricetta è fallita per un errore di tracciamento di Lighthouse (`NO_NAVSTART`); il valore in tabella viene dalla ripetizione.

**Prima delle ottimizzazioni** (catalogo da 82): home 73 (CLS 0,21, LCP 3,5 s), catalogo 75 (TBT 470 ms).

**Obiettivo Performance ≥ 90:** raggiunto su 4 pagine su 5. L'estrazione è a 88 (TBT 190 ms, causa non approfondita). Accessibilità ≥ 95 e Best Practices ≥ 90 raggiunte ovunque. Il limite rimasto è l'LCP: l'illustrazione richiede React e il catalogo (~107 KB gzip).

## Non completato / aperto

- **Catalogo: 108 ricette da 108 fonti indipendenti su 100 domini.** Obiettivo dei 100 raggiunto, con questo limite: la verifica è dai risultati di ricerca (URL, autore, estratti), nessuna pagina è stata letta direttamente. 19 ricette sono ricostruite dal solo titolo, dichiarato nella scheda. Molte dosi sono stime editoriali dichiarate. I candidati raccolti sono 110, contro i 130–160 previsti.
- Distribuzione dei tempi: il 65 % è entro 25 minuti, contro l'obiettivo del 70 % (**non raggiunto**). Il 96 % è entro 35 minuti (raggiunto). I tempi non sono stati ritoccati per far tornare il conto.
- Nessuna pagina di fonte letta direttamente: il proxy dell'ambiente blocca i siti di cucina. Le verifiche sono dai risultati di ricerca (`search_indexed`).
- (Storico, fino a M08) Login Google, storage e RLS su Supabase reale: superato da M09, vedi in alto.
- Foto di Pastata #001: da importare con lo script sulla macchina di Pietro.
- P2 non fatti: statistiche avanzate, Pastata Wrapped.

## Prossimo comando

```bash
npm ci && npm run dev:demo
```

Per pubblicare la demo: `docs/DEMO_GUIDE.md`, sezione "Per Pietro". Per la versione vera: `docs/OPERAZIONI_PIETRO.md`
dalla fase A1, con `docs/LIVE_RELEASE_CHECKLIST.md` come controllo.
