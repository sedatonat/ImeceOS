-- A file with 2000 changes took longer than one request may last: the differences are now worked out in one query instead of record by record,
-- and the right to the parent is checked once for all rows of the draft.
drop policy read on public.bulk_update_rows;
drop policy add on public.bulk_update_rows;
drop policy change on public.bulk_update_rows;
create policy read on public.bulk_update_rows for select to authenticated using (update_id in (select b.id from public.bulk_updates b));
create policy add on public.bulk_update_rows for insert to authenticated with check (update_id in (select b.id from public.bulk_updates b where b.status = 'draft' and b.created_by = (select auth.uid())));
create policy change on public.bulk_update_rows for update to authenticated using (update_id in (select b.id from public.bulk_updates b)) with check (true);

create or replace function public.bulk_draft(p_target text, p_file text, p_rows jsonb) returns uuid
language plpgsql set search_path = public as $$
declare t jsonb := bulk_target(p_target); cols text; v_id uuid; v_missing text; n int;
begin
  if t is null or not bulk_allowed(current_org(), p_target) then raise exception 'not authorized' using errcode = '42501'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'At most 2000 records can be changed at once'; end if;
  if exists (select 1 from jsonb_array_elements(p_rows) e, jsonb_object_keys(e->'after') k where not t->'cols' ? k) then raise exception 'not authorized' using errcode = '42501'; end if;
  -- Only the listed columns are read: the price of an order line, for example, is closed to direct reading.
  select string_agg(format('%L, x.%I', c, c), ', ') into cols from jsonb_array_elements_text(t->'cols') c;
  delete from bulk_updates where created_by = auth.uid() and status = 'draft';
  insert into bulk_updates(target, file_name) values (p_target, left(p_file, 200)) returning id into v_id;
  execute format($q$
    with e as materialized (select (r->>'id')::%3$s as rid, coalesce(r->>'label', r->>'id') as label, r->'after' as a, coalesce((r->>'conflict')::boolean, false) as c, o
                            from jsonb_array_elements($1) with ordinality z(r, o)),
      f as materialized (select e.*, x.%2$I is not null as found, jsonb_build_object(%4$s) as cur, to_jsonb(jsonb_populate_record(null::public.%1$I, e.a)) as aft
                         from e left join public.%1$I x on x.%2$I = e.rid),
      d as (select f.*, k.bef, k.new from f cross join lateral (select jsonb_object_agg(k, f.cur->k) as bef, jsonb_object_agg(k, f.aft->k) as new
                                                               from jsonb_object_keys(f.a) k where f.cur->k is distinct from f.aft->k) k where f.found),
      i as (insert into public.bulk_update_rows(update_id, n, record_id, label, before, after, conflict)
              select $2, row_number() over (order by o), rid::text, left(label, 300), bef, new, c from d where new is not null returning 1)
    select (select count(*) from i), (select label from f where not found order by o limit 1)$q$, t->>'table', t->>'key', case t->>'key' when 'id' then 'uuid' else 'text' end, cols)
    into n, v_missing using p_rows, v_id;
  if v_missing is not null then raise exception 'Record not found: %', v_missing; end if;
  if n = 0 then delete from bulk_updates where id = v_id; return null; end if;
  return v_id;
end $$;

insert into ops.schema_versions(version) values ('0139_bulk_draft_at_once') on conflict do nothing;
