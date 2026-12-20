-- Test di sicurezza RLS. Ogni blocco assume un'identità e verifica cosa può e non può fare.
\set ON_ERROR_STOP 1
begin;

create or replace function pg_temp.as_user(uid uuid, email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'email', email, 'role', 'authenticated',
    'user_metadata', json_build_object('email_verified', true))::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;
create or replace function pg_temp.expect_fail(q text, label text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    raise notice 'OK   % (rifiutato: %)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL % — doveva essere rifiutato', label;
end $$;
create or replace function pg_temp.expect_rows(q text, n int, label text) returns void language plpgsql as $$
declare c int;
begin
  execute 'with t as (' || q || ') select count(*) from t' into c;
  if c <> n then raise exception 'FAIL % — attese % righe, trovate %', label, n, c; end if;
  raise notice 'OK   %', label;
end $$;
grant execute on function pg_temp.expect_fail(text, text), pg_temp.expect_rows(text, int, text),
  pg_temp.as_user(uuid, text), pg_temp.as_anon() to anon, authenticated;

-- Dati di base (come superuser = SQL editor di Supabase)
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'seppia@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'pietro@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'estraneo@example.com'),
  ('00000000-0000-0000-0000-00000000000d', 'collab@example.com');
update auth.users set email_confirmed_at = now();
-- Un impostore registrato con email e password usando l'indirizzo di un invitato, senza confermarla.
insert into auth.users values ('00000000-0000-0000-0000-0000000000ee', 'nuovo-invitato@example.com', null);
insert into public.invites (email, role) values ('nuovo-invitato@example.com', 'owner');
-- Bootstrap documentato: l'owner si nomina SOLO dal SQL editor, con un invito esplicito.
insert into public.invites (email, role) values ('seppia@example.com', 'owner');

-- 0. Email non confermata: user_metadata.email_verified (modificabile dall'utente) non basta per accettare un invito
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ee', 'nuovo-invitato@example.com');
select pg_temp.expect_rows($q$ select 1 where public.claim_invite() is null $q$, 1, 'impostore con email non confermata: nessun ruolo');
select pg_temp.expect_rows($q$ select * from public.diary_entries $q$, 0, 'impostore: diario invisibile');
reset role;
select pg_temp.expect_rows($q$ select 1 from public.invites where email = 'nuovo-invitato@example.com' and accepted_at is null $q$, 1, 'l''invito resta libero per la persona vera');

-- 1. Un estraneo autenticato non diventa membro e non può auto-assegnarsi ruoli
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'estraneo@example.com');
select pg_temp.expect_rows($q$ select 1 where public.claim_invite() is null $q$, 1, 'estraneo: claim_invite senza invito restituisce null');
select pg_temp.expect_fail($q$ insert into public.members (user_id, email, role) values (auth.uid(), 'estraneo@example.com', 'owner') $q$, 'estraneo: auto-inserimento come owner');
select pg_temp.expect_fail($q$ insert into public.invites (email, role, invited_by) values ('estraneo@example.com', 'owner', auth.uid()) $q$, 'estraneo: auto-invito owner');
select pg_temp.expect_rows($q$ select * from public.diary_entries $q$, 0, 'estraneo: diario invisibile');
select pg_temp.expect_fail($q$ insert into public.diary_entries (number, custom_title) values (99, 'x') $q$, 'estraneo: scrittura diario');
select pg_temp.expect_fail($q$ insert into public.collections (recipe_id, kind) values ('abc', 'favorite') $q$, 'estraneo: raccolte sincronizzate richiedono invito');
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin, data, updated_by) values ('hack', 'custom', '{}', auth.uid()) $q$, 'estraneo: creazione ricetta');
reset role;

