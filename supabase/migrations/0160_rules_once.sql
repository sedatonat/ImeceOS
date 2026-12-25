-- 0160: slow pages. Every list asked the rights of the reader again for every row, and the helper functions behind that question were planned anew at each call.
-- On the live database that made the trial balance take 7 seconds and the task pages of an ordinary member about 20. Nobody sees more or less than before:
-- the rows of all tables were compared for eleven kinds of readers before and after.

-- 1. The helper functions keep their plan. The text of each stays as it is; only the language around it changes (a function in plain SQL is planned at every call).
do $do$
declare f record; v_def text;
begin
  for f in select p.oid, p.prosrc, pg_get_functiondef(p.oid) as def from pg_proc p join pg_language l on l.oid = p.prolang
    where p.pronamespace = 'public'::regnamespace and l.lanname = 'sql' and p.prosecdef and not p.proretset and p.prokind = 'f' and p.proname = any (array[
      'is_active', 'is_admin', 'is_read_only', 'current_org', 'is_org_member', 'is_org_admin', 'is_installation_admin', 'current_org_people', 'shares_current_org', 'has_perm', 'can_see_price',
      'core_user_is_external', 'core_is_external', 'core_can_edit_shared', 'core_account_is_local', 'core_file_is_mine', 'core_can_edit_profile', 'core_can_manage_member', 'user_invite_can', 'hr_is_self', 'acc_tax_seen', 'rfq_is_sealed', 'bd_mine',
      'dc_is_home', 'dc_can_see_doc', 'dc_can_see_mail', 'dc_can_see_rev', 'dc_can_see_review', 'dc_doc_shared_to_me', 'dc_is_sender_org', 'dc_mail_rcp_me', 'dc_mail_rcp_myorg', 'dc_rev_visible', 'dc_review_task_me', 'dc_sd_pkg_visible',
      'eq_is_dept', 'eq_rental_can', 'qc_is_dept', 'qc_is_manager', 'qc_party', 'msg_can_read', 'msg_is_creator', 'msg_is_member', 'org_company_of',
      'tm_is_external', 'tm_my_unit', 'tm_my_spaces', 'tm_my_closed_spaces', 'tm_my_cards', 'tm_my_list', 'tm_role', 'tm_mine', 'tm_can_see', 'tm_can_edit', 'tm_can_edit_id', 'tm_can_work_id', 'tm_can_run_space', 'tm_can_decide', 'tm_item_visible', 'tm_space_visible', 'tm_manager_of',
      'core_rate_try', 'po_user_involved', 'price_ba_items', 'rfq_bid_period_required_for', 'rfq_has_quote', 'acc_period_closed', 'approval_name', 'can_decide_role']) loop
    v_def := replace(f.def, E'\n LANGUAGE sql\n', E'\n LANGUAGE plpgsql\n');
    v_def := replace(v_def, f.prosrc, E'\n#variable_conflict use_column\nbegin return (' || rtrim(btrim(f.prosrc, E' \n\t'), ';') || E'\n); end');
    execute v_def;
  end loop;
end $do$;
create or replace function public.dc_my_orgs() returns setof uuid language plpgsql stable security definer set search_path = public as $$
begin
  return query select m.org_id from dc_org_members m where m.user_id = auth.uid()
    union all select o.id from dc_orgs o where o.org_id = public.current_org() and o.is_home and not exists (select 1 from dc_org_members m where m.user_id = auth.uid());
end $$;

-- 2. One list per question instead of one look-up per row
-- The spaces in which I have a card of my own, the employee cards that are mine, the tenders whose bids are still sealed: one list per question instead of one look-up per row
create or replace function public.tm_my_card_spaces() returns uuid[] language plpgsql stable security definer set search_path = public as $$
begin return (select coalesce(array_agg(distinct i.space_id), '{}') from tm_items i where i.id = any (tm_my_cards())); end $$;
create or replace function public.hr_my_ids() returns uuid[] language plpgsql stable security definer set search_path = public as $$
begin return (select coalesce(array_agg(e.id), '{}') from hr_employees e where e.user_id = auth.uid() and e.org_id = current_org()); end $$;
create or replace function public.rfq_sealed_ids() returns uuid[] language plpgsql stable security definer set search_path = public as $$
begin return (select coalesce(array_agg(r.id), '{}') from rfq r where r.sealed_bid and coalesce(r.bid_close_at, (r.due_date + 1)::timestamptz) > now()); end $$;
revoke all on function public.tm_my_card_spaces(), public.hr_my_ids(), public.rfq_sealed_ids() from public, anon;
grant execute on function public.tm_my_card_spaces(), public.hr_my_ids(), public.rfq_sealed_ids() to authenticated, service_role;

