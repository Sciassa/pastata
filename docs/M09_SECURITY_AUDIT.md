# PASTATA?! — audit di sicurezza (M09)

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

Stato: 17.12.2026. Riguarda il nuovo backend su Cloudflare (`worker/`), il sito, gli script e i workflow.
Tutte le prove sono state fatte **in locale** (emulatore ufficiale di Cloudflare e provider Google finto).
Nessuna prova è stata fatta su Cloudflare, Google o un dominio veri: l'elenco è in fondo.

> **Aggiornamento M10 (19.12.2026).** Il limite di 215 ricette valeva solo per la preparazione iniziale del regalo
> ed è stato tolto: il catalogo può crescere senza un numero massimo. Dove questo documento parla del «tetto di 215»
> o della «prenotazione del catalogo» descrive ciò che è stato verificato in M09; lo stato attuale è in
> `docs/M10_ARCHITECTURE.md`. Il rischio residuo sul deploy fatto fuori dal nostro script (§6) è stato aggiornato.

> **Aggiornamento account personali (21.12.2026).** Da questa versione ognuno ha il suo account: diario, foto,
> raccolte e amici sono di ciascuno, e il ruolo nel ricettario non li apre a nessuno. Dove questo documento parla di
> «membri che leggono il diario» descrive il modello precedente. La revisione di sicurezza del nuovo modello, con i
> difetti trovati e corretti, è in `docs/SOCIAL_SECURITY_REVIEW.md`.

## 1. Come è stato fatto

1. Controlli scritti insieme al codice: 120 test dell'API (`npm run test:worker`), ogni rotta provata con ogni ruolo.
2. Prove nel browser sullo stack vero in locale (`npm run test:e2e:worker`, 12 scenari).
3. Controllo automatico di ogni build (`scripts/check-build.mjs`): segreti, tracce di Supabase, codice demo, foto.
4. **Revisione indipendente**: un secondo revisore ha letto tutto `worker/` senza conoscere le mie conclusioni,
   ha rieseguito i test e ha provato a mano i casi sospetti. Esito: nessun problema critico o alto; 2 medi,
   5 bassi confermati, 3 bassi plausibili. Sono stati corretti tutti (§2).

## 2. Problemi trovati dalla revisione e corretti

Commit `a0b9c12`. Ogni correzione ha un test che fallirebbe senza di essa.

