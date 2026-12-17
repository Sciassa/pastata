# PASTATA?! — rapporto dei test (M09)

Ultimo giro completo: 17.12.2026, sul commit `0025b18` (codice identico ad `a0b9c12`; i commit successivi toccano
solo documenti). Eseguito in un ambiente Linux di sviluppo, non su Windows.

## 1. Risultati

| Controllo | Comando | Superati | Falliti | Tipo |
|---|---|---|---|---|
| Tipi (sito + Worker) | `npm run typecheck` | — | 0 errori | locale |
| Stile | `npm run lint` | — | 0 errori | locale |
| Test del sito e degli script | `npm run test:unit` | 90 | 0 | locale |
| Test dell'API | `npm run test:worker` | 120 | 0 | locale, D1 e KV **emulati** (miniflare), Google **finto** |
| Prove nel browser, versione vera | `npm run test:e2e` | 68 | 0 | locale, backend **in memoria** |
| Prove nel browser, demo | `npm run test:e2e:demo` | 18 | 0 | locale |
| Prove nel browser, stack vero | `npm run test:e2e:worker` | 12 | 0 | locale: Worker + D1 + KV emulati (`wrangler dev`), Google **finto** |
| Build vera + controllo | `npm run build` | 90 file | 0 | locale |
| Build demo + controllo | `npm run build:demo` | 96 file | 0 | locale |
| Prova di deploy, prova e produzione | `npm run deploy:check` | 2 | 0 | **simulato** (`--dry-run`: compila e valida, non pubblica) |
| Controlli su GitHub | workflow «Controlli» | ultimo commit: riuscito | — | reale (GitHub Actions), stesse suite |

Nessun test è stato eliminato o saltato. Un'asserzione è stata **cambiata di proposito**: il test sul limite
globale dei tentativi del regalo affermava che anche il codice giusto veniva bloccato; dopo la revisione di
sicurezza afferma che il codice giusto passa e quello sbagliato no (`M09_SECURITY_AUDIT.md` §2, punto 2).

Confronto con la partenza (`main` prima di M09): 79 test del sito → 90; 0 test dell'API → 120;
68 prove nel browser → 68; 18 demo → 18; 0 prove sullo stack → 12. I test RLS su Postgres (`test:db`) non
esistono più: le stesse regole sono coperte dai test dell'API (`M09_MIGRATION_AUDIT.md` §4).

## 2. Cosa coprono i test dell'API (120)

| File | Argomenti |
|---|---|
| `auth.test.ts` | Accesso Google (PKCE, `state`, `nonce`, firma, emittente, scadenza, email verificata), sessioni, uscita, inviti, ruoli, ultimo proprietario, cancellazione dell'account, ritorno solo a pagine interne, CSRF |
| `gift.test.ts` | Forma del codice, creazione, riscatto, uso unico, due riscatti insieme, limiti ai tentativi (anche simultanei), scadenza, revoca, creatore escluso, codici di prova rifiutati in produzione, inviti da proprietario in sospeso |
| `diary.test.ts` | Numerazione, permessi sulle voci, voti (anche con scritture contemporanee), schema D1 e vincoli, transazioni, errori puliti, origini ammesse, solo HTTPS in produzione, corpo con tetto |
| `photos.test.ts` | Controllo dei byte (anche JPEG veri), metadati, caricamento, permessi, tentativi ripetuti, KV che fallisce o ritarda, voce eliminata durante il caricamento, eliminazione, soglie di spazio, caricamenti simultanei |
| `catalog.test.ts` | Permessi sul catalogo, tetto di 215 (archiviare libera posti, riattivare a catalogo pieno, salvataggi contemporanei), impostazioni, raccolte, decisioni, proposte |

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
| Catalogo mensile a vuoto contro l'API locale | legge approvazioni e ricette; rispetta il tetto; rifiuta una candidata non verificata |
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
| `wrangler rollback` e `d1 time-travel` | Agiscono solo su Cloudflare | `DISASTER_RECOVERY.md` |
| Installazione e uso su un Nothing Phone reale | Nessun dispositivo | Fase D |
| Comandi su Windows PowerShell | Ambiente di sviluppo Linux. Gli script sono Node/TypeScript senza comandi di shell specifici | Fase A |
| Stampa della cartolina e lettura del QR dalla carta | Serve una stampante | C5 |