alter policy tm_read on public.tm_spaces using ((select public.is_active()) and (id = any ((select public.tm_my_spaces())::uuid[]) or created_by = (select auth.uid()) or id = any ((select public.tm_my_card_spaces())::uuid[])));
do $$ declare t text; begin
  foreach t in array array['tm_approvals', 'tm_checklist', 'tm_comments', 'tm_history', 'tm_item_assignees', 'tm_record_links', 'tm_watchers'] loop
    execute format('alter policy tm_read on public.%I using (exists (select 1 from public.tm_items i where i.id = item_id))', t);
  end loop;
end $$;
alter policy tm_read on public.tm_links using (exists (select 1 from public.tm_items i where i.id = from_id) and exists (select 1 from public.tm_items i where i.id = to_id));
alter policy "read" on public.hr_employee_private using (employee_id = any ((select public.hr_my_ids())::uuid[]));
alter policy "read" on public.hr_certificates using ((select public.has_perm(public.current_org(), 'hr.employees.view')) or employee_id = any ((select public.hr_my_ids())::uuid[]));
alter policy "read" on public.hr_leaves using ((select public.has_perm(public.current_org(), 'hr.employees.view')) or employee_id = any ((select public.hr_my_ids())::uuid[]));
alter policy sealed_wall on public.rfq_quotes using (rfq_id <> all ((select public.rfq_sealed_ids())::uuid[]));
alter policy tm_write on public.tm_watchers using (exists (select 1 from public.tm_items i where i.id = item_id));
alter policy "read" on public.hse_permit_crew using ((select public.has_perm(public.current_org(), 'hse.hse_permit_crew.change')) or (select public.has_perm(public.current_org(), 'hr.employees.view')) or employee_id = any ((select public.hr_my_ids())::uuid[]));
alter policy "read" on public.core_pii_access_log using ((select public.has_perm(public.current_org(), 'core.privacy.manage')) or (subject_type = 'hr_employee' and subject_id = any ((select public.hr_my_ids())::uuid[])));
alter policy "read" on public.org_members using ((user_id = (select auth.uid()) and public.is_org_member(org_id)) or case when org_id = (select public.current_org()) then (select public.has_perm(public.current_org(), 'core.users.view')) else public.has_perm(org_id, 'core.users.view') end);
alter policy "dc okur" on public.dc_wf_doc_steps using ((select public.is_active()) and ((select public.is_admin()) or (select auth.uid()) = any (assignees) or exists (select 1 from public.dc_reviews w where w.id = review_id)));
alter policy "dc okur" on public.dc_review_comments using ((select public.is_active()) and ((select public.is_admin()) or exists (select 1 from public.dc_reviews w where w.id = review_id)));

