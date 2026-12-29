-- 0183: the numbers on the status tabs of a list in one read. The page asked once per status and once more for all rows; with 85,000 order lines
-- those eight reads of the same list ran side by side and the page took over 20 seconds.
create or replace function public.grid_status_counts(p_source text, p_key text)
returns table(status text, n bigint)
language plpgsql stable security invoker set search_path = public set enable_nestloop = off set work_mem = '32MB' as $$
begin
  if not exists (select 1 from pg_attribute a join pg_class c on c.oid = a.attrelid
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'p') and c.relname = p_source and a.attname = p_key and a.attnum > 0 and not a.attisdropped) then
    raise exception 'There is no list % with a column %.', p_source, p_key;
  end if;
  return query execute format('select %1$I::text, count(*) from public.%2$I group by 1', p_key, p_source);
end $$;
revoke all on function public.grid_status_counts(text, text) from public, anon;
grant execute on function public.grid_status_counts(text, text) to authenticated, service_role;

-- The suggestions of the minimum stock page looked up every issue one by one (48,000 issues, 7 to 35 seconds; after 8 the page came without them).
-- Read as whole tables they take about 2 seconds. The view stays as it is; the rights are those of the reader.
create or replace function public.min_stock_usage() returns setof public.v_min_stock_usage
language sql stable security invoker set search_path = public set enable_nestloop = off set work_mem = '32MB' as $$ select * from public.v_min_stock_usage $$;
revoke all on function public.min_stock_usage() from public, anon;
grant execute on function public.min_stock_usage() to authenticated, service_role;

insert into ops.schema_versions(version) values ('0183_list_counts') on conflict do nothing;
