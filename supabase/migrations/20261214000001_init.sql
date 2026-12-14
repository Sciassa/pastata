-- PASTATA?! — schema iniziale
-- Ruoli applicativi: guest (anonimo) · autenticato non invitato · member · collaborator · owner.
-- Ogni controllo di accesso è nel database (RLS + funzioni security definer), non solo nell'interfaccia.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Tipi
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.app_role as enum ('member', 'collaborator', 'owner');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.collection_kind as enum ('favorite', 'to_try', 'cooked');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Membri e inviti
-- ---------------------------------------------------------------------------
create table if not exists public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text check (char_length(display_name) <= 60),
  role public.app_role not null default 'member',
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.invites (
  email text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.app_role not null default 'member',
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null
);

-- Funzioni di ruolo: security definer per evitare ricorsione nelle policy e letture dirette di members.
create or replace function public.my_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.members where user_id = auth.uid()
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid())
$$;

create or replace function public.is_editor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid() and role in ('collaborator', 'owner'))
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid() and role = 'owner')
$$;

-- Accetta l'invito associato all'email VERIFICATA dell'utente autenticato (Google la verifica).
-- È l'unico modo per diventare membro da client. Non concede mai più di quanto previsto dall'invito.
create or replace function public.claim_invite() returns public.app_role
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_verified boolean := coalesce((auth.jwt() -> 'user_metadata' ->> 'email_verified')::boolean, false)
                        or coalesce((auth.jwt() ->> 'email_verified')::boolean, false);
  v_invite public.invites;
  v_existing public.app_role;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select role into v_existing from public.members where user_id = auth.uid();
  if v_existing is not null then
    return v_existing;
  end if;
  if not v_verified or v_email = '' then
    return null;
  end if;
  select * into v_invite from public.invites where email = v_email and accepted_at is null for update;
  if not found then
    return null;
  end if;
  insert into public.members (user_id, email, role, invited_by)
  values (auth.uid(), v_email, v_invite.role, v_invite.invited_by);
  update public.invites set accepted_at = now(), accepted_by = auth.uid() where email = v_email;
  return v_invite.role;
end $$;

-- L'ultimo owner non può essere rimosso o retrocesso (evita di perdere il controllo del progetto).
create or replace function public.protect_last_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'DELETE' and old.role = 'owner') or (tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner') then
    if (select count(*) from public.members where role = 'owner' and user_id <> old.user_id) = 0 then
      raise exception 'last_owner' using errcode = 'P0001', hint = 'Nomina un altro owner prima.';
    end if;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists members_protect_last_owner on public.members;
create trigger members_protect_last_owner before update or delete on public.members
for each row execute function public.protect_last_owner();

-- Un membro può cambiare solo il proprio nome visualizzato, mai il ruolo né l'email.
create or replace function public.members_guard_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then
    if new.role <> old.role or new.email <> old.email or new.user_id <> old.user_id or new.invited_by is distinct from old.invited_by then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists members_guard_update on public.members;
create trigger members_guard_update before update on public.members
for each row execute function public.members_guard_update();

alter table public.members enable row level security;
alter table public.invites enable row level security;

drop policy if exists members_select on public.members;
create policy members_select on public.members for select to authenticated using (public.is_member());
drop policy if exists members_update_self on public.members;
create policy members_update_self on public.members for update to authenticated
  using (user_id = auth.uid() or public.is_owner()) with check (user_id = auth.uid() or public.is_owner());
drop policy if exists members_delete_owner on public.members;
create policy members_delete_owner on public.members for delete to authenticated using (public.is_owner());
-- Nessuna policy di insert: si entra solo via claim_invite() (security definer) o dal SQL editor.

drop policy if exists invites_owner_all on public.invites;
create policy invites_owner_all on public.invites for all to authenticated
  using (public.is_owner()) with check (public.is_owner() and invited_by = auth.uid());

-- ---------------------------------------------------------------------------
-- Ricette: override, tombstone e ricette nuove (il catalogo base è statico nel frontend)
-- ---------------------------------------------------------------------------
create table if not exists public.recipes (
  id text primary key check (id ~ '^[a-z0-9-]{1,80}$'),
  status text not null default 'active' check (status in ('active', 'archived', 'deleted')),
  origin text not null check (origin in ('catalog', 'custom')),
  data jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) < 65536)),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

alter table public.recipes enable row level security;
drop policy if exists recipes_public_read on public.recipes;
create policy recipes_public_read on public.recipes for select to anon, authenticated using (true);
drop policy if exists recipes_editor_insert on public.recipes;
create policy recipes_editor_insert on public.recipes for insert to authenticated
  with check (public.is_editor() and updated_by = auth.uid() and (status <> 'deleted' or public.is_owner()));
drop policy if exists recipes_editor_update on public.recipes;
create policy recipes_editor_update on public.recipes for update to authenticated
  using (public.is_editor()) with check (public.is_editor() and updated_by = auth.uid() and (status <> 'deleted' or public.is_owner()));
drop policy if exists recipes_owner_delete on public.recipes;
create policy recipes_owner_delete on public.recipes for delete to authenticated using (public.is_owner());

