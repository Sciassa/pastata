# Checklist prima della versione vera

Stato al 22.12.2026: account personali, trasferimento della gestione con il QR, contenuti personali tolti.
Ogni voce dice se è **chiusa** (con la prova) oppure **da fare da Pietro** su servizi veri.
I passi operativi sono in `AGGIORNAMENTO_PASTATA_SOCIAL.md`; qui c'è solo cosa deve risultare vero prima di consegnare.

## A. Chiuso nel codice (provato in locale)

| # | Requisito | Prova |
|---|---|---|
| A1 | Nessuno diventa proprietario facendo solo l'accesso; il primo proprietario nasce solo da `owner:bootstrap` | `auth.test.ts`; E2E stack |
| A2 | Accesso Google lato server (PKCE, `state`, `nonce`); nessun token in `localStorage`; *client secret* solo nel Worker | `auth.test.ts`; `check-build` |
| A3 | Ruoli controllati dal server a ogni richiesta; ogni rotta provata con ogni ruolo | `npm run test:worker` |
| A4 | QR monouso, atomico, non recuperabile dal database, non utilizzabile da chi lo crea; aprire il link non lo consuma; passano solo i ruoli, senza amicizie, avvisi o ricordi | `gift.test.ts`; E2E stack |
| A5 | Foto private: servite solo a chi ha il permesso, compresse, senza metadati, con soglie di spazio | `photos.test.ts` |
| A6 | Nessun numero massimo di ricette; identificativi unici anche con salvataggi contemporanei; la pubblicazione si ferma se un identificativo è riusato | `catalog.test.ts`, `deploy-flow.test.ts`, `scale.test.ts` |
| A7 | Backup completo (dati + foto) verificabile e ripristinabile; il ripristino non sovrascrive | prove locali di andata e ritorno, `backup.test.ts` |
| A8 | Nessun segreto, nessuna foto, nessuna traccia di Supabase o di codice demo nella build vera | `npm run build` (`check-build`) |
| A9 | La demo non contiene codice dell'API né dati veri | `npm run build:demo` (`check-build`) |
| A10 | Correzioni della revisione di sicurezza indipendente | `M09_SECURITY_AUDIT.md` §2 |
| A11 | Controlli automatici a ogni modifica (tipi, stile, test, build, prova di deploy, E2E stack) | `.github/workflows/ci.yml` |
| A12 | Le ricette di Seppia le scrive solo chi ha confermato il QR: non Pietro, non altri proprietari, nessuno prima del trasferimento | `seppia.test.ts`; E2E stack |
| A13 | Bozze, racconti originali e proposte dell'AI non escono da nessuna rotta pubblica | `seppia.test.ts`, `rewrite.test.ts` |
| A14 | La riscrittura non applica nulla da sola; ciò che non torna con il racconto viene bloccato; senza AI il sito funziona | `src/domain/rewrite/rewrite.test.ts`, `rewrite.test.ts` (modello **simulato**) |
| A15 | La ricetta di esempio c'è una volta sola e, eliminata, non torna (nemmeno dopo un ripristino) | `seppia.test.ts`, `backup.test.ts` |
| A16 | Il backup comprende il quaderno di Seppia e si ripristina senza doppioni | `backup.test.ts`; prova locale di andata e ritorno |

## B. Da verificare su servizi veri — *Pietro, nel collaudo (passo 3 della guida)*

- [ ] **Accesso con Google vero** con due account: entrano entrambi, senza invito, e scelgono nome e username.
- [ ] **Diario privato**: creare una pastata con una foto dal telefono; dall'altro account **non** si deve vedere.
- [ ] **Stesso dispositivo**: uscire e rientrare con l'altro account → nessun dato del primo (diario, preferiti,
      lista della spesa, foto).
- [ ] **Amicizia e ricordo condiviso**: richiesta per username, accettazione, invito a un ricordo, accettazione; poi
      togliere l'invitato e controllare che il ricordo e le sue foto gli spariscano
      (facoltativo prima della consegna).
- [ ] **Foto privata**: copiare l'indirizzo di una foto e aprirlo in una finestra anonima → non si deve vedere.
- [ ] **QR di prova**: `gift:qr -- --preview --url <prova>`, confermare con il secondo account; i ruoli si scambiano, il
      QR non vale una seconda volta, **nessuna amicizia, nessun avviso, nessun ricordo**, diario del secondo account vuoto.
- [ ] **Uscita**: «Esci» e «Esci da tutti i dispositivi» fanno davvero uscire.
- [ ] **Le ricette di Seppia, prima del QR di prova**: con l'account di Pietro (proprietario) la pagina mostra
      solo la ricetta di esempio e **non** c'è «Scrivi una ricetta».
