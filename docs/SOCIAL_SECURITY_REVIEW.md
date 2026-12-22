# Account personali, amici, ricordi condivisi — revisione di sicurezza

> **Aggiornamento del 22.12.2026.** Il codice regalo scritto a mano è diventato un QR da 160 bit che passa solo i ruoli
> (`GIFT_REDEMPTION.md`). Amicizia e ricordo automatici, `GIFT_PEPPER` e l'importazione della Pastata #001 non esistono più.

Revisione indipendente del server (`worker/`), fatta il 21.12.2026 da un revisore che non aveva scritto il codice, con il mandato di **attaccarlo**: leggere o cambiare i dati di un altro account, salire di ruolo, aggirare blocchi e limiti, consumare le quote gratuite.

Ogni difetto è stato prima dimostrato con una prova automatica che falliva, poi corretto. Le prove restano in `worker/test/hardening.test.ts` (25 prove), perché il difetto non torni.

## Verdetto

- **Nessun difetto critico o grave.** Il revisore non è riuscito a far leggere o modificare a un account i dati di un altro, né a far salire qualcuno di ruolo.
- **Otto difetti medi o minori**, tutti su blocchi, limiti e consumo delle quote. Sei sono corretti per intero, due in parte: ciò che resta è scritto in fondo, senza giri di parole.
- La revisione ha riguardato il **server**. Non ha riguardato in profondità l'interfaccia, la sezione di Seppia con l'AI, né Cloudflare e Google veri (che da qui non si possono provare).

## Che cosa ha retto

| Che cosa | Come è stato provato |
|---|---|
| Ogni lettura del diario è filtrata nel database sull'utente della sessione | Lettura del codice + prove con quattro account |
| Chi gestisce il ricettario non legge diari, foto, amici, liste altrui | `/api/diary`, `/api/photos/<id>`, esportazione, registro: sempre 404 o vuoto |
| Dopo una revoca non funziona più niente | Stesso indirizzo, foto già in cache (ETag), HEAD, caricamento già iniziato: 404 |
| Gare tra richieste simultanee | Blocco durante un caricamento, account eliminato durante un caricamento, accettazione e revoca nello stesso istante: nessun dato resta visibile, nessun byte resta nell'archivio |
| Identità | Sempre dalla sessione, mai da ciò che manda il browser; nessuna rotta elenca gli account |
| Agli altri escono solo username, nome scelto e avatar | Nessuna risposta contiene email o identificativi interni di altri |
| Database | Nessuna interrogazione costruita con testo dell'utente; al massimo 52 parametri e circa 35 interrogazioni per richiesta (i limiti di D1 sono 100 e 50) |
| Accesso, cookie, richieste da altri siti | Come in `docs/M09_SECURITY_AUDIT.md`, invariato |
| Regalo | Il riscatto non trasferisce diario, foto, preferiti o liste di chi lo ha preparato |

## I difetti trovati e che cosa è cambiato

| # | Difetto | Gravità | Correzione | Stato |
|---|---|---|---|---|
| 1 | **Chi è bloccato poteva accorgersene.** «Blocca» rispondeva in modo diverso se l'account esisteva; l'elenco dei bloccati mostrava nome e avatar aggiornati di chi mi aveva bloccato; l'invito a un ricordo aveva due messaggi diversi | Media | «Blocca» risponde sempre allo stesso modo; chi mi ha bloccato non compare nel mio elenco; un solo messaggio per «non esiste», «non è tuo amico», «ti ha bloccato» | Corretto |
| 2 | **Il limite di 120 ricerche al giorno si aggirava** passando da «accetta richiesta» o da «blocca» | Media | «Accetta» conta come una ricerca e risponde sempre con le stesse parole; «blocca» ha un suo limite (60 al giorno) | Corretto. In tutto un account può verificare al massimo 180 username al giorno |
| 3 | **Eliminare l'account e rientrare con lo stesso Google azzerava blocchi e limiti** | Media | Del blocco resta un'impronta non reversibile dell'identità Google (`blocked_identities`); i contatori del giorno restano parcheggiati sotto la stessa impronta e tornano al rientro; i codici regalo sbagliati hanno anche un limite giornaliero (20 per account, 200 per tutto il sito) | Corretto |
| 4 | **Il blocco non valeva dentro il ricordo di una terza persona**: due partecipanti tra cui c'è un blocco si vedevano ancora e si mandavano avvisi | Media/bassa | Nel ricordo condiviso non vedono più l'uno le foto, i voti e il nome dell'altro; niente avvisi tra loro | Corretto |
| 5 | **Aprire il diario leggeva i ricordi di tutto il sito** (15.005 righe lette con 3.000 ricordi altrui e il proprio diario vuoto): un solo account poteva esaurire le letture gratuite del giorno | Media (disponibilità) | Le letture partono dall'elenco dei propri ricordi: con gli stessi dati ora sono meno di 100 righe. Il numero tecnico di un ricordo nuovo si trova con una lettura sola | Corretto per diario e ricordi; vedi «resta» n. 1 |
| 6 | **Il numero tecnico dei ricordi (1–9999 per tutto il sito) si esauriva con 7 account** | Bassa/media | Tetto per account da 1.500 a 600 ricordi; ricordi nuovi da 60 a 30 al giorno | Mitigato; vedi «resta» n. 2 |
| 7 | **Preferiti e raccolte senza tetto** | Bassa/media | 600 modifiche al giorno e 3.000 righe per account | Corretto |
| 8 | **Eliminando un account con più di 20 foto, i byte restavano nell'archivio** finché qualcuno non eliminava un'altra foto | Bassa/media | La pulizia continua da sola, un po' a ogni apertura dell'app di chiunque | Corretto |

