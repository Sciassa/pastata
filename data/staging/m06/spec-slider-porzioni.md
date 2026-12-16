# Slider persone — requisito per il mega prompt

Fattibilità: alta, lato frontend, senza chiamate API e senza riscrivere il catalogo quando cambia il selettore. Il catalogo memorizza le quantità base per `servings` dichiarato; il selettore (default 2, suggerito 1–8) mostra una vista calcolata in tempo reale.

## Modello

- Quantità numeriche raw, con unità strutturata, porzioni base e precisione conservata. Formula lineare: qtyScaled = qtyBase * servingsSelected / servingsBase.
- Non arrotondare i dati salvati; formatta solo la vista. Grammi di ingredienti principali: precisione intera o decimale sensata; piccoli quantitativi di spezie/pizzichi: frazione o range; grammi di impasto e acqua: preservare precisione.
- Quantità q.b. rimane q.b. (sale e pepe, olio assorbito in frittura, acqua di cottura al bisogno). Non convertire q.b. in un numero.
- Per uova e ingredienti interi, mostra frazioni leggibili, non forzare l'intero: se metà uovo, sbattere e usare metà per peso. Per tuorli, separare, pesare e usare la frazione; se l'integrità del tuorlo è necessaria, usa una politica per singolo pezzo (raviolone con tuorlo intero, vincoli di resa). Non arrotondare gli impasti rompendo l'idratazione.
- Range: scalare entrambi i limiti e mantenere il range; quantità opzionali rimangono tali.
- Distinguere per pezzo, per teglia o per batch, non soltanto per persona. Cambiare numero di porzioni in ricette delicate può richiedere più impasti, stampi di dimensione appropriata o cottura a lotti.
- Acqua per bollire, quantità di olio per frittura, sale, liquido di cottura da aggiungere a occhio non sono automaticamente dosi del piatto.
- I tempi non sono moltiplicati per il fattore persone: cottura di ogni singolo pezzo di pasta, temperatura forno, riposo impasto e timer restano invariati a parità di metodo; per quantità elevate avvertire di dividere in lotti e considerare più tempo per lavorazione e bollore.
- Il procedimento con quantità hardcoded va reso coerente: usare riferimenti agli ingredienti/quantità scalate nei passaggi o rimuovere i numeri hardcoded quando non necessari. Non scalare temperature, minuti o spessori.
- UI mobile: pulsanti meno/più accessibili oltre allo slider, etichetta "Persone", aggiornamento immediato in dettaglio, lista spesa e Cook mode. Salva preferenza locale facoltativa, non altera ricetta originaria/ID/diario.
- Costo: se mostrato in euro, ricalcolare quantità ed eventuali confezioni con criterio dichiarato; non moltiplicare le stelle di costo.

## Esempio verificabile

Pasta alla cenere, dalle dosi di fonte per quattro (350 g pasta, 150 g gorgonzola, 40 g olive, 150 g panna):

| persone | pasta g | gorgonzola g | olive g | panna g |
|---:|---:|---:|---:|---:|
| 1 | 87,5 | 37,5 | 10 | 37,5 |
| 2 | 175 | 75 | 20 | 75 |
| 3 | 262,5 | 112,5 | 30 | 112,5 |
| 4 | 350 | 150 | 40 | 150 |
| 6 | 525 | 225 | 60 | 225 |

## Acceptance test

- Default 2 riproduce quantità base, 1 dimezza, 4 raddoppia, selezione ripetuta non accumula arrotondamenti.
- q.b., unità, opzionalità, range e note restano invariati.
- Verificare mezzi spicchi, mezze uova, cucchiaini frazionari, farine ad alta precisione; un raviolone con tuorlo intero conserva un tuorlo per pezzo.
- I timer restano coerenti; nessun numero hardcoded inesatto nel Cook mode dopo cambio porzioni.
- Funziona offline/PWA, su Nothing Phone e altri schermi mobili. Non tocca identità ricette, dati, account, preferiti, diario e navigazione.