-- 2. Il primo login NON rende owner: serve l'invito. Seppia accetta il suo invito owner.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'seppia@example.com');
select pg_temp.expect_rows($q$ select 1 where public.claim_invite() = 'owner' $q$, 1, 'seppia: accetta invito owner');
select pg_temp.expect_rows($q$ select 1 where public.is_owner() $q$, 1, 'seppia: è owner');
insert into public.invites (email, role, invited_by) values ('pietro@example.com', 'member', auth.uid());
insert into public.invites (email, role, invited_by) values ('collab@example.com', 'collaborator', auth.uid());
insert into public.diary_entries (number, participants) values (1, '{}'); -- ricetta ignota: ammesso
-- M08: senza elenco delle statiche (limiti non sincronizzati) nessuna nuova attivazione passa
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin, status, data, updated_by) values ('ricetta-nuova', 'custom', 'active', '{"title":"Pasta nuova","ingredients":[{"name":"pasta"}],"steps":[{"text":"cuoci"}],"servings":2}', auth.uid()) $q$, 'seppia: limiti non sincronizzati, nuova ricetta rifiutata');
-- l'app della proprietaria sincronizza 213 statiche attive (s-1 … s-213)
update public.site_settings set value = jsonb_build_object('staticIds', (select jsonb_agg('s-' || g) from generate_series(1, 213) g)), updated_by = auth.uid() where key = 'catalog_limits';
insert into public.recipes (id, origin, status, data, updated_by) values ('ricetta-nuova', 'custom', 'active', '{"title":"Pasta nuova","ingredients":[{"name":"pasta"}],"steps":[{"text":"cuoci"}],"servings":2}', auth.uid());
-- M08: forma minima della ricetta e tetto di 215 attive (statiche + nuove)
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin, status, data, updated_by) values ('vuota', 'custom', 'active', '{"title":"x"}', auth.uid()) $q$, 'seppia: ricetta senza ingredienti né passaggi rifiutata');
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin, status, data, updated_by) values ('porz', 'custom', 'active', '{"title":"Pasta","ingredients":[1],"steps":[1],"servings":0}', auth.uid()) $q$, 'seppia: porzioni fuori intervallo rifiutate');
select pg_temp.expect_rows($q$ select 1 from public.site_settings where key = 'catalog_limits' $q$, 1, 'seppia: limite del catalogo presente');
-- 213 statiche + ricetta-nuova + nuova-2 = 215: pieno
insert into public.recipes (id, origin, status, data, updated_by) values ('nuova-2', 'custom', 'active', '{"title":"Pasta due","ingredients":[1],"steps":[1],"servings":2}', auth.uid());
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin, status, data, updated_by) values ('nuova-3', 'custom', 'active', '{"title":"Pasta tre","ingredients":[1],"steps":[1],"servings":2}', auth.uid()) $q$, 'seppia: oltre 215 attive rifiutata (213 statiche + 2 nuove)');
-- modificare una statica già attiva non occupa un posto nuovo, nemmeno a catalogo pieno
insert into public.recipes (id, origin, status, data, updated_by) values ('s-5', 'catalog', 'active', '{"title":"Statica cinque","ingredients":[1],"steps":[1],"servings":2}', auth.uid());
insert into public.recipes (id, origin, status, data, updated_by) values ('nuova-3', 'custom', 'archived', '{"title":"Pasta tre","ingredients":[1],"steps":[1],"servings":2}', auth.uid());
select pg_temp.expect_fail($q$ update public.recipes set status = 'active', updated_by = auth.uid() where id = 'nuova-3' $q$, 'seppia: riattivare oltre il tetto è rifiutato');
-- archiviare una nuova libera un posto
update public.recipes set status = 'archived', updated_by = auth.uid() where id = 'nuova-2';
update public.recipes set status = 'active', updated_by = auth.uid() where id = 'nuova-3';
select pg_temp.expect_rows($q$ select 1 from public.recipes where origin = 'custom' and status = 'active' $q$, 2, 'seppia: archiviata una nuova, la riattivazione passa');
-- archiviare una statica libera un posto
select pg_temp.expect_fail($q$ update public.recipes set status = 'active', updated_by = auth.uid() where id = 'nuova-2' $q$, 'seppia: di nuovo pieno');
insert into public.recipes (id, origin, status, data, updated_by) values ('s-1', 'catalog', 'archived', null, auth.uid());
update public.recipes set status = 'active', updated_by = auth.uid() where id = 'nuova-2';
select pg_temp.expect_rows($q$ select 1 from public.recipes where origin = 'custom' and status = 'active' $q$, 3, 'seppia: archiviata una statica, si libera un posto');
-- riattivare la statica ora occupa un posto: a catalogo pieno è rifiutato
select pg_temp.expect_fail($q$ update public.recipes set status = 'active', updated_by = auth.uid() where id = 's-1' $q$, 'seppia: riattivare una statica oltre il tetto è rifiutato');
-- eliminare una statica (tombstone) libera un posto: la statica archiviata rientra
insert into public.recipes (id, origin, status, data, updated_by) values ('s-2', 'catalog', 'deleted', null, auth.uid());
update public.recipes set status = 'active', updated_by = auth.uid() where id = 's-1';
select pg_temp.expect_rows($q$ select 1 from public.recipes where id = 's-1' and status = 'active' $q$, 1, 'seppia: eliminata una statica, la riattivazione passa');
-- pulizia: torna allo stato con una sola ricetta nuova attiva
delete from public.recipes where id in ('nuova-2', 'nuova-3', 's-1', 's-2', 's-5');
insert into public.site_settings (key, value) values ('story', '{"text":"storia"}');
select pg_temp.expect_fail($q$ insert into public.site_settings (key, value) values ('segreto', '{}') $q$, 'seppia: chiave impostazione sconosciuta');
select pg_temp.expect_fail($q$ delete from public.members where user_id = auth.uid() $q$, 'seppia: non può rimuovere l''ultimo owner');
select pg_temp.expect_fail($q$ update public.members set role = 'member' where user_id = auth.uid() $q$, 'seppia: non può retrocedere l''ultimo owner');
reset role;

