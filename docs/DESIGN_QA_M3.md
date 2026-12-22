# QA della milestone 03: marchio, mascotte e racconto

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

Data: 15.12.2026. Base: `main` a 308b7db. Branch: `claude/stoic-edison-67l0pd`.

## Da dove vengono gli asset

- **Repository Codex `Sciassa/pastata-openai`:** clonato in sola lettura. Contiene solo un `README.md`, un branch
  `main` e nessun altro riferimento. **Nessun asset recuperato**, nessun codice usato, repository non modificato.
- **Reference approvate da Pietro:** la coppia che cucina (770×428) e la seppia singola (192×192). Sono illustrazioni
  a colori piatti, quindi le ho **tracciate in vettoriale** (potrace) colore per colore: bianco, tre gialli, rosso,
  inchiostro. Il risultato è in `brand/parts/`. Gli script sono in `scripts/trace/`. Le immagini di partenza non sono
  nel repository: compaiono solo, ridotte, nel confronto `docs/qa/m3/prima-dopo-mascotte.png`.
- **Wordmark:** non è tracciato. È Archivo (OFL) italico a peso 900 e larghezza 78, inclinato di altri 2°, con
  posizione e larghezza di ogni lettera adattate al mockup mobile e i punti di ? e ! tondi. La sovrapposizione con il
  mockup (IoU dei pixel) è circa 0,89. Si rigenera dal solo font: `scripts/generate-wordmark.py`.

## Cosa è cambiato

| Area | Prima (milestone 02) | Dopo |
|---|---|---|
| Wordmark | Archivo largo, spaziato | Archivo stretto e compatto, come il mockup |
| Seppia | cupola alta, 6 tentacoli simmetrici | tracciata dalla reference: mantello largo e inclinato, bandana con fiocco, sorriso |
| Scimmietta | corpo a pillola, in piedi | tracciata dalla coppia: busto rosso, orecchie tonde, muso bianco, ciuffo, forchetta |
| Hero home | mascotte disegnate da script + fascia rossa a parte | la coppia tracciata con le fasce rosse prolungate ai lati |
| Banner #001 | piatto generico | illustrazione della #001: crema di peperoni, speck, robiola (non la foto) |
| Pose | 6 varianti | 12 pose + 5 elementi di supporto, un solo componente `<Mascot>` |
| Storia | testo della milestone 02 | testo di Pietro, impaginazione editoriale, trio di ingredienti |
| Link | "Tutte le 108 →" | "Tutte →" (il numero resta nel catalogo) |

Character sheet: `docs/qa/m3/character-sheet.png`. Prima/dopo con le reference: `docs/qa/m3/prima-dopo-mascotte.png`.

## Dove si discosta dalle reference, e perché

1. **Fasce rosse della home prolungate.** La reference è 770 px di larghezza: per riempire mobile e desktop senza
   tagliare i personaggi, le fasce sono estese ai lati, prolungando i bordi in linea retta (`duo_ext.py`): a sinistra
   finché escono dal fondo in diagonale, così su desktop non resta un taglio verticale. I personaggi sono invariati.
2. **Scimmietta da sola = busto.** Esiste solo nella coppia, dove è tagliata in basso: la versione singola è quel busto,
   con il taglio chiuso e un contorno bianco. Non ho inventato gambe o un corpo intero.
3. **Pose 04–12 composte, non ridisegnate.** Le figure sono le stesse parti tracciate; cambiano oggetti (dado, macchina
   fotografica, lista, cuore, padella vuota, piatto, tavola) disegnati in codice con lo stesso spessore di linea.
   Le espressioni restano quelle delle reference: niente bocche o braccia nuove, per non perdere la fedeltà.
   Il limite è che le pose si somigliano più di quanto farebbe un illustratore.
4. **Pose 07 "ricordo".** Una tavola con il piatto della #001 tra i due. Non c'è la cucina della zia né persone:
   non rappresentiamo figure umane e non inventiamo dettagli del ricordo.
5. **Banner #001 illustrato.** Il mockup mobile aveva una foto di pasta: l'ho sostituita con un'illustrazione dichiarata
   ("Illustrazione"), come chiede il brief. La foto vera della #001 resta privata.
6. **Wordmark** fedele al mockup ma non identico al pixel (IoU ~0,89): è un font vero, quindi resta nitido a ogni scala.

## Revisione critica: due giri

**Giro 1 (durante il lavoro, su screenshot e render affiancati alle reference)**
- Peperone che sembrava una mela: ridisegnato con tre lobi e il calice.
- Spaghetti come un blocco piatto, poi deformati: rifatti a gobbe con riccioli e fili lunghi.
- Favicon con un taglio netto: la seppia ora è ritagliata nel cerchio.
- Scimmietta con una tacca in basso dove c'era il braccio bianco, e con l'ombra della forchetta nella versione a mano
  aperta: chiusa la tacca, ricalcolato il contorno senza forchetta.
- Home desktop: il fondo della padella era tagliato; il primo tentativo faceva coprire al banner il pulsante
  "Vai alle ricette". Ora la scena scende di 72 px sotto il banner e i pulsanti restano liberi.

**Giro 2 (sulla build demo, stati vuoti e momenti "dopo")**
- **Bug vero:** "Pastata registrata." ricompariva a ogni refresh della pastata appena salvata, perché lo stato della
  navigazione sopravvive al ricaricamento. Ora si mostra una volta e lo stato si toglie dalla cronologia; il test E2E
  della demo lo verifica.
- Cartolina: la fascia rossa non arrivava al bordo sinistro. Spostata a vivo.
- Screenshot del regalo presi a metà dell'apertura: lo script ora aspetta la fine.