- [ ] **Dopo il QR di prova**, con il secondo account: «Scrivi una ricetta» c'è; si crea una ricetta, si
      pubblica, si vede da una finestra anonima con il badge; con l'account di Pietro non si può modificare.
- [ ] **Riscrittura vera**: i sei racconti di prova di `M10_AI_REWRITE.md` §9. È l'unico modo per sapere se
      l'italiano del modello va bene. Se non va o non parte: `AI_REWRITE = "off"` e si scrive a mano.
- [ ] **Consumo AI**: dopo le prove, *Cloudflare → AI → Workers AI* mostra un consumo di poche centinaia di Neurons.
- [ ] **Telefono Android**: installazione sulla schermata Home; il catalogo si apre in modalità aereo.
- [ ] `npm run health:check` sull'indirizzo di prova e poi su quello vero → «Tutto a posto.»

## C. Configurazione dell'ambiente vero

- [ ] `npm run cloudflare:setup -- --production` fatto; `wrangler.jsonc` salvato su GitHub (solo identificativi).
- [ ] `npm run deploy:production` riuscito.
- [ ] `npm run cloudflare:secrets -- --production` fatto. Nessun segreto in file, GitHub o chat.
- [ ] Google: app **In production**, solo `openid email profile`, indirizzi di ritorno esatti (prova, vero, dominio).
- [ ] **Nessuna carta di credito** sull'account Cloudflare; Workers Paid e R2 non attivati. Workers AI resta nella
      quota gratuita: se chiede un pagamento, non accettare e spegni l'aiutante.
- [ ] Verifica in due passaggi attiva sugli account Cloudflare, Google e GitHub.
- [ ] `npm run owner:bootstrap -- --production --email …` e primo accesso di Pietro: è proprietario.
- [ ] Dominio: `www.pastata.it` risponde in HTTPS; `pastata.it` rimanda a `www`
      (regola «da root a www» attivata, non più in bozza).
- [ ] Variabile del repository `PASTATA_API_URL` impostata (per il catalogo mensile). Facoltativo: deploy automatico.

## D. Prima di consegnare

- [ ] In produzione **nessuno** ha ancora scritto nella sezione di Seppia: c'è solo la ricetta di esempio.
- [ ] Backup fatto, verificato e copiato su una chiavetta.
- [ ] QR vero creato con `npm run gift:qr -- --production`; file solo in `private\`, mai inviati o caricati online.
- [ ] `npm run gift:check -- --production` tutto ✔; `npm run gift:status -- --production` → «ATTIVO, in attesa di essere usato».
- [ ] QR inquadrato dal telefono: apre la pagina su `www.pastata.it`. **Conferma non premuta.**
- [ ] La demo e la versione vera restano separate: nessun dato della demo va copiato in produzione.

## E. Limiti noti, accettati

- Niente è stato provato su Cloudflare, Google e OVHcloud veri da chi ha scritto il codice: è lo scopo della sezione B.
- La riscrittura con l'AI è stata provata solo con un modello simulato. I controlli riducono gli errori ma non li
  azzerano (non verificano, per esempio, l'ordine dei passaggi): Seppia rilegge sempre prima di accettare.
- Oltre circa 1.400 ricette aggiunte nell'app la copia offline non contiene più quelle aggiunte (`M10_ARCHITECTURE.md` §8).
- Lighthouse mobile sotto 90 nelle misure locali (Home 78–80, Ricette 70): da rimisurare sul sito vero, che
  comprime i file.
- Sessioni di 90 giorni; foto a circa 300 KB; una foto nuova può impiegare fino a un minuto a comparire ovunque.
- Quote giornaliere del piano gratuito: oltre, l'API si ferma fino a mezzanotte UTC; il catalogo resta visibile.
- Google cancella le credenziali non usate per 6 mesi; GitHub spegne i lavori pianificati dopo 60 giorni senza
  attività nel repository. Rimedi in `GOOGLE_OAUTH_RECOVERY.md`, `DISASTER_RECOVERY.md` e `OWNER_HANDOVER.md`.
- Prova e vero dividono lo stesso gigabyte di foto: dopo il collaudo, `npm run storage:clean-preview`.
- Si pubblica solo con `npm run deploy:*` (o il workflow, che usa lo stesso script): `wrangler deploy` a mano salta
  il controllo degli identificativi del catalogo e il ritorno automatico alla versione precedente.
- Non si torna mai a una versione precedente agli account personali (schema prima di `0005`): mostrerebbe i diari
  personali a chi ha un ruolo nel ricettario. Lo script lo impedisce; a mano non va fatto (`DISASTER_RECOVERY.md` §3).
- Le azioni dei workflow sono fissate alla versione principale (`@v4`), non a un commit.
- GitHub Pages (demo) non permette intestazioni HTTP. La demo non contiene dati veri.
- Catalogo: stato e numeri in `DATA_QUALITY_REPORT.md`.
