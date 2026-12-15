# Decisioni

Formato: data · decisione · motivo.

- 2026-12-14 · **Foto #001 fuori dal repository.** Il repo `Sciassa/pastata` è pubblico. La foto vive in `private/` (gitignored) e si importa nello storage privato con `npm run import:pastata-001`.
- 2026-12-14 · **Ricerca ricette parallela con 4 subagent** su partizioni di fonti disgiunte, per rispettare "una fonte = una ricetta" senza collisioni. Il codice di validazione/dedup è deterministico (script), non delegato al modello.
- 2026-12-14 · **Livelli di verifica espliciti** per ogni fonte: `fetched` (pagina letta), `search_indexed` (vista solo nei risultati di ricerca), `not_accessible` (esclusa). Il report conta separatamente.
- 2026-12-14 · **Immagini: illustrazioni procedurali originali**, non fotografie. Nessun generatore d'immagini gratuito autorizzato è disponibile; le foto dei creator non sono riutilizzabili; i domini di stock non sono raggiungibili da questo ambiente. Ogni ricetta ha un'illustrazione deterministica (formato di pasta reale disegnato + colore del condimento + glifi degli ingredienti protagonisti). Sono dichiarate come illustrazioni.
- 2026-12-14 · **Niente Tailwind né Motion.** CSS con custom properties e Web Animations API: meno dipendenze, controllo tipografico fine, bundle più leggero. Le poche animazioni (estrazione, sheet, feedback) non giustificano una libreria.
- 2026-12-14 · **TypeScript 6.0** invece di 7.x: typescript-eslint supporta < 6.1.
- 2026-12-14 · **Font**: Archivo variabile (assi peso + larghezza, OFL) per titoli condensati "da pacco di pasta" e testo; IBM Plex Mono (OFL) solo per dati numerici. Dot-matrix disegnato in SVG da noi (wordmark, numeri, mascotte), non un font: niente testi lunghi in dot-matrix.
- 2026-12-14 · **Direzione visiva "Etichetta"** scelta su "Terminale" (vedi DESIGN_SYSTEM.md §1).
- 2026-12-14 · **Ruoli**: guest (anonimo), autenticato non invitato (solo dati locali), membro, collaboratore, owner. Owner solo tramite invito esplicito eseguito nel SQL editor di Supabase (accesso al progetto = prova di titolarità), mai al primo login.
- 2026-12-14 · **Telemetria di Impeccable disattivata** (`impeccable telemetry off`): nessun dato del progetto inviato a terzi.
- 2026-12-14 · **UI/UX Pro Max**: il suo generatore automatico ha proposto Claymorphism + terracotta; scartato perché contrario al brief. Usate le sue linee guida UX (touch target, spacing, haptics, overscroll).
- 2026-12-15 · **Diario senza ricetta ammesso** (migrazione `20261215000001`): Pastata #001 ha ricetta ignota, e anche l'opzione "Non ricordo" dell'editor lo richiede. Il vincolo che imponeva ricetta o titolo è stato rimosso; il test RLS lo verifica.
- 2026-12-15 · **Mascotte ridisegnata** dopo la prima QA visiva: a 16 px la prima versione sembrava una batteria. Ora mantello ovale, pinna a frangia, occhio con pupilla a W dentro la testa, un tentacolo che regge uno spaghetto.
- 2026-12-15 · **Backend in memoria solo per gli E2E** (`--mode e2e`): permette di testare diario, ruoli, upload e pannello nel browser senza credenziali. Il build di produzione si ferma se è attivo. Non sostituisce la verifica su Supabase reale.
- 2026-12-15 · **CSP rigida senza inline** (`script-src 'self'`, `style-src 'self'`): il tema iniziale sta in `public/theme-init.js`, non in uno script inline. Gli stessi header valgono in `vite preview`, quindi i test girano con la CSP attiva.
- 2026-12-15 · **Prestazioni**: il catalogo è importato staticamente in un chunk proprio, scaricato in parallelo e pronto al primo disegno (niente scheletri che spostano la pagina: CLS da 0,21 a 0). Zod esce dal percorso critico: costanti in `src/domain/constants.ts`, validazione delle impostazioni scritta a mano, `reconcile` caricato on demand. Bundle principale da 469 KB a 58 KB. Intestazione statica nell'HTML per la prima pittura. Archivo ridotto con fontTools agli assi usati (−33 %).
- 2026-12-15 · **Materiali stampabili da HTML con Playwright** (PDF vettoriali + PNG): stessi caratteri e wordmark del sito. Il QR si genera solo con `--url` reale, altrimenti resta uno spazio dichiarato.
- 2026-12-16 · **Restyle "Sporty editorial"** al posto della direzione Nothing/dot-matrix, su richiesta di Pietro con due mockup. Nessun tema alternativo: un'identità sola. Dot-matrix, IBM Plex Mono e generatori `src/brand/*` rimossi.
- 2026-12-16 · **Mascotte e illustrazioni da script** (SVG deterministici), non da generatori d'immagini: originali, rigenerabili, senza licenze di terzi.
- 2026-12-16 · **Testo rosso con token separato** (`--c-red-text` `#D00610`): `#E50914` resta il rosso del marchio per riempimenti e grafica, ma come testo piccolo sul fondo caldo non arriva ad AA.
- 2026-12-16 · **Demo come build separato** (`__DEMO__` sostituito al build), non come interruttore a runtime: nel build live il codice demo non esiste. Backend demo in IndexedDB, foto come Blob, persone di prova con email `@demo.invalid`.
- 2026-12-16 · **Router a hash solo nella demo** (GitHub Pages non riscrive gli URL); `404.html` riporta i percorsi veri agli indirizzi con `#`. La versione live resta con percorsi normali.
- 2026-12-16 · **CSP della demo nel meta tag**, con `connect-src 'self'`: GitHub Pages ignora `_headers`, e la policy impedisce anche per errore qualsiasi chiamata a Supabase.
- 2026-12-16 · **Inviti accettati solo con email confermata in `auth.users`**, non con `user_metadata.email_verified` (modificabile dall'utente). Consigliato anche disattivare il provider Email in Supabase.
- 2026-12-16 · **Catalogo a blocchi durante lo scorrimento** (12 card subito, poi 24 alla volta) per alleggerire il primo disegno; nessun pulsante "carica altro".
- 2026-12-16 · **Pagina "La nostra storia" senza ricordi inventati**: testo di partenza con i soli fatti forniti da Pietro, modificabile dall'owner; tappe solo dal diario reale.
- 2026-12-15 · **Mascotte tracciate dalle reference approvate**, non ridisegnate da zero: la milestone 03 chiede fedeltà prima che originalità. Tracciamento potrace a livelli di colore; reference fuori dal repository, script in `scripts/trace/`.
- 2026-12-15 · **Wordmark ricostruito dal font**, non tracciato: il tracciato del mockup veniva frastagliato. Archivo wdth 78 / wght 900 con lettere posizionate sul mockup: nitido a ogni scala e rigenerabile.
- 2026-12-15 · **Pose 04–12 composte** dalle parti tracciate più oggetti disegnati in codice, senza nuove espressioni: un'altra mano avrebbe tradito lo stile approvato.
- 2026-12-15 · **Nessun asset dalla versione Codex**: `Sciassa/pastata-openai` contiene solo un README.
- 2026-12-15 · **Testo della storia nuovo senza sovrascrivere**: il vecchio testo di partenza, se salvato identico, vale come non personalizzato; qualsiasi altro testo salvato resta.
- 2026-12-15 · **Catalogo ancora nel percorso critico** nonostante Lighthouse < 90 su quasi tutte le pagine: cambiarlo è architettura, non grafica. Misure in `DESIGN_QA_M3.md`.
- 2026-12-15 · **Prima pastata: robiola, non burrata** (correzione di Pietro). Testo, ingredienti e illustrazioni aggiornati; un testo della storia già personalizzato resta com'è.
- 2026-12-15 · **Niente dedica nella pagina storia**: su richiesta di Pietro la dedica resta solo nella pagina regalo.
