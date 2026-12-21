# PASTATA?! — account personali, amici, ricordi condivisi: stato dei lavori

Documento di lavoro: serve a riprendere dopo un'interruzione. Aggiornato a ogni tappa.

- **Branch:** `feature/pastata-social-personal-accounts`
- **Commit di partenza:** `b6cbf18` (`main`, con M09 + M10 unite dalla PR 4)
- **Versione di riserva sempre pubblicabile:** `main` a `b6cbf18` (ricettario, regalo, ricette di Seppia; diario solo su invito)

## Decisioni di architettura

1. **Account.** Chiunque acceda con Google ha un account personale completo (`users`, chiave stabile `google_sub`).
   La tabella `members` resta ma significa solo **ruolo nel ricettario** (`owner`, `collaborator`; `member` non dà
   poteri). Un ruolo non dà mai accesso ai dati personali di altri.
2. **Profilo.** Colonne nuove su `users`: `username` (unico, minuscolo, null finché non si completa «Come ti chiamiamo
   in cucina?»), `display_name`, `avatar` (uno degli avatar già pronti). Regole in `src/domain/social.ts`.
   Agli altri si mostra solo `Person` = username, nome, avatar: mai email, mai identificativi interni.
3. **Diario.** Si riusano `diary_entries`, `diary_ratings`, `diary_photos` (migrazioni solo additive: gli strumenti di
   backup, ripristino, importazione e controllo dello spazio continuano a funzionare). Colonne nuove: `owner_id`
   (proprietario, `ON DELETE CASCADE`), `seq` (numero della pastata per proprietario), `servings`, `gift_share`.
   `number` resta come numero tecnico globale (1–9999, unico): lo assegna il server (primo libero). Limite noto: 9.999
   ricordi in tutto, eredità dello schema 0001; si toglie solo con una migrazione non additiva, da fare con calma.
   Voci esistenti: `owner_id = created_by`. Voci senza autore: restano nel database, invisibili, da assegnare a mano.
4. **Ricordi condivisi.** `memory_participants (entry_id, user_id, status invited|accepted|declined)`: un solo ricordo,
   più persone collegate. Si invitano solo amici. Prima di accettare l'invitato vede solo chi invita, numero, titolo o
   ricetta, data. Dopo: legge tutto il ricordo, può aggiungere foto e il proprio voto, può uscirne.
5. **Amicizie.** `friendships (user_a < user_b, status pending|accepted, requested_by)`: una riga per coppia, quindi
   niente doppioni; due richieste incrociate diventano amicizia. `user_blocks (blocker_id, blocked_id)`.
   L'amicizia non apre nulla: serve solo a potersi invitare ai ricordi.
6. **Notifiche.** Tabella `notifications`; il contatore dei non letti viaggia con `/api/me` (nessun polling).
7. **Limiti anti-abuso.** `rate_counters (scope, kind, day, n)`: richieste di amicizia, ricerche, inviti, ricordi e foto
   al giorno. Spazio foto: quota per account + soglia globale (KV gratuito: 1 GB per tutto l'account Cloudflare).
8. **Regalo.** Invariato (codice monouso, chi riscatta gestisce il ricettario, chi lo gestiva diventa collaboratore).
   In più, nello stesso passaggio atomico: chi riscatta riceve condivisi i ricordi di chi ha creato il codice segnati
   `gift_share = 1` (la Pastata #001) e i due diventano amici. Nient'altro passa di mano.
9. **Stato personale.** `user_state (user_id, key shopping|pantry, value)`: lista della spesa e «in casa» seguono
   l'account. All'uscita i dati personali sul dispositivo si cancellano.

## Che cosa succede quando…

| Evento | Effetto |
|---|---|
| Si elimina un ricordo | Sparisce per tutti: testo, voti, foto (i byte si tolgono dall'archivio), inviti, notifiche |
| Chi ha scritto il ricordo elimina l'account | I suoi ricordi spariscono per tutti, come sopra |
| Un partecipante elimina l'account | Esce dai ricordi altrui; le foto e i voti che aveva aggiunto spariscono |
| Il proprietario toglie un partecipante | Accesso revocato subito; foto e voti aggiunti da quella persona spariscono |
| Un partecipante esce | Come sopra, per sua scelta |
| Si toglie l'amicizia | Gli inviti in sospeso tra i due si annullano; i ricordi già accettati restano finché uno dei due non esce o viene tolto |
| Uno blocca l'altro | Via amicizia, richieste, inviti e ricordi condivisi tra i due (in entrambi i sensi); niente più ricerche, richieste, inviti |
| Si elimina una foto | La elimina chi l'ha caricata o chi ha scritto il ricordo; i byte si tolgono dall'archivio |

## Tappe

| Tappa | Stato |
|---|---|
| M00 Audit e baseline | fatto |
| Contratto API (`src/lib/backend/types.ts`, `cloudflare.ts`, `src/domain/social.ts`) | fatto |
| M01 Migrazione 0005 | in corso |
| M02–M08 Server (profili, diario, amici, ricordi, notifiche, regalo, quote) | in corso |
| Interfaccia (account, profilo, diario, amici, notifiche) | in corso |
| M09 Ridisegno desktop | in corso |
| M10–M12 Privacy, prove, documenti, PR | da fare |

## Prossimo passo concreto

Migrazione `worker/migrations/0005_social.sql`, poi le rotte del Worker e i loro test.
