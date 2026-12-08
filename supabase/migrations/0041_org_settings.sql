-- 0041 · Quality, equipment and reporting-currency settings belong to each organisation.
-- Kalite, ekipman ve raporlama para birimi ayarları artık her kuruluşun kendisine ait.
-- A row with org_id null stays as the built-in default; an organisation's own row hides it.

alter table public.qc_settings drop constraint qc_settings_pkey;
alter table public.eq_settings drop constraint eq_settings_pkey;
alter table public.fin_company_settings drop constraint fin_company_settings_pkey;
create unique index qc_settings_org_key on public.qc_settings (org_id, key) nulls not distinct;
create unique index eq_settings_org_key on public.eq_settings (org_id, key) nulls not distinct;
create unique index fin_company_settings_org on public.fin_company_settings (org_id, id) nulls not distinct;

-- Security definer: a row rule cannot look into its own table.
create or replace function public.core_has_own_setting(p_table text, p_key text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r boolean;
begin
  execute format('select exists (select 1 from public.%I t where t.org_id = public.current_org() and to_jsonb(t)->>%L = $1)',
    p_table, case when p_table = 'fin_company_settings' then 'id' else 'key' end) into r using p_key;
  return r;
end $$;
grant execute on function public.core_has_own_setting(text, text) to anon, authenticated;

drop policy org_wall on public.qc_settings;
create policy org_wall on public.qc_settings as restrictive for select to public
  using (org_id = (select public.current_org()) or (org_id is null and not public.core_has_own_setting('qc_settings', key)));
drop policy org_wall on public.eq_settings;
create policy org_wall on public.eq_settings as restrictive for select to public
  using (org_id = (select public.current_org()) or (org_id is null and not public.core_has_own_setting('eq_settings', key)));
drop policy org_wall on public.fin_company_settings;
create policy org_wall on public.fin_company_settings as restrictive for select to public
  using (org_id = (select public.current_org()) or (org_id is null and not public.core_has_own_setting('fin_company_settings', id::text)));

-- Functions that skip row rules must pick the organisation's own value first.
do $$
declare p record; d text;
begin
  for p in select * from (values
      ('qc_inspection_guard', 'where key = ''default_parties'';', 'where key = ''default_parties'' and (org_id = new.org_id or org_id is null) order by org_id nulls last limit 1;'),
      ('qc_inspection_guard', 'where key = ''notice_hours'';', 'where key = ''notice_hours'' and (org_id = new.org_id or org_id is null) order by org_id nulls last limit 1;'),
      ('eq_charge_run', 'where key = ''fuel_price'';', 'where key = ''fuel_price'' and (org_id = public.current_org() or org_id is null) order by org_id nulls last limit 1;')
    ) v(fn, old, new) loop
    d := pg_get_functiondef(('public.' || p.fn)::regproc);
    if position(p.old in d) = 0 then raise exception 'patch: % does not contain %', p.fn, p.old; end if;
    execute replace(d, p.old, p.new);
  end loop;
end $$;
