-- Measured on real volumes: a bulk update looked every record up without its index, and the export counted all tables in one go and
-- sorted a whole table for every page. Same results, only faster.
create or replace function public.bulk_draft(p_target text, p_file text, p_rows jsonb) returns uuid
language plpgsql set search_path = public as $$
declare t jsonb := bulk_target(p_target); cols text; r record; v_id uuid; cur jsonb; aft jsonb; bef jsonb; i int := 0;
begin
  if t is null or not bulk_allowed(current_org(), p_target) then raise exception 'not authorized' using errcode = '42501'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'At most 2000 records can be changed at once'; end if;
  -- Only the listed columns are read: the price of an order line, for example, is closed to direct reading.
  select string_agg(format('%L, x.%I', c, c), ', ') into cols from jsonb_array_elements_text(t->'cols') c;
  delete from bulk_updates where created_by = auth.uid() and status = 'draft';
  insert into bulk_updates(target, file_name) values (p_target, left(p_file, 200)) returning id into v_id;
  for r in select e->>'id' rid, e->>'label' label, e->'after' a, coalesce((e->>'conflict')::boolean, false) c from jsonb_array_elements(p_rows) with ordinality x(e, o) order by o loop
    if exists (select 1 from jsonb_object_keys(r.a) k where not t->'cols' ? k) then raise exception 'not authorized' using errcode = '42501'; end if;
    execute format('select jsonb_build_object(%3$s), to_jsonb(jsonb_populate_record(null::public.%1$I, $2)) from public.%1$I x where x.%2$I = $1::%4$s', t->>'table', t->>'key', cols, case t->>'key' when 'id' then 'uuid' else 'text' end) into cur, aft using r.rid, r.a;
    if cur is null then raise exception 'Record not found: %', r.label; end if;
    select jsonb_object_agg(k, cur->k), jsonb_object_agg(k, aft->k) into bef, aft from jsonb_object_keys(r.a) k where cur->k is distinct from aft->k;
    continue when aft is null;
    i := i + 1;
    insert into bulk_update_rows(update_id, n, record_id, label, before, after, conflict) values (v_id, i, r.rid, left(coalesce(r.label, r.rid), 300), bef, aft, r.c);
  end loop;
  if i = 0 then delete from bulk_updates where id = v_id; return null; end if;
  return v_id;
end $$;

create or replace function public.bulk_step(p_id uuid, p_undo boolean default false, p_with_conflicts boolean default false, p_limit int default 200) returns int
language plpgsql set search_path = public as $$
declare b bulk_updates%rowtype; t jsonb; r record; cur jsonb; was jsonb; want jsonb; hit int; sets text; cols text; ktype text; v_from text := case when p_undo then 'done' else 'pending' end; v_left int;
begin
  select * into b from bulk_updates where id = p_id for update;
  if not found then raise exception 'not authorized' using errcode = '42501'; end if;
  if b.status not in (case when p_undo then 'applied' else 'draft' end, case when p_undo then 'undoing' else 'applying' end) then raise exception 'This bulk update is already finished'; end if;
  t := bulk_target(b.target);
  ktype := case t->>'key' when 'id' then 'uuid' else 'text' end;
  select string_agg(format('%L, x.%I', c, c), ', ') into cols from jsonb_array_elements_text(t->'cols') c;
  if b.status = 'draft' then
    if b.created_by is distinct from auth.uid() then raise exception 'not authorized' using errcode = '42501'; end if;
    update bulk_updates set status = 'applying', with_conflicts = p_with_conflicts, applied_at = now() where id = p_id;
    if not p_with_conflicts then update bulk_update_rows set state = 'skipped' where update_id = p_id and conflict; end if;
  elsif b.status = 'applied' then
    update bulk_updates set status = 'undoing', undone_by = auth.uid(), undone_at = now() where id = p_id;
  end if;
  for r in select * from bulk_update_rows where update_id = p_id and state = v_from order by n limit greatest(1, least(p_limit, 500)) loop
    was := case when p_undo then r.after else r.before end; want := case when p_undo then r.before else r.after end;
    begin
      execute format('select jsonb_build_object(%s) from public.%I x where x.%I = $1::%s', cols, t->>'table', t->>'key', ktype) into cur using r.record_id;
      if cur is null or exists (select 1 from jsonb_each(was) w where cur->w.key is distinct from w.value) then
        update bulk_update_rows set state = case when p_undo then 'kept' else 'skipped' end where id = r.id;
        continue;
      end if;
      select string_agg(format('%1$I = (jsonb_populate_record(null::public.%2$I, $2)).%1$I', k, t->>'table'), ', ') into sets from jsonb_object_keys(want) k where t->'cols' ? k;
      execute format('update public.%I x set %s where x.%I = $1::%s', t->>'table', sets, t->>'key', ktype) using r.record_id, want;
      get diagnostics hit = row_count;
      if hit <> 1 then raise exception 'not authorized' using errcode = '42501'; end if;
      update bulk_update_rows set state = case when p_undo then 'undone' else 'done' end, message = null where id = r.id;
    exception when others then
      update bulk_update_rows set state = case when p_undo then 'kept' else 'failed' end, message = left(sqlerrm, 500) where id = r.id;
    end;
  end loop;
  select count(*) into v_left from bulk_update_rows where update_id = p_id and state = v_from;
  if v_left = 0 then
    update bulk_updates set status = case when p_undo then 'undone' else 'applied' end where id = p_id;
    perform audit_write(case when p_undo then 'bulk_undo' else 'bulk_update' end, 'bulk_updates:' || p_id, jsonb_build_object('target', b.target, 'file', b.file_name,
      'records', (select count(*) from bulk_update_rows where update_id = p_id and state = case when p_undo then 'undone' else 'done' end)));
  end if;
  return v_left;
