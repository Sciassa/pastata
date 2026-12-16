-- M08: tetto del catalogo e validazione delle ricette scritte nel database.
-- 1. Il tetto di 215 ricette attive vale per catalogo statico + ricette nuove aggiunte dal pannello, contate come
--    nell'app (countActive in src/domain/reconcile.ts): statiche attive non archiviate né eliminate da una riga di
--    questa tabella, più le nuove (origin custom) attive. Archiviare o eliminare libera un posto; riattivare lo occupa.
--    L'elenco delle statiche attive (staticIds) lo scrive l'app della proprietaria in site_settings('catalog_limits')
--    quando apre il pannello e prima di ogni salvataggio che attiva una ricetta; senza elenco nessuna nuova attivazione
--    passa. Il trigger prende un lock consultivo: due scritture contemporanee non superano il tetto.
-- 2. Una ricetta scritta nel database deve avere la forma minima di una ricetta (titolo, ingredienti, passaggi,
--    porzioni): una scrittura diretta via API non può mettere in catalogo un record vuoto o malformato.
-- Migrazione additiva: non tocca dati esistenti.

alter table public.site_settings drop constraint if exists site_settings_key_check;
alter table public.site_settings add constraint site_settings_key_check
  check (key in ('dedication', 'categories', 'featured', 'profile', 'story', 'catalog_limits'));

drop policy if exists settings_public_read on public.site_settings;
create policy settings_public_read on public.site_settings for select to anon, authenticated
  using (key in ('categories', 'featured', 'profile', 'catalog_limits') or public.is_member());

-- Vuoto finché l'app della proprietaria non lo sincronizza (fino ad allora il trigger rifiuta nuove attivazioni).
insert into public.site_settings (key, value) values ('catalog_limits', '{}')
  on conflict (key) do nothing;

create or replace function public.catalog_max_active() returns int language sql immutable as $$ select 215 $$;

create or replace function public.recipes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  lim jsonb;
  ids text[];
  is_static boolean;
  occupied int;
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

  -- Tetto: si controlla solo quando la riga diventa attiva (inserimento o cambio di stato/origine).
  if new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active' or old.origin is distinct from new.origin) then
    perform pg_advisory_xact_lock(hashtext('pastata:catalog_cap'));
    select value->'staticIds' into lim from public.site_settings where key = 'catalog_limits';
    if lim is null or jsonb_typeof(lim) <> 'array' then
      -- Senza elenco solo la modifica di una ricetta statica già attiva (primo override) è ammessa.
      if tg_op = 'INSERT' and new.origin = 'catalog' then return new; end if;
      raise exception 'limiti del catalogo non sincronizzati: apri il pannello e riprova'
        using errcode = 'check_violation';
    end if;
    ids := array(select jsonb_array_elements_text(lim));
    is_static := new.id = any(ids);
    -- Occupa un posto: una nuova con id non statico, oppure una statica. Il primo override di una statica attiva
    -- (inserimento origin catalog) la modifica soltanto: il suo posto è già contato.
    if (new.origin = 'custom' and not is_static) or (new.origin = 'catalog' and is_static and tg_op = 'UPDATE') then
      select
        (select count(*) from unnest(ids) as s(id)
           where s.id <> new.id
             and not exists (select 1 from public.recipes r where r.id = s.id and r.status <> 'active'))
        + (select count(*) from public.recipes r
           where r.origin = 'custom' and r.status = 'active' and r.id <> new.id and not (r.id = any(ids)))
        into occupied;
      if occupied + 1 > public.catalog_max_active() then
        raise exception 'catalogo pieno: al massimo % ricette attive (già attive %)', public.catalog_max_active(), occupied
          using errcode = 'check_violation';
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists recipes_guard on public.recipes;
create trigger recipes_guard before insert or update on public.recipes
  for each row execute function public.recipes_guard();
