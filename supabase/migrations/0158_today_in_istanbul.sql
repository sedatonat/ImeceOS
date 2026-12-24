-- "Today" is the day in Istanbul, everywhere. The database clock runs in UTC: between midnight and three in the morning current_date is still yesterday,
-- so a paper dated today was refused as a day in the future, a list of today's work showed yesterday's, and a new record was dated yesterday.
-- core_today() is the one from 0151 without a setting of its own: the planner then writes the expression into the query instead of calling a function for every row.
create or replace function public.core_today() returns date language sql stable as $$ select (now() at time zone 'Europe/Istanbul')::date $$;
grant execute on function public.core_today() to service_role;

-- Functions, views and proposed values that still ask the database clock are written again with the day in Istanbul; nothing else in them changes.
do $do$
declare r record;
begin
  for r in select f.def from pg_proc p cross join lateral (select pg_get_functiondef(p.oid) as def) f
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and f.def ~* '\mcurrent_date\M' loop
    execute regexp_replace(r.def, '\mcurrent_date\M', 'public.core_today()', 'gi');
  end loop;
  for r in select c.oid::regclass as name, ' with (' || array_to_string(c.reloptions, ', ') || ')' as options, v.def from pg_class c cross join lateral (select pg_get_viewdef(c.oid) as def) v
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and v.def ~* '\mcurrent_date\M' loop
    execute 'create or replace view ' || r.name || coalesce(r.options, '') || ' as ' || regexp_replace(r.def, '\mcurrent_date\M', 'public.core_today()', 'gi');
  end loop;
  for r in select d.adrelid::regclass as name, a.attname, e.def from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
             join pg_class c on c.oid = d.adrelid cross join lateral (select pg_get_expr(d.adbin, d.adrelid) as def) e
            where c.relnamespace = 'public'::regnamespace and e.def ~* '\mcurrent_date\M' loop
    execute format('alter table %s alter column %I set default %s', r.name, r.attname, regexp_replace(r.def, '\mcurrent_date\M', 'public.core_today()', 'gi'));
  end loop;
end $do$;

insert into ops.schema_versions(version) values ('0158_today_in_istanbul') on conflict do nothing;
