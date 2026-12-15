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

## Tempo totale reale

`total_min` = tempo dall'inizio (mettere l'acqua sul fuoco) al piatto in tavola. Se la fonte non lo indica o è
irrealistico, viene stimato e l'adattamento è dichiarato nel campo `adapted` della ricetta (visibile nella pagina).