-- 3. Pietro (membro) accetta l'invito, vede il diario, scrive le sue cose, non amministra
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'pietro@example.com');
select pg_temp.expect_rows($q$ select 1 where public.claim_invite() = 'member' $q$, 1, 'pietro: diventa member');
select pg_temp.expect_rows($q$ select * from public.diary_entries $q$, 1, 'pietro: vede il diario condiviso');
insert into public.diary_entries (number, custom_title) values (2, 'Pastata di Pietro');
insert into public.diary_ratings (entry_id, participant, score) select id, 'Pietro', 8 from public.diary_entries where number = 1;
select pg_temp.expect_fail($q$ insert into public.diary_ratings (entry_id, participant, score) select id, 'X', 11 from public.diary_entries where number = 1 $q$, 'pietro: voto fuori scala 1–10');
select pg_temp.expect_fail($q$ update public.members set role = 'owner' where user_id = auth.uid() $q$, 'pietro: escalation a owner');
select pg_temp.expect_fail($q$ insert into public.invites (email, role, invited_by) values ('amico@example.com', 'member', auth.uid()) $q$, 'pietro: inviti riservati all''owner');
select pg_temp.expect_rows($q$ select * from public.invites $q$, 0, 'pietro: non legge gli inviti');
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin, data, updated_by) values ('x1', 'custom', '{}', auth.uid()) $q$, 'pietro: member non modifica ricette');
select pg_temp.expect_rows($q$ update public.diary_entries set notes = 'hack' where number = 1 returning 1 $q$, 0, 'pietro: non modifica la voce di un altro');
select pg_temp.expect_rows($q$ delete from public.diary_entries where number = 1 returning 1 $q$, 0, 'pietro: non elimina la voce di un altro');
select pg_temp.expect_fail($q$ insert into public.site_settings (key, value) values ('dedication', '{}') $q$, 'pietro: impostazioni riservate all''owner');
select pg_temp.expect_rows($q$ select * from public.site_settings where key = 'story' $q$, 1, 'pietro: legge la storia (membro)');
select pg_temp.expect_rows($q$ update public.site_settings set value = '{"text":"hack"}' where key = 'story' returning 1 $q$, 0, 'pietro: non modifica la storia');
select pg_temp.expect_fail($q$ update public.diary_entries set created_by = '00000000-0000-0000-0000-00000000000a' where number = 2 $q$, 'pietro: non riassegna created_by della sua voce');
select pg_temp.expect_fail($q$ update public.diary_ratings set created_by = '00000000-0000-0000-0000-00000000000a' where participant = 'Pietro' $q$, 'pietro: non riassegna created_by del suo voto');
insert into public.collections (recipe_id, kind) values ('ricetta-nuova', 'favorite');
select pg_temp.expect_fail($q$ insert into public.collections (user_id, recipe_id, kind) values ('00000000-0000-0000-0000-00000000000a', 'r', 'favorite') $q$, 'pietro: non scrive raccolte di altri');
-- Storage: path obbligatorio e voce esistente
select pg_temp.expect_fail($q$ insert into storage.objects (bucket_id, name) values ('diary-photos', 'pubblico/foto.jpg') $q$, 'pietro: upload fuori dal percorso consentito');
select pg_temp.expect_fail($q$ insert into storage.objects (bucket_id, name) values ('diary-photos', 'entries/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.webp') $q$, 'pietro: upload su voce inesistente');
insert into storage.objects (bucket_id, name) select 'diary-photos', 'entries/' || id || '/33333333-3333-3333-3333-333333333333.webp' from public.diary_entries where number = 1;
reset role;

