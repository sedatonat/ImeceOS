-- Read-only (visitor / tester) account: sees everything; cannot add, change or delete any data.
alter table public.profiles add column if not exists read_only boolean not null default false;

create or replace function public.is_read_only() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and read_only) $$;

-- Runs before every API request: a read-only account's transaction becomes read-only at database level
-- (including tables, views and security definer functions).
create or replace function public.read_only_guard() returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.is_read_only() then perform set_config('transaction_read_only', 'on', true); end if;
end $$;
grant execute on function public.is_read_only(), public.read_only_guard() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request = 'public.read_only_guard';

-- File storage does not go through PostgREST: restricted separately.
drop policy if exists read_only_no_insert on storage.objects;
create policy read_only_no_insert on storage.objects as restrictive for insert to authenticated with check (not public.is_read_only());
drop policy if exists read_only_no_update on storage.objects;
create policy read_only_no_update on storage.objects as restrictive for update to authenticated using (not public.is_read_only());
drop policy if exists read_only_no_delete on storage.objects;
create policy read_only_no_delete on storage.objects as restrictive for delete to authenticated using (not public.is_read_only());

-- Visitors cannot change the password or e-mail of the shared account.
create or replace function public.read_only_keep_login() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = old.id and read_only)
     and ((to_jsonb(new)->>'encrypted_password') is distinct from (to_jsonb(old)->>'encrypted_password')
       or (to_jsonb(new)->>'email') is distinct from (to_jsonb(old)->>'email')
       or (to_jsonb(new)->>'email_change') is distinct from (to_jsonb(old)->>'email_change')) then
    raise exception 'Salt okunur hesabın giriş bilgileri değiştirilemez.';
  end if;
  return new;
end $$;
drop trigger if exists read_only_keep_login on auth.users;
create trigger read_only_keep_login before update on auth.users for each row execute function public.read_only_keep_login();

notify pgrst, 'reload config';
insert into ops.schema_versions(version) values ('0068_readonly_tester') on conflict do nothing;
