-- PASTATA?! — claim_invite si fida solo dell'email confermata dal server.
--
-- Prima: l'email era considerata verificata se lo diceva il token, anche tramite user_metadata.email_verified.
-- user_metadata è modificabile dall'utente stesso (supabase.auth.updateUser({ data: … })): con la registrazione
-- via email attiva, chiunque avrebbe potuto registrarsi con l'indirizzo di un invitato, dichiararsi "verificato"
-- e accettare l'invito al suo posto (anche quello da owner).
-- Ora: email e conferma si leggono da auth.users (email_confirmed_at), che solo Supabase Auth scrive.
-- Con Google l'email risulta confermata al primo accesso; con email e password solo dopo il link di conferma.

create or replace function public.claim_invite() returns public.app_role
language plpgsql security definer set search_path = public as $$
declare
  v_email text;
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
  select lower(u.email) into v_email
    from auth.users u
   where u.id = auth.uid() and u.email_confirmed_at is not null and coalesce(u.email, '') <> '';
  if v_email is null then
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

revoke all on function public.claim_invite() from public, anon;
grant execute on function public.claim_invite() to authenticated;
