# PASTATA?! — QA del layout desktop, grandi schermi e ultrawide

Data: 21.12.2026 · Base: commit `a2f090d` · Screenshot: `docs/qa/desktop/prima/` e `docs/qa/desktop/dopo/`

## 1. Il problema

Su un monitor 3440×1440 il sito occupava una colonna di 1240 px, circa un terzo dello schermo: testi e componenti
sembravano piccoli, la fascia rossa della hero usciva dal contenitore fino al bordo destro dello schermo (scollegata
dall'intestazione e dai contenuti), le categorie finivano con una riga monca (8 + 5) e le pagine secondarie erano la
versione telefono centrata in mezzo al vuoto. Confronto diretto: `prima/home-3440.png` → `dopo/home-3440.png`.

## 2. Il sistema adottato

Nessuno zoom globale, nessun `transform: scale`. Tre leve, tutte in `src/styles/tokens.css`.

### 2.1 Contenitori

| Token | A cosa serve | Valore | 1280 | 1440 | 1920 | 2560 | 3440 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `--maxw-read` | testi lunghi, form, guida, privacy | `760px + --grow × 40` | 760 | 760 | 811 | 880 | 880 |
| `--maxw` | pagine normali (ricetta, estrazione, in casa, storia) | `clamp(1240px, 94vw, 1800px)` | 1240 | 1354 | 1800 | 1800 | 1800 |
| `--maxw-wide` | home, catalogo, raccolta di Seppia, intestazione | `clamp(1240px, 94vw, 2240px)` | 1240 | 1354 | 1805 | 2240 | 2240 |
| `--margin` | margine laterale dentro il contenitore | 16 → 24 (≥600) → `clamp(32px, 2.5vw, 64px)` (≥900) | 32 | 36 | 48 | 64 | 64 |

Le larghezze comprendono i margini. Fino a 1920 px pagine normali e ampie sono larghe uguali (a 1920 la differenza
è di 5 px), quindi tutto resta allineato all'intestazione; si separano solo oltre. Su ultrawide lo spazio in più diventa margine: i paragrafi non
si allungano (misura massima 62–66 caratteri per i passaggi, 46rem per la guida).

Come si usano (in `src/styles/app.css`):

- `.wrap` centra e applica i margini; la larghezza massima è `var(--wrap, var(--maxw))`.
- `.wrap--wide` oppure `.page--wide` → contenitore ampio; `.wrap--read` oppure `.page--narrow` → contenitore di lettura.
- `--wrap` si eredita: basta impostarlo sull'elemento radice della pagina (`.home`, `.catalog`, `.seppia-page` lo fanno
  già) e tutti i `.wrap` al suo interno lo seguono. Alcune pagine hanno una misura propria: Spesa
  `min(var(--maxw), 1320px)`, Pannello `clamp(1240px, 70vw, 1440px)`.

### 2.2 Tipografia e misure fluide

`--grow: clamp(0px, (100vw − 1440px) × 0.00268, 3px)`: vale 0 fino a 1440 px, +1,3 px a 1920, +3 px da 2560 in su.
Si **somma** alle dimensioni in rem (che restano la base e seguono le preferenze di chi legge):

| | ≤ 1440 | 1920 | ≥ 2560 |
| --- | --- | --- | --- |
| corpo (`--t-body`) | 16 px (17 sul telefono) | 17,3 | 19 |
| `--t-small` | 14 | 15 | 16,4 |
| `--t-h2` | 26 | 30 | 35 |
| `--t-h1` | 40 | 46 | 55 |
| `--t-display` | 60 | 70 | 84 |
| passaggio in cucina (`--t-cook`) | 36 | 41 | 48 |
| bersaglio al tocco (`--tap`) | 44 | 46,6 | 50 |
| intestazione (`--topbar-h`) | 64 | 69 | 76 |

Pulsanti, chip, campi, card, stelle, icone delle categorie e mascotte degli stati vuoti usano lo stesso passo: crescono
insieme al testo, in proporzione. Sotto 1440 px il passo è 0: nulla cambia.

### 2.3 Breakpoint

