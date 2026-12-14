# Design system — PASTATA?!

Fonte di verità del codice: `src/styles/tokens.css`. Questo documento spiega il perché.

## 1. Direzione

Due direzioni preliminari sono state confrontate.

**A — "Etichetta"** (scelta). Il mondo di riferimento è il pacco di pasta italiano contemporaneo e la scheda tecnica
di prodotto: titoli condensati in nero pieno, una griglia rigorosa, numerazione editoriale, una riga di specifiche
(costo, velocità, complessità) come i valori nutrizionali sul retro della confezione. Il linguaggio dot-matrix
(eredità Nothing) è usato solo dove "parla la macchina": numero della ricetta, wordmark, mascotte, estrazione, timer.
Fondo Semola, inchiostro Nero Seppia, Pomodoro solo per l'azione principale e per il "?!".

**B — "Terminale".** Fondo OLED nero, tutto in monospace, dot-matrix ovunque, accenti rossi. Più vicina a Nothing OS,
ma: (1) rischio concreto di sembrare una copia di Nothing; (2) è uno dei look più frequenti nelle interfacce generate
(nero + un solo accento acceso); (3) il monospace in corpo lungo rende faticosi i procedimenti in cucina.

A vince perché nasce dal soggetto (pasta, packaging, ricettario) e non dal riferimento. B sopravvive come **tema scuro**:
stessi componenti, superfici nere, stesso uso parsimonioso del rosso.

Principi:
1. **Le illustrazioni del cibo sono il colore.** L'interfaccia è monocroma; il colore arriva dal piatto.
2. **Il dot-matrix è una voce, non una texture.** Solo numeri, wordmark, mascotte, estrazione, timer.
3. **Una griglia, molte composizioni.** La home non ripete lo stesso blocco: ogni sezione ha una forma diversa.
4. **Struttura = informazione.** Numeri solo dove c'è una sequenza vera (numero ricetta, passaggi).
5. **In cucina vince la leggibilità.** Corpo grande, contrasto alto, tocchi ampi.

## 2. Colore

| Token | Chiaro | Scuro | Uso |
|---|---|---|---|
| `--c-bg` | `#F4F2ED` Semola | `#0D0D0C` | fondo pagina |
| `--c-surface` | `#FBFAF7` | `#171716` | sheet, dialog, campi |
| `--c-well` | `#EAE7E0` | `#222220` | chip, aree secondarie |
| `--c-ink` | `#111111` Nero Seppia | `#F4F2ED` | testo, linee forti, bottoni pieni |
| `--c-ink-2` | `#4A4946` | `#BDBAB2` | testo secondario (≥ 7:1) |
| `--c-ink-3` | `#6B6A66` | `#8F8D87` | metadati (≥ 4.5:1) |
| `--c-line` | `#D9D6CE` | `#2E2D2B` | filetti |
| `--c-steel` | `#A3A3A3` Acciaio | `#5A5955` | punti spenti del dot-matrix, decorazione |
| `--c-red` | `#D71920` Pomodoro | `#FF4438` | azione primaria, "?!", errori |
| `--c-grain` | `#E5C36D` Grano | `#E5C36D` | evidenziazioni (timer attivo, selezione), mai testo su fondo chiaro |

Contrasti verificati: ink su bg 17.6:1; ink-2 su bg 8.4:1; ink-3 su bg 4.9:1; bianco su red 5.0:1; ink su grain 11:1.
Il rosso non si usa per decorare: un solo elemento rosso per schermata, salvo errori.

## 3. Tipografia

- **Archivo** (variabile, assi `wght` 100–900 e `wdth` 62–125, OFL). Titoli condensati (`wdth` 62–75) come sulle
  confezioni; testo a larghezza normale.
- **IBM Plex Mono** (400/500, OFL) solo per dati: minuti, quantità, numeri, timer.
- **Dot-matrix proprietario** (`src/brand/dotfont.ts`, griglia 5×7, disegnato per PASTATA?!), reso in SVG.

