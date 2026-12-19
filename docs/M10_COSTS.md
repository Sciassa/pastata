# PASTATA?! — M10: costi e consumi

In breve: **M10 non aggiunge nessun costo.** La riscrittura usa Workers AI dentro la quota gratuita dell'account
Cloudflare che già ospita il sito; le ricette di Seppia stanno nel database che c'è già. Nessun acquisto, nessun
abbonamento, nessuna carta. Il quadro generale dei costi resta quello di `docs/M09_COSTS_AND_LIMITS.md`.

Ogni numero qui sotto è marcato: **ufficiale** (letto sui documenti di Cloudflare il 19.12.2026), **misurato** (da
noi, in locale) o **stimato** (calcolato, non misurato). Nessuna chiamata vera a Workers AI è stata fatta.

## 1. Workers AI

| Dato | Valore | Tipo |
|---|---|---|
| Quota gratuita | 10.000 Neurons al giorno, per tutto l'account | ufficiale |
| Oltre la quota, sul piano gratuito | Le chiamate falliscono (errore 3036) fino al giorno dopo. Nessun addebito possibile | ufficiale |
| Prezzo oltre la quota | Esiste solo con il piano Workers Paid (0,011 $ ogni 1.000 Neurons), che **non** si attiva | ufficiale |
| Gemma 4 26B (modello predefinito) | 9.091 Neurons per milione di token in ingresso, 27.273 in uscita | ufficiale |
| GLM-4.7-Flash | 5.500 / 36.400 | ufficiale |
| Llama 3.3 70B fast | 26.668 / 204.805 | ufficiale |

### Quanto consuma una riscrittura (stime)

I token in ingresso sono calcolati sui messaggi veri che il server costruisce (regole, due esempi, ricetta,
racconto), a circa 3,6 caratteri per token. I token in uscita sono un'ipotesi: una risposta di 4–6 passaggi. Il
caso «lungo» usa il massimo che il server concede (1.100 token).

| Racconto | Token in ingresso | Token in uscita | Gemma 4 26B | GLM-4.7-Flash | Llama 3.3 70B |
|---|---|---|---|---|---|
| Corto (circa 160 caratteri) | 1.876 | 180 | 22 Neurons | 17 | 87 |
| Medio (circa 330 caratteri) | 1.924 | 320 | 26 | 22 | 117 |
| Lungo (4.000 caratteri, il massimo) | 2.935 | 1.100 | 57 | 56 | 304 |

### Al giorno, con il modello predefinito (stime)

| Uso | Consumo | Quota gratuita usata |
|---|---|---|
| 1 ricetta al giorno (media) | circa 26 Neurons | 0,3% |
| 10 ricette al giorno (media) | circa 260 | 2,6% |
| 30 ricette al giorno (media) | circa 790 | 7,9% |
| 30 ricette lunghe, ognuna riprovata una volta | circa 3.400 | 34% |
| Caso peggiore concesso dal sito: 60 richieste lunghe | circa 3.400 (6.800 se ogni risposta fosse illeggibile e ritentata) | 34% (68%) |

L'uso reale previsto è di qualche ricetta al mese. Anche scegliendo il modello più caro dei tre, 10 ricette al
giorno resterebbero intorno al 12% della quota.

### Cosa impedisce un consumo anomalo

- La riscrittura parte solo da un pulsante, solo per Seppia, una richiesta alla volta, con 3 secondi di pausa.
- Massimo 60 richieste al giorno; ci si ferma comunque quando il consumo stimato del giorno arriva a 8.000 Neurons.
- Un solo secondo tentativo automatico: se la risposta era illeggibile o se il modello ha rifiutato il formato richiesto.
- La stessa richiesta ripetuta senza cambiare nulla non richiama il modello.
- Il procedimento approvato si salva e non si rigenera mai. Nessuna chiamata durante navigazione, salvataggi
  automatici, modalità cucina, lettura pubblica o pubblicazione del sito.
- `AI_REWRITE = "off"` spegne tutto (`docs/M10_AI_REWRITE.md` §11).

### Dove vedere il consumo

- Sul sito, da Seppia: `https://www.pastata.it/api/seppia/ai` (richieste e consumo **stimato**, oggi e ultimi 30 giorni).
- Sul sito di Cloudflare: *AI → Workers AI* (consumo **vero** dell'account).

## 2. Database (D1) e richieste

| Dato | Valore | Tipo |
|---|---|---|
| Peso di una ricetta nella risposta del server | circa 3,3 KB | misurato |
| Spazio gratuito del database | 500 MB | ufficiale |
| Righe lette al giorno, gratis | 5.000.000 | ufficiale |
| Righe lette per una visita senza novità | 1 | misurato |
| Righe lette per una visita dopo una modifica | 1 + una per ricetta aggiunta o modificata nell'app | misurato |
| Scritture per salvare una bozza | poche righe (bozza, contatore di versione, registro) | stimato |
| Richieste al Worker gratis al giorno | 100.000 | ufficiale |

Con 100 ricette di Seppia e 50 visite al giorno, di cui 5 dopo una modifica: circa 550 righe lette al giorno, lo
0,01% della quota (stimato). Lo spazio occupato da 1.000 ricette personali, bozze comprese, è nell'ordine di 10 MB
su 500 (stimato).

## 3. Cosa potrebbe far nascere un costo

| Situazione | Può succedere da solo? | Come si evita |
|---|---|---|
| Passare a Workers Paid | No: serve una scelta esplicita e una carta | Non farlo |
| Aggiungere una carta all'account Cloudflare | No | Non serve a nulla di ciò che il sito usa |
| Attivare AI Gateway con crediti, o un fornitore AI esterno | No: il codice non lo prevede | Non farlo |
| Cloudflare cambia o toglie la quota gratuita di Workers AI | Possibile in futuro | L'aiutante andrebbe «in pausa» e resterebbe la scrittura a mano; nessun addebito senza un piano a pagamento |
| Cloudflare ritira il modello predefinito | Possibile in futuro | Errore riconosciuto, aiutante «in pausa»; si cambia `AI_MODEL` |

## 4. Cosa non è stato verificato

- Il consumo vero di una riscrittura (i Neurons contati da Cloudflare) e i token in uscita reali.
- Che attivare Workers AI su un account gratuito non richieda passaggi in più.
- Le regole ufficiali sono quelle lette il 19.12.2026: possono cambiare.
