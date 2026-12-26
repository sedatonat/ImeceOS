-- 0181: workers whose title starts with a capital İ (Düz İşçi, Yemekhane İşçisi) were counted as office staff: ~* does not fold the Turkish İ.
create or replace function public.org_headcount()
returns table (project_id uuid, dept text, staff bigint, worker bigint)
language sql stable security definer set search_path = public as $$
  with e as (
    select e.project_id, coalesce(e.title, '') as title,
           coalesce(e.title, '') ~* '(usta|işçi|İşçi|betoncu|teknisyen|tesisatçı|kaynakçı|operatör|formen|şoför|aşçı|temizlik|bekçi|worker|foreman|operator|driver|welder|technician|cook|cleaner)' as w
    from public.hr_employees e
    where e.org_id = current_org() and (e.start_date is null or e.start_date <= core_today())
      and (e.end_date is null or e.end_date >= core_today()))
  select e.project_id,
         case when e.title ~* '(satın alma|procure|purchas)' then 'sa'
              when e.title ~* '(lojistik|logistic|şoför|driver)' then 'lo'
              when e.title ~* '(depo|ambar|warehouse|store)' then 'wms'
              when e.title ~* '(kalite|quality)' then 'ka'
              when e.title ~* '(planlama|maliyet|plann|cost)' then 'ma'
              when e.title ~* '(İSG|ISG|işyeri hekimi|İşyeri Hekimi|hse|safety)' then 'hse'
              when e.title ~* '(puantaj|bordro|timekeep|payroll)' then 'payroll'
              when e.title ~* '(kamp|aşçı|yemekhane|temizlik|camp|cook|cleaner)' then 'camp'
              when e.title ~* '(devreye alma|commission)' then 'completions'
              when e.title ~* '(atölye|imalat|fabricat)' then 'fabrication'
              when e.title ~* '(makin|operatör|operator|machine|equipment)' then 'equipment'
              when e.title ~* '(finansman|hazine|financ|treasury)' then 'financing'
              when e.title ~* '(muhasebe|account)' then 'acc'
              when e.title ~* '(insan kaynak|İnsan Kaynak|idari|İdari|human|admin)' then 'hr'
              when e.title ~* '(bilgi teknoloj|Bilgi Teknoloj|IT )' then 'it'
              when e.title ~* '(doküman|arşiv|document)' then 'dokuman'
              when e.title ~* '(tasarım|teknik ofis|design|technical office)' then 'design'
              when e.title ~* '(hakediş|metraj|sözleşme|hukuk|contract|quantity|legal)' then 'contracts'
              when e.title ~* '(teklif|tender|estimat)' then 'tender'
              when e.title ~* '(kamulaştırma|arsa|land)' then 'land'
              when e.title ~* '(gayrimenkul|property)' then 'property'
              when e.title ~* '(iş geliştirme|İş Geliştirme|ortaklık|Ortaklık|venture|business dev)' then 'ventures'
              when e.title ~* '(proje müdürü|project manager|genel müdür|direktör|director|yönetim kurulu|koordinatör|asistan)' then null
              when e.project_id is null then null
              else 'saha' end,
         count(*) filter (where not e.w), count(*) filter (where e.w)
  from e group by 1, 2
$$;
revoke all on function public.org_headcount() from public, anon;
grant execute on function public.org_headcount() to authenticated;

insert into ops.schema_versions(version) values ('0181_headcount_capital_i') on conflict do nothing;
