# Metodologia dei rating

I rating di PASTATA?! sono **valutazioni editoriali** sulla ricetta così come è scritta nel catalogo
(dosi per 2 persone). Non sono recensioni degli utenti e non vanno confusi con i voti delle pastate
realmente cucinate, che vivono nel Diario.

Tre dimensioni, sempre da 1 a 5 stelle, sempre accompagnate da un'etichetta testuale.
Nessun prezzo in euro, in nessun punto del prodotto.

## Costo — 1 = più economica

| Stelle | Etichetta | Criterio |
| --- | --- | --- |
| 1 | Estremamente economica | Pasta + ingredienti di dispensa (aglio, olio, pomodoro in scatola, legumi, uova, pane). |
| 2 | Economica | Uno o due ingredienti freschi comuni o un formaggio di uso quotidiano in quantità moderata. |
| 3 | Costo medio | Un ingrediente "di peso" in quantità piena: guanciale, salmone, formaggi stagionati DOP abbondanti, frutta secca. |
| 4 | Ingredienti relativamente costosi | Frutti di mare freschi, pistacchio puro, burrata + crudo, più ingredienti premium insieme. |
| 5 | Pastata impegnativa | Crostacei di pregio, bottarga, ricci, tartufo fresco o combinazioni chiaramente sopra la media. |

Si considera il costo relativo per due persone in Italia, con le quantità effettivamente usate (non il prezzo della
confezione intera), la reperibilità e il peso del condimento principale.

## Velocità — 5 = più rapida

Calcolata **automaticamente** dal tempo totale reale (`total_min`), che include l'ebollizione dell'acqua e conta le
attività simultanee una volta sola. Non si usa la promessa del titolo di un video ("pronta in 5 minuti").

| Stelle | Etichetta | Tempo totale |
| --- | --- | --- |
| 5 | Lampo | fino a 10 minuti |
| 4 | Rapida | 11–15 minuti |
| 3 | Svelta | 16–20 minuti |
| 2 | Con calma | 21–30 minuti |
| 1 | Da domenica | oltre 30 minuti |

## Complessità — 1 = più semplice

| Stelle | Etichetta | Criterio |
| --- | --- | --- |
| 1 | Elementare | Una preparazione, nessuna tecnica delicata, timing tollerante. |
| 2 | Facile | Due preparazioni semplici in parallelo (pasta + sugo in padella). |
| 3 | Intermedia | Una tecnica che richiede attenzione: mantecatura con amido, frullare una crema, tostature. |
| 4 | Richiede coordinazione | Più preparazioni sincronizzate, emulsioni sensibili (cacio e pepe, carbonara), frutti di mare da pulire. |
| 5 | La più impegnativa | Molte fasi, impasti o cotture multiple; resta comunque fattibile in una cucina di casa. |

Fattori considerati: numero di preparazioni, tecniche, numero di strumenti, sensibilità al timing,
difficoltà della mantecatura, gestione simultanea delle attività.

## Tempo totale reale

`total_min` = tempo dall'inizio (mettere l'acqua sul fuoco) al piatto in tavola. Se la fonte non lo indica o è
irrealistico, viene stimato e l'adattamento è dichiarato nel campo `adapted` della ricetta (visibile nella pagina).
