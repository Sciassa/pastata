# Sicurezza e privacy — PASTATA?!

Stato: 22.12.2026. Il backend è un Worker di Cloudflare con D1 (dati) e KV (foto); l'accesso è con Google.
Questa pagina descrive le regole. L'audit con problemi trovati, correzioni e rischi residui è
`M09_SECURITY_AUDIT.md`; l'architettura è `M09_ARCHITECTURE.md`.

Principio: **ogni controllo di accesso sta nel server**. L'interfaccia nasconde i pulsanti per comodità, ma un
programma modificato non ottiene nulla in più: ruolo e identità si leggono dalla sessione, nel Worker, a ogni
richiesta. Il database non è raggiungibile da Internet se non attraverso il Worker.

## Ruoli

| Chi | Come si ottiene | Cosa può fare |
| --- | --- | --- |
| Senza accesso | — | catalogo, estrazione, spesa, cucina, preferiti **locali** sul dispositivo |
| Account personale | chiunque entra con Google | il **proprio** diario, foto, preferiti, raccolte, liste, amici; i ricordi altrui solo se invitato e solo dopo aver accettato; proporre una ricetta |
| Membro, collaboratore | invito di chi gestisce il ricettario; chi era proprietario prima del trasferimento | come sopra. Il ruolo si vede, ma non apre il Pannello né i dati di altri |
| Proprietario (`owner`) | QR monouso; invito di un altro proprietario; la prima volta solo con `npm run owner:bootstrap` | in più: catalogo, contenuti, ruoli, proposte, candidate, numeri dello spazio foto, backup del ricettario. **Mai** diari, foto o amici altrui |
| Autore delle *Ricette di Seppia* | l'account che ha confermato il QR (`requireSeppia`) | scrivere in quella sezione |

- Il primo accesso **non** rende proprietario nessuno. Non esiste un indirizzo dell'API che crei il primo
  proprietario: serve il comando, cioè l'accesso all'account Cloudflare.
- Un invito vale una volta, per l'email che Google dichiara verificata, e concede esattamente il ruolo scritto.
- L'ultimo proprietario non può essere rimosso né retrocesso (trigger nel database).
- I permessi sono in `M09_ARCHITECTURE.md` §5 e provati in `worker/test/`; le regole sui dati personali in
  `SOCIAL_SECURITY_REVIEW.md`.

## Accesso e sessioni

- OpenID Connect con Google, lato server: codice di autorizzazione, PKCE (S256), `state`, `nonce`.
  Il *client secret* sta solo nel Worker.
- La persona è riconosciuta dal suo identificativo Google, non dall'email.
- Sessione: valore casuale in un cookie `__Host-pastata_session` (HttpOnly, Secure, SameSite=Lax); nel database
  c'è solo la sua impronta. Durata fissa 90 giorni. Nessun token in `localStorage`.
- Ogni richiesta che modifica qualcosa deve arrivare dalla stessa origine e portare l'intestazione `X-Pastata`.
  Nessuna intestazione CORS. Con il dominio configurato l'API risponde solo su quell'indirizzo, e in produzione solo in HTTPS.
- Dopo l'accesso si torna solo a pagine interne (`safeNext`, nel Worker e nel sito).

## Foto

- Private: si leggono solo da `/api/photos/<id>`, con sessione, da chi può leggere quel ricordo (gli altri ricevono 404). Non esistono indirizzi pubblici o firmati.
- Il telefono le ridimensiona e ricodifica (metadati e posizione GPS rimossi); il Worker ricontrolla i byte veri:
  solo WebP o JPEG, senza EXIF/XMP/IPTC, massimo 500 KB e 4096 px, al massimo 12 per pastata.
- Risposte `private, no-cache`, `nosniff`. Il service worker non le mette in cache.

## Il QR che trasferisce la gestione

- 160 bit casuali, creati sul PC di chi gestisce il sito e scritti solo nell'immagine, in `private/`; nel database
  resta l'impronta SHA-256. Non servono segreti dedicati.
- Il codice sta dopo il `#` dell'indirizzo: non arriva ai registri del server. La pagina lo toglie subito e lo affida al
  server, che lo tiene in un cookie HttpOnly cifrato per 30 minuti.
- Aprire il link non consuma nulla: serve l'accesso e una conferma. Riscatto atomico, unico, con limiti ai tentativi.
- Passano **solo i ruoli**: nessuna amicizia, avviso, ricordo o foto. Dettagli: `GIFT_REDEMPTION.md`.
- L'immagine è una credenziale: chi l'ha può usarla finché non viene usata o annullata (`gift:revoke`).

## Le ricette di Seppia e la riscrittura (M10)

- Scrive solo l'account che ha confermato il QR (`requireSeppia`, su ogni rotta `/api/seppia/*`): non conta il
  ruolo, il nome, l'email o l'ordine di accesso. Le rotte generiche del catalogo non possono toccare quelle ricette.
