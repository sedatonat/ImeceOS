-- 0187: what malzemekodu.com says about a stock code: its full code, its label numbers and the known brands.
-- All of it comes from the site (src/lib/site-code.ts); no number or check digit is made here.
alter table public.stock_codes add column if not exists full_code text;
alter table public.stock_codes add column if not exists label_numbers text;
alter table public.stock_codes add column if not exists site_info jsonb;
create index if not exists stock_codes_no_site_info on public.stock_codes (code) where site_info is null;

-- The phone finds a material by the nine digits on its label.
do $do$
declare d text := pg_get_functiondef('public.field_start()'::regprocedure); n text;
begin
  if d like '%label_numbers%' then return; end if;
  n := replace(d, 'i.third_party_code], null)',
    'i.third_party_code], null) || coalesce((select string_to_array(sc.label_numbers, '' '') from stock_codes sc where sc.code = i.stock_code), ''{}''::text[])');
  if n = d then raise exception 'field_start could not be extended'; end if;
  execute n;
end $do$;

insert into ops.schema_versions(version) values ('0187_site_codes') on conflict do nothing;
