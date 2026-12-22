# Metodologia dei rating

I rating di PASTATA?! sono **valutazioni editoriali** sulla ricetta così come è scritta nel catalogo,
riportata a 2 persone (dalla milestone 07 la ricetta conserva le dosi e le porzioni della fonte; il costo è
ricalcolato per due, il tempo non dipende dalle persone). Non sono recensioni degli utenti e non vanno confusi con i voti delle pastate
realmente cucinate, che vivono nel Diario.

Tre dimensioni, sempre da 1 a 5 stelle, sempre accompagnate da un'etichetta testuale.
Nessun prezzo in euro, in nessun punto del prodotto.

Dalla milestone 08 il listino distingue i prezzi **misurati** (`basis: 'misurato'`: negozio, URL del prodotto, data
del rilievo) dalle **stime** (`basis: 'stima'`). 30 voci sono misurate sul catalogo online di un discount; il
report qualità dice quante ricette usano almeno un prezzo misurato.

## Costo — 1 = più economica

Dalla milestone 04 le stelle del costo sono **calcolate**, non assegnate a occhio, così sono confrontabili tra ricette.

1. Un **listino interno** (`scripts/lib/prices.ts`) dà un prezzo al kg (o al pezzo) a ogni classe di ingrediente,
   con confezione tipica, base del dato e, quando c'è, fonte, data e negozio.
2. La pipeline converte ogni quantità della ricetta in grammi (unità, pesi medi dei pezzi) e somma il costo degli
   ingredienti **effettivamente usati per due persone**, non delle confezioni intere. Sale, acqua e "q.b." valgono zero.
3. La somma diventa stelle con queste fasce:

| Stelle | Etichetta | Costo per due (interno, mai mostrato) |
| --- | --- | --- |
| 1 | Estremamente economica | fino a 3 € |
| 2 | Economica | oltre 3 e fino a 5 € |
| 3 | Costo medio | oltre 5 e fino a 8 € |
| 4 | Ingredienti relativamente costosi | oltre 8 e fino a 12 € |
| 5 | Pastata impegnativa | oltre 12 € |

Il **costo della prima spesa** (confezioni intere degli ingredienti non di dispensa) è calcolato a parte in
`data/cost-report.json` e non entra nelle stelle.

**Calibrazione.** Le fasce proposte nel brief M04 sono state controllate su tutto il catalogo: un'aglio e olio
viene circa 2 €, una pasta con tonno e pomodorini circa 4–5 €, una con gamberi surgelati 5–6 €, una Nerano con
provolone 6 €. Le fasce separano bene questi casi, quindi restano invariate. Con un catalogo pensato per pastate
economiche le 4 e 5 stelle sono rare: servirebbero frutti di mare freschi abbondanti, bottarga o formaggi pregiati.

**Onestà dei dati.** I siti di Conad, Coop, Carrefour ed Esselunga non erano raggiungibili dalla rete della sessione
di lavoro. Il listino è quindi fatto di **stime** editoriali di prezzi pieni da supermercato (fascia media, senza
promozioni, dicembre 2026), dichiarate voce per voce (`basis: 'stima'`). Una sola voce ha un riscontro indiretto
(gamberi: prezzi online delle catene raccolti da Il Fatto Alimentare). Nessun prezzo è dichiarato "misurato".
Per migliorare il listino basta sostituire una stima con un prezzo rilevato (`basis: 'misurato'`, negozio, URL, data)
e rigenerare il catalogo: le stelle si aggiornano da sole.

**Eccezioni.** Una patch di revisione può fissare le stelle a mano (`cost_override`) solo con una motivazione scritta,
riportata nel report. Le ricette create dal pannello proprietario hanno il costo scelto da chi le scrive.

In nessun punto dell'interfaccia compaiono euro: solo stelle ed etichette. `npm run build` fallisce se il listino
finisce nel bundle.

## Velocità — 5 = più rapida

Calcolata **automaticamente** dal tempo totale reale (`total_min`), che include l'ebollizione dell'acqua e conta le
attività simultanee una volta sola. Non si usa la promessa del titolo di un video ("pronta in 5 minuti").

| Stelle | Etichetta | Tempo totale |
| --- | --- | --- |
| 5 | Lampo | fino a 20 minuti |
| 4 | Rapida | 21–25 minuti |
| 3 | Svelta | 26–30 minuti |
| 2 | Con calma | 31–40 minuti |
| 1 | Da domenica | oltre 40 minuti |

Scala adottata nella milestone 04 (prima: 10/15/20/30). La velocità non si salva mai a mano: catalogo, editor del
pannello e riconciliazione delle righe salvate (ricette personali, override, backup demo) la ricalcolano sempre da
`times.total`, quindi i dati salvati con la scala precedente si allineano da soli.