-- 3. Writes the read rules of all tables (or of one) so that the planner can count with them. "(select f())" as a condition counts as "half of the rows"; two or three such
-- conditions on every table made it expect 28 rows where 7,151 came, and it joined them one by one. "(select nullif(f(), false)) is not null" says the same and counts as "all".
-- Behind the company wall the row's company is the reader's company: what was asked per row is asked once.
create or replace function public.core_tune_rules(p_table text default null) returns int language plpgsql set search_path = public as $fn$
declare p record; q text; n int := 0;
begin
  for p in select x.tablename, x.policyname, x.qual, exists (select 1 from pg_policies w where w.schemaname = 'public' and w.tablename = x.tablename and w.permissive = 'RESTRICTIVE' and w.cmd = 'ALL'
                and w.qual = '(org_id = ( SELECT current_org() AS current_org))') as walled
      from pg_policies x where x.schemaname = 'public' and x.cmd in ('SELECT', 'ALL') and x.qual is not null and (p_table is null or x.tablename = p_table) loop
    q := p.qual;
    if p.walled then
      q := regexp_replace(q, '\s*CASE\s+WHEN \(org_id = \( SELECT current_org\(\) AS current_org\)\) THEN (\( SELECT has_perm\(current_org\(\), ''[a-z0-9_.]+''::text\) AS has_perm\))\s+ELSE has_perm\(org_id, ''[a-z0-9_.]+''::text\)\s+END', '\1', 'g');
      q := regexp_replace(q, '\mhas_perm\(org_id, (''[a-z0-9_.]+''::text)\)', '( SELECT has_perm(current_org(), \1) AS has_perm)', 'g');
      q := replace(q, 'is_org_member(org_id)', '(org_id = ( SELECT current_org() AS current_org))');
    else
      q := regexp_replace(q, '^is_org_member\(org_id\)$', 'CASE WHEN org_id = ( SELECT current_org()) THEN ( SELECT is_org_member(current_org())) ELSE is_org_member(org_id) END');
    end if;
    q := regexp_replace(q, '(?<!SELECT |NULLIF\()\m(is_active|is_admin|can_see_price|qc_is_dept|eq_is_dept|dc_is_home|tm_is_external|user_invite_can)\(\)', '( SELECT \1() AS \1)', 'g');
    q := regexp_replace(q, '(?<!SELECT )\mauth\.uid\(\)', '( SELECT auth.uid() AS uid)', 'g');
    q := regexp_replace(q, '\(NOT \( SELECT (core_is_external|tm_is_external)\(\) AS [a-z_]+\)\)', '(( SELECT nullif(\1(), true)) IS NOT NULL)', 'g');
    q := regexp_replace(q, '\( SELECT (is_active|is_admin|can_see_price|qc_is_dept|eq_is_dept|dc_is_home|is_installation_admin|acc_tax_seen|eq_rental_can)\(\) AS [a-z_]+\)', '(( SELECT nullif(\1(), false)) IS NOT NULL)', 'g');
    q := regexp_replace(q, '\( SELECT (has_perm\(current_org\(\), ''[a-z0-9_.]+''::text\)) AS has_perm\)', '(( SELECT nullif(\1, false)) IS NOT NULL)', 'g');
    if q = p.qual then continue; end if;
    execute format('alter policy %I on public.%I using (%s)', p.policyname, p.tablename, q); n := n + 1;
  end loop;
  return n;
end $fn$;
revoke all on function public.core_tune_rules(text) from public, anon, authenticated;
select public.core_tune_rules();

-- A table set up from now on gets its rules in the same form
do $do$ declare d text := pg_get_functiondef('public.core_setup_table(text, text, text)'::regprocedure); begin
  if position('core_tune_rules' in d) = 0 then execute regexp_replace(d, E'\nend \\$function\\$\\s*$', E'\n  perform public.core_tune_rules(p_table);\nend $function$'); end if;
  if position('core_tune_rules' in pg_get_functiondef('public.core_setup_table(text, text, text)'::regprocedure)) = 0 then raise exception 'patch: core_setup_table'; end if;
end $do$;

-- 4. "org_id = current_org()" inside functions: asked once per question, not once per row
do $do$
declare f record;
begin
  for f in select p.oid, pg_get_functiondef(p.oid) as def from pg_proc p join pg_language l on l.oid = p.prolang
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and l.lanname in ('sql', 'plpgsql') and p.prosrc ~ '[^:]=\s*(public\.)?current_org\(\)' loop
    execute regexp_replace(f.def, '([^:]=\s*)(public\.)?current_org\(\)', '\1(select public.current_org())', 'g');
  end loop;
end $do$;

-- 5. Questions that worked the same thing out again and again
-- Income statement: "the first digit is 6 or 7" could not be estimated (it expected one account); a range of codes can
create or replace function public.acc_income_statement(p_from date, p_to date) returns table (grp text, grp_name text, amount numeric)
language sql stable set search_path = public as $$
  select left(v.account_code, 2), public.acc_group_name(left(v.account_code, 2)), sum(v.credit - v.debit)
  from public.v_acc_lines v
  where v.org_id = (select public.current_org()) and v.entry_date between p_from and p_to and v.account_code >= '6' and v.account_code < '8' and v.kind <> 'closing'
  group by 1 order by 1;
$$;