end $$;

create or replace function public.export_start() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); org uuid := current_org(); t text; res jsonb := '[]';
begin
  if me is null or org is null or not has_perm(org, 'core.data_export.run') or core_is_external() then raise exception 'not authorized' using errcode = '42501'; end if;
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and export_scope(c.relname) is not null order by 1 loop
    res := res || jsonb_build_object('name', t, 'columns', (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'type', c.type)), '[]') from export_columns(t) c));
  end loop;
  perform audit_write('data_export', 'organizations:' || org, jsonb_build_object('tables', jsonb_array_length(res)));
  insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by)
    select org, u, 'permission', 'All data of the company is being exported', approval_name(me), '/company/export', 'data-export:' || me || ':' || to_char(now() at time zone 'Europe/Istanbul', 'YYYY-MM-DD') || ':' || u, me
      from unnest(approval_people(org, null, 'core.data_export.run', me)) u
    on conflict (dedupe_key) do nothing;
  return jsonb_build_object('org', (select name from organizations where id = org), 'tables', res);
end $$;

-- How many records of a table belong to the company, also those the caller may not read.
create or replace function public.export_count(p_table text) returns bigint
language plpgsql stable security definer set search_path = public as $$
declare org uuid := current_org(); s text := export_scope(p_table); n bigint;
begin
  if s is null or not has_perm(org, 'core.data_export.run') or core_is_external() then raise exception 'not authorized' using errcode = '42501'; end if;
  execute format('select count(*) from public.%I x where %s', p_table, s) into n using org;
  return n;
end $$;
revoke all on function public.export_count(text) from public, anon;
grant execute on function public.export_count(text) to authenticated, service_role;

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
  execute format('with z as (select array[%1$s] as r, jsonb_build_object(%2$s) as k from public.%4$I x where %5$s%6$s order by %3$s limit $3), y as (select z.r, z.k, row_number() over () as n from z)
    select jsonb_build_object(''rows'', coalesce(jsonb_agg(to_jsonb(y.r) order by y.n), ''[]''), ''last'', (select w.k from y w order by w.n desc limit 1)) from y',
    cells, (select string_agg(format('%L, x.%I', c, c), ', ') from unnest(pk) c), keys, p_table, s,
    case when p_after is null then '' else format(' and (%s) > (select %s from jsonb_populate_record(null::public.%I, $2) p)', keys, k, p_table) end) into res using org, p_after, greatest(1, least(p_limit, 5000));
  return res;
end $$;

insert into ops.schema_versions(version) values ('0138_bulk_export_speed') on conflict do nothing;
