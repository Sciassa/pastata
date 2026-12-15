# Design system — PASTATA?!

Fonte di verità del codice: `src/styles/tokens.css` (token), `src/styles/base.css` (tipografia), `src/styles/app.css`
(componenti). Questo documento spiega il perché. Versione: **restyle 2 "Sporty editorial"**, 16.12.2026.
La prima identità (Nothing / dot-matrix, "Etichetta") è stata sostituita del tutto: non esiste un tema alternativo.

## 1. Direzione

**Sporty editorial × cucina italiana × marchio illustrato minimale.** Riferimenti: impaginati sportivi (italico pesante,
fasce di colore che attraversano la pagina, numeri come maglie), packaging alimentare italiano, illustrazione piatta a
tratto spesso. Rosso e bianco dominano; il nero è per il testo; il giallo pasta è l'unico accento caldo.

Principi:
1. **Un gesto per pagina.** La fascia rossa ("swoosh") compare dove c'è la scena principale: hero, estrazione, regalo,
   storia. Non diventa una decorazione ripetuta.
2. **Le mascotte sono il marchio, non l'arredo.** Seppia e scimmietta stanno nell'header (testa), nella scena della home,
   nell'estrazione, negli stati vuoti e nel regalo. Non in ogni card.
3. **Titoli italici, testo dritto.** L'italico 800 è la voce del marchio; i procedimenti restano in tondo, leggibili.
4. **I piatti sono il colore.** Le card sono superfici bianche; il colore arriva dall'illustrazione del piatto.
5. **In cucina vince la leggibilità.** Corpo grande, contrasto alto, tocchi ampi.

Scartato: il tema "Nothing" (dot-matrix, scatole nere dominanti, titoli enormi), per richiesta esplicita.

## 2. Colore

| Token | Chiaro | Scuro | Uso |
|---|---|---|---|
| `--c-bg` | `#F9F6F1` bianco caldo | `#141312` | fondo pagina |
| `--c-surface` | `#FFFFFF` | `#1E1C1A` | card, sheet, campi |
| `--c-well` | `#F2EDE6` | `#262321` | chip, aree secondarie |
| `--c-ink` | `#161616` | `#F9F6F1` | testo |
| `--c-ink-2` | `#46423E` | `#CFC8BF` | testo secondario |
| `--c-ink-3` | `#6B665F` | `#A39B91` | metadati |
| `--c-line` / `--c-line-2` | `#E7E0D6` / `#D6CDC1` | `#34302C` / `#48423C` | filetti, bordi di campi |
| `--c-red` | `#E50914` | `#FF3B45` | riempimenti: bottone primario, swoosh, marchio, stelle |
| `--c-red-text` | `#D00610` | `#FF5A62` | **testo** rosso (kicker, numeri, link attivi) |
| `--c-red-soft` | `#FDE9E9` | `#3A1416` | fondi di evidenza |
| `--c-pasta` | `#F4C45B` | `#F4C45B` | accento caldo: banner demo, selezione, timer |
| `--c-pasta-soft` | `#FDF3DC` | `#3A2F17` | dedica, fondi caldi |

Contrasti misurati (WCAG): ink su bg 16,8:1 · ink-2 su bg 9,2:1 · ink-3 su bg 5,3:1 · bianco su red 4,8:1 (testo bottoni
≥ 14 px bold) · red-text su bg 5,2:1 · ink su pasta 11,1:1 · red-text scuro su bg scuro 6,1:1.
Perché `--c-red-text`: `#E50914` sul bianco caldo fa 4,45:1, appena sotto AA per il testo piccolo. Il rosso del marchio resta
`#E50914` ovunque sia un riempimento o un grafico.

## 3. Tipografia

- **Archivo** variabile (OFL), self-hosted, ridotta agli assi usati (wght 400–800, wdth 62–100), tondo e italico.
- Nessun monospace: i dati usano Archivo con cifre tabellari (`font-variant-numeric: tabular-nums`).
- Wordmark **PASTATA?!**: tracciato SVG da Archivo Black Italic, kerning stretto (`scripts/generate-wordmark.py`).