Cose minori corrette nella stessa passata:

- Il numero massimo di amici (500) ora vale anche quando l'amicizia nasce accettando una richiesta.
- All'uscita (anche «esci da tutti i dispositivi» ed «elimina account») il server chiede al browser di svuotare la sua cache per il sito: le foto già viste non restano sul disco del dispositivo.
- Eliminando l'account se ne vanno anche l'invito con cui si era entrati nel ricettario (portava l'email) e l'identificativo dal registro delle azioni.

## Che cosa resta, detto chiaramente

1. **Lo spazio foto usato da tutto il sito si ricalcola a ogni caricamento** (una riga letta per ogni foto esistente, tre volte). Con poche centinaia di foto è irrilevante. Con migliaia di foto, una giornata di caricamenti al massimo consentito (800 in tutto il sito) potrebbe esaurire le letture gratuite del database: l'effetto sarebbe il sito che risponde con errori fino a mezzanotte UTC, **senza costi e senza perdita di dati**. I numeri sono in `docs/SOCIAL_COSTS_AND_LIMITS.md`.
2. **Il numero tecnico dei ricordi resta uno solo per tutto il sito: 9.999 in tutto.** È un vincolo della prima versione del database e non si può togliere con una migrazione di sole aggiunte. Per esaurirlo servirebbero almeno 17 account al loro tetto, per almeno 20 giorni ciascuno. Se succedesse, nessuno potrebbe scrivere ricordi nuovi finché non se ne eliminano; quelli esistenti restano.
3. **Un account con accesso valido può consumare le quote gratuite facendo moltissime richieste** (100.000 al giorno per tutto il sito). Vale per qualunque sito sul piano gratuito: l'effetto è il sito fermo fino a mezzanotte UTC, mai una spesa.
4. **Quando un'amicizia finisce, i ricordi già accettati restano condivisi** finché la persona non esce o non viene tolta. È una scelta: per chiudere tutto subito c'è il blocco.
5. **Chi partecipa a un ricordo può dare un voto con un nome qualunque** (i voti sono per nome scritto a mano, come prima). Il voto è segnato come suo e sparisce se esce dal ricordo.
6. **Dieci account possono riempire la coda delle proposte di ricette** (300 in attesa in tutto): le proposte nuove si fermano finché chi gestisce il ricettario non ne smaltisce qualcuna.
7. **Nessuna cifratura «da capo a capo».** Le foto e i ricordi sono protetti dai permessi del server, non da una chiave che conosce solo l'utente: chi amministra l'account Cloudflare può tecnicamente leggere il database e l'archivio. L'app non offre a nessun ruolo un modo per farlo.
8. **Sul sito vero va impostato l'indirizzo ammesso** (`APP_ORIGINS` in `wrangler.jsonc`, ambiente di produzione) quando si collega `www.pastata.it`: è un passo della guida, non automatico.

## Da riprovare con l'infrastruttura vera

- Accesso Google vero con due account diversi sullo stesso telefono (il secondo non deve vedere niente del primo).
- Revoca di un ricordo condiviso con il sito installato sul telefono.
- I limiti giornalieri dopo la mezzanotte UTC.
