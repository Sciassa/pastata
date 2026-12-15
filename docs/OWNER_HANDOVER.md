# PASTATA?! passa a Seppia

Guida per il proprietario. Non serve saper programmare: si fa quasi tutto dal **pannello dell'app** e, una tantum, da alcune pagine web dei servizi gratuiti.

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
| Invitare Pietro o un amico | Pannello → **Accessi → Invita**: email Google e ruolo. *Membro* vede e scrive nel diario; *Collaboratore* può anche modificare le ricette |
| Togliere l'accesso a qualcuno | Pannello → Accessi → **Rimuovi**. L'effetto è immediato |
| Fare una copia di sicurezza | Pannello → **Dati e backup → Scarica backup**. Conviene farla ogni tanto e conservarla nel proprio cloud |
| Rimettere ricette e impostazioni da un backup | Pannello → Dati e backup → **Ripristina** |

I ruoli sono controllati dal database, non solo dall'interfaccia: un invitato non può darsi più permessi da solo, e non si può rimuovere l'ultimo proprietario.

## 2. Cosa possiede Seppia e come si trasferisce

Ci sono due strade. **A** è la più semplice se Pietro non ha ancora creato nulla.

### Strada A — tutto creato con gli account di Seppia

Seppia (con Pietro accanto) crea i servizi con i propri account seguendo `DEPLOYMENT_GUIDE.md`. Pietro viene solo invitato come membro dell'app. Non c'è nulla da trasferire.

### Strada B — Pietro ha preparato tutto e poi lo passa

| Cosa | Come si passa | Note |
| --- | --- | --- |
| **Codice (GitHub)** | Pietro: repository → *Settings → General → Transfer ownership* → nome utente GitHub di Seppia. Seppia accetta l'email | Il repository è pubblico e non contiene foto né segreti. In alternativa Seppia ne fa un *fork* |
| **App, database, foto (Supabase)** | Seppia crea una sua organizzazione Supabase (Free). Pietro: *Project Settings → General → Transfer project* verso quell'organizzazione. Per farlo Pietro deve essere proprietario di entrambe, quindi Seppia lo invita temporaneamente nella propria, e poi lo rimuove | Requisiti ufficiali: [project transfer](https://supabase.com/docs/guides/platform/project-transfer/requirements). Un'organizzazione Free oltre quota non può ricevere progetti. Se il trasferimento non è possibile: progetto nuovo per Seppia + backup + foto, vedi sotto |
| **Sito (Cloudflare Pages)** | Non risulta un trasferimento diretto di un progetto Pages tra account. Seppia crea il proprio progetto Pages collegato al repository (10 minuti, `DEPLOYMENT_GUIDE.md` §3) e Pietro elimina il suo | In alternativa Pietro invita Seppia come amministratore del proprio account Cloudflare. Funziona, ma l'account resta di Pietro |
| **Dominio** | Dipende dal registrar. In Cloudflare Registrar lo spostamento tra account richiede la conferma di entrambi ([guida](https://developers.cloudflare.com/registrar/account-options/inter-account-transfer/)); con altri registrar c'è il cambio di intestatario o il trasferimento | Il più semplice: registrarlo da subito con i dati di Seppia come intestatario. Il DNS si sposta con la [guida Cloudflare](https://developers.cloudflare.com/fundamentals/manage-domains/move-domain/) |
| **Login Google (Google Cloud)** | Pietro: *IAM & Admin → IAM → Grant access* all'email di Seppia con ruolo **Owner**; Seppia accetta; poi Seppia rimuove Pietro | Oppure Seppia crea un nuovo client OAuth e incolla ID e secret in Supabase (*Authentication → Providers → Google*) |
| **Ruolo nell'app** | Seppia è owner dall'invito iniziale. Per togliere Pietro: Pannello → Accessi | |

### Se il progetto Supabase va rifatto da zero (migrazione)

1. Seppia crea un progetto Free ed esegue le 3 migrazioni (`DEPLOYMENT_GUIDE.md` §1).
2. Nel nuovo progetto: invito owner per Seppia (§4 della guida).
3. Nel vecchio progetto: *Pannello → Scarica backup*; foto scaricate da *Storage → diary-photos*.
4. Nel nuovo: *Pannello → Ripristina* (ricette e impostazioni). Il diario si ricrea dall'app oppure da un `pg_dump` del vecchio database. La foto #001 si ricarica con lo script.
5. In Cloudflare si aggiornano `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`, poi *Retry deployment*.
6. In Google Cloud il redirect URI diventa quello del nuovo progetto.

## 3. Pulizia finale (se Seppia lo desidera)

- [ ] Pietro rimosso o retrocesso a membro nell'app (Pannello → Accessi).
- [ ] Pietro rimosso dall'organizzazione Supabase, dall'account Cloudflare e dal progetto Google Cloud.
- [ ] **Rotazione delle chiavi**:
  - Supabase → *Project Settings → API*: rigenera le chiavi (o crea nuove *secret keys* e revoca le vecchie), poi aggiorna `VITE_SUPABASE_PUBLISHABLE_KEY` su Cloudflare e rifai il deploy.
  - Google Cloud: rigenera il *client secret* e incollalo in Supabase.
  - Cambia la password del database (*Database → Settings*).
- [ ] Pietro cancella dal proprio computer la copia della foto in `private/` (se Seppia lo preferisce) e qualunque backup locale.

## 4. Manutenzione minima

- **Se il diario dice "non raggiungibile"**: il database gratuito va in pausa dopo una settimana senza uso. Vai su supabase.com → progetto → *Restore project* e aspetta qualche minuto. Le ricette funzionano comunque.
- **Backup**: una volta ogni tanto, dal pannello.
- **Aggiornamenti**: non servono per continuare a usare il sito. Il catalogo è dentro il sito e funziona anche offline.
- **Costi**: tutto gratuito tranne il rinnovo annuale del dominio. Nessun servizio passa da solo a un piano a pagamento (`COSTS.md`).

## 5. Cosa non è (ancora) verificato

- Il login Google è stato scritto secondo la documentazione di Supabase ma **non provato con un account reale**: va controllato al primo deploy (`DEPLOYMENT_GUIDE.md` §5).
- I trasferimenti dei servizi seguono le procedure pubblicate dai fornitori a dicembre 2026; prima di farli conviene rileggere le loro pagine, perché cambiano.
