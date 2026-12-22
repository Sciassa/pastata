# PASTATA?! — rapporto dei test (M09)

> **Documento storico (nota del 22.12.2026).** Non esistono più: Pastata #001 speciale e la sua importazione, pagina «La
> nostra storia», dedica, cartolina e materiali di stampa, scheda «Regalo» del pannello, codice scritto a mano,
> `GIFT_PEPPER`. La gestione passa con un QR che cambia solo i ruoli (`GIFT_REDEMPTION.md`); il ritorno a versioni
> anteriori allo schema `0005` è bloccato (`DISASTER_RECOVERY.md` §3).

Ultimo giro completo: 17.12.2026 (sera), dopo la revisione M09.1, sul commit `45b8991`. Eseguito in un ambiente
Linux di sviluppo; i comandi senza account sono provati anche su Windows in GitHub Actions (§7).

> **Aggiornamento M10 (19.12.2026).** Il limite di 215 ricette valeva solo per la preparazione iniziale del regalo
> ed è stato tolto: il catalogo può crescere senza un numero massimo. I test sul «tetto di 215» e sulla
> «prenotazione del catalogo» elencati qui sono quelli di M09 e in M10 sono stati sostituiti; numeri e risultati di
> questo rapporto restano quelli di allora. Lo stato attuale è in `docs/M10_ARCHITECTURE.md`.

## 1. Risultati

| Controllo | Comando | Superati | Falliti | Tipo |
|---|---|---|---|---|
| Tipi (sito + Worker) | `npm run typecheck` | — | 0 errori | locale |
| Stile | `npm run lint` | — | 0 errori | locale |
| Test del sito e degli script | `npm run test:unit` | 117 | 0 | locale |
| Test dell'API | `npm run test:worker` | 133 | 0 | locale, D1 e KV **emulati** (miniflare), Google **finto** |
| Prove nel browser, versione vera | `npm run test:e2e` | 68 | 0 | locale, backend **in memoria** |
| Prove nel browser, demo | `npm run test:e2e:demo` | 18 | 0 | locale |
| Prove nel browser, stack vero | `npm run test:e2e:worker` | 12 | 0 | locale: Worker + D1 + KV emulati (`wrangler dev`), Google **finto** |
| Build vera + controllo | `npm run build` | 90 file | 0 | locale |
| Build demo + controllo | `npm run build:demo` | 96 file | 0 | locale |
| Prova di deploy, prova e produzione | `npm run deploy:check` | 2 | 0 | **simulato** (`--dry-run`: compila e valida, non pubblica) |
| Controlli su GitHub | workflow «Controlli» | vedi la pull request | — | reale (GitHub Actions): stesse suite su Linux, più i due job Windows |

Nessun test è stato eliminato o saltato. Un'asserzione è stata **cambiata di proposito**: il test sul limite
globale dei tentativi del regalo affermava che anche il codice giusto veniva bloccato; dopo la revisione di
sicurezza afferma che il codice giusto passa e quello sbagliato no (`M09_SECURITY_AUDIT.md` §2, punto 2).

Confronto con la partenza (`main` prima di M09): 79 test del sito → 90 (M09) → 117 (M09.1); 0 test dell'API → 120 → 133;
68 prove nel browser → 68; 18 demo → 18; 0 prove sullo stack → 12. I test RLS su Postgres (`test:db`) non
esistono più: le stesse regole sono coperte dai test dell'API (`M09_MIGRATION_AUDIT.md` §4).

## 2. Cosa coprono i test dell'API (133)

| File | Argomenti |
|---|---|
| `auth.test.ts` | Accesso Google (PKCE, `state`, `nonce`, firma, emittente, scadenza, email verificata), sessioni, uscita, inviti, ruoli, ultimo proprietario, cancellazione dell'account, ritorno solo a pagine interne, CSRF |
| `gift.test.ts` | Forma del codice, creazione, riscatto, uso unico, due riscatti insieme, limiti ai tentativi (anche simultanei), scadenza, revoca, creatore escluso, codici di prova rifiutati in produzione, inviti da proprietario in sospeso |
| `diary.test.ts` | Numerazione, permessi sulle voci, voti (anche con scritture contemporanee), schema D1 e vincoli, transazioni, errori puliti, origini ammesse, solo HTTPS in produzione, corpo con tetto |
| `photos.test.ts` | Controllo dei byte (anche JPEG veri), metadati, caricamento, permessi, tentativi ripetuti, KV che fallisce o ritarda, voce eliminata durante il caricamento, eliminazione, soglie di spazio, caricamenti simultanei |
| `catalog.test.ts` | Permessi sul catalogo, tetto di 215 (archiviare libera posti, riattivare a catalogo pieno, salvataggi contemporanei), impostazioni, raccolte, decisioni, proposte. **M09.1:** tetto mentre si pubblica un catalogo nuovo (213 + 2 con una versione da 215: rifiutata; prenotazione e scrittura dal pannello in gara; due versioni attive insieme; identificativi sovrapposti; ricette di base archiviate o eliminate). **Superato in M10:** il tetto non esiste più; al posto di questi test ci sono «nessun numero massimo di ricette» e «identificativi» (`docs/M10_PROGRESS.md`) |

