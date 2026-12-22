# PASTATA?! — M10: Le ricette di Seppia (architettura)

Come funzionano la sezione personale di Seppia, l'editor e la riscrittura del procedimento, e cosa è cambiato nel
catalogo. Per la parte AI in dettaglio: `docs/M10_AI_REWRITE.md`. Costi: `docs/M10_COSTS.md`. Prove:
`docs/M10_TEST_REPORT.md`. Il resto dell'infrastruttura (Worker, D1, KV, accesso Google, regalo) è in
`docs/M09_ARCHITECTURE.md` e non è cambiato.

## 1. Il catalogo non ha più un numero massimo

Il 215 era il tetto per la preparazione iniziale del regalo, non un limite per il futuro. È stato tolto da sito,
server, pubblicazione, automatismi e test; non è stato sostituito da un altro numero.

| Prima (M09.1) | Adesso |
|---|---|
| Il server contava le ricette attive e rifiutava la 216ª | `writeRecipe` scrive e basta; restano le regole sugli identificativi |
| La pubblicazione «prenotava» l'elenco delle ricette di base (`catalog_lists`) | La pubblicazione controlla solo che il catalogo nuovo non riusi l'identificativo di una ricetta creata nell'app (`idClashes`) |
| Il sito archiviava le ricette «in eccesso» | `reconcile` non archivia nulla per numero |
| Il pannello mostrava «posti liberi» e bloccava a catalogo pieno | Mostra solo quante ricette sono attive |
| `catalog:check` e la pubblicazione mensile avevano il tetto | Nessun tetto; restano tutti i controlli di qualità |

Restano: identificativi unici, distinzione fra ricette di base e ricette create nell'app, archiviazione ed
eliminazione, riferimenti del diario e dei preferiti alle ricette tolte, registro delle azioni, ritorno alla
versione precedente, validazione dei contenuti. La tabella `catalog_lists` (migrazione 0002) resta nel database,
vuota e inutilizzata: toglierla sarebbe una migrazione non compatibile con la versione precedente.

I limiti che esistono ancora sono quelli veri dell'infrastruttura gratuita (dimensione del database, richieste al
giorno) e quelli sulle singole ricette (lunghezza dei campi, numero di ingredienti e passaggi): §8.

## 2. Chi è Seppia, per il server

**È Seppia l'account che ha confermato il QR del trasferimento** (`GIFT_REDEMPTION.md`; qui sotto «riscatto»). Il server lo legge da `gift_codes.redeemed_by`
(`worker/lib/authz.ts`: `seppiaUserId`, `isSeppia`, `requireSeppia`). Non conta il ruolo, non conta il nome, non
conta l'email, non conta chi è entrato per primo.

- Nessun indirizzo email è scritto nel codice o nella configurazione: Pietro non deve conoscere l'email di Seppia.
- L'identificativo è quello interno dell'utente, legato all'identificativo stabile che Google assegna all'account
  (`google_sub`) e verificato dal server a ogni accesso. Niente di ciò che arriva dal browser lo può cambiare.
- **Prima del riscatto nessuno è Seppia.** Pietro, anche da proprietario, riceve 403 su tutte le rotte personali.
- **Dopo il riscatto** chi ha riscattato è Seppia (e proprietario); Pietro diventa collaboratore, come in M09.
- Se Seppia nomina un altro proprietario dal pannello, quello resta un proprietario qualunque: non diventa Seppia.
- Le rotte generiche del catalogo (`/api/catalog/recipes`) rifiutano di toccare una ricetta con `author = 'seppia'`
  e di assegnare quel valore: il badge non si può «prendere» da lì, nemmeno da proprietario.
- `/api/me` risponde `seppia: true|false`: serve al sito solo per mostrare o nascondere i pulsanti. I permessi veri
  sono sul server, rotta per rotta.

Casi particolari, tutti coperti da test (`worker/test/seppia.test.ts`):

