# PASTATA?! — account personali, amici, ricordi condivisi: stato dei lavori

Documento di lavoro: serve a riprendere dopo un'interruzione. Aggiornato a ogni tappa (ultima: 22.12.2026).

- **Branch:** `feature/pastata-social-personal-accounts`
- **Commit di partenza:** `b6cbf18` (`main`, con M09 + M10 unite dalla PR 4)
- **Nessuna versione di riserva precedente:** oltre la migrazione `0005` si corregge solo in avanti (`DISASTER_RECOVERY.md` §3)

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
   `number` resta come numero tecnico globale (1–9999, unico): lo assegna il server (il successivo al più alto; i buchi
   si riusano solo arrivati a 9999). Limite noto: 9.999
   ricordi in tutto, eredità dello schema 0001; si toglie solo con una migrazione non additiva, da fare con calma.
   Voci esistenti: `owner_id = created_by`. Voci senza autore: restano nel database, invisibili, da assegnare a mano.
4. **Ricordi condivisi.** `memory_participants (entry_id, user_id, status invited|accepted|declined)`: un solo ricordo,
   più persone collegate. Si invitano solo amici. Prima di accettare l'invitato vede solo chi invita, numero, titolo o
   ricetta, data. Dopo: legge tutto il ricordo, può aggiungere foto e il proprio voto, può uscirne.
5. **Amicizie.** `friendships (user_a < user_b, status pending|accepted, requested_by)`: una riga per coppia, quindi
   niente doppioni; due richieste incrociate diventano amicizia. `user_blocks (blocker_id, blocked_id)`.
   L'amicizia non apre nulla: serve solo a potersi invitare ai ricordi.
   `blocked_identities (blocker_id, sub_hash)`: se chi è stato bloccato elimina l'account e si reiscrive con lo stesso
   account Google, il blocco e i contatori anti-abuso lo ritrovano (impronta HMAC del `sub`, mai il `sub` in chiaro;
   `worker/lib/identity.ts`).
6. **Notifiche.** Tabella `notifications`; il contatore dei non letti viaggia con `/api/me` (nessun polling).
7. **Limiti anti-abuso.** `rate_counters (scope, kind, day, n)`: richieste di amicizia, ricerche, inviti, ricordi e foto
   al giorno. Spazio foto: quota per account + soglia globale (KV gratuito: 1 GB per tutto l'account Cloudflare).
8. **Trasferimento della gestione** (rivisto il 22.12.2026). Un QR monouso cambia **solo i ruoli**: chi conferma gestisce il
   ricettario, chi lo gestiva diventa collaboratore. Nessuna amicizia, avviso o ricordo automatico. La colonna
   `gift_share` della 0005 resta nel database, inutilizzata.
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

| Tappa | Stato | Commit |
|---|---|---|
| M00 Audit e baseline | fatto | — |
| Contratto API (`src/lib/backend/types.ts`, `cloudflare.ts`, `src/domain/social.ts`) | fatto | `a2f090d` |
| M01 Migrazione 0005 | fatto | `2e24fde` |
| M02–M08 Server (profili, diario, amici, ricordi, notifiche, regalo, quote) | fatto | `1177f35`, `b9d0a51` |
| Strumenti (backup, ripristino, salute) | fatto | `0fd3738`, `211df6f` |
| Aggiornamento di un database già in uso (prova dedicata) | fatto | `3866d9a` |
| Revisione indipendente di sicurezza: 8 difetti medi o bassi, 6 corretti e 2 attenuati | fatto | `016ab63`, `396d9d2` |
| Interfaccia (account, profilo, diario, amici, notifiche, isolamento sul dispositivo) | fatto, unita | `9ba8ed0` |
| M09 Ridisegno desktop (contenitori, home, catalogo, ricetta, pagine di servizio) | fatto, unito | `5eab70b` |
| Storia completa nel browser sullo stack vero in locale | fatto | `a172baa` |
| QA visiva delle pagine nuove con il layout desktop (15 larghezze) | fatto | `f14258e` |
| M12 Documenti, pull request | fatto | vedi la pull request |
| Revisione finale: via Pastata #001 speciale, Storia, dediche; trasferimento con QR; ritorno indietro bloccato prima di 0005; testi essenziali | vedi la pull request | — |
| P2 (commenti, reazioni, statistiche tra amici) | **non fatto**, per scelta: prima la stabilità | — |

Già dentro, anche se erano elencate come P2: foto aggiunte dai partecipanti e voto individuale di ogni partecipante.

## File principali

- Database: `worker/migrations/0005_social.sql`
- Server: `worker/routes/{auth,diary,social,people,gift,admin,catalog}.ts`,
  `worker/lib/{authz,people,rate,identity,photos,session,validate}.ts`
- Sito: `src/state/{auth,privacy,sync}.ts`, `src/pages/{Welcome,Profile,Friends,Notifications,Diary,DiaryEntry,DiaryEditor,Admin,Privacy}.tsx`,
  `src/styles/{tokens,base,app,social}.css`
- Prove: `worker/test/{social,hardening,upgrade}.test.ts` (nuove), `diary`, `photos`, `gift`, `auth`, `backup`;
  `e2e/social.spec.ts`; `e2e-worker/regalo.spec.ts`
- Strumenti: `scripts/lib/{backup,relink,migrations}.ts`, `scripts/ops/{backup,health,gift}.ts`, `scripts/lib/gift-qr.ts`
- Guide: `docs/AGGIORNAMENTO_PASTATA_SOCIAL.md`, `docs/SOCIAL_COSTS_AND_LIMITS.md`, `docs/SOCIAL_SECURITY_REVIEW.md`,
  `docs/SOCIAL_TEST_REPORT.md`, `docs/DESIGN_QA_DESKTOP.md`

## Prove eseguite

Numeri e dettagli in `docs/SOCIAL_TEST_REPORT.md`. Tutte in locale: nessuna su Cloudflare o Google veri.

## Problemi aperti

- Niente di tutto questo è stato provato sul sito di prova vero: lo fa Pietro seguendo `AGGIORNAMENTO_PASTATA_SOCIAL.md`.
- Tetto di 9.999 ricordi in tutto il sito (numero tecnico): `SOCIAL_COSTS_AND_LIMITS.md` §4.
- Tornare a una versione precedente alla 0005 esporrebbe i ricordi a chi ha un ruolo: lo script lo impedisce, a mano
  non va fatto (`DISASTER_RECOVERY.md` §3).
- Rischi residui di sicurezza (otto, nessuno grave): `SOCIAL_SECURITY_REVIEW.md`.
- Limiti noti dell'interfaccia: `SOCIAL_TEST_REPORT.md` §6.

## Prossimo passo concreto

Revisione della pull request da parte di Pietro, poi aggiornamento del sito di prova con
`docs/AGGIORNAMENTO_PASTATA_SOCIAL.md` (passi 0–3). Il sito vero solo dopo che la prova è andata bene.
