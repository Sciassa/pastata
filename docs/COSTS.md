# Costi e limiti — PASTATA?!

Da M09 (17.12.2026) l'infrastruttura è Cloudflare + Google + GitHub, nei piani gratuiti.
**Il documento completo, con fonti ufficiali, tabella per servizio e simulazioni a 5 e 10 anni, è
`M09_COSTS_AND_LIMITS.md`.** Qui c'è solo il riassunto.

Budget complessivo del regalo: **massimo 20 €**, dominio e materiale fisico compresi. Nessun abbonamento mensile.

| Voce | Costo | Note |
| --- | --- | --- |
| Sito, API, database, foto (Cloudflare Workers, D1, KV) | 0 € | Piani gratuiti, senza carta di credito. Oltre le quote giornaliere il servizio dà errore fino al giorno dopo: non parte un addebito |
| DNS e HTTPS (Cloudflare) | 0 € | |
| Accesso con Google | 0 € | Nessuna API a consumo |
| Repository e automatismi (GitHub, repository pubblico) | 0 € | |
| Font, illustrazioni, logo, mascotte | 0 € | Font con licenza SIL OFL, il resto originale |
| **Dominio `pastata.it` (OVHcloud)** | **circa 3,65 € il primo anno** | 2,99 € + IVA; rinnovo 8,99 € + IVA (circa 11 €) ogni anno. Listino del 17.12.2026 |
| Stampa di cartolina, fascetta, certificato | eventuale | PDF pronti in `print/`, stampabili anche a casa |
| Pacco di pasta | a parte | Nel budget dei 20 € |

Nessuna API di intelligenza artificiale, nessun servizio a consumo, nessuna funzione che richieda un abbonamento.

## Cosa può far spendere per errore

- Mettere una carta di credito sull'account Cloudflare e attivare **Workers Paid** (minimo 5 $ al mese) o **R2**
  (a consumo). PASTATA?! non usa né l'uno né l'altro.
- Il **rinnovo automatico** del dominio, se attivo: è l'unico addebito ricorrente previsto.
- Aggiungere al carrello OVHcloud servizi oltre al dominio (hosting, email, protezioni): non servono.

## Cosa richiede attenzione nel tempo

- Rinnovo annuale del dominio.
- Google cancella le credenziali di accesso non usate per 6 mesi (avvisa via email).
- GitHub spegne i lavori pianificati dopo 60 giorni senza attività nel repository.
- Spazio foto: 1 GB gratuito; l'app avvisa al 70% e all'85% e ferma i caricamenti a 900 MB.

Nessun fornitore promette che il piano gratuito resti tale per sempre. Il backup completo (dati e foto) permette
di spostarsi altrove.

## Storico

Fino a M08 il progetto prevedeva Supabase Free (database, accesso, foto) e Cloudflare Pages. È stato sostituito
perché Supabase Free mette in pausa i progetti inattivi: `M09_MIGRATION_AUDIT.md`.