-- ---------------------------------------------------------------------------
-- Impostazioni del sito (dedica, categorie, ricetta consigliata…)
-- ---------------------------------------------------------------------------
create table if not exists public.site_settings (
  key text primary key check (key in ('dedication', 'categories', 'featured', 'profile')),
  value jsonb not null check (pg_column_size(value) < 32768),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.site_settings enable row level security;
drop policy if exists settings_public_read on public.site_settings;
create policy settings_public_read on public.site_settings for select to anon, authenticated
  using (key in ('categories', 'featured', 'profile') or public.is_member());
drop policy if exists settings_owner_write on public.site_settings;
create policy settings_owner_write on public.site_settings for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

-- ---------------------------------------------------------------------------
-- Raccolte personali (preferiti, da provare, già cucinate)
-- ---------------------------------------------------------------------------
create table if not exists public.collections (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id text not null check (recipe_id ~ '^[a-z0-9-]{1,80}$'),
  kind public.collection_kind not null,
  created_at timestamptz not null default now(),
  primary key (user_id, recipe_id, kind)
);
alter table public.collections enable row level security;
drop policy if exists collections_own on public.collections;
create policy collections_own on public.collections for all to authenticated
  using (user_id = auth.uid() and public.is_member())
  with check (user_id = auth.uid() and public.is_member());

-- ---------------------------------------------------------------------------
-- Diario delle pastate
-- ---------------------------------------------------------------------------
create table if not exists public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  number int not null unique check (number between 1 and 9999),
  recipe_id text check (recipe_id ~ '^[a-z0-9-]{1,80}$'),
  custom_title text check (char_length(custom_title) <= 120),
  cooked_on date,
  date_precision text not null default 'unknown' check (date_precision in ('day', 'month', 'year', 'unknown')),
  participants text[] not null default '{}' check (cardinality(participants) <= 12),
  notes text check (char_length(notes) <= 4000),
  changes text check (char_length(changes) <= 2000),
  would_redo text check (would_redo in ('si', 'no', 'forse')),
  created_by uuid not null default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (recipe_id is not null or custom_title is not null)
);

create table if not exists public.diary_ratings (
  entry_id uuid not null references public.diary_entries (id) on delete cascade,
  participant text not null check (char_length(participant) between 1 and 40),
  score int not null check (score between 1 and 10),
  created_by uuid not null default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (entry_id, participant)
);

create table if not exists public.diary_photos (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.diary_entries (id) on delete cascade,
  storage_path text not null unique check (storage_path ~ '^entries/[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'),
  width int check (width between 1 and 8000),
  height int check (height between 1 and 8000),
  bytes int check (bytes between 1 and 5242880),
  caption text check (char_length(caption) <= 300),
  created_by uuid not null default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists diary_entries_touch on public.diary_entries;
create trigger diary_entries_touch before update on public.diary_entries for each row execute function public.touch_updated_at();

alter table public.diary_entries enable row level security;
alter table public.diary_ratings enable row level security;
alter table public.diary_photos enable row level security;

-- Il diario è condiviso tra i membri invitati; scrive chi lo crea o un editor; elimina solo editor/owner.
drop policy if exists diary_select on public.diary_entries;
create policy diary_select on public.diary_entries for select to authenticated using (public.is_member());
drop policy if exists diary_insert on public.diary_entries;
create policy diary_insert on public.diary_entries for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());
drop policy if exists diary_update on public.diary_entries;
create policy diary_update on public.diary_entries for update to authenticated
  using (public.is_member() and (created_by = auth.uid() or public.is_editor()))
  with check (public.is_member());
drop policy if exists diary_delete on public.diary_entries;
create policy diary_delete on public.diary_entries for delete to authenticated
  using (public.is_editor() or (public.is_member() and created_by = auth.uid()));

drop policy if exists ratings_select on public.diary_ratings;
create policy ratings_select on public.diary_ratings for select to authenticated using (public.is_member());
drop policy if exists ratings_write on public.diary_ratings;
create policy ratings_write on public.diary_ratings for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());
drop policy if exists ratings_update on public.diary_ratings;
create policy ratings_update on public.diary_ratings for update to authenticated
  using (public.is_member() and (created_by = auth.uid() or public.is_editor())) with check (public.is_member());
drop policy if exists ratings_delete on public.diary_ratings;
create policy ratings_delete on public.diary_ratings for delete to authenticated
  using (public.is_editor() or (public.is_member() and created_by = auth.uid()));

drop policy if exists photos_select on public.diary_photos;
create policy photos_select on public.diary_photos for select to authenticated using (public.is_member());
drop policy if exists photos_insert on public.diary_photos;
create policy photos_insert on public.diary_photos for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());
drop policy if exists photos_update on public.diary_photos;
create policy photos_update on public.diary_photos for update to authenticated
  using (public.is_editor() or created_by = auth.uid()) with check (public.is_member());
drop policy if exists photos_delete on public.diary_photos;
create policy photos_delete on public.diary_photos for delete to authenticated
  using (public.is_editor() or (public.is_member() and created_by = auth.uid()));

-- Prossimo numero editoriale del diario (evita collisioni lato client).
create or replace function public.next_diary_number() returns int
language sql stable security definer set search_path = public as $$
  select case when public.is_member() then coalesce(max(number), 0) + 1 else null end from public.diary_entries
$$;

-- ---------------------------------------------------------------------------
-- Privilegi espliciti
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
grant select on public.recipes, public.site_settings to anon;
grant select, insert, update, delete on public.recipes, public.site_settings, public.collections,
  public.diary_entries, public.diary_ratings, public.diary_photos, public.invites to authenticated;
grant select, update, delete on public.members to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_role(), public.is_member(), public.is_editor(), public.is_owner(),
  public.claim_invite(), public.next_diary_number() to authenticated;
-- Le policy leggibili anche da anon valutano is_member(): per anon restituisce sempre false.
grant execute on function public.is_member(), public.is_editor(), public.is_owner() to anon;
