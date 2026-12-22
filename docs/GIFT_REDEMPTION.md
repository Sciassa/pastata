# PASTATA?! — il QR che trasferisce la gestione del ricettario

Stato: 22.12.2026. Sostituisce il codice scritto a mano, la cartolina e la scheda «Regalo» del pannello.
Come passa la gestione da Pietro a Seppia: Seppia inquadra un QR, entra con Google, conferma. Non c'è niente da
scrivere e Pietro non deve conoscere la sua email.

> **Il QR è una credenziale.** Chi lo inquadra e conferma con il proprio account Google prende la gestione del
> ricettario. Va trattato come una chiave: non si pubblica, non si manda in chat, non si carica su siti che «leggono»
> o «abbelliscono» i QR, non si mette nel repository. Vale una volta sola.

## 1. Che cosa trasferisce, e che cosa no

| Cambia | Non cambia |
|---|---|
| Chi conferma diventa **proprietario** del ricettario (Pannello) | I diari, le foto, i preferiti e le liste di chiunque |
| Chi lo era prima diventa **collaboratore** | Le amicizie: **nessuna amicizia, richiesta o avviso** parte da sola |
| Gli inviti da proprietario ancora in attesa diventano inviti da collaboratore | I ricordi: **nessun ricordo viene creato o condiviso** |
| Solo chi ha confermato può scrivere *Le ricette di Seppia* | Gli account tecnici (Cloudflare, Google Cloud, GitHub, dominio): `OWNER_HANDOVER.md` |
| Lo username `seppia`, riservato, diventa disponibile a chi ha confermato | |

Per diventare amici ci si cerca per username, come tutti: uno chiede, l'altro accetta.

## 2. Che cosa succede, passo per passo

1. Pietro crea il QR dal suo computer.
2. Seppia lo inquadra: si apre `www.pastata.it`, pagina **Gestione del ricettario**.
3. Se non è entrato, tocca **Accedi con Google**. Il sito ricorda il QR per **30 minuti**, anche attraverso l'accesso.
4. Legge «Con questo account potrai gestire le ricette di PASTATA?!» e vede quale account sta usando
   (**Cambia account** se non è quello giusto).
5. Tocca **Conferma**. Compare «Ora puoi gestire il ricettario.» e si apre la home (un account nuovo sceglie prima
   nome e username).

Fino al punto 5 non è cambiato nulla: aprire la pagina, ricaricarla, l'anteprima di una chat o un programma che visita
il link **non consumano** il QR.

| Messaggio | Che cosa fare |
|---|---|
| «QR non valido.» | Non è un QR di PASTATA?!, oppure è quello di prova usato sul sito vero |
| «La richiesta è scaduta. Inquadra di nuovo il QR.» | Sono passati più di 30 minuti, o il browser ha perso i cookie. Si inquadra di nuovo |
| «Questo QR è già stato usato.» | Il trasferimento è già avvenuto: `gift:status` dice quando |
| «Questo QR non è più valido.» | È stato annullato o sostituito: usare l'ultimo creato |
| «Questo QR è scaduto.» | Crearne uno nuovo |
| «Questo account gestisce già il ricettario.» | È l'account di Pietro (o un altro proprietario): entrare con quello del destinatario. Il QR resta valido |
| «Troppi tentativi. Riprova tra un quarto d'ora.» | Aspettare. Il QR resta valido |

Se il telefono apre il QR dentro un'app (per esempio una chat) e Google rifiuta l'accesso, aprirlo con la fotocamera o
con Chrome.

## 3. I comandi (dal PC di Pietro, PowerShell)

Si lanciano **solo dopo** che il sito vero è pubblicato, il dominio è collegato e Pietro è entrato da proprietario
(`AGGIORNAMENTO_PASTATA_SOCIAL.md`, passi 4–7). Se manca qualcosa il comando si ferma e dice che cosa.