-- 4. Seppia (owner) vede solo le proprie raccolte, non quelle di Pietro
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'seppia@example.com');
select pg_temp.expect_rows($q$ select * from public.collections $q$, 0, 'seppia: raccolte altrui invisibili');
select pg_temp.expect_rows($q$ select * from storage.objects where bucket_id = 'diary-photos' $q$, 1, 'seppia: vede le foto del diario');
reset role;

-- 5. Anonimo: catalogo sì, tutto il resto no
select pg_temp.as_anon();
select pg_temp.expect_rows($q$ select * from public.recipes $q$, 1, 'anon: legge le ricette pubbliche');
select pg_temp.expect_fail($q$ select * from public.diary_entries $q$, 'anon: diario');
select pg_temp.expect_fail($q$ select * from public.diary_photos $q$, 'anon: foto');
select pg_temp.expect_fail($q$ select * from public.members $q$, 'anon: membri');
select pg_temp.expect_fail($q$ select * from storage.objects $q$, 'anon: storage privato');
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin) values ('a', 'custom') $q$, 'anon: scrittura ricette');
select pg_temp.expect_fail($q$ select public.claim_invite() $q$, 'anon: claim_invite');
select pg_temp.expect_rows($q$ select * from public.site_settings where key in ('story', 'dedication') $q$, 0, 'anon: storia e dedica invisibili');
reset role;