| Caso | Cosa succede |
|---|---|
| Google cancella le credenziali e si ricollega il profilo (`npm run account:relink`) | Il profilo interno resta lo stesso: Seppia resta Seppia e ritrova bozze e ricette |
| Seppia elimina il proprio account dal sito | Le ricette pubblicate restano visibili a tutti; nessuno eredita i poteri di Seppia dal sito |
| Seppia passa a un account Google del tutto diverso | Dal sito il nuovo account non diventa Seppia. Lo può spostare solo chi gestisce il database, con il comando di `docs/GOOGLE_OAUTH_RECOVERY.md` §6; il quaderno resta com'era |
| Ripristino completo da backup | L'associazione viaggia con il backup: rientrando con lo stesso account Google, Seppia è di nuovo Seppia |

### Privilegi tecnici inevitabili

Chi possiede l'account Cloudflare (oggi Pietro) può, per forza di cose, leggere e modificare il database con gli
strumenti di Cloudflare: è il proprietario della macchina su cui gira il sito. Questo non passa dall'applicazione,
non è una funzione del sito e non esiste nessuna «porta di servizio» nel codice. Si chiude trasferendo l'account
Cloudflare a Seppia (`docs/OWNER_HANDOVER.md` §2). Lo stesso vale per chi controlla il repository: può pubblicare
una versione diversa del sito, ma solo con le credenziali Cloudflare.

## 3. Dati

Migrazione `worker/migrations/0004_seppia.sql` (solo aggiunte, compatibile con la versione precedente).

| Dove | Cosa contiene | Chi lo legge |
|---|---|---|
| `recipes` (colonna nuova `author`) | La versione **pubblicata** di ogni ricetta personale, con `author = 'seppia'` | Tutti, da `GET /api/catalog/rows` |
| `seppia_recipes` | Il quaderno privato: bozza in corso, racconto originale, ultima riscrittura proposta, numero, revisione, se è ancora l'esempio, se è stata eliminata | Solo Seppia, da `/api/seppia/*` |
| `ai_usage` | Contatori giornalieri della riscrittura: richieste, token, consumo stimato, esito. **Mai il testo** | Solo Seppia (`GET /api/seppia/ai`) |
| `catalog_rev` | Un contatore che aumenta a ogni modifica di `recipes` (lo aggiornano dei trigger) | Il server, per rispondere «non è cambiato nulla» |

Le ricette personali hanno numeri da 10001 in su, così non si confondono con le 213 di base. Un numero non viene
mai riusato, nemmeno dopo un'eliminazione.

### Ciclo di vita

```
bozza privata ──pubblica──▶ pubblicata ──archivia──▶ archiviata ──ripristina──▶ pubblicata
      │                         │                        │
      └──────────elimina────────┴────────elimina─────────┘──▶ eliminata (resta solo il segno)
```

- **Bozza**: esiste solo in `seppia_recipes`. Si salva anche incompleta. Non compare in nessuna risposta pubblica.
- **Pubblicata**: il server costruisce la ricetta dalla bozza (`buildPersonal`), la valida con lo stesso schema
  delle altre e la scrive in `recipes`. Da quel momento è nel catalogo di tutti, senza deploy.
- **Modifica di una ricetta pubblicata**: le modifiche restano nella bozza privata finché Seppia non preme
  «Pubblica le modifiche». Si possono anche buttare («Annulla le modifiche»).
- **Archiviata**: esce da catalogo, sezione, ricerca ed estrazione; si può ripristinare.
- **Eliminata**: la riga pubblica resta come segnaposto vuoto (`status: 'deleted'`, senza contenuto). Serve a due
  cose: le pastate del diario che la citano non si rompono, e la ricetta **non può tornare** a un aggiornamento
  successivo.
- **Indirizzo**: nasce dal titolo alla prima pubblicazione (`/ricette/<titolo>-<codice>`) e poi non cambia più,
  anche se il titolo cambia: i link già condivisi restano validi.

### Due dispositivi aperti insieme

