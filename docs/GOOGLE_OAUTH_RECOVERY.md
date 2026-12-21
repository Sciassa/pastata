# Accesso con Google: inattività e recupero

> Aggiornato il 17 dicembre 2026 (M09.1). Le regole di Google citate qui sono state rilette quel giorno sulle pagine
> ufficiali; i link sono in fondo. Dove una cosa **non** è scritta da Google ma solo dedotta, è detto chiaramente.
> Nulla di questa procedura è stato provato su un account Google vero.

## In breve

- Google **cancella da sola** le credenziali di accesso («client OAuth») che nessuno usa per **sei mesi**.
- Se succede, **non si perde nessun dato**: diario, foto, preferiti, ruoli e proprietà restano nel database.
  Si rompe solo il pulsante «Accedi con Google», finché non si ripristinano o si sostituiscono le credenziali.
- Chi è già dentro resta dentro finché non scade il suo accesso (90 giorni dall'ultimo ingresso).
- Il sito **non** si tiene «sveglio» con traffico finto: è una scelta. Le difese sono un'email di Google 30 giorni
  prima, e un ingresso vero ogni tanto.

## 1. Cosa dice Google, esattamente

| Regola | Testo ufficiale |
|---|---|
| Quando scatta | «OAuth 2.0 clients that have been inactive for six months are automatically deleted.» |
| Cosa conta come uso | Il client è «unused» se in sei mesi **non** è stato usato «for any credential or token request» **e** le sue impostazioni non sono state modificate (nome, segreto, indirizzi di ritorno) |
| Avviso | «You will receive an email notification 30 days before an inactive client is scheduled for deletion», più una seconda email a cancellazione avvenuta |
| A chi arriva | Agli indirizzi indicati in **Google Auth Platform → Branding → Developer contact information** |
| Ripristino | «Deleted clients are typically recoverable at least 30 days following deletion», dalla pagina **Deleted credentials** |
| Cosa vede chi prova a entrare | Errore di Google `deleted_client` |
| Portata | «Deletion applies only to individual inactive OAuth clients»: il progetto Google e la schermata di consenso restano |

**I 90 giorni delle nostre sessioni non proteggono da questa regola.** Chi usa il sito rientra con Google almeno ogni
90 giorni, e quello è un uso vero che azzera il conto. Ma se per sei mesi **nessuno** apre il sito, non c'è alcun
ingresso e Google cancella le credenziali. Vale anche per le credenziali dell'ambiente di prova (`PASTATA prova`):
quelle verranno cancellate quasi certamente, ed è innocuo.

### Cosa fare per non arrivarci (senza traffico finto)

1. **L'email di contatto deve essere una casella che qualcuno legge.** Google Cloud Console → *Google Auth Platform →
   Branding → Developer contact information*: metti la tua e, dopo la consegna, aggiungi quella di Seppia.
2. **Un ingresso vero ogni cinque mesi.** Basta che una persona qualsiasi apra `www.pastata.it`, esca ed entri di
   nuovo con Google. Un promemoria sul calendario è sufficiente. È un uso reale, non un trucco.
3. Quando arriva l'email di avviso ci sono 30 giorni: un solo ingresso risolve.

## 2. Come riconoscere il problema

| Segnale | Significato |
|---|---|
| Email di Google «…OAuth client… will be deleted» | Mancano 30 giorni. Entra sul sito con Google: fine |
| Email di Google «…has been deleted» | Cancellate. Vai al §3 |
| Premendo «Accedi con Google» compare una pagina di Google con **`Error 401: deleted_client`** | Cancellate. Vai al §3 |
| Chi era già dentro continua a usare il sito; chi esce non riesce più a rientrare | Tipico: le sessioni sono nostre, l'accesso nuovo passa da Google |

`npm run health:check` in questo caso dice comunque «Accesso con Google configurato»: il sito sa solo che le
credenziali sono state caricate, non può sapere che Google le ha cancellate finché qualcuno non prova a entrare.

## 3. Ripristino entro 30 giorni (caso semplice)

1. Apri <https://console.cloud.google.com/apis/credentials/deleted> con l'account Google che possiede il progetto
   `PASTATA` e scegli il progetto in alto.
2. Nella lista **Deleted credentials** trova `PASTATA` (quello con l'indirizzo `https://www.pastata.it/api/auth/callback`)
   e premi **Restore**.
3. Aspetta qualche minuto, poi prova a entrare sul sito.

Google non dichiara se un client ripristinato conserva lo stesso *client secret* (**non verificato**). Quindi:

- se l'ingresso funziona: hai finito, non c'è nulla da cambiare nel sito;
- se torni al sito con «Accesso non completato»: il segreto non vale più. Nella pagina del client premi
  **Add secret**, copia il nuovo valore (si vede solo in quel momento) e ricaricalo:

```powershell
npm run cloudflare:secrets -- --production --force
```

Lo script chiede *Client ID* (lo stesso di prima, è visibile nella pagina del client) e il nuovo *Client secret*.
Non tocca gli altri due segreti del sito: gli accessi aperti restano validi e il codice regalo resta utilizzabile.

## 4. Credenziali nuove (dopo i 30 giorni, o se il ripristino non riesce)

Nello **stesso progetto Google** `PASTATA`:

1. *Google Auth Platform → Clients → Create client* → **Web application**, nome `PASTATA 2`.
2. **Authorized redirect URIs**: `https://www.pastata.it/api/auth/callback`
   (se usi ancora l'indirizzo `workers.dev`, aggiungi anche `https://pastata.<sub>.workers.dev/api/auth/callback`).
3. **Create**. Copia *Client ID* e *Client secret* dalla finestra che compare.
4. In *Audience* controlla che lo stato sia ancora **In production**.
5. Dal PC:

```powershell
npm run cloudflare:secrets -- --production --force
```

6. Aspetta da 5 minuti a qualche ora (i tempi sono di Google), poi fai la verifica del §5 **prima di avvisare gli altri**.

Se anche il progetto Google non fosse più accessibile (per esempio l'account Google che lo possiede è perso), si
rifà da capo come in `OPERAZIONI_PIETRO.md` A6 con un altro account, poi si prosegue dal punto 5 qui sopra.

## 5. Le persone restano le stesse? Verifica obbligatoria

Il sito riconosce una persona dal suo identificativo Google, il campo `sub`, **non** dall'email.

**Cosa dichiara Google (ufficiale):**

- `sub` è «An identifier for the user, unique among all Google Accounts and never reused. […] the sub value is never
  changed. Use sub within your application as the unique-identifier key for the user.»
- «The sub field is a globally unique identifier for the Google Account.»
- Google dichiara un solo tipo di identificativo, `"subject_types_supported": ["public"]`; lo standard OpenID
  Connect definisce «public» come «the same sub value to all Clients».
- L'email invece **non** è un'identità: «Don't use the email field as a unique identifier for a user.»

**Cosa ne deduciamo (non è una frase di Google):** con credenziali nuove, nello stesso progetto o in un altro, lo
stesso account Google dovrebbe ricevere lo stesso `sub`, e quindi tutti ritrovano ruolo, diario, foto e preferiti
senza fare nulla. I test automatici confermano che il sito si comporta così **se** il `sub` è lo stesso. Che Google
lo mantenga davvero va controllato sul campo, così:

1. Dopo aver caricato le credenziali nuove, entra tu per primo con Google.
2. **Vedi il tuo ruolo di prima** (per il proprietario: la voce *Pannello*)? Allora l'identità è conservata: vale per
   tutti, non serve altro.
3. **Ti ritrovi senza ruolo**, come un visitatore non invitato? Allora Google ti ha dato un identificativo diverso.
   Non è andato perso nulla: i dati sono ancora legati al profilo di prima. Passa al §6.

Conferma dal PC, senza cambiare nulla:

```powershell
npm run account:relink -- --production --email tua-email@gmail.com --dry-run
```

«C'è un solo profilo con questa email: non c'è nulla da ricollegare» significa che è tutto a posto.

> **Consiglio per la prova generale (facoltativo, 5 minuti):** questa deduzione si può verificare subito
> nell'ambiente di PROVA, prima della consegna. Crea in Google un secondo client `PASTATA prova 2` con lo stesso
> indirizzo di ritorno di prova, caricalo con `npm run cloudflare:secrets -- --preview --force`, rientra: se sei
> ancora proprietario, l'identità sopravvive al cambio di credenziali anche con Google vero.

### Condizioni perché l'identità resti la stessa

- Deve essere **lo stesso account Google**. Un account cancellato e ricreato con la stessa email è un account
  nuovo, con un `sub` nuovo («never reused»). Google può cancellare un account personale inattivo da due anni.
- Cambiare email o nome dell'account Google non cambia il `sub`: la persona resta riconosciuta.
- Il progetto Google deve restare **In production** e chiedere solo nome ed email (`openid`, `email`, `profile`):
  in queste condizioni Google non richiede verifiche e gli accessi non scadono dopo 7 giorni.

## 6. Se una persona non viene più riconosciuta

Succede solo se il suo `sub` è cambiato (§5). Sul sito le è stato creato un account nuovo e vuoto; ruolo, diario,
foto, preferiti, amici e ricordi condivisi restano sull'account di prima. **Niente è perso**: è tutto nel database,
ma con gli account personali ognuno vede solo il proprio, quindi finché non si ricollega la persona vede un diario
vuoto. Si ricollega con il comando qui sotto.

Per ogni persona, dopo che ha fatto **un** ingresso con le credenziali nuove:

```powershell
npm run account:relink -- --production --email persona@gmail.com --dry-run
```

```powershell
npm run account:relink -- --production --email persona@gmail.com
```

Il comando mostra i due profili, chiede conferma (scrivi `ricollega`), poi sposta l'identificativo nuovo sul profilo
di prima e toglie il doppione vuoto. La persona rientra e ritrova tutto, **compresa la proprietà del ricettario**.
Non sposta dati e non crea ruoli. Agisce solo nel caso inequivocabile (stessa email, un profilo con la sua storia e
un doppione vuoto più recente): in ogni altro caso si ferma senza toccare nulla.

Serve l'accesso all'account Cloudflare. Casi che il comando rifiuta:

| Caso | Cosa fare |
|---|---|
| La persona ha cambiato anche email | Il comando non può riconoscerla da solo e si ferma. Il suo diario, le foto e i preferiti restano sull'account vecchio, al sicuro ma non raggiungibili dal nuovo: prima di entrare con l'account nuovo conviene **scaricare i propri dati** dal vecchio (Profilo → Scarica i miei dati, Scarica le foto). Il ruolo nel ricettario glielo ridà chi lo gestisce, dal Pannello, con l'email nuova |
| Il proprietario non entra più e non c'è un secondo proprietario | Prima `account:relink` con la sua email. Se non basta: `npm run owner:bootstrap -- --production --email … --force` (vedi `DISASTER_RECOVERY.md` §2) |

### Le ricette di Seppia (M10)

Nella sezione «Le ricette di Seppia» scrive solo il profilo che ha riscattato il regalo. Con `account:relink` il
profilo resta lo stesso: **Seppia resta Seppia** e ritrova bozze, racconti e ricette pubblicate (provato:
`worker/test/seppia.test.ts`, «recupero dell'account Google»).

Caso diverso: Seppia ha perso del tutto il vecchio account Google e ne usa un altro, con un'altra email. Le ricette
pubblicate restano sul sito e nessun dato si perde, ma **dal sito** il nuovo account non può diventare Seppia: non
esiste, apposta, nessuna funzione che lo permetta. Può farlo solo chi gestisce l'account Cloudflare, direttamente
sul database, e solo su richiesta di Seppia:

1. Seppia entra una volta sul sito con l'account nuovo.
2. Dal PC (sostituisci l'email in entrambi i punti, tutta in minuscolo):

   ```powershell
   npx wrangler d1 execute pastata --env production --remote --command "UPDATE gift_codes SET redeemed_by = (SELECT id FROM users WHERE email = 'nuova@gmail.com') WHERE redeemed_at IS NOT NULL AND (SELECT count(*) FROM users WHERE email = 'nuova@gmail.com') = 1"
   ```

   Deve rispondere che ha cambiato **una** riga. Se ne cambia zero, l'email non corrisponde a un solo profilo: non
   è successo nulla.
3. Seppia ricarica il sito: ritrova il quaderno com'era. Il ruolo di proprietario è un'altra cosa: se serve, glielo
   dà un altro proprietario dal Pannello, oppure `owner:bootstrap` (`DISASTER_RECOVERY.md` §2).

Il comando SQL è provato nei test con il database emulato; `wrangler d1 execute` su un account vero non è stato
provato da chi ha scritto il codice. Fai prima un backup.

## 7. Cosa NON cambia in tutta questa procedura

- Il database e le foto: non vengono toccati.
- Gli accessi aperti: chi è dentro resta dentro.
- `SESSION_SECRET` e `GIFT_PEPPER`: `cloudflare:secrets --force` sostituisce solo le due credenziali Google.
- Il dominio, Cloudflare, il codice del sito.

## 8. Passkey: si potrebbe fare a meno di Google? (solo valutazione, non realizzato)

Una *passkey* è una chiave creata dal telefono o dal PC, sbloccata con impronta o PIN. Permetterebbe di entrare
senza passare dalle credenziali OAuth che Google può cancellare.

| Aspetto | Valutazione |
|---|---|
| Fattibilità tecnica | Buona. Lo standard (WebAuthn) si verifica con le funzioni crittografiche già presenti nei Worker; le chiavi pubbliche starebbero in una tabella nuova di D1; nessun servizio esterno e nessun costo |
| Cosa risolve | L'accesso non dipenderebbe più dal client OAuth né dal progetto Google |
| Cosa non risolve | Su Android le passkey si sincronizzano tramite l'account Google della persona: si dipende ancora da quell'account, non più dal *nostro* progetto |
| Vincolo importante | Una passkey è legata al dominio (`pastata.it`). Va registrata **mentre l'accesso con Google funziona ancora**: non serve a nulla aggiungerla dopo il guasto. Se il dominio scade, le passkey smettono di funzionare |
| Rischi | È un secondo sistema di accesso: registrazione, recupero quando si cambia telefono, revoca. Ogni pezzo va progettato e provato con la stessa cura del login attuale |
| Impegno stimato | Due o tre giorni di lavoro con i test, più una revisione di sicurezza |

**Decisione per ora:** non si aggiunge. Con l'email di avviso e un ingresso ogni cinque mesi il rischio è piccolo, e
il rimedio (§3–§6) non fa perdere dati. Se il sito restasse davvero fermo per lunghi periodi, le passkey sono il
passo successivo sensato, da fare con calma e non a ridosso della consegna.

## Fonti ufficiali (rilette il 17.12.2026)

- Cancellazione dei client inutilizzati, ripristino, segreti visibili solo alla creazione:
  <https://support.google.com/cloud/answer/15549257>
- Contatti che ricevono gli avvisi: <https://support.google.com/cloud/answer/15549049>
- Campo `sub` e avviso sull'email: <https://developers.google.com/identity/openid-connect/openid-connect>
- «Globally unique identifier for the Google Account»: <https://developers.google.com/identity/gsi/web/reference/js-reference>
- Tipi di identificativo dichiarati da Google: <https://accounts.google.com/.well-known/openid-configuration>
- Definizione di «public» e «pairwise»: <https://openid.net/specs/openid-connect-core-1_0.html> (§8)
- Stato «Testing» / «In production»: <https://support.google.com/cloud/answer/15549945>
- Account Google inattivi: <https://support.google.com/accounts/answer/12418290>
