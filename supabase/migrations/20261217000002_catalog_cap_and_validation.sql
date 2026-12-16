-- M08: tetto del catalogo e validazione delle ricette scritte nel database.
-- 1. Il tetto di 215 ricette attive vale per catalogo statico + ricette nuove aggiunte dal pannello.
--    Il numero delle statiche attive lo scrive l'app dell'owner in site_settings('catalog_limits'): è leggibile anche
--    dall'anonimo, così la pubblicazione mensile (CI, chiave pubblica) sa quanti posti restano.
--    Il controllo è in un trigger con lock consultivo: due inserimenti contemporanei non superano il tetto.
-- 2. Una ricetta scritta nel database deve avere la forma minima di una ricetta (titolo, ingredienti, passaggi,
--    porzioni): una scrittura diretta via API non può mettere in catalogo un record vuoto o malformato.
-- Migrazione additiva: non tocca dati esistenti.

alter table public.site_settings drop constraint if exists site_settings_key_check;
alter table public.site_settings add constraint site_settings_key_check
  check (key in ('dedication', 'categories', 'featured', 'profile', 'story', 'catalog_limits'));

drop policy if exists settings_public_read on public.site_settings;
create policy settings_public_read on public.site_settings for select to anon, authenticated
  using (key in ('categories', 'featured', 'profile', 'catalog_limits') or public.is_member());

-- Valore iniziale prudente: lo aggiorna l'app dell'owner con il numero reale del catalogo pubblicato.
insert into public.site_settings (key, value) values ('catalog_limits', '{"staticActive": 210}')
  on conflict (key) do nothing;

create or replace function public.catalog_max_active() returns int language sql immutable as $$ select 215 $$;

create or replace function public.recipes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  static_active int;
  custom_active int;
begin
  -- Forma minima di una ricetta (solo righe con dati: i tombstone e i cambi di stato hanno data null).
  if new.data is not null then
    if jsonb_typeof(new.data->'title') is distinct from 'string' or char_length(trim(new.data->>'title')) < 3
      or jsonb_typeof(new.data->'ingredients') is distinct from 'array' or jsonb_array_length(new.data->'ingredients') < 1
      or jsonb_typeof(new.data->'steps') is distinct from 'array' or jsonb_array_length(new.data->'steps') < 1
      or jsonb_typeof(new.data->'servings') is distinct from 'number'
      or (new.data->>'servings')::numeric not between 1 and 24 then
      raise exception 'ricetta non valida: servono titolo, ingredienti, passaggi e porzioni (1–24)'
        using errcode = 'check_violation';
    end if;
  end if;

  -- Tetto: conta solo quando una ricetta nuova diventa attiva.
  if new.origin = 'custom' and new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active' or old.origin is distinct from 'custom') then
    perform pg_advisory_xact_lock(hashtext('pastata:catalog_cap'));
    select coalesce((value->>'staticActive')::int, 0) into static_active
      from public.site_settings where key = 'catalog_limits';
    select count(*) into custom_active from public.recipes
      where origin = 'custom' and status = 'active' and id <> new.id;
    if coalesce(static_active, 0) + custom_active + 1 > public.catalog_max_active() then
      raise exception 'catalogo pieno: al massimo % ricette attive (statiche %, nuove %)',
        public.catalog_max_active(), coalesce(static_active, 0), custom_active
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists recipes_guard on public.recipes;
create trigger recipes_guard before insert or update on public.recipes
  for each row execute function public.recipes_guard();
