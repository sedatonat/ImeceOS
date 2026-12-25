-- 0171: own shortcuts in the side menu. Each person marks lines with a star; they stand on top of every menu, on every device.

alter table public.profiles add column if not exists menu_stars text[] not null default '{}';

-- Only the person's own row, only addresses of this site, at most twelve.
create or replace function public.menu_star(p_href text, p_on boolean) returns text[]
language plpgsql security definer set search_path = public as $$
declare mine text[];
begin
  if auth.uid() is null or not is_active() then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if p_href is null or p_href !~ '^/(app|admin)(/|\?|$)' or length(p_href) > 200 then raise exception 'This page cannot be a shortcut' using errcode = '22023'; end if;
  select array_remove(menu_stars, p_href) into mine from profiles where id = auth.uid() for update;
  if p_on then
    if cardinality(mine) >= 12 then raise exception 'You can keep at most 12 shortcuts' using errcode = '22023'; end if;
    mine := mine || p_href;
  end if;
  update profiles set menu_stars = mine where id = auth.uid();
  return mine;
end $$;
revoke all on function public.menu_star(text, boolean) from public, anon;
grant execute on function public.menu_star(text, boolean) to authenticated;

insert into ops.schema_versions(version) values ('0171_menu_shortcuts') on conflict do nothing;