| Larghezza | Cosa succede |
| --- | --- |
| < 600 | telefono: invariato |
| 600 | margine 24 px; chip di «Cosa abbiamo in casa?» in riga (prima erano barre a tutta larghezza anche su tablet) |
| 900 | intestazione desktop; hero in composizione unica; categorie su due righe piene (7 + 6); margine fluido |
| 1024 | catalogo con filtri a lato |
| 1100 | lista della spesa a due colonne |
| 1200 | i due inviti («Dove tutto è iniziato», «Le ricette di Seppia») affiancati; card del catalogo che crescono |
| 1440 | parte il passo fluido; «La pastata di oggi» accanto a «Entro venti minuti»; scheda ricetta più ariosa |
| 1500 | i due pulsanti della hero affiancati; «In casa» a tre colonne |
| 1800 | categorie su una riga sola (13) |
| 2400 | illustrazione della Storia incorniciata nel contenitore invece che a tutto schermo |

## 3. Che cosa è cambiato, pagina per pagina

**Intestazione** — larga quanto il contenitore ampio, così logo, navigazione e ricerca sono allineati ai bordi della
hero e delle griglie. Logo, voci e campo di ricerca crescono con il passo fluido.

**Home** — La hero è una sola composizione, larga quanto il contenitore e con gli angoli arrotondati: a sinistra
soprattitolo, PASTATA?!, sottotitolo e i due pulsanti; a destra seppia e scimmietta con la padella, interamente
visibili (occupano il 52% della larghezza). La fascia rossa è ritagliata sul contenitore: parte dal bordo destro,
passa dietro ai personaggi e scende fino al bordo inferiore, dove tocca i due riquadri sotto; non esce più verso il
bordo dello schermo. La posizione dei pulsanti è calcolata dalla geometria della fascia: non ci finiscono mai sopra
(verificato da 900 a 3840 px e con il testo ingrandito). I riquadri «Dove tutto è iniziato» e «Le ricette di
Seppia» stanno affiancati. Le categorie non lasciano più righe monche: 7 + 6 fino a 1800 px, 13 in una riga oltre
(il numero di colonne viene dal numero reale di categorie: se cambiano, la griglia si adatta). «La pastata di oggi»
sta accanto a «Entro venti minuti», che diventa un elenco compatto a due colonne sullo stesso filo verticale dei
riquadri sopra. Il piede e «Cosa abbiamo in casa?» seguono il contenitore.

**Catalogo** — colonna dei filtri da 280 a 380 px, ricerca con larghezza massima, ordinamento a destra, collegamento
alle ricette di Seppia accanto al titolo. Colonne: 3 a 1366, 4 a 1440, 5 a 1920 e oltre; le card passano da 225 px
(1440) a 290–310 px sui grandi schermi, invece di restare piccole e moltiplicarsi.

**Scheda ricetta** — piatto al massimo 640 px (più il passo fluido), il resto della riga al testo; ingredienti e
procedimento affiancati 5 : 8 con più aria tra le colonne; passaggi con misura di lettura limitata.

**Estrazione** — riquadro dell'estrazione più alto e mascotte più grandi; la scheda estratta occupa la colonna destra.

**Modalità cucina** — piano di lavoro centrato (820 → 1060 px); barra in alto, avanzamento e i due pulsanti in basso
allineati al piano invece che ai bordi dello schermo.

**Lista della spesa** — due colonne da 1100 px: a sinistra le cose da prendere, a destra ricette in lista, aggiunta
manuale, «Probabilmente già in casa» e condivisione. A 320 px i tre pulsanti di condivisione non escono più dallo
schermo (prima 27 px di scorrimento laterale).

**In casa** — risultati a tre colonne da 1500 px.

**Storia** — testata e titolo più grandi, testo su due colonne (attacco a sinistra, racconto a destra) con le stesse
colonne della testata; oltre 2400 px l'illustrazione resta nel contenitore.

**Regalo** — colonna centrale più larga (560 → 760 px), dedica e mascotte più grandi.

**Le ricette di Seppia** — contenitore ampio, mascotte e sottotitolo proporzionati. **Editor** (suo e del pannello):
nei gruppi di campi affiancati etichetta, controllo e nota stanno sulle stesse righe, così una nota sotto un campo
non spinge più in basso i controlli vicini (prima «Per quante persone» sfalsava tutta la riga).

**Pannello** — contenitore che cresce meno delle altre pagine (1240 → 1440 px), righe degli elenchi più comode con
evidenza al passaggio del mouse, sezioni dei form a misura di lettura, riga dell'invito con più spazio per
l'indirizzo. Scheda «Candidate» a 390 px: la riga dei filtri allargava la pagina di 38 px, ora scorre al suo interno.

