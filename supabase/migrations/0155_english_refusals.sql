-- 0155: two refusals carried a Turkish word inside the English text. The Turkish of both is in src/locales/tr/database.ts.
do $do$
declare f record; src text;
begin
  for f in select * from (values
      ('public.proc_guard_status()', ' (eksik: ', ' (missing: '),
      ('public.qc_test_guard()', 'kalibrasyon yok', 'no calibration on record')) x(fn, was, now) loop
    src := pg_get_functiondef(f.fn::regprocedure);
    if position(f.was in src) > 0 then execute replace(src, f.was, f.now); end if;
  end loop;
end $do$;

insert into ops.schema_versions(version) values ('0155_english_refusals') on conflict do nothing;