Ogni salvataggio dichiara da quale revisione parte. Se nel frattempo la ricetta è cambiata altrove, il server
risponde «conflitto» e non sovrascrive nulla; l'editor lo dice e propone di ricaricare. Una risposta dell'AI
arrivata dopo che il racconto è stato modificato non viene applicata.

## 4. Rotte nuove

Tutte passano da `requireSeppia`. Ognuna ha il suo test contro ogni tipo di account (senza accesso, non invitato,
membro, collaboratore, proprietario iniziale, altro proprietario).

| Rotta | Cosa fa |
|---|---|
| `GET /api/seppia/recipes` | Elenco del quaderno (bozze comprese) |
| `POST /api/seppia/recipes` | Nuova bozza vuota |
| `GET /api/seppia/recipes/:id` | Una ricetta del quaderno: bozza, racconto originale, proposta in sospeso |
| `PUT /api/seppia/recipes/:id` | Salva la bozza (con revisione) |
| `POST /api/seppia/recipes/:id/publish` | Pubblica la bozza |
| `POST /api/seppia/recipes/:id/discard` | Butta le modifiche non pubblicate |
| `POST /api/seppia/recipes/:id/status` | Archivia, ripristina, elimina |
| `POST /api/seppia/recipes/rewrite` | «Riscrivi in stile PASTATA?!» |
| `GET /api/seppia/ai` | Se l'aiutante è attivo e quanto è stato usato oggi |

Pubblico, senza accesso: `GET /api/catalog/rows` (già esistente) ora porta anche le ricette personali pubblicate.
Non contiene email, identificativi Google, sessioni, bozze, racconti originali, proposte dell'AI o storico.

## 5. Sito

- **Pagina `/le-ricette-di-seppia`** (`src/pages/SeppiaRecipes.tsx`): pubblica. Titolo, mascotte, sottotitolo,
  conteggio vero, ricerca, filtri, ordinamento, card. Si raggiunge dalla home e dal catalogo; la barra in basso sul
  telefono non ha voci in più. Solo Seppia vede «Scrivi una ricetta» e, sotto, il proprio quaderno con le bozze.
- **Badge «Ricetta di Seppia»** (`SeppiaBadge` in `src/components/Brand.tsx`): piccola mascotte disegnata, niente
  emoji né immagini esterne. Compare su card, scheda, estrazione, preferiti, diario, Hall of Fame. Nelle card
  strette diventa «di Seppia» per non coprire nulla.
- **Filtro «Le ricette di Seppia»** (gruppo Provenienza) in catalogo ed estrazione: si accende e si spegne, di base si vedono tutte.
- **Editor** (`src/pages/SeppiaEditor.tsx`): sei passi (La ricetta, Ingredienti, Procedimento, Tempi e voti, Da
  bere e disegno, Anteprima). I campi sono gli stessi dell'editor del pannello (`src/components/RecipeFields.tsx`):
  una sola logica, due schermate.
- **Valori calcolati o scelti a mano**: tempo, costo, difficoltà, allergeni e diete nascono da ingredienti e
  passaggi. Se Seppia ne cambia uno, quel valore resta «scelto a mano» e non viene più ricalcolato in silenzio; un
  pulsante lo riporta al calcolo. Se un allergene tolto a mano è evidente dagli ingredienti, l'editor avvisa.
  Nessun valore nutrizionale viene calcolato o inventato.
- **Provenienza in scheda**: «Ricetta originale di Seppia». Niente fonte esterna, niente «verificata sulla fonte»,
  niente fascia di prezzo documentata: sono controlli che valgono per il ricettario originale e non vengono né
  indeboliti né simulati per le ricette personali.
- **Porzioni**: una ricetta personale scala da 1 a 8 persone come le altre (stesso motore). L'editor avvisa se un
  passaggio contiene una dose fissa, che non seguirebbe il numero di persone.

## 6. La ricetta di esempio

Una sola: «Spaghetti aglio, olio e peperoncino», completa e cucinabile, definita in
`src/domain/personal-example.ts`. Sta nel database (non fra le 213 statiche), con la scritta «Una ricetta di esempio
per iniziare il tuo ricettario.» e senza attribuirne l'invenzione a Seppia.

