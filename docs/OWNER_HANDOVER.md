# PASTATA?! passa a Seppia

Guida per il proprietario. Non serve saper programmare: si fa quasi tutto dal **pannello dell'app**.
Stato: 17.12.2026, dopo M09 (il sito gira su Cloudflare; Supabase non c'è più).

**Come Seppia diventa proprietario:** con la cartolina. Inquadra il QR, entra con Google, scrive il codice
(`GIFT_REDEMPTION.md`). Pietro non deve conoscere la sua email e nessuno condivide password.

Nessuno deve mai condividere le proprie password. Ogni passaggio si fa **invitando l'account dell'altro**, e alla fine Pietro viene rimosso, se Seppia lo vuole.

---

## 1. Cosa fa Seppia dall'app (pannello proprietario)

Si apre da **Profilo → Pannello** dopo aver fatto l'accesso con Google.

| Voglio… | Dove |
| --- | --- |
| Aggiungere una ricetta trovata su TikTok, Instagram o un blog | Pannello → Ricette → **Nuova ricetta**. Si incolla il link della fonte e si seguono 6 passaggi guidati; le stelle di velocità e le diete si calcolano da sole |
| Correggere una ricetta | apri la ricetta → **Modifica** |
| Nascondere una ricetta senza perderla | Pannello → Ricette → **Archivia** (si può ripristinare) |
| Eliminare una ricetta | Pannello → Ricette → **Elimina**. Resta eliminata anche quando il catalogo si aggiorna |
| Registrare una pastata, con foto e voti | **Diario → Nuova pastata** |
| Completare Pastata #001 (ricetta, data, voti) | Diario → #001 → **Modifica**. Si scrive solo quello che si ricorda davvero: ogni campo può restare vuoto |
| Cambiare la dedica, il nome nel sito, la ricetta in evidenza, i nomi delle categorie | Pannello → **Contenuti** |
| Approvare o scartare le ricette nuove trovate dal sistema | Pannello → **Candidate**. Ogni candidata mostra fonte, autore e controlli. *Approva* vale solo per quella versione: se la scheda cambia, va riapprovata |
| Leggere le ricette proposte da Pietro o dagli amici | Pannello → **Proposte**. *Aggiungi a mano* apre l'editor con il link già compilato; *Scarta* la chiude |
| Invitare Pietro o un amico | Pannello → **Accessi → Invita**: email Google e ruolo. *Membro* vede, scrive nel diario e propone ricette; *Collaboratore* può anche correggere le pastate del diario. Solo la proprietaria modifica il catalogo |
| Togliere l'accesso a qualcuno | Pannello → Accessi → **Rimuovi**. L'effetto è immediato |
| Fare una copia di sicurezza | Pannello → **Dati e backup → Scarica backup** (ricette, impostazioni, diario, raccolte, accessi, proposte e decisioni) e **Scarica le foto** (archivio ZIP con elenco e impronte). Conviene farlo ogni tanto e tenere i file in un posto privato |
| Rimettere ricette e impostazioni da un backup | Pannello → Dati e backup → **Ripristina** |
| Vedere quanto spazio occupano le foto | Pannello → **Dati e backup → Foto del diario**. Il sito avvisa al 70% e all'85% e ferma i nuovi caricamenti a 900 MB; non cancella mai nulla da solo |
| Uscire da tutti i telefoni, cancellare il proprio account | **Profilo** |

I ruoli sono controllati dal server a ogni richiesta, non dall'interfaccia: un invitato non può darsi più permessi da solo, e non si può rimuovere l'ultimo proprietario.

Ogni 90 giorni il sito chiede di rifare «Accedi con Google»: è normale.

### Il catalogo che cresce da solo (ma solo con il suo sì)

Due automatismi gratuiti di GitHub Actions lavorano sul repository:

| Quando | Cosa fa | Cosa non fa |
| --- | --- | --- |
| Ogni lunedì mattina (*Catalogo settimanale*) | Legge i feed pubblici di 10 siti di ricette (`data/queue/sources.json`), tiene solo i titoli di pasta e li mette in coda | Non pubblica niente e non legge pagine dietro login |
| Il 1° di ogni mese (*Catalogo mensile*) | Pubblica **solo** le candidate approvate da Seppia nella versione approvata, ricostruisce e controlla il catalogo, poi aggiorna il sito | Se non c'è nulla di approvato non cambia nulla. Una ricetta modificata dopo l'approvazione non passa |

Per il mensile serve una **variabile** del repository (non è un segreto): *Settings → Secrets and variables →
Actions → Variables* → `PASTATA_API_URL` = `https://www.pastata.it`. Senza, il mensile non trova approvazioni e
non pubblica. Perché il sito si aggiorni da solo dopo il mensile serve anche il deploy automatico
(`DEPLOYMENT_GUIDE.md` §6); altrimenti Pietro pubblica dal PC con `npm run deploy:production`.

**Tornare indietro**: *Actions → Catalogo mensile → Run workflow*, nel campo *rollback* si scrive l'id del rilascio
(in `data/releases.json`, per esempio `2027-01-01-3`). Le ricette di quel rilascio escono dal catalogo; le altre restano.

GitHub spegne i lavori pianificati dopo 60 giorni senza attività nel repository: si riaccendono da
*Actions → (workflow) → Enable workflow*. Il sito funziona comunque; si ferma solo l'arrivo di ricette nuove.

## 2. Chi possiede cosa, e come si passa

Il regalo trasferisce il **ricettario**: dal momento in cui scarta il codice, Seppia è proprietario nell'app e
Pietro diventa collaboratore. Gli **account tecnici** restano di Pietro finché non decidete diversamente.
Non c'è fretta e non è obbligatorio: il sito funziona allo stesso modo.

| Cosa | Di chi è dopo il regalo | Come si passa a Seppia | Verificato? |
| --- | --- | --- | --- |
| **Ruolo nell'app** | Seppia (proprietario) | Fatto con il codice regalo. Per togliere o cambiare Pietro: Pannello → Accessi | Provato in locale |
| **Codice (GitHub)** | Pietro | Repository → *Settings → General → Transfer ownership* → nome utente GitHub di Seppia, che accetta via email. In alternativa Seppia ne fa un *fork* | Procedura standard di GitHub, non provata |
| **Sito, dati e foto (Cloudflare)** | Pietro | Strada semplice: Pietro invita Seppia nel proprio account Cloudflare (*Manage Account → Members*) come amministratore; l'account resta lo stesso. Strada pulita: Seppia crea il **suo** account e si trasloca con il backup (sotto) | Non provato. Non ho trovato una procedura ufficiale per spostare un Worker con D1 e KV da un account all'altro |
| **Dominio (OVHcloud)** | Chi lo ha comprato | Cambio di intestatario dall'area cliente OVHcloud. La zona DNS su Cloudflare si sposta con la [guida Cloudflare](https://developers.cloudflare.com/fundamentals/manage-domains/move-domain/) | Non provato: rileggere le pagine dei fornitori prima di farlo |
| **Accesso Google (Google Cloud)** | Pietro | *IAM & Admin → IAM → Grant access* all'email di Seppia con ruolo **Owner**; Seppia accetta; poi può rimuovere Pietro. Oppure Seppia crea un client nuovo e lo carica con `npm run cloudflare:secrets -- --production --force` | Procedura standard di Google Cloud, non provata |

### Trasloco su un account Cloudflare di Seppia

1. Sul vecchio account: `npm run backup:export -- private/backup-trasloco --production`, poi `backup:verify`.
2. Seppia crea un account Cloudflare gratuito. Dal PC: `npm run cloudflare:login` con il suo account.
3. Si azzerano gli identificativi di produzione in `wrangler.jsonc` (si rimettono a `DA_CONFIGURARE`), poi
   `npm run cloudflare:setup -- --production`, `npm run deploy:production`, `npm run cloudflare:secrets -- --production`.
4. `npm run backup:restore -- private/backup-trasloco --production` (prima con `--dry-run`).
5. Dominio: la zona `pastata.it` va spostata sul nuovo account, poi `npm run cloudflare:domain`.
6. Tutti rifanno l'accesso con Google. I ruoli restano quelli del backup.

Dettagli e casi d'errore: `DISASTER_RECOVERY.md` §5. È la stessa procedura del ripristino da zero, provata in locale.

## 3. Pulizia finale (se Seppia lo desidera)

- [ ] Pietro rimosso o lasciato collaboratore nell'app (Pannello → Accessi).
- [ ] Pietro rimosso dall'account Cloudflare e dal progetto Google Cloud, se sono stati passati.
- [ ] **Rotazione dei segreti** dopo un passaggio di account: nuovo *client secret* su Google Cloud e
      `npm run cloudflare:secrets -- --production --force`. `SESSION_SECRET` e `GIFT_PEPPER` non serve cambiarli.
- [ ] Pietro cancella dal proprio computer la foto in `private/` e i backup locali, se Seppia lo preferisce.

## 4. Manutenzione minima

- **Niente di settimanale o mensile.** Il sito non va «tenuto sveglio» e non va in pausa se nessuno lo apre.
- **Una volta l'anno**: rinnovare il dominio `pastata.it`. Se scade, `www.pastata.it` smette di rispondere
  (i dati restano al sicuro; `DISASTER_RECOVERY.md` §7).
- **Ogni tanto**: un backup dal pannello, conservato in un posto privato.
- **Se arriva un'email da Google Cloud** su credenziali inutilizzate: basta che qualcuno esca e rientri nel sito con
  Google. Google cancella le credenziali se per 6 mesi nessuno fa un nuovo accesso (restare collegati non conta).
  Se succede, i dati non si perdono: procedura in `GOOGLE_OAUTH_RECOVERY.md`.
- **Se il diario dà errore ma le ricette si vedono**: è stata superata una quota giornaliera del piano gratuito.
  Torna a posto da solo dopo la mezzanotte UTC. Non parte nessun addebito.
- **Costi**: tutto gratuito tranne il dominio (`M09_COSTS_AND_LIMITS.md`). Nessun servizio passa da solo a un piano
  a pagamento finché sull'account Cloudflare non c'è una carta di credito.

## 5. Cosa non è (ancora) verificato

- L'accesso con Google e il riscatto del regalo sono stati provati in locale con account finti, **non con account
  veri**: la prova generale è in `OPERAZIONI_PIETRO.md` (A8).
- I due automatismi del catalogo sono stati provati in locale contro l'API locale, non su GitHub con il sito vero.
- I passaggi degli account tecnici non sono stati provati. Le condizioni dei fornitori cambiano: prima di farli
  conviene rileggere le loro pagine.
