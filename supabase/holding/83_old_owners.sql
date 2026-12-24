-- İmece Holding: records of the years before the team existed still name the person who loaded the demo as author or approver (61 moved requests, orders, slips; 64 and 78 the cards).
-- Each goes to the member of the team whose job it was (docs/organizasyon/EKIP.md) and who already worked here on that day.
-- What belongs to that person stays: own notices, views, memberships, roles, the audit trail, and everything of the projects 10001 and 10002.
-- Runs in parts, so that a small server is not held for long: every start moves at most the number of rows it is given and goes on where the last one stopped. Once nothing is left a start moves 0 rows:
--   select * from demo_feed.give_old_owners(10000);
-- Undo: at the end of this file.
create table if not exists demo_feed.owner_backup (id int generated always as identity primary key, tbl text not null, col text not null, keys text[] not null, old uuid not null, at timestamptz not null default now());

drop function if exists demo_feed.give_old_owners(int);
create function demo_feed.give_old_owners(p_rows int) returns table(tbl text, col text, moved int) language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare v_old uuid := demo_feed.owner(); r record; v_keys text[]; v_left int := p_rows;
begin
  if v_old is null then raise exception 'The person who loaded the demo is not known.'; end if;
  set local session_replication_role = replica;  -- no status, revision or notice is touched
  drop table if exists pg_temp.own;
  create temp table own on commit drop as select position_code as code, user_id as uid, start_date as since from hr_employees where position_code is not null and user_id is not null;
  -- One of several people, always the same for the same key, only somebody who had started by that day.
  create or replace function pg_temp.pick(codes text[], k text, d date) returns uuid language sql stable as $$
    select o.uid from unnest(codes) with ordinality c(code, i) join own o using (code) where o.since <= d order by (c.i + abs(hashtext(k)::bigint)) % cardinality(codes), c.i limit 1 $$;
  -- Who runs the site and the project; before they came the engineers and the deputy general manager for projects did.
  create or replace function pg_temp.site(job text, d date) returns uuid language sql stable as $$
    select coalesce(pg_temp.pick(array[case when job in ('20003', '20005', '20009') then 'ALT-SS1' else 'INS-SS1' end], '', d), pg_temp.pick(array['MT-01', 'MT-02'], coalesce(job, ''), d)) $$;
  create or replace function pg_temp.pm(job text, d date) returns uuid language sql stable as $$
    select coalesce(pg_temp.pick(array[case when job in ('20003', '20005', '20009') then 'ALT-PM1' else 'INS-PM1' end], '', d), pg_temp.pick(array['GMY-PRJ'], '', d)) $$;

  -- table, column, key, joined tables (p = the project, if there is one), day, person ({d} = the day)
  for r in select * from (values
    ('timesheets', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.work_date', 'pg_temp.site(p.job_no, {d})'),
    ('daily_reports', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.report_date', 'pg_temp.site(p.job_no, {d})'),
    ('work_permits', 'closed_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.closed_at::date', 'pg_temp.pick(array[''ISG-01'',''ISG-02''], x.id::text, {d})'),
    ('hse_risk_assessments', 'prepared_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''ISG-01'',''ISG-02''], x.id::text, {d})'),
    ('hse_risk_assessments', 'approved_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''ISG-MD''], '''', {d})'),
    ('pl_progress', 'created_by', 'x.id', 'join pl_activities a on a.id = x.activity_id join pl_schedules s on s.id = a.schedule_id left join projects p on p.id = s.project_id', 'x.as_of', 'pg_temp.pick(array[''PL-01''], '''', {d})'),
    ('eq_usage', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.work_date', 'pg_temp.pick(array[''MAK-01''], '''', {d})'),
    ('eq_inspections', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.insp_date', 'pg_temp.pick(array[''MAK-01''], '''', {d})'),
    ('eq_work_orders', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.opened_at::date', 'pg_temp.pick(array[''MAK-01''], '''', {d})'),
    ('eq_documents', 'created_by', 'x.id', 'left join projects p on false', 'x.created_at::date', 'pg_temp.pick(array[''MAK-01''], '''', {d})'),
    ('eq_tool_checkouts', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.out_at::date', 'pg_temp.pick(array[''MAK-01''], '''', {d})'),
    ('eq_charges', 'posted_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.posted_at::date', 'pg_temp.pick(array[''MI-02''], '''', {d})'),

    ('hr_employee_pay', 'created_by', 'x.id', 'left join projects p on false', 'x.created_at::date', 'pg_temp.pick(array[''IK-01''], '''', {d})'),
    ('hr_leaves', 'decided_by', 'x.id', 'join hr_employees e on e.id = x.employee_id left join hr_employees m on m.id = e.manager_id and m.id <> e.id left join projects p on false', 'x.decided_at::date', 'coalesce((select uid from own where uid = m.user_id and since <= {d}), pg_temp.pick(array[''IK-MD''], '''', {d}))'),
    ('hr_employees', 'exit_completed_by', 'x.id', 'left join projects p on false', 'x.exit_completed_at::date', 'pg_temp.pick(array[''IK-02''], '''', {d})'),
    ('pr_runs', 'created_by', 'x.id', 'left join projects p on false', 'x.created_at::date', 'pg_temp.pick(array[''IK-01''], '''', {d})'),
    ('it_tickets', 'requested_by', 'x.id', 'left join projects p on false', 'x.created_at::date', '(select uid from own where code !~ ''^(YK|YON|BT)-'' and since <= {d} order by md5(code || x.id) limit 1)'),
    ('exp_claims', 'decided_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.decided_at::date', 'pg_temp.pick(array[case when x.amount >= 20000 then ''GMY-MAL'' else ''MI-MD'' end], '''', {d})'),
    ('exp_claims', 'requested_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.spent_on', 'pg_temp.pick(array[case when p.job_no in (''20003'',''20005'',''20009'') then ''ALT-PM1'' else ''INS-PM1'' end, case when p.job_no in (''20003'',''20005'',''20009'') then ''ALT-SS1'' else ''INS-SS1'' end, ''MT-01'', ''KL-02'', ''ISG-02'', ''LJ-01'', ''MAK-01''], x.id::text, {d})'),
    ('kpi_snapshots', 'frozen_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.frozen_at::date', 'pg_temp.pick(array[''PL-MD''], '''', {d})'),
    ('tm_meetings', 'created_by', 'x.id', 'join tm_spaces s on s.id = x.space_id left join projects p on p.id = s.project_id', 'x.meeting_date', 'coalesce((select uid from own where uid = s.lead_id and since <= {d}), pg_temp.pick(array[''PL-MD''], '''', {d}))'),

    ('stock_doc_approvals', 'approver', 'x.id', 'join stock_docs d on d.id = x.doc_id left join projects p on p.id = d.project_id', 'x.decided_at::date', 'case x.role_name when ''originator'' then (select uid from own where uid = d.created_by) when ''buyer'' then pg_temp.pick(array[''SA-01'',''SA-02'',''SA-03''], x.doc_id::text, {d}) when ''qc_manager'' then pg_temp.pick(array[''KL-MD''], '''', {d}) when ''warehouse_manager'' then pg_temp.pick(array[''LJ-MD''], '''', {d}) end'),
    ('min_stock', 'requested_by', 'x.id', 'left join projects p on false', 'coalesce(x.approved_at::date, current_date)', 'pg_temp.pick(array[''INS-DP1''], '''', {d})'),
    ('min_stock', 'approved_by', 'x.id', 'left join projects p on false', 'x.approved_at::date', 'pg_temp.pick(array[''LJ-MD''], '''', {d})'),
    ('qc_inspections', 'inspected_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.inspected_at::date', 'pg_temp.pick(array[''KL-01'',''KL-02''], x.id::text, {d})'),
    ('qc_tests', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''KL-01'',''KL-02''], coalesce(x.inspection_id, x.id)::text, {d})'),
    ('qc_certificates', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''KL-01''], '''', {d})'),
    ('wh_qc_holds', 'created_by', 'x.id', 'join warehouses w on w.id = x.warehouse_id left join projects p on p.id = w.project_id', 'x.created_at::date', 'pg_temp.pick(array[''KL-01'',''KL-02''], x.id::text, {d})'),
    ('ncr_entries', 'created_by', 'x.id', 'join ncr n on n.id = x.ncr_id left join projects p on p.id = n.project_id', 'x.created_at::date', 'pg_temp.pick(array[''KL-01'',''KL-02''], x.ncr_id::text, {d})'),
    ('dc_documents', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MT-03''], '''', {d})'),
    ('dc_revisions', 'created_by', 'x.id', 'join dc_documents d on d.id = x.document_id left join projects p on p.id = d.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MT-03'',''MT-03'',''MT-02''], x.document_id::text, {d})'),
    ('dc_reviews', 'initiator', 'x.id', 'left join projects p on p.id = x.project_id', 'x.started_at::date', 'pg_temp.pick(array[''MT-03''], '''', {d})'),
    ('dc_review_tasks', 'user_id', 'x.id', 'join dc_reviews v on v.id = x.review_id left join projects p on p.id = v.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MT-MD'',''MT-01''], x.review_id::text, {d})'),
    ('lg_shipment_exceptions', 'owner', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''LJ-01'',''LJ-02''], x.id::text, {d})'),
    ('lg_shipment_exceptions', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''LJ-01'',''LJ-02''], x.id::text, {d})'),

    ('rfq_bid_eval', 'updated_by', 'x.rfq_id', 'join rfq q on q.id = x.rfq_id left join projects p on p.id = q.project_id', 'x.updated_at::date', 'coalesce((select uid from own where uid = q.buyer), pg_temp.pick(array[''SA-01'',''SA-02'',''SA-03''], x.rfq_id::text, {d}))'),
    ('rfq_bid_eval_vendors', 'updated_by', 'x.rfq_id||''|''||x.vendor_id', 'join rfq q on q.id = x.rfq_id left join projects p on p.id = q.project_id', 'x.updated_at::date', 'coalesce((select uid from own where uid = q.buyer), pg_temp.pick(array[''SA-01'',''SA-02'',''SA-03''], x.rfq_id::text, {d}))'),
    ('po_change_log', 'changed_by', 'x.id', 'join po o on o.id = x.po_id left join projects p on p.id = o.project_id', 'x.changed_at::date', 'coalesce((select uid from own where uid = o.created_by), pg_temp.pick(array[''SA-01'',''SA-02'',''SA-03''], x.po_id::text, {d}))'),
    ('po_revisions', 'created_by', 'x.id', 'join po o on o.id = x.po_id left join projects p on p.id = o.project_id', 'x.created_at::date', 'coalesce((select uid from own where uid = o.created_by), pg_temp.pick(array[''SA-01'',''SA-02'',''SA-03''], x.po_id::text, {d}))'),
    ('coord_items', 'originator', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''SA-01'',''SA-02'',''SA-03''], x.id::text, {d})'),
    ('coord_items', 'assignee', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''LJ-01'',''LJ-02''], x.id::text, {d})'),
    ('coord_notes', 'created_by', 'x.id', 'join coord_items i on i.id = x.item_id left join projects p on p.id = i.project_id', 'x.created_at::date', 'pg_temp.pick(array[''LJ-01'',''LJ-02''], x.item_id::text, {d})'),
    ('supply_risks', 'owner', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''SA-01'',''SA-02'',''SA-03''], x.id::text, {d})'),
    ('supply_risks', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''SA-01'',''SA-02'',''SA-03''], x.id::text, {d})'),
    ('vendor_ratings', 'user_id', 'x.id', 'left join projects p on false', 'x.created_at::date', 'pg_temp.pick(array[''SA-01'',''SA-02'',''SA-03''], x.vendor_id::text, {d})'),
    ('vendor_period_ratings', 'rated_by', 'x.id', 'left join projects p on false', 'x.created_at::date', 'pg_temp.pick(array[''SA-MD''], '''', {d})'),
    ('crm_tenders', 'created_by', 'x.id', 'left join projects p on false', 'x.created_at::date', 'pg_temp.pick(array[''TK-01'',''TK-02''], x.id::text, {d})'),
    ('invoices', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MI-01'',''MI-02''], x.id::text, {d})'),
    ('fin_direct_costs', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MI-01'',''MI-02''], x.id::text, {d})'),
    ('fin_direct_costs', 'approved_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.approved_at::date', 'pg_temp.pick(array[''PL-02''], '''', {d})'),
    ('fin_cvr_adjustments', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''PL-02''], '''', {d})'),
    ('hakedis', 'created_by', 'x.id', 'join po o on o.id = x.po_id left join projects p on p.id = o.project_id', 'x.created_at::date', 'pg_temp.pick(array[''PL-01'',''PL-02''], x.po_id::text, {d})'),
    ('acc_sales_invoices', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MI-01''], '''', {d})'),
    ('acc_receipts', 'created_by', 'x.id', 'left join acc_sales_invoices i on i.id = x.sales_invoice_id left join projects p on p.id = i.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MI-02'',''MI-03''], x.id::text, {d})'),
    ('edoc_documents', 'created_by', 'x.id', 'left join projects p on false', 'x.created_at::date', 'pg_temp.pick(array[''MI-01'',''MI-02''], x.id::text, {d})'),
    ('fin_client_billings', 'created_by', 'x.id', 'left join fin_prime_contracts c on c.id = x.contract_id left join projects p on p.id = c.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MI-01''], '''', {d})'),
    ('fin_client_billings', 'certified_by', 'x.id', 'left join fin_prime_contracts c on c.id = x.contract_id left join projects p on p.id = c.project_id', 'x.certified_at::date', 'pg_temp.pick(array[''MI-MD''], '''', {d})'),
    ('fin_periods', 'prepared_by', 'x.project_id||''|''||x.period', 'left join projects p on p.id = x.project_id', 'coalesce(x.closed_at::date, current_date)', 'pg_temp.pick(array[''PL-02''], '''', {d})'),
    ('fin_periods', 'closed_by', 'x.project_id||''|''||x.period', 'left join projects p on p.id = x.project_id', 'x.closed_at::date', 'pg_temp.pick(array[''PL-MD''], '''', {d})'),
    ('fin_forecast', 'updated_by', 'x.project_id||''|''||x.wps_code', 'left join projects p on p.id = x.project_id', 'x.updated_at::date', 'pg_temp.pick(array[''PL-02''], '''', {d})'),
    ('fin_forecast_snapshots', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''PL-02''], '''', {d})'),
    ('fin_bonds', 'owner', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MI-03''], '''', {d})'),
    ('fin_bonds', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''MI-03''], '''', {d})'),
    ('fin_change_events', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''PL-02''], '''', {d})'),
    ('fin_prime_cos', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''PL-02''], '''', {d})'),
    ('fin_prime_cos', 'approved_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.approved_at::date', 'pg_temp.pick(array[''GMY-PRJ''], '''', {d})'),
    ('fin_commitment_cos', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''PL-02''], '''', {d})'),
    ('fin_commitment_cos', 'approved_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.approved_at::date', 'pg_temp.pick(array[''GMY-PRJ''], '''', {d})'),
    ('fin_budget_changes', 'created_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.created_at::date', 'pg_temp.pick(array[''PL-02''], '''', {d})'),
    ('fin_budget_changes', 'approved_by', 'x.id', 'left join projects p on p.id = x.project_id', 'x.approved_at::date', 'pg_temp.pick(array[''GMY-MAL''], '''', {d})')
  ) z(tbl, col, key, joins, day, who) loop
    exit when v_left <= 0;
    execute format($q$
      with n as materialized (select * from (select x.ctid as at_row, (%3$s)::text as k, %6$s as who from public.%1$I x %4$s where x.%2$I = $1 and coalesce(p.job_no, '') not in ('10001', '10002') offset 0) q where who is not null limit $2),
           u as (update public.%1$I x set %2$I = n.who from n where x.ctid = n.at_row returning n.k)
      select array_agg(k) from u $q$, r.tbl, r.col, r.key, r.joins, r.day, replace(r.who, '{d}', format('coalesce(%s, current_date)', r.day))) into v_keys using v_old, v_left;
    if v_keys is not null then insert into demo_feed.owner_backup(tbl, col, keys, old) values (r.tbl, r.col, v_keys, v_old); end if;
    tbl := r.tbl; col := r.col; moved := coalesce(cardinality(v_keys), 0); v_left := v_left - moved; return next;
  end loop;
  if v_left > 0 then  -- the step of a document review names its reviewer in a list: the same person as its task
    with u as (update dc_review_steps x set reviewers = jsonb_build_array('u:' || t.user_id) from dc_review_tasks t
                where t.step_id = x.id and x.reviewers = jsonb_build_array('u:' || v_old) and t.user_id <> v_old returning x.id::text as k)
      select array_agg(k) into v_keys from u;
    if v_keys is not null then insert into demo_feed.owner_backup(tbl, col, keys, old) values ('dc_review_steps', 'reviewers', v_keys, v_old); end if;
    tbl := 'dc_review_steps'; col := 'reviewers'; moved := coalesce(cardinality(v_keys), 0); return next;
  end if;
end $function$;

-- Undo of everything this file moved: select demo_feed.give_back_old_owners();
create or replace function demo_feed.give_back_old_owners() returns int language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare b record; n int := 0; c int; v_key text;
begin
  set local session_replication_role = replica;
  for b in select * from demo_feed.owner_backup order by id desc loop
    v_key := case b.tbl when 'rfq_bid_eval' then 'x.rfq_id' when 'rfq_bid_eval_vendors' then 'x.rfq_id||''|''||x.vendor_id' when 'fin_periods' then 'x.project_id||''|''||x.period' when 'fin_forecast' then 'x.project_id||''|''||x.wps_code' else 'x.id' end;
    execute format('update public.%I x set %I = %s where (%s)::text = any($2)', b.tbl, b.col, case b.tbl when 'dc_review_steps' then 'jsonb_build_array(''u:'' || $1)' else '$1' end, v_key) using b.old, b.keys;
    get diagnostics c = row_count; n := n + c;
    delete from demo_feed.owner_backup where id = b.id;
  end loop;
  return n;
end $function$;