**Guida, Privacy** — misura di lettura invariata (46rem), cresce solo con il passo fluido. **Pagina non trovata ed
errori** — ora centrati (prima erano allineati a sinistra su desktop). **Menu, pannelli a scomparsa, stati vuoti** —
larghezze e mascotte seguono il passo fluido.

Markup toccato: solo `src/pages/Home.tsx` (due contenitori di griglia, `home-duo` e `home-feature`, e le due variabili
`--n` / `--half` sulla lista delle categorie). Testi, logica e dati invariati. La hero non è stata toccata nel markup:
il guscio statico in `index.html` usa le stesse classi e riceve la stessa composizione.

## 4. Verifiche

Tutte su build `--mode e2e` servita in locale, Chromium, `deviceScaleFactor` 1.

### 4.1 Controlli automatici

Per ogni pagina e viewport: `document.documentElement.scrollWidth <= innerWidth`, nessun elemento di `<main>` che
esce dal viewport (esclusi quelli dentro un contenitore a scorrimento), nessun errore JavaScript.

**288 combinazioni su 288 superate** (18 pagine × 16 viewport).

Confronto pixel con il «prima» a 320, 360, 390, 412, 430, 768 e 844×390: **114 schermate identiche su 126**. Le 12
diverse sono correzioni volute: pagina non trovata centrata (768, 844×390), chip della home in riga (768, 844×390),
campi dell'editor di Seppia allineati (7 viewport, la pagina è 10–40 px più alta), pulsanti della spesa a 320 px.

### 4.2 Tabella viewport × pagina

`=` identica al prima (confronto pixel) · `ok` controlli automatici superati · `OK` controlli superati e schermata
guardata · `*` vedi nota

| Pagina | 320 | 360 | 390 | 412 | 430 | 768 | 1024 | 1280 | 1366 | 1440 | 1536 | 1920 | 2560 | 3440 | 3840 | 844×390 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Home | = | = | = | = | = | OK* | OK | OK | OK | OK | OK | OK | OK | OK | OK | ok* |
| Catalogo | = | = | = | = | = | = | OK | ok | OK | ok | ok | OK | OK | OK | ok | = |
| Ricetta | = | = | = | = | = | = | OK | ok | OK | ok | ok | OK | OK | OK | ok | = |
| Estrazione | = | = | = | = | = | = | OK | ok | OK | ok | ok | OK | OK | OK | ok | = |
| Spesa (vuota) | = | = | = | = | = | = | ok | ok | ok | ok | ok | OK | ok | ok | ok | = |
| Spesa (con ricetta) | OK* | = | = | = | = | = | OK | ok | OK | ok | ok | OK | OK | OK | ok | = |
| In casa | = | = | = | = | = | = | ok | ok | OK | ok | ok | OK | OK | OK | ok | = |
| Modalità cucina | = | = | = | = | = | = | ok | ok | OK | ok | ok | OK | ok | OK | ok | = |
| Hall of Fame | = | = | = | = | = | = | ok | ok | ok | ok | ok | OK | ok | ok | ok | = |
| Storia | = | = | = | = | = | = | ok | ok | OK | ok | ok | OK | OK | OK | ok | = |
| Regalo | = | = | = | = | = | = | ok | ok | OK | ok | ok | OK | OK | OK | ok | = |
| Privacy | = | = | = | = | = | = | ok | ok | ok | ok | ok | OK | ok | ok | ok | = |
| Guida | = | = | = | = | = | = | ok | ok | ok | ok | ok | OK | ok | OK | ok | = |
| Le ricette di Seppia | = | = | = | = | = | = | ok | ok | ok | ok | ok | OK | ok | OK | ok | = |
| Editor di Seppia | ok* | ok* | OK* | ok* | ok* | ok* | ok | ok | ok | ok | ok | OK | ok | OK | ok | ok* |
| Editor ricette (pannello) | = | = | = | = | = | = | ok | ok | ok | ok | ok | OK | ok | ok | ok | = |
| Pannello | = | = | = | = | = | = | ok | ok | OK | ok | ok | OK | OK | OK | ok | = |
| Pagina non trovata | = | = | = | = | = | ok* | ok | ok | ok | ok | ok | OK | ok | ok | ok | ok* |

Note: Home 768 e 844×390 — unica differenza i chip di «Cosa abbiamo in casa?» in riga. Spesa 320 — corretto lo
scorrimento laterale. Editor di Seppia — campi affiancati allineati. Pagina non trovata — centrata.

