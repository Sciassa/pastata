-- PASTATA?! — milestone "Visual rebirth"
-- 1. Nuova impostazione 'story' (pagina "La nostra storia"): scritta solo dall'owner,
--    letta solo dai membri, come la dedica (la policy settings_public_read non la elenca tra le pubbliche).
-- 2. created_by non è più modificabile con un UPDATE da parte di un utente autenticato:
--    le policy di update controllavano solo is_member() nel WITH CHECK, quindi chi poteva modificare una riga
--    poteva anche riassegnarla a un altro utente. Il trigger chiude il buco per diario, voti e foto.
--    Restano possibili le modifiche fatte senza identità utente (SQL editor, service role, azioni di sistema).
-- 3. created_by era NOT NULL ma con "on delete set null": cancellare un account che aveva scritto nel diario
--    falliva. Ora la colonna ammette null (voce senza autore). Le policy di insert continuano a pretendere
--    created_by = auth.uid(), quindi un utente non può creare righe senza autore.

alter table public.site_settings drop constraint if exists site_settings_key_check;
alter table public.site_settings add constraint site_settings_key_check
  check (key in ('dedication', 'categories', 'featured', 'profile', 'story'));

create or replace function public.keep_created_by() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.created_by is distinct from old.created_by and auth.uid() is not null then
    raise exception 'created_by non si può modificare' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists diary_entries_keep_created_by on public.diary_entries;
create trigger diary_entries_keep_created_by before update on public.diary_entries
  for each row execute function public.keep_created_by();
drop trigger if exists diary_ratings_keep_created_by on public.diary_ratings;
create trigger diary_ratings_keep_created_by before update on public.diary_ratings
  for each row execute function public.keep_created_by();
drop trigger if exists diary_photos_keep_created_by on public.diary_photos;
create trigger diary_photos_keep_created_by before update on public.diary_photos
  for each row execute function public.keep_created_by();

alter table public.diary_entries alter column created_by drop not null;
alter table public.diary_ratings alter column created_by drop not null;
alter table public.diary_photos alter column created_by drop not null;
