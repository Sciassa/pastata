# Account personali: costi e limiti

Verificato sulle pagine ufficiali di Cloudflare il **21 dicembre 2026**. Tutto resta sul **piano gratuito**: nessuna
carta, nessun servizio nuovo, nessuna fatturazione a consumo. Sul piano gratuito superare un limite produce un
**errore**, mai un addebito.

## 1. I limiti ufficiali che contano

| Servizio | Limite gratuito | Che cosa succede oltre | Fonte |
|---|---|---|---|
| Workers | 100.000 richieste al giorno (azzeramento a mezzanotte UTC) | errore 1027 fino al giorno dopo | [limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Workers | 10 ms di CPU per richiesta · 50 sottorichieste | la richiesta fallisce | idem |
| Workers, file statici | richieste **gratuite e illimitate** | — | [pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| D1 | 500 MB per database · 5 GB per account | non si inseriscono nuovi dati | [limits](https://developers.cloudflare.com/d1/platform/limits/) |
| D1 | 5 milioni di righe lette e 100.000 scritte al giorno | le interrogazioni danno errore fino al giorno dopo | [pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| D1 | 50 interrogazioni per richiesta (un `batch` conta uno) · 100 parametri per interrogazione | la richiesta fallisce | limits |
| D1 | Time Travel: 7 giorni | — | limits |
| KV | **1 GB in tutto l'account** | non si scrive più | [limits](https://developers.cloudflare.com/kv/platform/limits/) |
| KV | 100.000 letture · **1.000 scritture** · 1.000 cancellazioni · 1.000 elenchi al giorno | le operazioni di quel tipo danno errore | [pricing](https://developers.cloudflare.com/kv/platform/pricing/) |
| R2 (non usato) | 10 GB, 1 milione di scritture e 10 milioni di letture al mese | — | [pricing](https://developers.cloudflare.com/r2/pricing/) |

R2 avrebbe dieci volte lo spazio di KV, ma va attivato come abbonamento a consumo: la pagina dei prezzi non dice se
serve registrare un metodo di pagamento, e per regola di progetto non si attiva nulla che possa generare addebiti.
**Non è stato attivato.** Se un giorno lo spazio non bastasse, è la strada da valutare (con la tua autorizzazione).

## 2. Come il sito resta dentro i limiti

| Rischio | Protezione nel codice |
|---|---|
| Un account riempie lo spazio di tutti | **40 MB per account** (`PHOTO_USER_LIMIT_BYTES`), verificati nella stessa istruzione che registra la foto: due caricamenti simultanei non superano la soglia |
| Lo spazio totale finisce | soglia a **900 MB** (mai oltre 950): si sospendono solo i nuovi caricamenti, con un messaggio chiaro. Ricette, diario, foto già salvate, amici continuano a funzionare |
| Le 1.000 scritture KV al giorno | al massimo **80 foto al giorno per account** e **800 in tutto il sito**; oltre, il caricamento risponde «riprendono domani» |
| Foto pesanti | compressione sul dispositivo, massimo 500 KB e 4096 px; il server rifiuta formati diversi da WebP e JPEG e le foto con metadati EXIF/GPS |
| Foto senza più un ricordo | ogni riga cancellata lascia la sua chiave in una coda; i byte vengono tolti subito dopo e la coda si riprende da sola |
| Script che cercano account | 120 ricerche di username al giorno per account (contano anche «chiedi» e «accetta» l'amicizia) e 60 blocchi; solo username esatto, nessun elenco |
| Limiti aggirati eliminando l'account | i contatori del giorno e i blocchi ricevuti seguono l'identità Google, non l'account: chi elimina e rientra li ritrova |
| Richieste di amicizia a raffica | 30 al giorno, 50 in attesa, 500 amici |
| Inviti e ricordi a raffica | 60 invii di inviti e 30 ricordi nuovi al giorno; 600 ricordi per account e 12 persone per ricordo |
| Preferiti e raccolte | 600 modifiche al giorno e 3.000 righe per account |
| Codici del QR provati a caso | 5 errori ogni quarto d'ora per account, 20 al giorno per account, 200 al giorno in tutto il sito; chi ha il codice giusto passa sempre |
| Proposte di ricette | 20 al giorno e 30 in attesa per account; 300 in attesa in tutto |
| Lista della spesa sincronizzata | 32 KB per lista; 600 salvataggi al giorno per account |
| Notifiche | nessun controllo periodico: il numero dei non letti arriva insieme a `/api/me`, cioè quando si apre o si riprende l'app |
| Limite di 50 interrogazioni per richiesta | il diario si legge sempre in 4 interrogazioni (un solo `batch`), qualunque sia il numero di ricordi; l'operazione più pesante (invitare 12 persone) ne usa circa 30 |
| Letture del database che crescono con il sito | il diario legge solo le righe di chi lo apre (misurato: meno di 100 righe con 3.000 ricordi di altri nel database). Resta un'eccezione: lo spazio foto, qui sotto |

I contatori giornalieri stanno nella tabella `rate_counters` (solo numeri) e quelli dei giorni passati si cancellano
da soli.

## 3. Stime per numero di persone

Ipotesi dichiarate, volutamente abbondanti: una persona **attiva** apre l'app una volta al giorno; una sessione fa
circa **40 richieste all'API** (i file del sito non contano), legge circa **500 righe** e ne scrive **20**; una
persona ha in media **10 foto da 300 KB** (3 MB) e ne guarda 20 al giorno. Si suppone che **metà** degli iscritti sia
attiva ogni giorno, che per un ricettario è molto (nella riga da 2 persone, entrambe).

| Iscritti | Richieste API al giorno (limite 100.000) | Righe lette (5.000.000) | Righe scritte (100.000) | Letture KV (100.000) | Foto archiviate (900 MB utili) |
|---:|---:|---:|---:|---:|---:|
| 2 | 80 · 0,1% | 1.000 · 0,02% | 40 · 0,04% | 40 · 0,04% | 6 MB · 0,7% |
| 10 | 200 · 0,2% | 2.500 · 0,05% | 100 · 0,1% | 100 · 0,1% | 30 MB · 3% |
| 50 | 1.000 · 1% | 12.500 · 0,3% | 500 · 0,5% | 500 · 0,5% | 150 MB · 17% |
| 100 | 2.000 · 2% | 25.000 · 0,5% | 1.000 · 1% | 1.000 · 1% | 300 MB · 33% |
| 500 | 10.000 · 10% | 125.000 · 2,5% | 5.000 · 5% | 5.000 · 5% | **1.500 MB · oltre il limite** |

Lettura della tabella:

- **Fino a 100 persone** tutto resta sotto un terzo di ogni limite, anche con ipotesi abbondanti.
- **Lo spazio per le foto è il primo limite che si incontra.** Con 10 foto a testa si arriva a circa 300 persone;
  se tutti riempissero i loro 40 MB basterebbero 22 persone. In quel momento non si rompe nulla: si sospendono i
  nuovi caricamenti e il Pannello lo segnala da prima (avviso al 70%, avviso evidente all'85%).
- Le leve disponibili senza spendere, nell'ordine: abbassare `PHOTO_USER_LIMIT_BYTES`; svuotare l'ambiente di prova
  (`npm run storage:clean-preview`), che divide lo stesso gigabyte; solo dopo, e solo con autorizzazione, valutare R2.
- Le **1.000 scritture KV al giorno** limitano i caricamenti a 800 foto al giorno in tutto il sito: irraggiungibile
  per decine di persone, possibile per centinaia nello stesso giorno. L'effetto è «riprendi domani».

Sono stime: i consumi veri si leggono su Cloudflare → *Workers & Pages → pastata → Metrics*, *D1 → pastata → Metrics*
e *KV → pastata-foto*, e con `npm run storage:audit -- --production`.

## 4. Limiti del progetto, dichiarati

- **9.999 ricordi in tutto il sito.** Il numero tecnico di una pastata (`diary_entries.number`) è nato unico in tutta
  la tabella, tra 1 e 9999, quando il diario era uno solo. Oggi ogni persona ha la sua numerazione (`seq`) e il
  numero tecnico lo assegna il server (il successivo al più alto; arrivati in fondo, il primo buco libero), ma il tetto complessivo resta. Raggiunto, chi prova a
  scrivere un ricordo nuovo riceve «per ora non possiamo conservare altri ricordi»; il resto funziona. Per toglierlo
  serve ricostruire la tabella (una migrazione **non** «solo aggiunte», da fare con calma e con un backup): è
  previsto, non è urgente — a 20 ricordi a testa sono 500 persone. Perché nessuno lo consumi apposta, un account
  può scrivere 30 ricordi al giorno e tenerne 600: servirebbero almeno 17 account, per almeno 20 giorni ciascuno. Quanti ce ne sono:
  `npx wrangler d1 execute DB --env production --remote --command "SELECT count(*) FROM diary_entries"`.
- **Lo spazio foto di tutto il sito si ricalcola a ogni caricamento**: una riga letta per ogni foto esistente, tre
  volte. Con 300 foto in tutto, una giornata al massimo dei caricamenti consentiti (800) legge 720.000 righe: il 14%
  della quota. Con 2.000 foto ne leggerebbe 4,8 milioni: il limite. È un caso estremo (800 caricamenti in un giorno
  con l'archivio già pieno per due terzi) e l'effetto sarebbe il sito in errore fino a mezzanotte UTC, senza costi e
  senza perdita di dati. Il rimedio, se mai servisse, è tenere il totale in un contatore: una migrazione di sole aggiunte.
- **Nessun numero massimo di account.** Il limite reale è lo spazio delle foto, come sopra.
- **Prova e sito vero dividono** il gigabyte di KV e le quote giornaliere dell'account Cloudflare.
- **Nessuna notifica push**, nessuna email: gli avvisi sono solo dentro l'app.

## 5. Costi

| Voce | Costo |
|---|---|
| Cloudflare Workers, D1, KV, DNS, certificato | 0 € |
| Google (accesso) | 0 € |
| Dominio `pastata.it` | quello già pagato a OVHcloud, rinnovo annuale |
| Questo aggiornamento | 0 € |
