-- Indexes on foreign keys of the larger tables. Found under load testing: without them
-- list views (v_po and others) scan the child table once per row. Additive only.
do $$
declare r record;
begin
  for r in
    select t.relname as tbl, a.attname as col
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace and a.atttypid = 'uuid'::regtype
      and a.attname <> 'org_id' and a.attname !~ '_by$'
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
  loop
    execute format('create index if not exists %I on public.%I (%I)', left(r.tbl || '_' || r.col || '_fk', 63), r.tbl, r.col);
  end loop;
end $$;
insert into ops.schema_versions(version) values ('0087_fk_indexes') on conflict do nothing;
