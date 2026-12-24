-- Everything the company keeps here, in one file. The rows are read with the rights of the person who takes them out:
-- sealed bids, private to-dos and conversations of others stay closed; the file says how many records were left out.
insert into public.permissions(key, module, name_en, name_tr) values
  ('core.data_export.run', 'core', 'Take out all data of the company in one file', 'Şirketin bütün verisini tek dosyada dışarı al')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'core.data_export.run' from public.access_profiles p where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- Which records of a table belong to the company; null = the table is not part of the export.
create or replace function public.export_scope(p_table text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_table = 'organizations' then 'x.id = $1'
    when p_table = 'profiles' then 'x.id in (select m.user_id from public.org_members m where m.org_id = $1)'
    when p_table in ('permissions', 'modules') then '$1 is not null'
    when exists (select 1 from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped
                 where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname = p_table) then '(x.org_id = $1 or x.org_id is null)'
  end;
$$;
-- Login helpers such as the code behind a QR label never leave the system.
-- A price column that is closed to direct reading comes through its own price function, which checks the right to see prices.
create or replace function public.export_columns(p_table text) returns table(name text, type text, cell text)
language sql stable security definer set search_path = public as $$
  select a.attname::text, format_type(a.atttypid, null), case when open.ok then format('x.%I::text', a.attname) else price.cell end
    from pg_attribute a join pg_class c on c.oid = a.attrelid
      cross join lateral (select has_column_privilege('authenticated', c.oid, a.attnum, 'select') as ok) open
      left join lateral (select format('public.%I(%s)::text', p.proname, (select string_agg(format('x.%I', substr(n, 3)), ', ' order by o) from unnest(p.proargnames) with ordinality u(n, o))) as cell
                         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'price_' || p_table and a.atttypid = 'numeric'::regtype limit 1) price on true
    where (open.ok or price.cell is not null) and c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname = p_table and a.attnum > 0 and not a.attisdropped
      and a.attname !~ '(token|secret|password|api_key)' order by a.attnum;
$$;

-- Starts an export: leaves a trace, tells the other administrators, and returns the list of tables with their record counts.
create or replace function public.export_start() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); org uuid := current_org(); t text; n bigint; res jsonb := '[]';
begin
  if me is null or org is null or not has_perm(org, 'core.data_export.run') or core_is_external() then raise exception 'not authorized' using errcode = '42501'; end if;
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and export_scope(c.relname) is not null order by 1 loop
    execute format('select count(*) from public.%I x where %s', t, export_scope(t)) into n using org;
    res := res || jsonb_build_object('name', t, 'rows', n, 'columns', (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'type', c.type)), '[]') from export_columns(t) c));
  end loop;
  perform audit_write('data_export', 'organizations:' || org, jsonb_build_object('tables', jsonb_array_length(res)));
  insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by)
    select org, u, 'permission', 'All data of the company is being exported', approval_name(me), '/company/export', 'data-export:' || me || ':' || to_char(now() at time zone 'Europe/Istanbul', 'YYYY-MM-DD') || ':' || u, me
      from unnest(approval_people(org, null, 'core.data_export.run', me)) u
    on conflict (dedupe_key) do nothing;
  return jsonb_build_object('org', (select name from organizations where id = org), 'tables', res);
end $$;

-- The next records of one table as text, in the order of the columns above. Runs with the rights of the caller.
create or replace function public.export_page(p_table text, p_after jsonb default null, p_limit int default 1000) returns jsonb
language plpgsql stable set search_path = public as $$
declare org uuid := current_org(); s text := export_scope(p_table); pk text[]; cells text; keys text; k text; res jsonb;
begin
  if s is null or not has_perm(org, 'core.data_export.run') then raise exception 'not authorized' using errcode = '42501'; end if;
  select array_agg(a.attname::text order by array_position(i.indkey::int2[], a.attnum)) into pk from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = ('public.' || quote_ident(p_table))::regclass and i.indisprimary;
  select string_agg(c.cell, ', ') into cells from export_columns(p_table) c;
  -- A table that nobody reads directly is only counted.
  if cells is null then return jsonb_build_object('rows', '[]'::jsonb, 'last', null); end if;
  if pk is null then
    if p_after is not null then return jsonb_build_object('rows', '[]'::jsonb, 'last', null); end if;
    execute format('select jsonb_build_object(''rows'', coalesce(jsonb_agg(to_jsonb(array[%s])), ''[]''), ''last'', null) from public.%I x where %s', cells, p_table, s) into res using org;
    return res;
  end if;
  select string_agg(format('x.%I', c), ', '), string_agg(format('p.%I', c), ', ') into keys, k from unnest(pk) c;
  execute format('with z as (select array[%1$s] as r, jsonb_build_object(%2$s) as k, row_number() over (order by %3$s) as n from public.%4$I x where %5$s%6$s order by %3$s limit $3)
    select jsonb_build_object(''rows'', coalesce(jsonb_agg(to_jsonb(z.r) order by z.n), ''[]''), ''last'', (select y.k from z y order by y.n desc limit 1)) from z',
    cells, (select string_agg(format('%L, x.%I', c, c), ', ') from unnest(pk) c), keys, p_table, s,
    case when p_after is null then '' else format(' and (%s) > (select %s from jsonb_populate_record(null::public.%I, $2) p)', keys, k, p_table) end) into res using org, p_after, greatest(1, least(p_limit, 5000));
  return res;
end $$;
revoke all on function public.export_scope(text), public.export_columns(text), public.export_start(), public.export_page(text, jsonb, int) from public, anon;
grant execute on function public.export_scope(text), public.export_columns(text), public.export_start(), public.export_page(text, jsonb, int) to authenticated, service_role;

insert into ops.schema_versions(version) values ('0137_data_export') on conflict do nothing;