-- Leave: the parts are worked out for every person of a list; the plan is kept now
create or replace function public.hr_leave_parts(p_employee uuid) returns table (service_years integer, earned numeric, next_accrual_on date, next_accrual_days integer)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query with b as (
    select e.start_date, e.annual_leave_days, pv.birth_date, least(coalesce(e.end_date, public.core_today()), public.core_today()) as until
    from hr_employees e left join hr_employee_private pv on pv.employee_id = e.id
    where e.id = p_employee and e.org_id = (select public.current_org()) and (hr_is_self(e.id) or has_perm(e.org_id, 'hr.employees.view'))
  ), y as (select b.*, greatest(0, extract(year from age(b.until, b.start_date))::int) as yrs from b)
  select y.yrs, hr_leave_earned(y.start_date, y.birth_date, y.until, y.annual_leave_days),
    (y.start_date + make_interval(years => y.yrs + 1))::date,
    greatest(hr_leave_entitlement(y.yrs + 1, case when y.birth_date is null then null
      else extract(year from age((y.start_date + make_interval(years => y.yrs + 1))::date, y.birth_date))::int end), coalesce(y.annual_leave_days, 0)::int)
  from y;
end $$;

-- Conflicts of duties: only somebody who holds a right for one unit or project can have a conflict that the whole-company check did not show
do $do$ declare d text := pg_get_functiondef('public.sod_conflicts(uuid)'::regprocedure); a text := '     where not exists (select 1 from org_wide o where o.uid = mem.uid and o.code = r.code)'; begin
  if position('member_profiles x where' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'patch: sod_conflicts'; end if;
  execute replace(d, a, '     where (exists (select 1 from member_profiles x where x.member_id = mem.member_id and (x.unit_id is not null or x.project_id is not null))
            or exists (select 1 from member_overrides x where x.member_id = mem.member_id and (x.unit_id is not null or x.project_id is not null)))
       and not exists (select 1 from org_wide o where o.uid = mem.uid and o.code = r.code)');
end $do$;

create or replace function public.hr_leave_entitlement(p_years integer, p_age integer) returns integer language plpgsql immutable set search_path = public as $$
begin
  return case when p_years is null or p_years < 1 then 0 else greatest(
    case when p_years <= 5 then 14 when p_years < 15 then 20 else 26 end,
    case when p_age is not null and (p_age <= 18 or p_age >= 50) then 20 else 0 end) end;
end $$;
create or replace function public.hr_leave_earned(p_start date, p_birth date, p_until date, p_contract numeric) returns numeric language plpgsql immutable set search_path = public as $$
declare v numeric := 0;
begin
  for k in 1 .. greatest(0, coalesce(extract(year from age(p_until, p_start))::int, 0)) loop
    v := v + coalesce(greatest(public.hr_leave_entitlement(k, case when p_birth is null then null else extract(year from age((p_start + make_interval(years => k))::date, p_birth))::int end), coalesce(p_contract, 0)), 0);
  end loop;
  return v;
end $$;

-- What is still to be paid: the payments were added up again for every invoice (2,350 times through the whole list)
create or replace view public.v_payables with (security_invoker = true) as
 select x.kind, x.id, x.ref, x.vendor_id, x.project_id, x.currency, x.due_date, x.status, x.total, coalesce(p.paid, 0::numeric) as paid, x.total - coalesce(p.paid, 0::numeric) as open_amount
   from (select 'invoice'::text as kind, i.id, i.invoice_no as ref, i.vendor_id, i.project_id, i.currency, i.due_date, i.status, round(i.net_amount + i.vat_amount, 2) as total
           from invoices i where i.status = any (array['approved', 'paid'])
         union all
         select 'hakedis'::text, h.id, (o.number || ' #') || h.period_no, o.vendor_id, o.project_id, o.currency, h.period_end, h.status, v.payable
           from hakedis h join po o on o.id = h.po_id join v_hakedis_payable v on v.id = h.id where h.status = any (array['approved', 'paid'])) x
   left join (select coalesce(f.invoice_id, f.hakedis_id) as doc, sum(f.amount) as paid from fin_payments f group by 1) p on p.doc = x.id;

-- One order, one order line, one match line: what was worked out two or three times for the same row is worked out once
create or replace view public.v_match with (security_invoker = true) as
 select pl.id as po_line_id, pl.po_id, o.number as po_number, v.name as vendor_name, pl.item_no, pl.description, pl.qty as po_qty, pl.unit_price as po_price,
        coalesce(s.received, 0::numeric) as received_qty, coalesce(b.qty, 0::numeric) as invoiced_qty, b.price as invoiced_price, pl.material_type,
        coalesce(b.qty, 0::numeric) - coalesce(s.received, 0::numeric) as invoiced_ahead
   from po_lines_r pl
   join po o on o.id = pl.po_id
   left join vendors v on v.id = o.vendor_id
   left join lateral (select sum(i.received - i.vendor_returned) as received from inventory_summary i where i.po_line_id = pl.id) s on true
   left join lateral (select sum(il.qty) filter (where i.id is not null) as qty, max(il.unit_price) as price from invoice_lines il left join invoices i on i.id = il.invoice_id where il.po_line_id = pl.id) b on true
  where not pl.deleted;

-- The KPI portfolio asked eighteen questions for each of fourteen projects, one project after another. Each source is now read once for all projects,
-- with the reader's own rights and without the texts the portfolio does not show; src/lib/kpi-store.ts picks the rows of a project.
create or replace function public.kpi_source(p_source text) returns jsonb language plpgsql stable set search_path = public as $$
begin
  return coalesce(case p_source
    when 'v_po' then (select jsonb_agg(to_jsonb(x)) from (select id, status, bidding_type, created_at, currency, gross_total, net_total, po_type, is_blanket, blanket_id, job_no from v_po) x)
    when 'po' then (select jsonb_agg(to_jsonb(x)) from (select id, rfq_id, job_no, delivery_date, vendor_ack_at from po) x)
    when 'invoices' then (select jsonb_agg(to_jsonb(x)) from (select id, invoice_date, po_id, net_amount, currency, project_id, received_at, approved_at from invoices) x)
    when 'mr' then (select jsonb_agg(to_jsonb(x)) from (select id, urgency, created_at, status, project_id, ros_date from mr) x)
    when 'mr_lines' then (select jsonb_agg(to_jsonb(x)) from (select id, mr_id from mr_lines) x)
    when 'rfq_vendors_r' then (select jsonb_agg(to_jsonb(x)) from (select rfq_id, status, quote_total, tech_result from rfq_vendors_r) x)
    when 'po_approvals' then (select jsonb_agg(to_jsonb(x)) from (select po_id, decided_at, decision from po_approvals where decided_at is not null) x)
    when 'mr_approvals' then (select jsonb_agg(to_jsonb(x)) from (select mr_id, decided_at, decision from mr_approvals where decision = 'approved') x)
    when 'v_match' then (select jsonb_agg(to_jsonb(x)) from (select po_id, received_qty, invoiced_qty, po_price, material_type from v_match where invoiced_qty > 0) x)
    when 'po_lines_r' then (select jsonb_agg(to_jsonb(x)) from (select id, po_id, mr_line_id, ros_date, deleted from po_lines) x)
    when 'po_change_log' then (select jsonb_agg(to_jsonb(x)) from (select po_id, line_id, field, old_value, new_value, changed_at from po_change_log where field in ('delivery_date', 'ros_date')) x)
    when 'v_vendor_perf_lines' then (select jsonb_agg(to_jsonb(x)) from (select project_id, delivered, ordered_qty, received_qty, rejected_qty, committed_date, last_receipt, on_time, otif, full_qty, lead_days from v_vendor_perf_lines where delivered) x)
    when 'hakedis' then (select jsonb_agg(to_jsonb(x)) from (select id, po_id, period_no, status from hakedis) x)
    when 'v_hakedis_lines' then (select jsonb_agg(to_jsonb(x)) from (select hakedis_id, po_id, cum_qty, unit_price from v_hakedis_lines) x)
    when 'ncr' then (select jsonb_agg(to_jsonb(x)) from (select id, project_id, created_at, closed_date from ncr where closed_date is not null) x)
    when 'qc_findings' then (select jsonb_agg(to_jsonb(x)) from (select id, project_id, created_at, closed_at from qc_findings where closed_at is not null) x)
    when 'proc_schedule' then (select jsonb_agg(to_jsonb(x)) from (select mr_id, lead_weeks, approval_weeks, inspection_weeks from proc_schedule where mr_id is not null) x)
  end, '[]'::jsonb);
end $$;
revoke all on function public.kpi_source(text) from public, anon;
grant execute on function public.kpi_source(text) to authenticated, service_role;

-- The question every page asks first (menu, rights, counters): the plan is kept, and requisitions are counted once instead of twice
create or replace function public.shell_data() returns jsonb language plpgsql stable set search_path = public as $$
declare v_uid uuid := auth.uid(); v_org uuid := public.current_org();
begin
  return jsonb_build_object(
    'uid', v_uid,
    'org_id', v_org,
    'org', (select jsonb_build_object('name', g.name) from organizations g where g.id = v_org),
    'modules', (select coalesce(jsonb_agg(jsonb_build_object('module', m.module, 'enabled', m.enabled)), '[]') from org_modules m where m.org_id = v_org),
    'sees_price', can_see_price(),
    'user_roles', (select coalesce(jsonb_agg(jsonb_build_object('role_name', r.role_name, 'project_id', r.project_id)), '[]') from user_roles r where r.user_id = v_uid),
    'module_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_module_perms p),
    'field_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_field_perms p),
    'overrides', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from user_perm_overrides p where p.user_id = v_uid),
    'my_orgs', (select coalesce(jsonb_agg(m.org_id), '[]') from org_members m where m.user_id = v_uid and m.status = 'active' and m.kind = 'member'),
    'org_admin', coalesce(is_org_admin(v_org), false),
    'counts', (select jsonb_build_object('mrOpen', count(*), 'mrWaiting', count(*) filter (where status = 'waiting')) from mr where status in ('draft', 'waiting', 'approved'))
      || jsonb_build_object(
      'poOpen', (select count(*) from po where status in ('draft', 'waiting', 'approved')),
      'rfqOpen', (select count(*) from rfq_r where status = 'open'),
      'pending', (select count(*) from profiles where status = 'pending'),
      'notif', public.notice_count(),
      'dccOpen', (select count(*) from dc_mail_recipients where user_id = v_uid and read_at is null),
      'dccTasks', (select count(*) from dc_review_tasks where user_id = v_uid and status = 'pending'),
      'msg', msg_unread()));