Aggiunte di M09.1 negli altri file: `auth.test.ts` «credenziali Google sostituite: identità delle persone» (3);
`photos.test.ts` spazio delle foto eliminate non ancora ripulite (2). Test degli script: `deploy-flow.test.ts` (15:
ordine dei passi, rifiuto per il tetto, ritorno automatico e ogni caso in cui non scatta), `migrations.test.ts` (5:
ogni migrazione dichiarata «additive» aggiunge soltanto), `storage-audit.test.ts` (3), `npm-args.test.ts` (4).
(Superato in M10: il «rifiuto per il tetto» non esiste più; `deploy-flow.test.ts` prova il rifiuto per un
identificativo riusato e che la pubblicazione non ha un numero massimo.)

## 3. Cosa coprono le prove sullo stack vero in locale (12)

Un browser vero contro Worker, D1 e KV locali (`e2e-worker/regalo.spec.ts`), in sequenza:

1. ospite: il sito pubblico si apre, il diario chiede l'accesso, l'API non dà nulla;
2. accesso annullato: si torna al sito senza sessione;
3. account qualunque: entra ma resta fuori dal diario;
4. Pietro diventa primo proprietario grazie all'invito creato da riga di comando;
5. Pietro registra la Pastata #001 con una foto, compressa e privata;
6. Pietro crea il codice regalo, che si vede una volta sola;
7. Seppia apre il regalo, entra, sbaglia il codice, poi scarta e diventa proprietario;
8. Pietro ora è collaboratore: vede il diario ma non il pannello;
9. il codice non vale una seconda volta, per nessuno;
10. Seppia gestisce le persone e vede lo spazio delle foto;
11. dopo «Esci» né il diario né la foto rispondono più, nemmeno dalla cache;
12. rientro dalla schermata Home (app installata): l'accesso riporta alla pagina richiesta.

## 4. Prove manuali fatte in locale

| Prova | Esito |
|---|---|
| `setup:check`, `setup:local`, `db:migrate:local`, `cloudflare:domain` (imposta, cambia, toglie, piano B) | come previsto; il file di configurazione torna identico |
| `owner:bootstrap`: rifiuta se esiste un proprietario, rifiuta email non valide, `--cancel` | come previsto |
| `import:pastata-001`: prova a vuoto, proprietario mancante, importazione, seconda esecuzione | foto di prova 4000×3000 con EXIF → WebP 1600×1200, 449 KB, senza metadati; nessun doppione |
| `backup:export` / `verify` / `restore`: andata e ritorno su cartelle isolate | secondo export identico byte per byte; file manomesso rilevato; ripristino rifiutato su database non vuoto; solo foto: additivo |
| Comandi remoti senza configurazione | si fermano con un messaggio che dice quale passo manca |
| Catalogo mensile a vuoto contro l'API locale | legge approvazioni e ricette; rispetta il tetto (superato in M10: il tetto non esiste più); rifiuta una candidata non verificata |
| Cartolina: bozza, indirizzo con parametri rifiutato, codice `TEST-` rifiutato, QR riletto a 900 e 300 px | come previsto |
| `health:check` sullo stack locale | tutti i controlli superati |
| Controllo visivo: 10 stati su 8 larghezze (da 320 a 1440 px) | nessuno sbordamento, nessun errore in console (`docs/qa/m09/`) |

## 5. Lighthouse (mobile, in locale)

Misurato su `wrangler dev`, che **non comprime** i file: i numeri veri vanno rimisurati dopo il deploy.

| Pagina | Prestazioni | Accessibilità | Buone pratiche | SEO |
|---|---|---|---|---|
| Home | 78–80 | 100 | 100 | 100 |
| Ricette | 70 | 100 | 100 | 100 |
| Regalo | 81–84 | 100 | 100 | 63 (pagina volutamente non indicizzata) |
| Guida | 82 | 100 | 100 | 100 |
| Privacy | 86 | 100 | 100 | 100 |

