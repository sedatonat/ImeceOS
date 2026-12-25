-- 0172: less to type and fewer interruptions.
-- The daily report on the phone offers what the last report of the site said; news that can wait goes into the morning summary.

-- ───────── What the phone keeps: the last report of each site (at most a week old) ─────────
CREATE OR REPLACE FUNCTION public.field_start()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare v_org uuid := current_org(); v_today date := (now() at time zone 'Europe/Istanbul')::date; d boolean; c boolean; n boolean; r boolean;
begin
  if core_is_external() then return jsonb_build_object('me', auth.uid(), 'can', '{}'::jsonb); end if;
  d := has_perm(v_org, 'saha.daily_reports.create'); c := has_perm(v_org, 'saha.timesheets.create');
  n := has_perm(v_org, 'qaqc.ncr.create'); r := has_perm(v_org, 'warehouse.stock_docs.create');
  return jsonb_build_object(
    'me', auth.uid(),
    'can', jsonb_build_object('daily', d, 'crews', c, 'ncr', n, 'receipt', r) || field_extra_can(v_org),
    'more', field_more(v_org), 'projects', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', job_no, 'name', name) order by job_no), '[]') from projects where is_active and (d or n or exists (select 1 from jsonb_each_text(field_extra_can(v_org)) x where x.value = 'true'))),
    -- crews of the last 14 days with their latest head count, as a starting point
    'crews', (select coalesce(jsonb_agg(jsonb_build_object('p', project_id, 'crew', crew, 'trade', trade, 'n', headcount) order by crew), '[]') from (
        select distinct on (project_id, crew) project_id, crew, trade, headcount from timesheets
         where d and c and work_date between v_today - 14 and v_today order by project_id, crew, work_date desc) t),
    'last', (select coalesce(jsonb_agg(jsonb_build_object('p', project_id, 'd', report_date, 'work', left(work_done, 2000), 'plan', left(planned_tomorrow, 2000))), '[]') from (
        select distinct on (project_id) project_id, report_date, nullif(btrim(work_done), '') work_done, nullif(btrim(planned_tomorrow), '') planned_tomorrow from daily_reports
         where d and org_id = v_org and report_date between v_today - 7 and v_today - 1 order by project_id, report_date desc) t),
    'places', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'p', l.project_id, 'code', l.code, 'name', l.name, 'qr', l.qr_token) order by l.code), '[]')
        from site_locations l join projects p on p.id = l.project_id and p.is_active where n),
    'warehouses', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name) order by w.name), '[]') from warehouses w where r
        and (not exists (select 1 from warehouse_users u where u.warehouse_id = w.id) or is_org_admin(v_org) or exists (select 1 from warehouse_users u where u.warehouse_id = w.id and u.user_id = auth.uid()))),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'no', i.inv_no, 'name', i.description, 'unit', i.unit, 'open', i.qty - coalesce(m.q, 0), 'po', o.number,
          'codes', array_remove(array[i.item_code, i.stock_code, i.tag_no, i.supplier_part_no, i.third_party_code], null)) order by i.inv_no desc), '[]')
        from inventory_items i join po o on o.id = i.po_id
        left join (select s.inventory_item_id, sum(s.qty) q from stock_moves s join stock_docs k on k.id = s.doc_id where r and k.doc_type = 'receipt' and k.status <> 'declined' group by 1) m on m.inventory_item_id = i.id
       where r and i.qty > coalesce(m.q, 0)));
end $function$;

-- ───────── What can wait until the morning ─────────
-- Only news: nobody waits for an answer, and nothing gets worse by the morning. Work given to a person, approvals, questions and critical records still come at once.
create or replace function public.notice_timing(p_chosen text, p_topic text) returns text
language sql immutable set search_path = public as $$
  select case when p_chosen in ('now', 'daily', 'weekly', 'off') then p_chosen
              when p_topic in ('task_overdue', 'task_stale') then 'weekly'
              when p_topic in ('due', 'documents', 'task_due', 'task_status', 'task_follow', 'entry', 'stage', 'info', 'dc_review_done', 'dc_notice', 'project_closing', 'risk') then 'daily'
              else 'now' end
$$;

insert into ops.schema_versions(version) values ('0172_less_to_do') on conflict do nothing;