- Bozze, racconti originali e proposte dell'AI non escono da nessuna rotta pubblica. Le risposte pubbliche non
  contengono email, identificativi Google o dati di sessione.
- Al modello vanno solo titolo, formato, persone, ingredienti, tempi dichiarati e racconto. Il racconto è trattato
  come dato, non come istruzione; il modello non ha strumenti né accesso al database.
- La risposta del modello non si applica mai da sola: passa da controlli fissi e dall'approvazione di Seppia.
- Nei registri restano solo contatori: mai il testo. Workers AI, secondo i documenti di Cloudflare letti il
  19.12.2026, non conserva richieste e risposte e non le usa per addestrare modelli.
- Chi possiede l'account Cloudflare può intervenire sul database con gli strumenti di Cloudflare: è un privilegio
  dell'infrastruttura, non una funzione del sito. Dettagli: `M10_ARCHITECTURE.md` §2, `M10_AI_REWRITE.md`.

## Sito

- **Nessun segreto nel bundle**: il sito non ha chiavi né variabili d'ambiente di backend.
- **XSS**: React fa l'escaping; nessun `dangerouslySetInnerHTML` con dati utente. Gli SVG sono generati dal codice.
- **Dati personali solo in memoria**: diario e foto non vanno in `localStorage` né nella cache del service worker.
- **Service worker**: precache dei soli file statici e del catalogo; `runtimeCaching` vuoto; `/api/*` e `/auth/*`
  esclusi dal ritorno a `index.html`.
- **Backend in memoria per i test**: si attiva solo con `--mode e2e`. La build vera si interrompe se è acceso.
- **Nessun analytics, nessun tracciamento, nessun font o script di terzi.** Informativa: pagina `/privacy`.

## Versione demo (GitHub Pages)

La demo è una **build separata** (`npm run build:demo`), non un interruttore della versione vera.

- `__DEMO__` è sostituito al momento della build. Nella build vera il backend demo, la pagina `/demo` e il banner
  non esistono; nella demo non esiste il codice che parla con l'API. `check-build` verifica entrambe le cose.
- Persone di prova con ruoli **solo locali**; niente accesso Google, nemmeno simulato; email solo `@demo.invalid`.
- Dati e foto restano nell'IndexedDB di quel browser. Nessun dato demo entra nella versione vera: i backup portano
  l'origine e la versione vera rifiuta quelli della demo.
- GitHub Pages non applica `public/_headers`: CSP e `noindex` sono nel meta tag; `frame-ancestors` e HSTS non si
  possono impostare lì (limite noto, accettabile per una demo senza dati veri).

## Controlli automatici sulle build

`scripts/check-build.mjs` gira dopo ogni `npm run build` e `npm run build:demo`, e nei workflow. Blocca: foto
JPEG/HEIC e file privati, sourcemap, segreti (Google, sessioni, token Cloudflare, GitHub, AWS, chiavi
private, qualsiasi JWT), indirizzi email personali, ogni traccia di Supabase; nella demo anche il codice dell'API;
nella build vera anche il codice demo e di test, e controlla CSP e `noindex` di `_headers`.
I workflow rifiutano di pubblicare se in git sono tracciati `private/`, `.dev.vars` o foto JPEG.

## Intestazioni (`public/_headers` per le pagine; il Worker per l'API)

- Pagine: `Content-Security-Policy` con `default-src 'self'`, immagini `'self' data: blob:`, connessioni `'self'`,
  `object-src 'none'`, `frame-ancestors 'none'`; `X-Content-Type-Options: nosniff`; `Referrer-Policy`;
  `X-Frame-Options: DENY`; `Cross-Origin-Opener-Policy: same-origin`; HSTS; `Permissions-Policy` (fotocamera solo
  per il sito, niente microfono, posizione, pagamenti). `X-Robots-Tag: noindex` su `/regalo`, `/diario`, `/admin`, `/profilo`.
- API: `Cache-Control: no-store`, `nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, CSP `default-src 'none'`.

## Repository pubblico

- `private/`, `.dev.vars`, `.wrangler/`, `.env*` (tranne gli esempi) e i file `pastata-qr*` sono in `.gitignore`.
  Nessuna foto personale è mai entrata nel repository (verificabile con `git log --all -- private`).
- `wrangler.jsonc` contiene identificativi di database e archivio, che non sono segreti.
- Backup e file del QR si scrivono solo in `private/` o fuori dal repository.

## Da fare con account veri

Accesso Google reale, permessi e foto su Cloudflare vero, dominio: `LIVE_RELEASE_CHECKLIST.md` sezione B.
Niente di tutto questo è stato provato da chi ha scritto il codice.

## Storico

Fino a M08 i controlli erano policy Row Level Security di Postgres su Supabase (`legacy/supabase/`).
La corrispondenza tra quelle regole e i controlli attuali è in `M09_MIGRATION_AUDIT.md` §4.