Controllato e lasciato così: in orizzontale su telefono (844×390) la prima schermata mostra solo il titolo e
l'illustrazione arriva scorrendo.

**Giro 3 (dopo la revisione di Pietro sulla demo pubblicata, 15.12)**
- **Correzione dei fatti:** la prima pastata aveva la **robiola**, non la burrata. Cambiati il testo di partenza della
  storia, il trio di ingredienti, l'illustrazione della #001 (cucchiaiate di robiola al posto della burrata) e la
  posa 07. Un testo della storia già salvato non viene toccato; quello di partenza con la burrata, se salvato identico,
  passa al nuovo (test unitario).
- **"Una riga di Pietro" tolta dalla storia**, su sua richiesta. La dedica resta solo nella pagina regalo.
- **Home desktop:** il banner #001 copriva il fondo della padella. Ora la padella poggia sul banner, senza
  sovrapposizione, come nel mockup.
- **Home desktop:** la fascia rossa di sinistra finiva con un taglio verticale a metà pagina. Ora è prolungata (1000
  unità invece di 300) ed esce dal fondo in diagonale, passando dietro ai pulsanti.
- **Home mobile:** il pulsante "Estrai una pastata" copriva il fondo della padella. Ora parte dal fondo della padella.
- **Home tablet (600–899 px):** la scena era enorme; ora è larga al massimo 560 px, con le fasce che arrivano ai bordi.
- **Banner #001 a 768 e 320 px:** l'etichetta "Illustrazione" finiva sotto il piatto (768) o veniva tagliata (320).
  Il piatto lascia libera la fascia dell'etichetta; sotto 360 px l'etichetta è più piccola.
- **Storia desktop:** la seppia della scena era tagliata in verticale a metà pagina (il taglio viene dalla reference)
  e la tavola finiva di netto. Ora su desktop la scena sta a sinistra e arriva al bordo dello schermo, e la tavola
  finisce con un angolo morbido.

## Microinterazioni

Nessuna libreria nuova. L'entrata delle mascotte (`.mascot--enter`) e il saltello durante l'estrazione esistevano già.
Il saltello dura solo quanto l'estrazione (~1,3 s). Con `prefers-reduced-motion` tutto si ferma (regola globale in
`base.css`). Nessuna animazione continua.

## Responsive

Overflow orizzontale 0 su 320×568, 360×800, 390×844, 412×915, 844×390, 768×1024, 1024×768, 1440×900 e 1920×1080:
misurato dallo script di QA e dai test E2E (live e demo). Le mascotte sono `<img>` con larghezza e altezza dichiarate:
CLS 0 in tutte le misure.

## Lighthouse (registrato, non stimato)

Lighthouse 12.8.2, preset mobile (Moto G Power emulato, 4G lenta simulata, CPU 4×), Chromium headless, `vite preview`
su localhost. Le misure variano di qualche punto da un'esecuzione all'altra (home demo: 87 in tre misure).

| Pagina | M02 Perf | **M03 Perf** | Access. | Best pr. | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|
| / (live) | 88 | **90** | 100 | 100 | 3,6 s | 60 ms | 0 |
| /ricette (live) | 87 | **84** | 100 | 100 | 3,9 s | 100 ms | 0 |
| /la-nostra-storia (live) | 85 | **86** | 100 | 100 | 4,0 s | 60 ms | 0 |
| / (demo) | 89 | **87** | 100 | 100 | 3,9 s | 80 ms | 0 |
| /ricette (demo) | 83 | **80 / 83** | 100 | 100 | 4,1 s | 190–280 ms | 0 |
| /estrai (demo) | — | **83** | 100 | 100 | 4,3 s | 170 ms | 0 |
| /la-nostra-storia (demo) | — | **86** | 100 | 100 | 4,2 s | 50 ms | 0 |
| /ricette/mezze-maniche-… (demo) | — | **85** | 100 | 100 | 4,2 s | 70 ms | 0 |

**Obiettivo ≥ 90 raggiunto solo sulla home live.** Altrove si resta tra 80 e 87, come nella milestone 02: le
differenze stanno dentro la variabilità tra misure. Accessibilità e best practices sono a 100 ovunque.

La causa non è nelle nuove illustrazioni. Sulla home l'SVG della scena è precaricato e arriva in ~0,4 s, ma si disegna
solo dopo React e il catalogo (fase "render delay" di 2,5 s). Ho provato a ottimizzare l'SVG con SVGO: risparmio 3 KB
compressi, trascurabile, quindi non l'ho adottato. Per arrivare a 90 su tutte le pagine bisognerebbe togliere il
catalogo dal percorso critico. È una scelta architetturale della milestone 01 (catalogo pronto offline al primo
disegno): non l'ho toccata in una milestone di sola grafica.

## Screenshot

`docs/qa/m3/`, generati da `QA_OUT=docs/qa/m3 node scripts/qa-restyle-shots.mjs` sulla build demo, con la persona di
prova Seppia e una pastata di prova senza foto. Nessun dato personale.
- `home-<larghezza>x<altezza>.webp`: home su 9 viewport.
- `m-*.webp` (390×844) e `d-*.webp` (1440×900): tutte le pagine, `*-scuro` tema scuro.
- `*-vuoto-preferiti`, `*-vuoto-diario`, `*-vuoto-spesa`, `*-vuoto-ricerca`: stati vuoti con le pose dedicate.
- `*-diario-salvata`: subito dopo il salvataggio di una pastata. `*-cucina-fine`: fine della modalità cucina.