| Comando | Che cosa fa |
|---|---|
| `npm.cmd run gift:qr -- --production` | Crea il QR. Se ce n'è già uno non usato lo annulla, chiedendo di scrivere «nuovo» |
| `npm.cmd run gift:check -- --production` | Rilegge i due file, controlla che aprano l'indirizzo giusto, che la pagina risponda e che il codice sia attivo. **Non lo consuma** |
| `npm.cmd run gift:status -- --production` | Dice se il QR è attivo, usato o annullato |
| `npm.cmd run gift:revoke -- --production` | Annulla il QR non ancora usato, chiedendo di scrivere «annulla» |

In prova, per `gift:qr` e `gift:check`: `-- --preview --url <prova>`. Per gli altri due basta `-- --preview`.

File creati, nella cartella `private\` che git ignora:

- `pastata-qr.png` (circa 2000 pixel, 300 dpi) e `pastata-qr.svg` (vettoriale): nero su bianco, bordo largo.
- in prova si chiamano `pastata-qr-prova.png` e `.svg`: quelli **non** funzionano sul sito vero.

Per la stampa: almeno 3 × 3 cm, senza ritagliare il bordo bianco, niente colori invertiti. Se si passa da un programma
di grafica, usarne uno sul proprio computer, non un sito.

**Provarlo prima di consegnarlo:** si può inquadrare e guardare la pagina quante volte si vuole. Non premere
**Conferma** da un account diverso da quello di Pietro: quello sarebbe il trasferimento vero.

## 4. Se il QR si perde o lo vede qualcun altro

- **Non ancora usato:** `gift:qr` ne crea uno nuovo e il vecchio smette subito di valere. Se per ora non ne serve un
  altro: `gift:revoke`. Poi si cancellano i file vecchi e le stampe.
- **Già usato dalla persona sbagliata:** non si può rifare con un altro QR, il trasferimento avviene una volta sola
  nella vita di un ambiente. Non si perde nessun dato, ma il ruolo si rimette a posto a mano dal database:
  `DISASTER_RECOVERY.md` §2.

## 5. Dietro le quinte

| Momento | Che cosa fa il sistema |
|---|---|
| `gift:qr` | Genera sul PC un codice casuale di 32 caratteri (160 bit), lo mette nell'immagine e registra nel database solo la sua **impronta SHA-256**. Prima di registrarlo rilegge il QR. Il codice non viene mai mostrato né inviato ad altri servizi |
| Il QR | Contiene `https://www.pastata.it/regalo#CODICE`. La parte dopo `#` non viene inviata dal browser quando apre la pagina: non finisce nei registri del server |
| Apertura | La pagina toglie subito il codice dalla barra dell'indirizzo e lo affida al server (`POST /api/gift/hold`), che lo restituisce in un cookie cifrato, non leggibile dalla pagina, valido 30 minuti |
| **Conferma** | `POST /api/gift/redeem`, solo con l'accesso fatto. In **una sola transazione**: QR segnato come usato, ruoli scambiati, inviti adeguati, registro. Se due account confermano insieme, ne passa uno solo |
| Dopo | Il codice non vale più e in quell'ambiente non si possono creare altri QR |

Altre protezioni: in prova i codici hanno un prefisso `TEST` e non valgono sul sito vero; chi ha creato il QR non può
consumarlo; dopo 5 errori in 15 minuti l'account aspetta (40 errori l'ora in tutto il sito). Il codice ha 160 bit: non
si indovina.

Non esiste più un segreto dedicato (`GIFT_PEPPER`): con un codice così lungo l'impronta basta. Se è rimasto
nell'ambiente di prova è innocuo e nessuno lo legge.

Codice: `scripts/ops/gift.ts`, `scripts/lib/gift-qr.ts`, `src/domain/gift-code.ts`, `src/lib/gift-link.ts`,
`src/pages/Gift.tsx`, `worker/routes/gift.ts`, `worker/lib/gift.ts`. Prove: `worker/test/gift.test.ts`,
`scripts/lib/gift-qr.test.ts`. I risultati sono in `SOCIAL_TEST_REPORT.md`.