- La inserisce la migrazione, una volta sola (`INSERT OR IGNORE`).
- Prima del riscatto nessuno può modificarla. Dopo, Seppia la può modificare (e allora smette di essere «di
  esempio»), archiviare o eliminare.
- Eliminata, non torna: né al prossimo aggiornamento, né riapplicando la migrazione, né dopo un ripristino.
- Con lei il sito mostra 213 + 1 ricette; il numero in pagina è sempre contato, mai scritto a mano.

## 7. Backup e ripristino

`npm run backup:export` ora include `seppia_recipes` (quaderno, bozze, racconti originali, stato dell'esempio) oltre
a `recipes` (versioni pubblicate) e a `gift_codes` (chi è Seppia). Restano fuori sessioni, tentativi sul codice
regalo, contatori dell'AI e segreti. Il backup contiene bozze private: sta in `private/`, mai nel repository.

`npm run backup:restore` su un database nuovo:

- un database appena creato contiene già la ricetta di esempio: non conta come «dato esistente»;
- l'esempio torna nello stato che aveva nel backup (intatto, modificato o eliminato): non raddoppia e non risorge;
- numeri e indirizzi delle ricette restano gli stessi; il prossimo numero libero riparte da dopo l'ultimo usato;
- le bozze restano private; i riferimenti del diario restano validi;
- un secondo ripristino sullo stesso database viene rifiutato;
- un backup fatto prima di M10 si ripristina comunque (l'esempio resta quello nuovo).

Verificato con un database vero in locale e con `worker/test/backup.test.ts` (una pubblicata, una bozza, una
archiviata, esempio eliminato, una pastata che cita la ricetta pubblicata).

## 8. Crescita: cosa regge e fin dove

Misure in `docs/M10_TEST_REPORT.md` §5. In breve:

- Ogni ricetta aggiunta pesa circa 3,3 KB nella risposta del server.
- Il sito chiede l'elenco con un'«impronta»: se nulla è cambiato il server legge **una riga** e risponde vuoto.
- Le card si disegnano 12 alla volta (catalogo, sezione di Seppia, elenco del pannello).
- Fino a qualche centinaio di ricette aggiunte non cambia nulla di percepibile. A 1.000 aggiunte le prime card
  arrivano in circa 2 secondi su un telefono lento simulato.
- Oltre circa 1.400 ricette aggiunte la copia locale per l'uso offline non entra più nello spazio del browser: il
  sito funziona, ma riscarica l'elenco a ogni visita e offline mostra solo le 213 di base. A 5.000 l'elenco pesa
  16,5 MB. Il passo successivo, se mai servisse, è un elenco leggero per le card con la scheda scaricata a
  richiesta: non è stato costruito perché oggi sarebbe solo complessità.
- Limiti gratuiti di Cloudflare: una visita senza novità costa 1 riga letta su 5 milioni al giorno; il database può
  arrivare a 500 MB (a 3,3 KB per ricetta, più le bozze, sono decine di migliaia di ricette).

Limiti sulle singole ricette (protezione da abusi, non tetti al catalogo): racconto fino a 4.000 caratteri, fino a
45 ingredienti e 24 passaggi, passaggi fino a 700 caratteri.

## 9. Demo e ambienti

| Ambiente | Ricette di Seppia | Riscrittura |
|---|---|---|
| Demo su GitHub Pages | Nel browser (IndexedDB), con la persona «Seppia» scelta dal menu demo | Solo la sistemazione automatica, dichiarata: «Nella versione demo l'aiutante non c'è» |
| Locale (`npm run dev:stack`) e test | D1 locale, accesso finto | Sistemazione automatica (il collegamento AI non è dichiarato) |
| Prova e produzione su Cloudflare | D1 | Workers AI, se il collegamento è attivo e la quota non è finita |

La demo non contiene credenziali, non chiama l'API e non espone nessun servizio AI.
