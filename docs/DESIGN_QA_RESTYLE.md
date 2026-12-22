# QA visiva del restyle "Sporty editorial" — 16.12.2026

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

## Metodo

- Build **demo** vera (`npm run build:demo`, servita sotto `/pastata/`), persona di prova Seppia, una pastata di prova
  senza foto. Nessun dato personale negli screenshot.
- Screenshot rigenerabili: `node scripts/qa-restyle-shots.mjs` (vedi intestazione dello script). Formato WebP, pagine
  lunghe tagliate a 5000 px.
- Due giri di revisione sugli screenshot, guardati uno per uno (fogli di miniature), più controllo automatico
  dell'overflow orizzontale su ogni pagina e viewport.

## Screenshot (`docs/qa/restyle/`)

| Cosa | File |
|---|---|
| Home su 9 viewport: 320×568, 360×800, 390×844, 412×915, 844×390, 768×1024, 1024×768, 1440×900, 1920×1080 | `home-<L>x<A>.webp` |
| Tutte le pagine, mobile 390×844 | `m-<pagina>.webp` |
| Tutte le pagine, desktop 1440×900 | `d-<pagina>.webp` |
| Tema scuro, home e ricetta | `m-home-scuro.webp`, `d-ricetta-scuro.webp`, … |

Pagine: home, ricette, ricetta, cucina, estrai, spesa, in-casa, storia, diario, hall-of-fame, pannello, regalo, demo,
profilo, 404. **Overflow orizzontale: 0 px su tutte**, in tutte le combinazioni (anche nei test E2E live e demo).

Nota: negli screenshot "a pagina intera" la barra di navigazione in basso, che è fissa, compare a metà pagina.
È un effetto della cattura, non del sito.

## Confronto con i mockup di Pietro

**Mobile — corrisponde:** header con testa della mascotte, wordmark rosso, ricerca e menu; kicker "IL RICETTARIO DI
SEPPIA" con trattino rosso; wordmark grande in italico; sottotitolo identico; scena con seppia, scimmietta e padella su
fascia rossa con filo bianco; "ESTRAI UNA PASTATA" pieno e "VAI ALLE RICETTE" a contorno; banner "PASTATA #001 — Dove
tutto è iniziato." verso `/la-nostra-storia`; "ESPLORA PER CATEGORIA" a tessere; bottom nav Home, Ricette, Estrai,
Diario, Lista.

**Desktop — corrisponde:** header orizzontale con nav e ricerca; hero a due colonne; banner largo; categorie in riga;
niente bottom nav.

**Differenze volute:**
- Il banner #001 del mockup usa una **foto** di pasta. Qui c'è un'illustrazione generica dichiarata
  ("Illustrazione"): la foto vera è privata e la ricetta della #001 non è nota, quindi non si mostra un piatto preciso.
- Nel mockup le mascotte tengono forchette; qui la seppia mescola e la scimmietta tiene la padella. Sono disegnate da
  script (SVG originali), non copiate dal mockup.
- La scena su mobile è un po' più piccola che nel mockup, perché i due bottoni restino visibili sopra la piega a 390×844.
- "Vedi tutte" è diventato "Tutte le 108": il numero vero di ricette, non una statistica promozionale.
- Le tessere delle categorie scorrono in orizzontale su mobile (13 categorie non stanno in 4 colonne).

## Giro 1 — problemi trovati e corretti

1. **320 px: overflow di 29 px** (il pulsante profilo restava visibile per ordine delle regole CSS). Corretto, wordmark
   ridotto sotto i 380 px.
2. Su desktop comparivano anche l'icona di ricerca mobile e il separatore. Corretto con selettori più specifici.
3. **Hero:** la padella era tagliata e la fascia rossa aveva un bordo piatto. Corretti il riquadro della scena e la
   forma della fascia.
4. "In casa": le chip degli ingredienti andavano in colonna. Corretto.
5. Desktop: le tessere delle categorie uscivano dal contenitore. Ora vanno a capo da 900 px.
6. Estrazione: palco ridisegnato (numero al centro, mascotte ai lati, saltelli solo durante l'estrazione).

## Giro 2 — problemi trovati e corretti

1. **1024×768: overflow di 13 px** nell'header (6 voci di nav + ricerca + account + menu). Corretto stringendo nav e
   ricerca tra 1024 e 1199 px; placeholder della ricerca accorciato ("Pastata o ingrediente").
2. **Contrasto:** il rosso `#E50914` come testo piccolo sul fondo caldo fa 4,45:1, sotto AA. Nuovo token
   `--c-red-text` (`#D00610`, 5,2:1; scuro `#FF5A62`, 6,1:1) per tutto il testo rosso. Il marchio resta `#E50914`.
3. **Banner demo a 320 px** su tre righe (80 px). Compattato: due righe, 12 px.
4. Modalità cucina: "Si parte" ora è il bottone primario rosso.
5. Materiali stampabili: il wordmark usciva dal riquadro e il "?!" veniva tagliato. Corretto; cartolina, retro,
   fascetta e certificato ridisegnati nel nuovo stile.
6. Lighthouse segnalava una violazione della CSP nella demo: Zod provava `new Function`. Ora gira in modalità `jitless`.

## Lighthouse (registrato, non stimato)

Lighthouse 12.8.2, preset mobile (Moto G Power, 4G lenta simulata, CPU 4×), Chromium headless, `vite preview` su
localhost. Build **live** senza Supabase e build **demo**. Le misure variano di qualche punto da un'esecuzione all'altra (home demo: 89–92 in tre misure). Prima della correzione CSP le best practices della demo erano 96.

| Pagina | Perf | Access. | Best pr. | LCP | TBT | CLS |
|---|---|---|---|---|---|---|
| / (live) | 88 | 100 | 100 | 3,4 s | 30 ms | 0 |
| /ricette (live) | 87 | 100 | 100 | 3,6 s | 90 ms | 0 |
| /ricette/mezze-maniche-… (live) | 84 | 100 | 100 | 3,9 s | 110 ms | 0 |
| /estrai (live) | 85 | 100 | 100 | 3,7 s | 160 ms | 0 |
| /la-nostra-storia (live) | 85 | 100 | 100 | 3,8 s | 10 ms | 0 |
| / (demo) | 89 | 100 | 100 | 3,7 s | 30 ms | 0 |
| /ricette (demo) | 83 | 100 | 100 | 4,2 s | 170 ms | 0 |

**Rispetto alla milestone 01** (home e catalogo a 91) la performance è scesa di 3–6 punti. Il contenuto più grande ora è
un'immagine disegnata da React (mascotte o illustrazione del piatto), quindi l'LCP aspetta React e il catalogo
(~230 KB gzip in tutto). Interventi già fatti: illustrazioni più leggere (−25%), catalogo a blocchi (DOM da ~5000 a ~900
nodi), preload della scena e della testa, testa già nell'HTML statico. Prossimo passo possibile, non fatto: mettere la
scena della home nell'HTML statico. **Obiettivo ≥ 90 non raggiunto** sulla versione restyle; accessibilità 100 e best
practices 100 ovunque.
