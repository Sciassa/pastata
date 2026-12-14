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