Guardati anche: home a 900, 1200, 1470, 1500 e 1680 px; pannello, schede Candidate, Proposte, Contenuti, Accessi e
Dati (1920; Candidate e Accessi anche a 390); menu aperto, estrazione con esito, passaggio in cucina, catalogo senza
risultati (1920 e 3440).

### 4.3 Altri controlli

- **Zoom 200% a 1366 px** (viewport 683×384): tutte le 18 pagine senza scorrimento laterale; il sito passa alla
  disposizione tablet, come deve. Guardate home, catalogo, ricetta.
- **Testo ingrandito** (dimensione radice 20 px) a 390, 1366 e 1920: nessuno scorrimento laterale, tranne la spesa a
  390 px (4 px, i tre pulsanti di condivisione): c'era già prima. I pulsanti della hero restano fuori dalla fascia.
  Guardate home, catalogo, ricetta a 1366.
- **Focus da tastiera**: percorsa la home con Tab a 1920 px (30 elementi): contorno di 3 px su 29; il campo di
  ricerca segnala il focus con il bordo rosso, come prima. Guardato su pulsante della hero e categoria (il ritaglio
  della hero non lo taglia).
- **Tema scuro**: guardate home, catalogo, ricetta, estrazione, spesa, storia, regalo, cucina, pannello a 1920 px.
- **Contrasto**: nessun colore toccato; cambiano solo misure e disposizione.

## 5. Limiti residui

1. Oltre 1920 px l'intestazione (contenitore ampio) è più larga delle pagine normali (ricetta, estrazione, storia…):
   il contenuto è centrato sotto di lei ma non parte dallo stesso filo del logo. Scelta voluta: tenere l'intestazione
   ferma mentre si passa dalla home alle altre pagine è meglio che farla saltare.
2. La fascia rossa della hero finisce di netto sul bordo destro del contenitore (angolo arrotondato). È il modo per
   tenerla dentro la composizione; l'illustrazione originale non è stata ridisegnata.
3. Lista della spesa a due colonne: l'ordine visivo (elenco a sinistra, ricette a destra) non coincide con l'ordine
   del documento, in cui le ricette vengono prima. Chi usa la tastiera o un lettore di schermo incontra prima le
   ricette. La regola usa `:has()`: nei browser che non lo supportano resta la colonna unica.
4. Campi affiancati allineati con `subgrid`: nei browser che non lo supportano resta l'allineamento di prima.
5. Sotto 600 px i chip di «Cosa abbiamo in casa?» nella home restano barre a tutta larghezza (stato precedente,
   lasciato com'era sul telefono).
6. Con il testo ingrandito a 20 px la spesa a 390 px scorre di 4 px in orizzontale (difetto precedente).
7. Le regole per Spesa, In casa, Storia, Regalo, Pannello e ricette di Seppia sono solo CSS e dipendono dal markup
   attuale di quelle pagine: se il markup cambia vanno ricontrollate.
8. Non verificato: dispositivi reali, Safari e Firefox, monitor fisici ultrawide, stampa. Le pagine Profilo, Diario,
   ricordi, Amici, Notifiche e Benvenuto non fanno parte di questo lavoro (hanno il loro foglio di stile e usano gli
   stessi token).
9. Gli screenshot a pagina intera mostrano le barre fisse (navigazione in basso, pulsanti dei form) a metà pagina:
   è un effetto della cattura, non del layout.

## 6. Screenshot

`prima/` e `dopo/` contengono le stesse otto pagine (home, catalogo, ricetta, estrai, spesa, regalo, pannello, cucina)
a 390, 1440, 1920 e 3440 px, più spesa con ricetta, storia, in casa ed editor di Seppia a 1920 e, solo in `dopo/`,
la home a 768, 1366 e 2560. Sono ridotti (dal 100% a 390 px al 40% a 3440 px) e a tavolozza limitata: servono a
giudicare la composizione, non il dettaglio. La home è catturata a pagina intera, le altre al primo schermo.

## Pagine degli account personali (aggiunta dopo l'integrazione)

Le pagine di profilo, diario, ricordo, amici, notifiche e benvenuto sono nate su un altro ramo e non erano in questa
QA. Dopo l'unione sono state aperte con questo layout a 15 larghezze (320–3840 px): 255 controlli automatici, 0
problemi; una correzione (l'invito nel diario su schermo largo). Dettagli in `docs/SOCIAL_TEST_REPORT.md` §3,
screenshot in `docs/qa/social/`.
