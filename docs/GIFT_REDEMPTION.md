# PASTATA?! — il codice regalo e il passaggio di proprietà

Come Seppia riceve PASTATA?! senza che Pietro debba conoscere la sua email. Stato: 17.12.2026.
Provato in locale (test dell'API e prove nel browser con due account finti); non ancora con account Google veri.

## 1. Cosa c'è sulla cartolina

- Un **QR** che apre `https://www.pastata.it/regalo`. Il QR contiene solo l'indirizzo: il codice non è nel QR.
- Il **codice**, scritto a mano o stampato in locale: quattro gruppi di cinque caratteri, per esempio
  `K7QW2-9MHTX-4BPLC-8DFRV` (questo è un esempio inventato). Usa lettere maiuscole e cifre, senza `0`, `O`, `1`, `I`.

## 2. Cosa fa Seppia (2 minuti)

1. Inquadra il QR. Si apre la pagina del regalo.
2. Tocca **Accedi con Google** e sceglie il suo account.
3. Scrive il codice della cartolina. Minuscole, spazi e trattini non contano.
4. Tocca **Scarta il regalo**. Da quel momento è il proprietario di PASTATA?!: diario, pannello, catalogo.
5. Il sito propone di mettere PASTATA?! sulla schermata Home del telefono.

Se chiude la pagina dopo l'accesso e prima del codice non succede nulla: riapre `/regalo` e continua.

## 3. Cosa succede dietro

| Momento | Cosa fa il sistema |
|---|---|
| Pietro crea il codice (Pannello → Regalo) | Il Worker genera 20 caratteri casuali (circa 100 bit), li mostra **una volta** e salva in D1 solo il loro HMAC-SHA256 con `GIFT_PEPPER`, un segreto che esiste solo nel Worker. Un eventuale codice precedente non usato viene annullato |
| Seppia invia il codice | Il Worker calcola lo stesso HMAC e cerca la riga. In **una sola transazione**: segna il codice come usato, rende Seppia proprietario, rende collaboratore chi era proprietario, trasforma in «collaboratore» gli inviti da proprietario non ancora accettati, scrive il registro |
| Dopo | Il codice non vale più. Non si possono creare altri codici: il regalo si scarta una volta sola |

Garanzie, ognuna con un test in `worker/test/gift.test.ts`:

- due invii nello stesso istante: ne passa uno solo;
- lo stesso account che tocca due volte: resta un solo proprietario, nessun errore;
- chi ha creato il codice non può usarlo (così Pietro non lo consuma per sbaglio);
- un codice di prova (inizia con `TEST-`) non vale in produzione;
- c'è sempre almeno un proprietario, anche se qualcosa fallisse a metà;
- diario, foto e ricette restano dove sono: cambia solo chi comanda.

## 4. Messaggi che Seppia può vedere

| Situazione | Messaggio | Cosa fare |
|---|---|---|
| Codice sbagliato | «Il codice non è giusto. Controlla la cartolina e riprova.» con i tentativi rimasti | Ricontrollare i caratteri |
| 5 errori in 15 minuti | «Troppi tentativi. Aspetta un quarto d'ora e riprova con calma.» | Aspettare |
| Codice già usato da un altro account | «Questo regalo è già stato scartato.» | Vedi §6 |
| Codice annullato | «Questo codice non è più valido. Chiedi a chi ti ha fatto il regalo.» | Pietro ne crea uno nuovo |
| Codice scaduto | «Questo codice è scaduto. Chiedi a chi ti ha fatto il regalo.» | Pietro ne crea uno nuovo |
| Regalo non ancora pronto | «Il regalo non è ancora pronto.» | Pietro non ha ancora creato il codice o configurato i segreti |

Il limite di 40 errori all'ora tra tutti gli account ferma solo i codici sbagliati: chi ha quello giusto passa.

## 5. Cosa fa Pietro

| Quando | Dove | Cosa |
|---|---|---|
| Prova generale | Ambiente di prova | Crea un codice `TEST-…`, lo riscatta con un secondo account Google (`OPERAZIONI_PIETRO.md` A8) |
| Prima di partire | Sito vero → Pannello → Regalo | **Crea il codice regalo**, lo scrive subito sulla cartolina. Non lo prova |
| Controllo | PC | `npm run gift:status -- --production` → «ATTIVO, in attesa di essere usato» |
| Codice perso o visto da altri | Pannello → Regalo, oppure `npm run gift:revoke -- --production` | Crea un codice nuovo: il vecchio smette di valere |
| Cartolina | PC | `npm run print:postcard -- --url https://www.pastata.it/regalo` |

Non esiste un comando che mostri il codice: non è salvato da nessuna parte.

## 6. Se qualcosa va storto

| Problema | Soluzione |
|---|---|
| Seppia ha perso la cartolina prima di usarla | Pietro crea un codice nuovo dal pannello e glielo dice a voce |
| Il regalo è stato scartato dall'account sbagliato (per esempio un secondo account di Seppia) | Quell'account è proprietario: dal pannello → Accessi invita l'account giusto come proprietario, poi si retrocede |
| Il regalo è stato scartato da un estraneo | Recupero d'emergenza con accesso a Cloudflare: `DISASTER_RECOVERY.md` §2 |
| Seppia non vuole usare Google | Non c'è un altro modo di entrare: l'accesso è solo con Google |

## 7. Dopo il regalo

- Seppia è proprietario. Pietro è collaboratore: vede il diario e può correggere le pastate, non tocca catalogo,
  accessi e impostazioni. Seppia può cambiarlo o rimuoverlo da Pannello → Accessi.
- **Chi riscatta il codice è «Seppia» per il sito** (M10): solo quell'account può scrivere nella sezione *Le ricette
  di Seppia* e usare la riscrittura. Non dipende dal ruolo: Pietro non può, e nemmeno un altro proprietario che
  Seppia dovesse nominare. Per questo il codice **vero** non va mai provato: chi lo usa diventa Seppia, e un regalo
  si riscatta una volta sola. Dettagli: `M10_ARCHITECTURE.md` §2.
- Pietro resta l'amministratore degli account Cloudflare, Google Cloud e GitHub finché non li passa:
  `OWNER_HANDOVER.md`.