-- 6. Collaboratore: corregge il diario, ma il catalogo ufficiale è solo dell'owner (M07: prima poteva modificarlo)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d', 'collab@example.com');
select pg_temp.expect_rows($q$ select 1 where public.claim_invite() = 'collaborator' $q$, 1, 'collab: diventa collaborator');
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin, status, data, updated_by) values ('override-1', 'catalog', 'active', '{"title":"y"}', auth.uid()) $q$, 'collab: non modifica il catalogo ufficiale (M07)');
select pg_temp.expect_rows($q$ update public.recipes set data = '{"title":"z"}', updated_by = auth.uid() where id = 'ricetta-nuova' returning 1 $q$, 0, 'collab: non riscrive una ricetta esistente (M07)');
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin, status, updated_by) values ('del-1', 'catalog', 'deleted', auth.uid()) $q$, 'collab: tombstone riservato all''owner');
select pg_temp.expect_fail($q$ insert into public.recipes (id, origin, status, data, updated_by) values ('spoof', 'custom', 'active', '{}', '00000000-0000-0000-0000-00000000000a') $q$, 'collab: non firma a nome di altri');
select pg_temp.expect_rows($q$ update public.diary_entries set notes = 'corretto' where number = 2 returning 1 $q$, 1, 'collab: corregge voci del diario');
select pg_temp.expect_rows($q$ delete from public.members where user_id <> auth.uid() returning 1 $q$, 0, 'collab: non rimuove membri');
select pg_temp.expect_fail($q$ update public.diary_entries set created_by = auth.uid() where number = 2 $q$, 'collab: non si appropria di una voce altrui');
select pg_temp.expect_fail($q$ insert into public.site_settings (key, value) values ('story', '{}') on conflict (key) do update set value = excluded.value $q$, 'collab: storia riservata all''owner');
reset role;

-- 6b. Proposte di ricette (M07): i membri propongono, solo l'owner decide; nessuno vede le proposte altrui
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d', 'collab@example.com');
select pg_temp.expect_rows($q$ insert into public.recipe_proposals (title, source_url, note) values ('Pasta di collab', 'https://example.com/r', 'da provare') returning 1 $q$, 1, 'collab: propone una ricetta');
select pg_temp.expect_fail($q$ insert into public.recipe_proposals (title, status) values ('Già approvata', 'accepted') $q$, 'collab: non si auto-approva la proposta');
select pg_temp.expect_fail($q$ insert into public.recipe_proposals (title, created_by) values ('A nome di altri', '00000000-0000-0000-0000-00000000000a') $q$, 'collab: non propone a nome di altri');
select pg_temp.expect_rows($q$ update public.recipe_proposals set status = 'accepted' returning 1 $q$, 0, 'collab: non cambia l''esito');
select pg_temp.expect_fail($q$ insert into public.recipe_proposals (title, source_url) values ('Link strano', 'javascript:alert(1)') $q$, 'collab: link solo https');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'pietro@example.com');
select pg_temp.expect_rows($q$ insert into public.recipe_proposals (title) values ('Pasta di Pietro') returning 1 $q$, 1, 'pietro (member): propone una ricetta');
select pg_temp.expect_rows($q$ select * from public.recipe_proposals $q$, 1, 'pietro: vede solo la propria proposta');
select pg_temp.expect_rows($q$ delete from public.recipe_proposals where title = 'Pasta di collab' returning 1 $q$, 0, 'pietro: non cancella proposte altrui');
select pg_temp.expect_fail($q$ insert into public.catalog_decisions (candidate_id, hash, decision) values ('M4-EXT-025', 'abcd1234', 'approve') $q$, 'pietro: non approva candidate del catalogo');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'estraneo@example.com');
select pg_temp.expect_fail($q$ insert into public.recipe_proposals (title) values ('Spam') $q$, 'estraneo: non propone');
select pg_temp.expect_rows($q$ select * from public.recipe_proposals $q$, 0, 'estraneo: proposte invisibili');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'seppia@example.com');
select pg_temp.expect_rows($q$ select * from public.recipe_proposals $q$, 2, 'seppia (owner): vede tutte le proposte');
select pg_temp.expect_rows($q$ update public.recipe_proposals set status = 'rejected', owner_note = 'già in catalogo', reviewed_by = auth.uid(), reviewed_at = now() where title = 'Pasta di Pietro' returning 1 $q$, 1, 'seppia: decide una proposta');
select pg_temp.expect_fail($q$ update public.recipe_proposals set title = 'Riscritta' where title = 'Pasta di collab' $q$, 'seppia: non riscrive il testo di chi propone');
select pg_temp.expect_rows($q$ insert into public.catalog_decisions (candidate_id, hash, decision) values ('M4-EXT-025', 'abcd1234', 'approve') returning 1 $q$, 1, 'seppia: approva una candidata a un''impronta precisa');
select pg_temp.expect_fail($q$ insert into public.catalog_decisions (candidate_id, hash, decision, decided_by) values ('M4-EXT-026', 'abcd1234', 'approve', '00000000-0000-0000-0000-00000000000d') $q$, 'seppia: non firma a nome di altri');
select pg_temp.expect_rows($q$ insert into public.recipes (id, origin, status, data, updated_by) values ('override-2', 'catalog', 'archived', null, auth.uid()) returning 1 $q$, 1, 'seppia: archivia una ricetta del catalogo');
reset role;
select pg_temp.as_anon();
select pg_temp.expect_rows($q$ select candidate_id, hash, decision, decided_at from public.catalog_decisions $q$, 1, 'anon (CI): legge le decisioni pubblicabili');
select pg_temp.expect_fail($q$ select decided_by from public.catalog_decisions $q$, 'anon: non vede chi ha deciso');
select pg_temp.expect_fail($q$ insert into public.catalog_decisions (candidate_id, hash, decision) values ('X', 'abcd', 'approve') $q$, 'anon: non approva');
select pg_temp.expect_fail($q$ select * from public.recipe_proposals $q$, 'anon: proposte inaccessibili');
reset role;