| Ruolo | Dimensione | Stile | Interlinea |
|---|---|---|---|
| display | clamp(2.25rem, 8vw, 3.75rem) | italico 800 | 0.98 |
| h1 | clamp(1.75rem, 5.2vw, 2.5rem) | italico 800 | 1.02 |
| h2 | clamp(1.3rem, 3vw, 1.625rem) | italico 800 | 1.1 |
| h3 | 1.125rem | tondo 700 | 1.25 |
| body | 1.0625rem (1rem su desktop) | tondo 420 | 1.5 |
| small | 0.875rem | tondo 450 | 1.45 |
| kicker | 0.75rem maiuscolo, spaziatura .18em | 750, trattino rosso 22×3 a sinistra | 1.2 |
| cook | clamp(1.5rem, 5.5vw, 2.25rem) | tondo 560 | 1.3 |

I titoli delle ricette sono h1, non display: il restyle ha tolto i titoli enormi.

## 4. Spazio, griglia, forme

- Scala 4 px: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 (`--s-1`…`--s-9`). Margini 16 / 24 / 32 px.
- Contenuto max 1240 px. Breakpoint usati: 380, 420, 600, 720, 900, 1024, 1200.
- Raggi: 6 (campi piccoli) · 10 · 14 (illustrazioni) · 20 (card, sezioni) · pill (bottoni, chip).
- Ombre: solo `--c-card-shadow`, leggerissima, sulle card. Nessun glassmorphism, nessun gradiente.
- Header: testa della seppia + wordmark rosso; su mobile ricerca e menu; da 1024 px nav orizzontale + ricerca.
- Bottom nav mobile: Home, Ricette, Estrai, Diario, Lista. Le altre pagine stanno nel menu.

## 5. Movimento

| Token | Valore | Uso |
|---|---|---|
| `--ease-out` | cubic-bezier(0.23, 1, 0.32, 1) | entrate, feedback |
| `--ease-in-out` | cubic-bezier(0.77, 0, 0.175, 1) | spostamenti |
| `--ease-drawer` | cubic-bezier(0.32, 0.72, 0, 1) | bottom sheet |
| `--dur-press` / `--dur-ui` / `--dur-sheet` | 120 / 200 / 340 ms | pressione, stati, sheet |

Una sola sequenza orchestrata: l'estrazione (le mascotte saltellano mentre il numero gira, la seppia esulta alla fine,
≤ 1,4 s). Regalo: entrata solo con `transform` (non nasconde il contenuto più grande, LCP intatto).
`prefers-reduced-motion`: niente salti, risultato immediato.

Focus: contorno 3 px rosso con offset. Target tattili ≥ 44×44 px.

## 6. Marchio e mascotte

Aggiornato con la milestone 03. Le due mascotte vengono dalle illustrazioni approvate da Pietro, tracciate in vettoriale
(`brand/parts/`, script in `scripts/trace/`). Nessun generatore d'immagini, niente figure umane, niente personaggi
commerciali, niente emoji.

**Wordmark.** `src/assets/brand/wordmark.svg`, un solo tracciato in `currentColor`. È Archivo (OFL) italico, peso 900,
larghezza 78, +2° di inclinazione, con le lettere posizionate come nel mockup. Si rigenera con
`python scripts/generate-wordmark.py` (serve `fonttools`).

**Logo.** Varianti in `brand/` (`npm run brand:assets`):
- `pastata-logo.svg`, con la seppia, principale; `pastata-logo-scuro.svg` per fondi scuri; `pastata-logo-mono.svg`
  monocromatico;
- `pastata-wordmark-{red,ink,white}.svg`, solo la scritta, anche per la stampa;
- `favicon.svg`/`.ico` con la seppia nel cerchio; icone PWA 192/512 e maskable, apple-touch-icon.

**Personaggi.**
- **Seppia** = Seppia: mantello largo e inclinato con pois, bandana rossa con fiocco, sguardo deciso, sorriso,
  tentacoli arricciati. Contorno rosso su riempimento bianco.