## Complessità — 1 = più semplice

| Stelle | Etichetta | Criterio |
| --- | --- | --- |
| 1 | Elementare | Pochissime operazioni, nessuna tecnica delicata, alta tolleranza agli errori. |
| 2 | Semplice | Normali operazioni di taglio, rosolatura, cottura in padella o frullatura. |
| 3 | Richiede attenzione | Più lavorazioni da coordinare oppure una tecnica che chiede attenzione. |
| 4 | Tecnica delicata | Frittura impegnativa, emulsione sensibile alla temperatura (cacio e pepe, carbonara), tecniche delicate o molte preparazioni simultanee. |
| 5 | Elaborata | Numerose fasi e tecniche impegnative per una cucina di casa. |

La complessità misura solo la difficoltà tecnica e organizzativa: non il costo, non il tempo, non la reperibilità.
Un frullatore non vale automaticamente 3 stelle; pochi ingredienti non valgono automaticamente 1 (una cacio e pepe è
più difficile di una pasta con dieci ingredienti).

Fattori considerati: numero di preparazioni, tecniche, numero di strumenti, sensibilità al timing,
difficoltà della mantecatura, gestione simultanea delle attività.

## Reperibilità — A, B, C (milestone 04)

Dimensione separata da costo e complessità: quanto è facile trovare gli ingredienti in Italia.

| Livello | Etichetta | Criterio |
| --- | --- | --- |
| A | Spesa semplice | Tutto da supermercato normale, o con un'alternativa comune già nel nome ("kefalotyri o pecorino"). |
| B | Qualcosa di particolare | Almeno un ingrediente regionale, etnico o da supermercato ben fornito (gochujang, miso, colatura, friarielli…). |
| C | Pastata sperimentale | Almeno un ingrediente specialistico, spesso da negozio dedicato (mirin, chipotle, gochugaru…). |

Calcolata in modo deterministico da regole sul nome degli ingredienti (`src/domain/availability.ts`): il livello della
ricetta è il più alto tra gli ingredienti non facoltativi. Ogni ingrediente particolare ha, quando esiste, un'alternativa
concreta da supermercato, mostrata nella scheda sotto "Da cercare". Il livello **con le alternative** misura l'obiettivo
"almeno l'85% realizzabile con una spesa normale o una variante semplice". La presenza di un prodotto in un catalogo
online non dimostra che sia in ogni punto vendita: le regole sono prudenti.

Il livello si legge nella scheda della ricetta; non c'è un filtro per la spesa in catalogo né nell'estrazione.

## Tempo totale reale

`total_min` = tempo dall'inizio (mettere l'acqua sul fuoco) al piatto in tavola. Per due persone l'acqua della
pasta (2–3 litri, con il coperchio) impiega circa **10 minuti** a bollire: la pipeline segnala ogni ricetta con un
totale sotto `10 + minuti di cottura della pasta + 1`, salvo le one-pot. Le preparazioni fatte mentre l'acqua scalda o
la pasta cuoce non si sommano. Il tempo dichiarato dalla fonte, quando noto, resta in `times.sourceTotal`; il tempo
con le mani occupate, quando utile, in `times.active` ("Mani in pasta" nella scheda). Se la fonte non lo indica o è
irrealistico, viene stimato e l'adattamento è dichiarato nel campo `adapted` della ricetta (visibile nella pagina).

## Audit della fonte (milestone 07)

Prima di ogni rating c'è il confronto con la fonte letta: porzioni dichiarate, ogni quantità, metodo, tempi, sicurezza,
allergeni. L'esito sta in `data/audit/m07/<candidato>.json` e nella scheda (blocco Fonte):

| Esito | Significato | In catalogo |
| --- | --- | --- |
| `verified` | dosi e metodo coincidono con la fonte; passaggi riscritti con parole nostre | sì |
| `corrected_pending_review` | fonte letta, ma alcune dosi o tempi sono stime dichiarate (tazze di solidi in grammi, porzioni non dichiarate) | le storiche sì, con la nota; le nuove no |
| `needs_review` | fonte non leggibile o diversa dalla ricetta | no (archiviata o in riserva) |

Le porzioni della fonte sono la base delle dosi. Lo slider delle persone scala in modo lineare. Sale, pepe e "q.b."
restano a occhio, gli ingredienti a pezzo restano interi e le uova contate si arrotondano al mezzo uovo. Tempi e
temperature non cambiano.

Il tempo totale segue la fonte quando è realistico. Se mancano riposi, ammolli, sughi lunghi o pulizia delle verdure,
viene corretto e la correzione è scritta nei findings dell'audit. Le "pastate speciali" fatte a mano superano l'ora: è
il loro tempo vero, non un errore.