| # | Gravità | Problema | Correzione | Test |
|---|---|---|---|---|
| 1 | Media | **Ritorno dopo l'accesso verso un altro sito.** `…/api/auth/login?next=/%09/sito.example`: il browser toglie la tabulazione e legge `//sito.example`. Dopo un vero accesso con Google si finiva su un sito altrui | `next` rifiutato se contiene caratteri di controllo o `\`, più una controprova con le regole del browser. Stessa regola nel sito | `auth.test.ts` «ritorno solo verso pagine interne» |
| 2 | Media | **Chiunque con un account Google poteva impedire di scartare il regalo.** 40 codici sbagliati in un'ora bloccavano tutti, anche chi aveva il codice giusto; un solo account poteva riuscirci con richieste simultanee | Il limite globale ferma solo i codici sbagliati: quello giusto passa sempre. Il limite personale (5 in 15 minuti) è ora una sola istruzione e non si supera con richieste simultanee | `gift.test.ts` «limite globale…», «tanti codici sbagliati nello stesso istante» |
| 3 | Bassa/media | **Un invito da proprietario non ancora accettato sopravviveva al regalo.** Chi lo riceveva sarebbe diventato un secondo proprietario | Al riscatto, nella stessa transazione, quegli inviti diventano da collaboratore | `gift.test.ts` «un invito da proprietario non ancora accettato…» |
| 4 | Bassa | **Voti:** con due salvataggi nello stesso istante un membro poteva sovrascrivere o cancellare il voto inserito da un altro | Il permesso è ricontrollato dentro la scrittura | `diary.test.ts` «se un altro membro mette lo stesso voto un attimo prima» |
| 5 | Bassa | **Foto orfana:** se la pastata veniva eliminata durante il caricamento, i byte restavano in KV e la risposta diceva «salvata» | La foto viene messa nell'elenco da cancellare e la risposta è «voce non trovata» | `photos.test.ts` «pastata eliminata mentre la foto sale» |
| 6 | Bassa | **Dimensione del corpo** controllata solo dall'intestazione `Content-Length`, che una richiesta «a pezzi» non manda | I byte si contano mentre arrivano; oltre il tetto la lettura si interrompe | `diary.test.ts` «un corpo senza lunghezza dichiarata» |
| 7 | Bassa | **Metadati nelle foto JPEG** cercati solo fino alle dimensioni: un blocco EXIF messo dopo passava (solo con un programma fatto apposta, non con l'app) | Il controllo scorre tutto il file. Provato anche con JPEG veri, normali e progressivi | `photos.test.ts` «JPEG veri…», «EXIF nascosto…» |
| 8 | Bassa (plausibile) | La pulizia delle foto poteva avvicinarsi al tetto di 50 interrogazioni per richiesta del piano gratuito | Una sola cancellazione per giro | test esistenti sulla pulizia |
| 9 | Bassa (plausibile) | Un caricamento interrotto poteva tenere occupato uno dei 12 posti di una pastata | Le prenotazioni scadute vengono tolte anche in quel caso | — (comportamento coperto da «una prenotazione rimasta a metà») |
| 10 | Bassa (plausibile) | Prima di collegare il dominio l'API avrebbe risposto anche in HTTP semplice | In produzione l'API risponde solo in HTTPS | `diary.test.ts` «in produzione l'API risponde solo in HTTPS» |

Nota sul punto 2: un test esistente affermava il comportamento vecchio («limite globale: … vengono fermati»,
anche con il codice giusto). È stato riscritto per affermare quello nuovo; non è stato reso più debole.

## 3. Cosa la revisione ha trovato a posto

- **Permessi**: il ruolo si legge da D1 a ogni richiesta. Un account non invitato non ottiene nulla più di un
  anonimo, salvo profilo, invito e regalo. Nessun accesso a pastate, foto, proposte o raccolte altrui cambiando un id.
- **Accesso**: `state`, `nonce` e PKCE legati in un cookie firmato; solo RS256; emittente, destinatario, scadenza,
  `nonce` ed email verificata controllati. Nessuna fissazione di sessione. Il provider finto è rifiutato in produzione.
- **CSRF e altri siti**: ogni richiesta che modifica deve arrivare dalla stessa origine con l'intestazione
  `X-Pastata`. Nessuna intestazione CORS.
- **Regalo**: riscatto atomico, un solo riscatto in tutta la vita dell'app (indice unico), codici di prova rifiutati
  in produzione, codice e impronta mai in risposte, registro o log.
- **Foto**: chiave scelta dal server, tipo letto dai byte, `nosniff`, `private, no-cache`, spazio e numero massimo
  controllati nella stessa istruzione; il service worker non mette in cache `/api`.
- **SQL**: tutte le interrogazioni usano parametri. Nessuna espressione regolare pericolosa.
- **Tetto di 215**: nessuna sequenza trovata che lo superi. (Superato in M10: il tetto non esiste più, vedi
  `docs/M10_ARCHITECTURE.md`.)
- **Errori**: generici; i dettagli restano nei log del Worker.

## 4. Segreti e dati personali

| Controllo | Esito |
|---|---|
| Segreti nel repository | Nessuno. `.dev.vars`, `.wrangler/`, `private/` sono ignorati da git; la CI controlla che non siano tracciati |
| Segreti nella build | `check-build` cerca `GOCSPX-`, nomi dei segreti, client ID Google, JWT: build rifiutata se li trova |
| Segreti nei workflow | Solo `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` come *secrets* di GitHub, e solo nel deploy. I workflow del catalogo non hanno chiavi |
| Segreti stampati dagli script | Mai: `cloudflare:secrets` li genera o li chiede senza mostrarli |
| Token nel browser | Nessuno in `localStorage`. Solo il cookie HttpOnly di sessione |
| Foto della Pastata #001 | Solo in `private/` sul PC di Pietro e, dopo `import:pastata-001`, in KV. Mai nel repository, nella build o nella demo |
| Codice regalo vero | Non generato. Non sta in nessun file: lo mostra il pannello una volta e lo si scrive sulla cartolina |
| Backup | Solo in `private/` o fuori dal repository (lo script rifiuta altre cartelle). Non contengono segreti né sessioni |
| Dati raccolti | Nome, email e foto profilo di Google; ciò che si scrive nel diario. Nessun analytics, nessuna pubblicità, nessun tracciamento (`/privacy`) |

## 5. Intestazioni di sicurezza

- Pagine (`public/_headers`): CSP senza domini esterni (`connect-src 'self'`, `img-src 'self' data: blob:`),
  `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `frame-ancestors 'none'`, HSTS.
  `noindex` su `/regalo`, `/diario`, `/admin`, `/profilo`.
- API: `Cache-Control: no-store`, `nosniff`, `no-referrer`, `X-Frame-Options: DENY`, CSP `default-src 'none'`.

## 5 bis. Revisione M09.1 (17.12.2026)

| Tema | Stato precedente | Ora | Test |
|---|---|---|---|
| Tetto di 215 durante una pubblicazione | Il tetto valeva solo per le scritture dal pannello: una versione con più ricette di base poteva portare il totale oltre 215 | `deploy` prenota l'elenco nel database prima di pubblicare, con una sola istruzione condizionale; il Worker rispetta il proprio elenco e quelli in vigore. **Superato in M10:** tetto e prenotazione non esistono più; il deploy controlla solo che il catalogo nuovo non riusi l'identificativo di una ricetta creata nell'app (`docs/M10_ARCHITECTURE.md`) | `catalog.test.ts` «tetto di 215 mentre si pubblica un catalogo nuovo»; `deploy-flow.test.ts` (test di M09.1, sostituiti in M10) |
| Pubblicazione difettosa | Restava online finché qualcuno non interveniva | Ritorno automatico alla versione precedente quando è sicuro; mai sul database | `deploy-flow.test.ts`, `migrations.test.ts` |
| Nuovo comando `account:relink` | — | Può spostare l'identificativo Google di un accesso sul profilo di prima. Richiede l'accesso all'account Cloudflare (chi lo ha controlla già tutto), una parola di conferma, agisce solo nel caso senza ambiguità (stessa email, due profili, il più recente vuoto) e lascia una riga nel registro. Non esiste una rotta dell'API equivalente: dal sito nessuno può ricollegare profili | `auth.test.ts` «credenziali Google sostituite: identità delle persone» |
| Nuovo comando `storage:clean-preview` | — | Cancella foto in blocco, ma solo nell'ambiente di prova: rifiuta `--production` e si ferma se prova e vero condividono Worker, database o archivio | prova in locale e nel job Windows della CI |
| Spazio foto | Le foto eliminate ma non ancora ripulite non contavano: lo spazio reale poteva superare quello dichiarato | Contano fino alla pulizia; `storage:audit` confronta database e archivio | `photos.test.ts`, `storage-audit.test.ts` |

## 6. Rischi residui (accettati o da verificare dal vivo)

| Rischio | Perché resta | Cosa fare |
|---|---|---|
| Chi entra nell'account Cloudflare di Pietro controlla tutto (database, foto, primo proprietario) | È inevitabile: è l'amministratore dell'infrastruttura | Password forte e verifica in due passaggi sull'account Cloudflare. Vale anche per Google e GitHub |
| Chi ruba un telefono sbloccato con la sessione aperta entra nel diario | La sessione dura 90 giorni | Profilo → «Esci da tutti i dispositivi» da un altro telefono |
| Tentativi di indovinare il codice | 100 bit; 5 tentativi ogni 15 minuti per account | Nessuna azione |
| Qualcuno può riempire il registro dei tentativi sbagliati (40 all'ora) | Non blocca più chi ha il codice giusto | Nessuna azione |
| Un membro può caricare fino a 900 MB di foto | Sono persone invitate | Il pannello mostra lo spazio; il proprietario può rimuovere un membro |
| Dopo il regalo Pietro resta collaboratore e resta amministratore dell'account Cloudflare | Scelta dichiarata: Seppia può rimuoverlo dall'app; per l'infrastruttura vedi `OWNER_HANDOVER.md` | Decisione di Seppia |
| Le azioni di GitHub sono fissate alla versione principale (`@v4`), non a un commit | Come nelle milestone precedenti | Si può irrigidire in seguito |
| Token Cloudflare per il deploy automatico: insieme minimo di permessi **non verificato** | Serve un account vero per provarlo | Facoltativo: senza token si pubblica dal PC. Vedi `DEPLOYMENT_GUIDE.md` |
| GitHub Pages (demo) non permette intestazioni HTTP | Limite del servizio | La demo non contiene dati veri |
| `wrangler deploy` o il «Rollback» dal sito di Cloudflare saltano il controllo degli identificativi del catalogo (in M09: la prenotazione del catalogo, tolta in M10 insieme al tetto di 215) | Sono strumenti di Cloudflare, fuori dal nostro script | Pubblicare solo con `npm run deploy:*`. Senza quel controllo, un catalogo che riusa l'identificativo di una ricetta creata nell'app la farebbe sparire dal sito |
| Credenziali Google cancellate dopo 6 mesi senza accessi | Regola di Google; non si aggira con accessi finti | `GOOGLE_OAUTH_RECOVERY.md`: ripristino entro 30 giorni o credenziali nuove; i dati non si perdono |

## 7. Non verificato su servizi reali

- Accesso con Google vero (schermata di consenso, account reali, callback sul dominio).
- Comportamento di D1 e KV veri: transazioni `batch`, trigger, quote, tempi di propagazione di KV.
- Cookie `__Host-` e intestazioni dietro Cloudflare e sul dominio definitivo.
- Regola «solo HTTPS» e reindirizzamento da `pastata.it` a `www.pastata.it`.
- Deploy automatico con un token dedicato.
- `wrangler rollback` e `wrangler deployments status` su un account vero; ~~la prenotazione del catalogo su D1
  remoto~~ (superato in M10: la prenotazione non esiste più).
- Che Google assegni lo stesso identificativo (`sub`) alla stessa persona con credenziali nuove (deduzione dalla
  documentazione ufficiale; prova facoltativa in `GOOGLE_OAUTH_RECOVERY.md` §5).

La prova generale con due account in `OPERAZIONI_PIETRO.md` (fase A8) serve a coprire questi punti.
