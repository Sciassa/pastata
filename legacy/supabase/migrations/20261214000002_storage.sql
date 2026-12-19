-- Storage privato per le foto del Diario.
-- Bucket NON pubblico: le foto si leggono solo con URL firmati temporanei, generati per membri autenticati.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diary-photos', 'diary-photos', false, 5242880, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Percorso obbligatorio: entries/<uuid voce>/<uuid foto>.webp|jpg — la voce deve esistere.
drop policy if exists "diary photos: members read" on storage.objects;
create policy "diary photos: members read" on storage.objects for select to authenticated
  using (bucket_id = 'diary-photos' and public.is_member());

drop policy if exists "diary photos: members upload" on storage.objects;
create policy "diary photos: members upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'diary-photos'
    and public.is_member()
    and name ~ '^entries/[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
    and exists (select 1 from public.diary_entries e where e.id::text = split_part(name, '/', 2))
  );

drop policy if exists "diary photos: delete own or editor" on storage.objects;
create policy "diary photos: delete own or editor" on storage.objects for delete to authenticated
  using (bucket_id = 'diary-photos' and (public.is_editor() or (public.is_member() and owner_id = auth.uid()::text)));
-- Nessuna policy di update: le foto non si sovrascrivono, si eliminano e si ricaricano.