end $$;

-- The cards I talk on: each way to belong to a card has its own index
create index if not exists tm_items_assignee_all on public.tm_items (assignee_id);
create index if not exists tm_items_related on public.tm_items using gin (related_ids);
create or replace function public.tm_card_chats(p_limit integer DEFAULT 30)
 RETURNS TABLE(id uuid, key text, title text, last_at timestamp with time zone, last_body text, last_author uuid, unread bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
as $$
  with ids as (                                       -- small sets first
    select id from tm_items where assignee_id = (select auth.uid())
    union select id from tm_items where reporter_id = (select auth.uid())
    union select id from tm_items where related_ids @> array[(select auth.uid())]
    union select item_id from tm_item_assignees where user_id = (select auth.uid())
    union select item_id from tm_watchers where user_id = (select auth.uid())
    union select item_id from tm_comments where author_id = (select auth.uid())
  ), talked as materialized (select c.item_id, max(c.created_at) as last from ids join tm_comments c on c.item_id = ids.id group by c.item_id
  ), mine as materialized (                           -- newest first: the visibility rule runs only until the list is full
    select (t.i).id, (t.i).key, (t.i).title from (
      select i, talked.last from talked join tm_items i on i.id = talked.item_id where i.org_id = (select current_org()) and i.archived_at is null order by talked.last desc, i.id offset 0) t
    where (select is_active()) and tm_can_see(t.i) limit least(greatest(coalesce(p_limit, 30), 1), 200))
  select m.id, m.key, m.title, l.created_at, l.body, l.author_id,
    (select count(*) from tm_comments c where c.item_id = m.id and c.author_id is distinct from (select auth.uid()) and c.created_at > coalesce(r.read_at, now() - interval '2 days'))
  from mine m
  join lateral (select c.created_at, c.body, c.author_id from tm_comments c where c.item_id = m.id order by c.created_at desc limit 1) l on true
  left join tm_comment_reads r on r.item_id = m.id and r.user_id = (select auth.uid())
  order by l.created_at desc, m.id $$;

insert into ops.schema_versions(version) values ('0160_rules_once') on conflict do nothing;
