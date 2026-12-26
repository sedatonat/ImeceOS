-- 0178: headcount on the organisation chart. Active people per project and department, split into staff (office, engineers)
-- and workers (crafts on the timesheet). Counts only, no names: everybody who can open the chart may see them.
-- The department follows the job title; the keys are those of the chart (src/lib/orgchart.ts). People without a project are the head office.
create or replace function public.org_headcount()
returns table (project_id uuid, dept text, staff bigint, worker bigint)
language sql stable security definer set search_path = public as $$
  with e as (
    select e.project_id, e.title,
           coalesce(e.title, '') ~* '(usta|işçi|betoncu|teknisyen|tesisatçı|kaynakçı|operatör|formen|şoför|worker|foreman|operator|driver|welder|technician)' as w
    from public.hr_employees e
    where e.org_id = current_org() and (e.start_date is null or e.start_date <= core_today())
      and (e.end_date is null or e.end_date >= core_today()))
  select e.project_id,
         case when e.project_id is null then null
              when e.title ~* '(satın alma|procure|purchas)' then 'sa'
              when e.title ~* '(lojistik|logistic|şoför|driver)' then 'lo'
              when e.title ~* '(depo|warehouse|store)' then 'wms'
              when e.title ~* '(kalite|quality)' then 'ka'
              when e.title ~* '(planlama|maliyet|plann|cost)' then 'ma'
              when e.title ~* '(İSG|ISG|hse|safety)' then 'hse'
              when e.title ~* '(makin|operatör|operator|machine|equipment)' then 'equipment'
              when e.title ~* '(muhasebe|account)' then 'acc'
              when e.title ~* '(insan kaynak|idari|human|admin)' then 'hr'
              when e.title ~* '(tasarım|teknik ofis|design|technical office)' then 'dokuman'
              when e.title ~* '(proje müdürü|project manager|genel müdür|director)' then null
              else 'saha' end,
         count(*) filter (where not e.w), count(*) filter (where e.w)
  from e group by 1, 2
$$;
revoke all on function public.org_headcount() from public, anon;
grant execute on function public.org_headcount() to authenticated;

insert into ops.schema_versions(version) values ('0178_headcount') on conflict do nothing;
