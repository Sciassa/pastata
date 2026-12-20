# PASTATA?! — costi e limiti dell'infrastruttura Cloudflare (M09)

Documento per Pietro. Dice quanto costa tenere accesa PASTATA?!, quali limiti hanno i piani gratuiti e cosa succede se si superano.

- **Data di verifica di tutti i dati: 17.12.2026**, sulle pagine ufficiali dei fornitori (link in tabella).
- I piani gratuiti possono cambiare. Questo documento descrive la situazione di oggi. Non promette nulla per il futuro.
- Dove un dato non è stato trovato su una fonte ufficiale c'è scritto **non verificato**.

## In breve

- L'unico costo certo è il **dominio**: 2,99 € + IVA il primo anno, 8,99 € + IVA ogni anno successivo (listino OVHcloud di oggi).
- Cloudflare, Google e GitHub si usano nei piani gratuiti. Se si supera una quota, il servizio dà un errore fino al giorno dopo. Non parte un addebito.
- Lo spazio per le foto è il limite che arriva per primo. Dipende dalle pastate, non dal numero di persone. Con le ipotesi di questo documento la soglia di blocco dell'app (900 MB) si raggiunge dopo circa 9 anni e mezzo.
- Tre cose richiedono attenzione nel tempo: il rinnovo del dominio, il client di accesso Google (cancellato se nessuno accede per 6 mesi) e i controlli automatici di GitHub (si spengono dopo 60 giorni senza attività nel repository).

## 1. Tabella dei servizi

Una riga per servizio. L'ultima colonna riporta la data di verifica.