| Ruolo | Dimensione | Peso / larghezza | Interlinea |
|---|---|---|---|
| display | clamp(2.6rem, 10vw, 5.5rem) | 800 / 68 | 0.92 |
| h1 | clamp(2rem, 6vw, 3.25rem) | 780 / 72 | 0.98 |
| h2 | clamp(1.375rem, 3vw, 1.75rem) | 720 / 82 | 1.1 |
| h3 | 1.125rem | 650 / 92 | 1.25 |
| body | 1rem (17px su mobile) | 420 / 100 | 1.5 |
| small | 0.875rem | 450 / 100 | 1.45 |
| data | 0.8125rem Plex Mono | 400 | 1.3 |
| cook | clamp(1.5rem, 5.5vw, 2.25rem) | 560 / 96 | 1.3 |

Maiuscolo: solo wordmark e titoli display delle ricette. Etichette e bottoni in sentence case.

## 4. Spazio, griglia, bordi

- Scala 4 px: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 (`--s-1`…`--s-9`).
- Griglia: mobile 4 colonne, margini 16; tablet (≥ 600) 8 colonne, margini 24; desktop (≥ 900) 12 colonne, max 1240, gutter 24.
- Breakpoint: `600px`, `900px`, `1200px`.
- Bordi: filetti 1 px `--c-line`; 1.5 px `--c-ink` per strutture forti. Raggi: 0 per blocchi editoriali e schede;
  999 px solo per chip e interruttori; 16 px solo per gli angoli superiori dei bottom sheet. Niente card arrotondate ovunque.
- Ombre: nessuna nei contenuti. Solo sheet/dialog: `0 -1px 0 var(--c-line), 0 -24px 48px rgb(0 0 0 / .12)`.

## 5. Interazione e movimento

| Token | Valore | Uso |
|---|---|---|
| `--ease-out` | cubic-bezier(0.23, 1, 0.32, 1) | entrate, feedback |
| `--ease-in-out` | cubic-bezier(0.77, 0, 0.175, 1) | spostamenti |
| `--ease-drawer` | cubic-bezier(0.32, 0.72, 0, 1) | bottom sheet |
| `--dur-press` | 120 ms | pressione bottoni (scale .97) |
| `--dur-ui` | 200 ms | stati, toggle |
| `--dur-sheet` | 340 ms | sheet, dialog |

Regole (da Emil Kowalski / Impeccable): niente animazioni su azioni ripetute da tastiera, niente entrate a cascata delle
sezioni, una sola sequenza orchestrata (l'estrazione, ≤ 1.4 s). `prefers-reduced-motion`: tutto diventa dissolvenza
istantanea o nulla; l'estrazione mostra subito il risultato.

Focus: anello 2 px `--c-ink` con offset 2 px (scuro: semola). Mai rimosso. Target tattili ≥ 44×44 px, gap ≥ 8 px.

## 6. Iconografia

Lucide (stroke 1.75) per azioni generiche. Icone proprietarie dot-matrix: mascotte, "?!". Pittogrammi delle tecniche
(bollire, saltare, mantecare, frullare, tostare…) disegnati su griglia per la guida visiva dei passaggi.

## 7. Componenti

Wordmark · Mascotte (idle, blink, loading, empty, sleep) · DotNumber · Stelle con etichetta · RecipeVisual (illustrazione
procedurale) · TechniqueGlyph · RecipeCard (tre varianti: riga, etichetta, poster) · FilterSheet · Chip · Stepper porzioni ·
Bottom nav · Top bar · Sheet · Dialog di conferma · Toast · Skeleton · EmptyState · ErrorState · Timer.

## 8. Stati

- **Skeleton**: blocchi `--c-well` senza shimmer (rispetto del movimento ridotto), stessa geometria del contenuto.
- **Vuoto**: mascotte in variante "empty", una frase che dice cosa fare, un'azione.
- **Errore**: cosa è successo + come risolvere, mai scuse. Backend non raggiungibile: banner sottile, il catalogo resta usabile.
- **Offline**: indicatore discreto in top bar; funzioni che richiedono rete disabilitate con spiegazione.

## 9. Illustrazioni delle ricette

Ogni ricetta ha un'illustrazione SVG deterministica (`src/components/RecipeVisual.tsx`): su un campo a punti, il
formato di pasta reale disegnato geometricamente, tinto con il colore del condimento, e fino a quattro glifi degli
ingredienti protagonisti. Il seme è l'id della ricetta: la composizione è stabile e diversa per ogni piatto.
Sono illustrazioni, non foto, e sono dichiarate come tali nel manifest degli asset.
