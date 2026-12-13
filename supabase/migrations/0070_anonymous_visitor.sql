-- "Browse without an account": Supabase anonymous sign-in. Each browser becomes a read-only visitor with no e-mail.
create or replace function public.visitor_profile_email() returns trigger
language plpgsql as $$
begin
  if new.email is null then new.email := 'ziyaretci+' || left(new.id::text, 8) || '@imeceos.invalid'; end if;
  return new;
end $$;
drop trigger if exists visitor_profile_email on public.profiles;
create trigger visitor_profile_email before insert on public.profiles for each row execute function public.visitor_profile_email();

create or replace function public.github_visitor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.raw_app_meta_data->>'provider' in ('github', 'anonymous') or (to_jsonb(new)->>'is_anonymous') = 'true' then
    update profiles set status = 'active', role = 'admin', read_only = true,
      first_name = coalesce(first_name, 'Ziyaretçi') where id = new.id and status = 'pending';
  end if;
  return new;
end $$;
insert into ops.schema_versions(version) values ('0070_anonymous_visitor') on conflict do nothing;