| Servizio | Funzione | Piano | Serve carta di credito | Canone mensile | Quota gratuita | Cosa succede se si supera | Addebiti automatici possibili | Sospensione per inattività | Limiti rilevanti | Cosa fare se si supera | Link ufficiale | Data di verifica |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Cloudflare Workers** | Fa girare accesso, diario e consegna delle foto private | Workers Free | No | 0 | 100.000 richieste al giorno; 10 ms di calcolo per richiesta | Errore 1027 (o risposta 429) fino a mezzanotte UTC. Le pagine statiche restano visibili | No sul piano Free. Sì solo attivando Workers Paid (minimo 5 $ al mese) | Nessuna regola trovata. Assenza non dichiarata in modo esplicito: non verificato | Memoria 128 MB; 50 chiamate esterne e 50 interrogazioni al database per richiesta | Aspettare il giorno dopo. Poi ridurre le chiamate dell'app | [limiti](https://developers.cloudflare.com/workers/platform/limits/) · [prezzi](https://developers.cloudflare.com/workers/platform/pricing/) | 17.12.2026 |
| **Static Assets** | Serve il sito: pagine, catalogo, immagini pubbliche | Incluso in Workers Free | No | 0 | Richieste gratuite e illimitate; non contano nelle 100.000 | Non c'è una quota di richieste | No | Nessuna regola trovata (non verificato) | 20.000 file; 25 MiB per file | Non previsto: PASTATA?! pubblica poche centinaia di file | [fatturazione e limiti](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) | 17.12.2026 |
| **Cloudflare D1** | Database: utenti, pastate, voti, sessioni | Incluso in Workers Free | No | 0 | 5 GB in totale; 500 MB per database; 5.000.000 righe lette e 100.000 scritte al giorno; 10 database | Le interrogazioni danno errore fino a mezzanotte UTC. A spazio pieno non si scrive più finché non si libera spazio | No sul piano Free | Nessuna regola trovata (non verificato). Senza uso non c'è alcun costo | Riga o testo fino a 2 MB; 100 parametri per interrogazione | Aspettare il giorno dopo. Se è lo spazio: cancellare dati vecchi | [limiti](https://developers.cloudflare.com/d1/platform/limits/) · [prezzi](https://developers.cloudflare.com/d1/platform/pricing/) | 17.12.2026 |
| **Cloudflare Workers KV** | Deposito delle foto private | Incluso in Workers Free | No | 0 | 1 GB; al giorno 100.000 letture, 1.000 scritture, 1.000 cancellazioni, 1.000 elenchi | Le operazioni di quel tipo falliscono con errore fino a mezzanotte UTC. Comportamento esatto a spazio pieno: non verificato | No sul piano Free | Nessuna regola trovata (non verificato) | Una foto può pesare fino a 25 MiB (noi: massimo 500 KB). Una foto nuova può impiegare un minuto o più a comparire ovunque | L'app blocca i caricamenti a 900 MB. Poi: cancellare foto o ridurne il peso | [limiti](https://developers.cloudflare.com/kv/platform/limits/) · [prezzi](https://developers.cloudflare.com/kv/platform/pricing/) | 17.12.2026 |
| **Cloudflare R2** (alternativa scartata) | Altro deposito per file | Abbonamento R2 a consumo | Richiede una procedura di acquisto con fatturazione mensile. La parola "carta" non compare nella pagina: non verificato | 0 entro la quota | 10 GB; 1 milione di scritture e 10 milioni di letture al mese | L'eccedenza viene **fatturata** | **Sì** | Non verificato | Dal 1° gennaio 2027 il prezzo dello spazio aumenta | Non usato. Scartato proprio perché può generare addebiti | [prezzi](https://developers.cloudflare.com/r2/pricing/) · [avvio](https://developers.cloudflare.com/r2/get-started/) | 17.12.2026 |
| **Cloudflare DNS** | Collega www.pastata.it al sito | Piano Free | No | 0 | Non c'è una quota a consumo indicata | Non previsto | No | Non verificato | 10 regole di reindirizzamento (ne serve 1: da pastata.it a www.pastata.it). Cloudflare non vende i domini .it | — | [piani](https://www.cloudflare.com/plans/) · [reindirizzamenti](https://developers.cloudflare.com/rules/url-forwarding/) | 17.12.2026 |
| **HTTPS** | Lucchetto e connessione cifrata | Universal SSL, incluso | No | 0 | Certificato gratuito, rinnovato da Cloudflare | Non previsto | No | Non verificato | Vale per i nomi che passano da Cloudflare | — | [Universal SSL](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/) | 17.12.2026 |
| **Google OAuth** | "Accedi con Google" | Google Auth Platform, app esterna | Nessuna carta chiesta per ciò che usiamo. Dichiarazione ufficiale: non trovata | Nessun prezzo indicato nelle pagine lette (non verificato come "gratis") | Con i soli dati di base (nome, email, profilo) non c'è il tetto di 100 utenti | Non c'è una quota a consumo per questo uso | Nessuno indicato | **Sì: il client di accesso viene cancellato dopo 6 mesi senza accessi.** Google avvisa via email 30 giorni prima. Si ripristina entro 30 giorni | Senza verifica del marchio Google mostra solo il dominio, non nome e logo | Fare un accesso almeno ogni 6 mesi. Leggere le email di Google Cloud | [pubblico dell'app](https://support.google.com/cloud/answer/15549945) · [client](https://support.google.com/cloud/answer/15549257) | 17.12.2026 |
| **GitHub (repository)** | Conserva codice e documenti | GitHub Free, repository pubblico | No | 0 | Repository pubblici illimitati | — | No | Nessuna regola trovata (non verificato) | Il repository è pubblico: niente foto e niente dati personali | — | [piani](https://docs.github.com/en/get-started/learning-about-github/githubs-plans) | 17.12.2026 |
| **GitHub Actions** | Controlli automatici, pubblicazione, lavori settimanali e mensili | Incluso | No | 0 | Gratuito nei repository pubblici con le macchine standard | Le macchine potenziate sono a pagamento. Senza metodo di pagamento l'uso viene bloccato, non fatturato | No, senza metodo di pagamento | **Sì: i lavori pianificati si spengono dopo 60 giorni senza attività nel repository.** Cosa conta come attività: non verificato | I lavori pianificati possono partire in ritardo | Riaccendere il lavoro dalla pagina Actions ("Enable workflow") | [fatturazione](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [lavori pianificati](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) | 17.12.2026 |
| **Storage degli artifact** | File prodotti dai controlli (report, pacchetti) | Incluso | No | 0 | Quota per i repository pubblici: non verificata (per i privati 500 MB) | Non verificato | No, senza metodo di pagamento | I file scadono dopo 90 giorni al massimo | **Chiunque abbia un account GitHub può scaricarli.** Niente dati personali in chiaro | Ridurre i giorni di conservazione | [download](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts) · [conservazione](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository) | 17.12.2026 |
| **Backup** | Copia di sicurezza di database e foto | D1 Time Travel (incluso) più copie nostre | No | 0 | Database: ritorno a un minuto qualsiasi degli ultimi 7 giorni. Foto: nessuna copia automatica trovata (non verificato) | Oltre i 7 giorni serve una copia fatta da noi | No | — | Una copia messa negli artifact sarebbe scaricabile da estranei: va cifrata oppure tenuta fuori da GitHub | Scaricare una copia periodica su un disco di Pietro | [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) · [esportazione](https://developers.cloudflare.com/d1/best-practices/import-export-data/) | 17.12.2026 |
| **Dominio OVHcloud** | Il nome pastata.it | Registrazione annuale | Sì: è un acquisto | 0 (costo annuale, vedi sotto) | Nessuna | — | **Sì, se il rinnovo automatico è attivo**: 8,99 € + IVA all'anno | No. Però il dominio **scade** se non si rinnova | 13 giorni di tolleranza dopo la scadenza, poi sospensione. Ripristino entro 30 giorni: 49,99 € + IVA | Rinnovare prima della scadenza | [dominio .it](https://www.ovhcloud.com/it/domains/tld/it/) | 17.12.2026 |

## 2. Dati ufficiali

Numeri letti il 17.12.2026 sulle pagine ufficiali. Non sono stime.

**Cloudflare Workers Free**
- 100.000 richieste al giorno per tutto l'account. Il conteggio riparte a mezzanotte UTC (l'una o le due di notte in Italia).
- 10 millisecondi di calcolo per richiesta. Memoria 128 MB.
- Le richieste ai file statici sono gratuite, illimitate e non entrano nel conteggio.
- Oltre il limite: errore 1027. Per i percorsi gestiti dal programma (accesso, diario, foto) la risposta è 429.
- Pagina ufficiale Workers: "no credit card required".

**Cloudflare D1 Free**
- 5 GB in totale, 500 MB per database, 10 database.
- 5.000.000 di righe lette e 100.000 righe scritte al giorno.
- Le righe lette sono quelle *esaminate*, non quelle restituite. Una ricerca senza indice su 5.000 righe ne conta 5.000.
- Oltre il limite: errore fino al giorno dopo. La pagina dice che per togliere i limiti bisogna passare al piano a pagamento. Non lo fa da sola.
- Time Travel: sempre attivo, senza costi, 7 giorni sul piano Free.

**Cloudflare Workers KV Free**
- 1 GB di spazio **per account** (la tabella ufficiale riporta sia «Storage/account 1 GB» sia «Storage/namespace
  1 GB»): l'ambiente di prova e quello vero dividono lo stesso gigabyte. Dopo il collaudo le foto di prova vanno
  tolte con `npm run storage:clean-preview`.
- Al giorno: 100.000 letture, 1.000 scritture, 1.000 cancellazioni, 1.000 elenchi. Contano anche le operazioni
  fatte dal PC con i comandi (`backup:*`, `storage:*`).
- Oltre il limite: "le operazioni di quel tipo falliscono con un errore".
- Le modifiche si vedono subito dove sono state fatte e fino a 60 secondi (o più) altrove. Vale anche per una foto appena caricata o appena cancellata.

**Cloudflare R2** (non usato)
- 10 GB gratuiti al mese, poi si paga a consumo. Richiede un abbonamento attivato con una procedura di acquisto.

**DNS e HTTPS**
- Piano Free della zona: 0 $. Certificato HTTPS incluso in tutti i piani.
- 10 regole di reindirizzamento sul piano Free.
- Cloudflare non registra i domini .it. Il dominio si compra altrove e si cambiano solo i nameserver.

**Google**
- App "In produzione" che chiede solo nome, email e profilo: la verifica non è obbligatoria. La schermata "app non verificata" riguarda solo le app che chiedono dati sensibili.
- Senza verifica del marchio, nella schermata di Google compare solo il dominio. Per mostrare nome e logo servono: pagina iniziale sul dominio, informativa sulla privacy sullo stesso dominio, proprietà del dominio verificata.
- Un client di accesso non usato per 6 mesi viene cancellato. Avviso via email 30 giorni prima. Ripristino possibile per 30 giorni.

**GitHub**
- Actions è gratuito nei repository pubblici con le macchine standard.
- Nei repository pubblici i lavori pianificati vengono spenti dopo 60 giorni senza attività nel repository.
- Gli artifact di un repository pubblico sono scaricabili da chiunque abbia fatto l'accesso a GitHub. Durano da 1 a 90 giorni.

**OVHcloud, dominio .it**
- Registrazione: 2,99 € + IVA per un anno.
- Rinnovo: 8,99 € + IVA all'anno.
- Ripristino dopo la scadenza: 49,99 € + IVA.
- Inclusi nel prezzo: DNSSEC, uno spazio web da 100 MB, una casella email. Non ci servono, ma non costano.
- Si possono usare nameserver esterni (quelli di Cloudflare).
- Requisito: residenza in un Paese dell'Unione Europea.

## 3. Stime nostre

Questi numeri non vengono dai fornitori. Sono ipotesi dichiarate, usate per le simulazioni.

1. Due pastate a settimana per l'intero gruppo, 52 settimane l'anno.
2. Tre foto per pastata. Peso medio 300 KB (il massimo ammesso dall'app è 500 KB).
3. 1 MB = 1.000 KB e 1 GB = 1.000 MB. È il conto più prudente. Cloudflare non precisa quale usa.
4. Nessuna miniatura salvata a parte. Se in futuro l'app salvasse anche una miniatura per foto, spazio e scritture aumenterebbero.
5. Giornata peggiore: tutti gli utilizzatori usano l'app nello stesso giorno.
6. Ogni utilizzatore attivo fa circa 150 richieste al programma in una giornata d'uso (dato del progetto).
7. In più guarda circa 60 foto. Ogni foto è una richiesta al programma e una lettura dal deposito foto.
8. Ogni richiesta legge in media 20 righe del database. Vale solo se le ricerche usano gli indici.
9. Ogni utilizzatore attivo scrive circa 10 righe al giorno. Ogni nuova pastata ne scrive circa 20. Nel giorno di punta ci sono due pastate.
10. Dimensione del database: 3 KB per pastata, 0,5 KB per foto (solo la scheda, non l'immagine), 2 KB per utilizzatore, 0,3 KB per ogni coppia utilizzatore-pastata (ipotesi massima: tutti votano e commentano tutto). Il totale è aumentato del 50% per gli indici.

## 4. Simulazioni

### Perché le foto non dipendono dal numero di utilizzatori

Una pastata è una serata del gruppo. Si registra una volta sola, con le sue tre foto, anche se a tavola ci sono dieci persone. Quindi lo spazio occupato cresce con il numero di pastate (due a settimana), non con il numero di persone. Con 2 o con 100 utilizzatori le foto sono le stesse.

Il numero di utilizzatori cambia invece quante volte l'app viene aperta. Quindi cambia le richieste al programma e le letture del database.

### Foto e spazio (uguale per 2, 10, 50 e 100 utilizzatori)

| Periodo | Pastate | Foto | Spazio a 300 KB | Rispetto a 1 GB | Rispetto alla soglia di 900 MB |
| --- | --- | --- | --- | --- | --- |
| 5 anni | 520 | 1.560 | 468 MB | 47% | 52% |
| 10 anni | 1.040 | 3.120 | 936 MB | 94% | 104%: **soglia superata** |

- La soglia di blocco di 900 MB si raggiunge dopo 3.000 foto, cioè 1.000 pastate: circa **9 anni e 7 mesi**.
- Se tutte le foto pesassero il massimo (500 KB): 780 MB dopo 5 anni, soglia raggiunta dopo circa **5 anni e 9 mesi**.
- Scritture sul deposito foto: in media meno di 1 al giorno. Nel giorno di punta 6. Il limite è 1.000 al giorno.
- Attenzione a un caso: caricare in un solo giorno più di 1.000 foto vecchie non è possibile. Va diviso su più giorni.

### Tabella completa

Valori della giornata peggiore (tutti attivi lo stesso giorno). Tra parentesi la parte di quota usata.

| Utilizzatori | Anni | Foto totali | MB su KV | % di 1 GB | % di 900 MB | Scritture KV al giorno (media / punta) | Richieste Worker al giorno | Letture KV al giorno | Righe D1 lette al giorno | Righe D1 scritte al giorno | Dimensione D1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 5 | 1.560 | 468 | 47% | 52% | 0,9 / 6 | 420 (0,4%) | 120 (0,1%) | 6.000 (0,1%) | 60 (0,1%) | 4 MB |
| 2 | 10 | 3.120 | 936 | 94% | 104% | 0,9 / 6 | 420 (0,4%) | 120 (0,1%) | 6.000 (0,1%) | 60 (0,1%) | 8 MB |
| 10 | 5 | 1.560 | 468 | 47% | 52% | 0,9 / 6 | 2.100 (2%) | 600 (0,6%) | 30.000 (0,6%) | 140 (0,1%) | 6 MB |
| 10 | 10 | 3.120 | 936 | 94% | 104% | 0,9 / 6 | 2.100 (2%) | 600 (0,6%) | 30.000 (0,6%) | 140 (0,1%) | 12 MB |
| 50 | 5 | 1.560 | 468 | 47% | 52% | 0,9 / 6 | 10.500 (11%) | 3.000 (3%) | 150.000 (3%) | 540 (0,5%) | 16 MB |
| 50 | 10 | 3.120 | 936 | 94% | 104% | 0,9 / 6 | 10.500 (11%) | 3.000 (3%) | 150.000 (3%) | 540 (0,5%) | 31 MB |
| 100 | 5 | 1.560 | 468 | 47% | 52% | 0,9 / 6 | 21.000 (21%) | 6.000 (6%) | 300.000 (6%) | 1.040 (1%) | 27 MB |
| 100 | 10 | 3.120 | 936 | 94% | 104% | 0,9 / 6 | 21.000 (21%) | 6.000 (6%) | 300.000 (6%) | 1.040 (1%) | 54 MB |

Come leggere la tabella:

- Richieste Worker: 150 richieste più 60 foto per utilizzatore. Solo le 150 richieste: 300, 1.500, 7.500 e 15.000 al giorno. Il limite è 100.000.
- Database: il limite di spazio è 500 MB. Anche con 100 utilizzatori e 10 anni si resta intorno all'11%.
- Con 100 utilizzatori tutti attivi nello stesso giorno si usa circa un quinto delle richieste gratuite.
- Il primo limite che si incontra è sempre lo spazio per le foto.

### Dove le stime possono sbagliare

- Se una ricerca nel database non usasse gli indici, leggerebbe tutte le righe a ogni richiesta. Con 100 utilizzatori e 10 anni di dati sarebbero circa 62 milioni di righe al giorno, oltre il limite di 5 milioni. Per questo gli indici vanno controllati nei test.
- Un programma automatico che visita il sito consuma richieste come una persona. Le pagine statiche però non contano.

## 5. Rischi economici

### Quando potrebbe arrivare una fattura

**Dall'infrastruttura, oggi, no**, se restano vere due condizioni:

1. Nessuno attiva un prodotto a pagamento su Cloudflare: Workers Paid, R2, un piano a pagamento per la zona.
2. Nessuno aggiunge un metodo di pagamento su Cloudflare e su GitHub.

Cosa è verificato:

- Workers, D1 e KV sul piano Free: al superamento le pagine ufficiali descrivono errori, non addebiti.
- Per D1 la pagina dice che i limiti si tolgono passando al piano a pagamento. È una scelta, non un passaggio automatico.
- GitHub: senza metodo di pagamento l'uso oltre il gratuito viene bloccato.

Cosa non è verificato:

- Non abbiamo trovato una frase ufficiale di Cloudflare del tipo "il piano Free non genera mai addebiti". La conclusione viene dai comportamenti descritti sopra.
- Non abbiamo trovato una pagina di Google che dichiari un prezzo, o la gratuità, dell'accesso con Google.

Cosa farebbe partire un addebito:

- Attivare Workers Paid: minimo 5 $ al mese, più i consumi oltre la quota inclusa.
- Attivare R2: l'eccedenza oltre la quota gratuita viene fatturata.
- Usare macchine potenziate su GitHub con un metodo di pagamento registrato.

### Rinnovo del dominio

- È l'unico costo ricorrente: 8,99 € + IVA all'anno dal secondo anno, al listino di oggi. Il listino può cambiare.
- Se il rinnovo automatico è attivo, OVHcloud addebita ogni anno il metodo di pagamento salvato. È un addebito automatico previsto. Si può disattivare e rinnovare a mano.
- OVHcloud avvisa via email 60, 30, 15, 7 e 3 giorni prima della scadenza.
- Se non si rinnova: 13 giorni di tolleranza, poi il dominio viene sospeso. Per 30 giorni si può ripristinare pagando 49,99 € + IVA. Poi il nome torna libero.
- Con il dominio scaduto PASTATA?! non è raggiungibile e l'accesso con Google smette di funzionare. I dati restano su Cloudflare.

### Se un fornitore cambia il piano gratuito

- Può succedere. Nessun fornitore garantisce le quote di oggi.
- Esempio reale: Cloudflare ha annunciato l'aumento del prezzo dello spazio R2 dal 1° gennaio 2027. R2 non lo usiamo, ma mostra che i listini cambiano.
- Cloudflare scrive che il piano Free di Workers continuerà a includere D1 per provare e sperimentare. Non è una garanzia sulle quantità.
- Se una quota scende, la conseguenza è un errore o un blocco. Non una fattura, finché non c'è un metodo di pagamento registrato.
- Contromisure: il controllo mensile automatico, una copia periodica di database e foto fuori da Cloudflare, il dominio intestato a Pietro (si può puntare a un altro fornitore).

### Rischi non economici da ricordare

- **Accesso con Google**: se nessuno accede per 6 mesi, Google cancella il client. Basta un accesso ogni tanto. L'email di avviso arriva all'indirizzo di contatto del progetto Google.
- **Controlli automatici di GitHub**: si spengono dopo 60 giorni senza attività nel repository. Si riaccendono con un clic. Finché sono spenti nessuno controlla le quote.
- **Copie di sicurezza**: non vanno lasciate in chiaro su GitHub. Il repository è pubblico e gli artifact sono scaricabili da chiunque abbia un account.

## 6. Budget del regalo

Tetto: **20 € in tutto**, compresi dominio e materiale fisico.

| Voce | Prezzo ufficiale | Con IVA al 22% (calcolo nostro) |
| --- | --- | --- |
| Dominio .it, primo anno | 2,99 € + IVA | 3,65 € |
| Dominio .it, rinnovo annuale | 8,99 € + IVA | 10,97 € |
| Infrastruttura (Cloudflare, Google, GitHub) | 0 | 0 |

- Costo reale del dominio nel primo anno: **3,65 €**. La pagina OVHcloud mostra i prezzi senza IVA. L'aliquota del 22% è un calcolo nostro.
- Restano **16,35 €** per il materiale fisico (stampa di cartolina, fascetta e certificato).
- Il rinnovo cade dodici mesi dopo l'acquisto: **10,97 € all'anno**. Non rientra nel budget del regalo. Va deciso chi lo paga.
- Se si volesse contare anche il primo rinnovo: 3,65 € + 10,97 € = 14,62 €. Resterebbero 5,38 € per il materiale.
- Costo del solo dominio al listino di oggi: circa 47,50 € in 5 anni, circa 102,40 € in 10 anni.
- Al momento dell'acquisto controllare che il totale nel carrello sia 2,99 € + IVA. Togliere ogni opzione aggiunta (hosting, DNS Anycast, email a pagamento). Quali opzioni siano già selezionate nel carrello: non verificato, il carrello non era leggibile.
- `docs/COSTS.md` riporta ancora un tetto di 25 €: va allineato a questo documento.

## 7. Cosa non è stato verificato

- Opzioni preselezionate nel carrello OVHcloud e prezzo dell'opzione DNS Anycast.
- IVA applicata da OVHcloud: la pagina mostra solo "+ IVA".
- Una dichiarazione esplicita di Cloudflare su sospensioni per inattività di Workers, D1 e KV. Nelle pagine lette non ce n'è traccia, né in un senso né nell'altro.
- Comportamento esatto di KV quando lo spazio di 1 GB è pieno, e se 1 GB è decimale o binario.
- Una dichiarazione esplicita di Google sul costo dell'accesso con Google.
- Cosa GitHub considera "attività" per la regola dei 60 giorni.
- Quota di spazio degli artifact nei repository pubblici.
- Esistenza di una copia automatica delle foto su KV.
- Se R2 chiede proprio una carta: la pagina parla di abbonamento e procedura di acquisto.