Obiettivo di 90 sulle prestazioni: **non raggiunto**, come in M08. M09 non ha cambiato il modo in cui il sito
costruisce le pagine.

## 6. Non eseguito: serve infrastruttura reale

| Cosa | Perché non è stato fatto | Dove si fa |
|---|---|---|
| Deploy su Cloudflare (prova e vero) | Nessun account disponibile; vietato pubblicare senza autorizzazione | `OPERAZIONI_PIETRO.md` A5, A9 |
| D1 e KV veri: transazioni, trigger, quote, propagazione di KV | Idem | Prova generale A8 |
| Accesso con Google vero | Servono credenziali e account reali | A6–A8 |
| Dominio, DNS, HTTPS, reindirizzamento da `pastata.it` | Dominio non acquistato | Fase B |
| Cookie `__Host-` e intestazioni dietro Cloudflare | Serve il deploy | `npm run health:check` |
| Deploy automatico da GitHub con token dedicato; permessi minimi del token | Serve un token | `DEPLOYMENT_GUIDE.md` §6 |
| Catalogo mensile su GitHub contro il sito vero | Serve il sito | dopo il rilascio |
| `wrangler rollback`, `wrangler deployments status` e `d1 time-travel` | Agiscono solo su Cloudflare. La logica che li usa è provata con Cloudflare simulato | `DISASTER_RECOVERY.md` §3 |
| ~~Prenotazione del catalogo su D1 remoto~~ | ~~Provata su D1 emulato~~ | Superato in M10: la prenotazione non esiste più (`docs/M10_ARCHITECTURE.md`) |
| Stesso identificativo Google con credenziali nuove | Serve Google vero | `GOOGLE_OAUTH_RECOVERY.md` §5 (facoltativo) |
| `storage:audit` e `storage:clean-preview` su KV remoto | Provati su KV locale | dopo la prova generale A8 |
| Installazione e uso su un Nothing Phone reale | Nessun dispositivo | Fase D |
| Comandi su Windows che richiedono un account (login, setup, segreti, deploy vero) | Servono account reali. Quelli senza account sono provati in CI (§7). Non riproducibile in CI: il blocco degli script di PowerShell su un PC appena installato (rimedio nella guida, A2) | Fase A |
| Stampa della cartolina e lettura del QR dalla carta | Serve una stampante | C5 |

## 7. Windows (GitHub Actions, `windows-latest`)

Job `windows` di `.github/workflows/ci.yml`, due combinazioni: Windows PowerShell 5.1 con Node LTS (oggi 26) e
PowerShell 7 con Node 22. Il progetto viene scaricato in una cartella con spazi (`Documenti di Pietro\pastata`),
con i fine riga di Windows. Lo script `scripts/ci/windows-guide.ps1` esegue, come farebbe Pietro:

| Passo | Cosa verifica |
|---|---|
| `npm install` | Installazione su Windows |
| `npm run setup:check` | Si ferma solo su «Accesso a Cloudflare» (atteso senza account) |
| `npm run catalog:check` | Catalogo valido |
| `npm run gift:status -- --preview`, `owner:bootstrap -- --production --email …` | Le opzioni dopo `--` arrivano ai comandi: ognuno dichiara l'ambiente giusto e si ferma perché non collegato |
| `setup:local`, `db:migrate:local`, `owner:bootstrap`, `gift:status` in locale | Database locale |
| `import:pastata-001 -- 'private\foto di prova\pastata-001.jpg' --dry-run` | Percorso con `\` e spazi |
| `backup:export`, `backup:verify`, `backup:restore --dry-run`; rifiuto di `docs\backup` | Percorsi Windows; mai backup nel repository |
| `storage:audit`, `storage:clean-preview -- --local --dry-run`, rifiuto di `--production` | Comandi nuovi |
| `deploy:check` | Build e prova di deploy senza pubblicare |
| `npx playwright install chromium`, `print:postcard` | I PDF della cartolina esistono |
| `npm run test:unit` | I 117 test del sito e dei comandi (percorsi, backup, deploy, opzioni di npm) |

Nessun segreto di produzione è usato: il job non ha accesso a Cloudflare.

I 133 test dell'API girano solo su Linux. Su Windows erano stati provati: superati per intero con PowerShell 5.1 e
Node 26; con PowerShell 7 e Node 22 una volta superati e una volta con 2 test su 133 fermi all'avvio dell'emulatore
(nessuna asserzione fallita). Il Worker gira su Cloudflare e non su Windows, quindi il job Windows si limita ai
comandi che Pietro usa davvero.