- **Scimmietta** = Pietro: rossa piena, orecchie tonde, muso bianco, ciuffo, forchetta nera. Sempre a busto.
- Stesso spessore di linea per entrambi (≈ 3,8 alla scala della seppia singola). Gli oggetti disegnati in codice
  (piatto, dado, cuore, lista…) usano lo stesso spessore e la stessa palette: rosso `#E50914`, inchiostro `#272625`,
  bianco caldo, tre gialli pasta.

**Pose.** `src/assets/mascots/` (`npm run brand:mascots`, elenco in `index.json`). Nel codice si usano solo con
`<Mascot name="…" />` (`src/components/Brand.tsx`): il nome è quello del file senza numero.

| N. | Nome | Dove si usa |
|---|---|---|
| 01 | `cucinano`, `cucinano-hero` | hero della home (versione con fasce estese), cartolina, fascetta |
| 02 | `seppia` | header, logo, favicon, icona PWA, caricamento, accessi |
| 03 | `scimmia` | ciò che viene da Pietro: dedica, footer; pannello |
| 04 | `estrai` | pagina Estrai (dado, non slot machine) |
| 05 | `chef` | modalità cucina |
| 06 | `affamata` | catalogo senza risultati, dispensa, estrazione senza candidati |
| 07 | `ricordo` | La nostra storia |
| 08 | `diario` | diario vuoto |
| 09 | `spesa` | lista della spesa vuota |
| 10 | `riuscita` | dopo il salvataggio di una pastata, fine della modalità cucina, Hall of Fame vuota |
| 11 | `preferiti` | preferiti vuoti |
| 12 | `vuoto` | stati vuoti generici, 404 |
| — | `prima-pastata`, `ingrediente-{peperone,speck,burrata}` | banner #001 e storia (illustrazioni, non la foto) |
| — | `seppia-testa` | ritagli piccoli |

**Regole d'uso.**
- Una mascotte per schermata al massimo, e solo dove spiega qualcosa: uno stato vuoto, un momento riuscito,
  l'identità.
- Mai dentro le card delle ricette o accanto ai dati.
- Animazioni solo all'entrata o durante un'azione (estrazione), mai in loop; ferme con `prefers-reduced-motion`.
- Sempre `<img>` con larghezza e altezza dichiarate (CLS 0). `priority` solo per l'header e la scena della home.

## 7. Illustrazioni dei piatti

`src/visual/plate.ts`: per ogni ricetta un SVG 400×400 deterministico, vista dall'alto. Fondo caldo, fascia rossa o
gialla, piatto / ciotola / padella, condimento del colore giusto, il formato di pasta reale (lunga a nido, corta sparsa)
e fino a quattro ingredienti protagonisti. Seme = id ricetta: stabile e diverso per ogni piatto (test: 108 su 108
distinti, nessun riferimento esterno, < 90 KB ciascuno). Sono **illustrazioni**, dichiarate ovunque: nella didascalia
("Illustrazione PASTATA?!, non una foto del piatto"), nell'alt e in `data/assets_manifest.json`.

## 8. Componenti

Wordmark · Mascot · RecipeNumber ("N°047") · BigNumber · Swoosh (hero, banner) · Stelle con etichetta · RecipeVisual ·
CategoryIcon (13 pittogrammi propri) · TechniqueGlyph · RecipeCard · FilterSheet · Chip · Stepper porzioni · Bottom nav ·
Top bar · Sheet · Dialog · Toast · Skeleton · EmptyState · ErrorState · Timer · Timeline (storia) · Persona (demo) ·
DemoBanner.

## 9. Stati

- **Skeleton**: blocchi `--c-well` senza shimmer, stessa geometria del contenuto.
- **Vuoto**: una mascotte, una frase che dice cosa fare, un'azione.
- **Errore**: cosa è successo e cosa fare. Backend irraggiungibile: banner sottile, il ricettario resta usabile.
- **Offline**: indicatore in top bar; le funzioni che richiedono rete lo dicono.
- **Demo**: striscia gialla fissa in alto "Modalità demo — dati salvati su questo dispositivo".
