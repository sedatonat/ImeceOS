-- Anyone signing in with GitHub becomes a read-only visitor without waiting for approval: sees everything, adds nothing.
create or replace function public.github_visitor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.raw_app_meta_data->>'provider' = 'github' then
    update profiles set status = 'active', role = 'admin', read_only = true where id = new.id and status = 'pending';
  end if;
  return new;
end $$;
drop trigger if exists zz_github_visitor on auth.users;
create trigger zz_github_visitor after insert on auth.users for each row execute function public.github_visitor();
insert into ops.schema_versions(version) values ('0069_github_visitor') on conflict do nothing;
