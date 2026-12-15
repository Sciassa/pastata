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
