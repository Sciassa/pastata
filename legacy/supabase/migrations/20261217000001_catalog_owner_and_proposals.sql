-- M07 — Catalogo vivo con moderazione dell'owner.
-- 1. Il catalogo ufficiale lo modifica SOLO l'owner. Prima anche il collaboratore poteva creare e modificare ricette:
--    il requisito M07 restringe quel diritto. Il collaboratore conserva il diario condiviso e può proporre ricette.
-- 2. Proposte dei membri (staging): visibili all'autore e all'owner, gestite solo dall'owner.
-- 3. Decisioni dell'owner sulle candidate della coda (data/queue): l'approvazione vale per un'impronta esatta della
--    candidata; se i dati cambiano, l'approvazione non vale più. La pubblicazione mensile (CI) legge solo le colonne
--    pubbliche con la chiave anonima: nessun segreto nel workflow, nessuna approvazione possibile senza l'owner.
-- Migrazione additiva: nessun dato esistente viene toccato, nessun ruolo viene elevato.

-- ---------------------------------------------------------------------------
-- 1. Ricette: scrittura riservata all'owner
-- ---------------------------------------------------------------------------
drop policy if exists recipes_editor_insert on public.recipes;
drop policy if exists recipes_editor_update on public.recipes;
drop policy if exists recipes_owner_insert on public.recipes;
create policy recipes_owner_insert on public.recipes for insert to authenticated
  with check (public.is_owner() and updated_by = auth.uid());
drop policy if exists recipes_owner_update on public.recipes;
create policy recipes_owner_update on public.recipes for update to authenticated
  using (public.is_owner()) with check (public.is_owner() and updated_by = auth.uid());

-- ---------------------------------------------------------------------------
-- 2. Proposte di ricette dei membri
-- ---------------------------------------------------------------------------
create table if not exists public.recipe_proposals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  title text not null check (char_length(title) between 3 and 120),
  source_url text check (source_url is null or (source_url ~ '^https://[^\s]+$' and char_length(source_url) <= 500)),
  note text check (note is null or char_length(note) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'reviewing', 'accepted', 'rejected')),
  owner_note text check (owner_note is null or char_length(owner_note) <= 1000),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null
);
create index if not exists recipe_proposals_created_by on public.recipe_proposals (created_by);

alter table public.recipe_proposals enable row level security;
drop policy if exists proposals_select on public.recipe_proposals;
create policy proposals_select on public.recipe_proposals for select to authenticated
  using (public.is_owner() or (public.is_member() and created_by = auth.uid()));
drop policy if exists proposals_member_insert on public.recipe_proposals;
create policy proposals_member_insert on public.recipe_proposals for insert to authenticated
  with check (
    public.is_member() and created_by = auth.uid() and status = 'pending'
    and owner_note is null and reviewed_at is null and reviewed_by is null
  );
drop policy if exists proposals_owner_update on public.recipe_proposals;
create policy proposals_owner_update on public.recipe_proposals for update to authenticated
  using (public.is_owner()) with check (public.is_owner() and (reviewed_by is null or reviewed_by = auth.uid()));
drop policy if exists proposals_delete on public.recipe_proposals;
create policy proposals_delete on public.recipe_proposals for delete to authenticated
  using (public.is_owner() or (public.is_member() and created_by = auth.uid() and status = 'pending'));

-- Anche l'owner non riscrive ciò che ha scritto un altro: cambia solo esito e nota.
create or replace function public.proposals_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  -- created_by può solo diventare null: è la cancellazione dell'account (on delete set null), non un'appropriazione.
  if (new.created_by is distinct from old.created_by and new.created_by is not null) or new.created_at <> old.created_at or new.title <> old.title
     or new.source_url is distinct from old.source_url or new.note is distinct from old.note then
    raise exception 'proposta: autore, titolo, link e nota non si modificano';
  end if;
  return new;
end $$;
drop trigger if exists proposals_guard on public.recipe_proposals;
create trigger proposals_guard before update on public.recipe_proposals for each row execute function public.proposals_guard();

-- ---------------------------------------------------------------------------
-- 3. Decisioni dell'owner sulle candidate del catalogo
-- ---------------------------------------------------------------------------
create table if not exists public.catalog_decisions (
  candidate_id text not null check (candidate_id ~ '^[A-Za-z0-9-]{1,40}$'),
  hash text not null check (hash ~ '^[a-z0-9]{4,20}$'),
  decision text not null check (decision in ('approve', 'reject')),
  decided_at timestamptz not null default now(),
  decided_by uuid default auth.uid() references auth.users (id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  primary key (candidate_id, hash)
);

alter table public.catalog_decisions enable row level security;
drop policy if exists decisions_read on public.catalog_decisions;
create policy decisions_read on public.catalog_decisions for select to anon, authenticated using (true);
drop policy if exists decisions_owner_insert on public.catalog_decisions;
create policy decisions_owner_insert on public.catalog_decisions for insert to authenticated
  with check (public.is_owner() and decided_by = auth.uid());
drop policy if exists decisions_owner_update on public.catalog_decisions;
create policy decisions_owner_update on public.catalog_decisions for update to authenticated
  using (public.is_owner()) with check (public.is_owner() and decided_by = auth.uid());
drop policy if exists decisions_owner_delete on public.catalog_decisions;
create policy decisions_owner_delete on public.catalog_decisions for delete to authenticated using (public.is_owner());

-- Pubblico (anche per la CI con chiave anonima) solo ciò che serve a pubblicare: nessun riferimento a persone.
revoke all on public.catalog_decisions from anon;
grant select (candidate_id, hash, decision, decided_at) on public.catalog_decisions to anon;
grant select, insert, update, delete on public.catalog_decisions to authenticated;
grant select, insert, update, delete on public.recipe_proposals to authenticated;
revoke all on public.recipe_proposals from anon;