-- 7. Seppia rimuove Pietro: Pietro perde subito l'accesso
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'seppia@example.com');
select pg_temp.expect_rows($q$ delete from public.members where email = 'pietro@example.com' returning 1 $q$, 1, 'seppia: rimuove Pietro');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'pietro@example.com');
select pg_temp.expect_rows($q$ select * from public.diary_entries $q$, 0, 'pietro rimosso: diario invisibile');
select pg_temp.expect_rows($q$ select 1 where public.claim_invite() is null $q$, 1, 'pietro rimosso: l''invito usato non si riutilizza');
reset role;

-- 8. Cancellare un account (azione di sistema, senza identità utente) non blocca e non cancella il diario:
--    created_by diventa null (migrazione 20261216000001). Prima falliva per il vincolo NOT NULL.
select set_config('request.jwt.claims', '', true);
create temp table t_before as
  select (select count(*) from public.diary_entries where created_by = '00000000-0000-0000-0000-00000000000b') as entries,
         (select count(*) from public.diary_ratings where created_by = '00000000-0000-0000-0000-00000000000b') as ratings;
select pg_temp.expect_rows($q$ select 1 from t_before where entries > 0 $q$, 1, 'pietro ha scritto nel diario');
delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_rows($q$ select 1 from public.diary_entries e, t_before t where e.created_by is null having count(*) = max(t.entries) $q$, 1, 'account cancellato: le sue voci restano, senza autore');
select pg_temp.expect_rows($q$ select 1 from public.diary_ratings r, t_before t where r.created_by is null having count(*) = max(t.ratings) $q$, 1, 'account cancellato: i suoi voti restano, senza autore');
select pg_temp.expect_rows($q$ select 1 from public.recipe_proposals where title = 'Pasta di Pietro' and created_by is null $q$, 1, 'account cancellato: la sua proposta resta, senza autore');

-- 9. L'anonimo (pubblicazione mensile in CI) legge il limite del catalogo ma non lo scrive
select pg_temp.as_anon();
select pg_temp.expect_rows($q$ select 1 from public.site_settings where key = 'catalog_limits' $q$, 1, 'anon: legge il limite del catalogo');
select pg_temp.expect_fail($q$ update public.site_settings set value = '{"staticIds":[]}' where key = 'catalog_limits' returning 1 $q$, 'anon: non cambia il limite');
reset role;

rollback;
\echo 'TUTTI I TEST RLS SUPERATI'
