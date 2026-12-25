-- 0161 · Work tracking (/company/jobs): counts only work that is really open, knows the new modules, and answers at once.
-- Awarded quotation requests, refused requisitions and archived task cards were counted as open work (3,080 records on the sample company).
-- The last event of a record was looked up with `w.record_id = r.id::text`. Under row rules such a cast keeps the index from being used,
-- so every record read all events of its kind; the page ran into the time limit and said that the reader has no right to see it.
-- The first event of a record is its entry. A record whose status never changed waits since its own opening day, not since the day it was brought into the system.
create or replace function public.work_overview()
returns table(record_type text, module text, label text, status text, n bigint, oldest_days integer)
language plpgsql stable set search_path to 'public' as $function$
declare a record;
begin
  if not has_perm(current_org(), 'core.work.view') then raise exception 'not allowed' using errcode = '42501'; end if;
  for a in select v.t, v.m, v.l, case when v.t = 'tm_items' -- the finished steps of tasks are a list of the company
        then coalesce((select string_agg(lower(s.code), '|') from public.tm_statuses s where s.category = 'DONE'), 'done|archived|cancelled')
        else coalesce(v.f, 'closed|done|completed|cancelled|void|rejected|paid|delivered|signed|resolved|approved|approved_notes|superseded|sent|terminated|fulfilled|received|posted|arrived|at_site|awarded|declined') end as f
    from (values
      ('mr','procurement','Requisition (MR)',null), ('rfq','procurement','Request for quotation',null), ('po','procurement','Order',null), ('vendor_claims','procurement','Vendor claim','closed|cancelled|rejected|offset|credit_note'),
      ('shipments','logistics','Shipment',null), ('lg_shipment_exceptions','logistics','Shipment problem',null), ('stock_docs','warehouse','Warehouse document',null), ('cycle_counts','warehouse','Stock count',null),
      ('ncr','qaqc','NCR',null), ('qc_inspections','qaqc','Inspection',null), ('qc_punch','qaqc','Punch',null), ('qc_certificates','qaqc','Certificate',null), ('qc_itps','qaqc','ITP',null), ('qc_findings','qaqc','Audit finding',null),
      ('hse_events','hse','HSE event',null), ('work_permits','hse','Permit to work',null), ('walkdowns','hse','Site walk',null), ('st_tickets','saha','Extra-work ticket','passed|refused|dropped'),
      ('eq_requests','equipment','Equipment request',null), ('eq_work_orders','equipment','Work order',null), ('eq_rental_bills','equipment','Rental invoice','agreed|cancelled'),
      ('invoices','maliyet','Invoice',null), ('hakedis','maliyet','Progress payment',null), ('fin_budget_changes','maliyet','Budget change',null), ('fin_change_events','maliyet','Change',null), ('exp_claims','maliyet','Expense claim',null),
      ('edoc_inbox','edoc','Incoming e-invoice','accepted|rejected'), ('ct_cases','contracts','Court case','closed|won|lost|settled'), ('ct_instructions','contracts','Verbal instruction','accepted|rejected|cancelled'),
      ('td_tasks','tender','Tender task','done|cancelled'), ('cm_defects','completions','Warranty defect','closed|refused'), ('bd_decisions','rapor','Board decision','done|rejected|withdrawn'),
      ('dc_mail','dokuman','Correspondence',null), ('dc_reviews','dokuman','Review',null), ('tm_items','gorev','Task',null),
      ('hr_leaves','hr','Leave request',null), ('hr_openings','hr','Vacancy','filled|cancelled'), ('it_tickets','it','Support ticket',null)) v(t, m, l, f) loop
    return query execute format($q$
      select %L::text, %L::text, %L::text, x.status, count(*),
        max(public.core_today() - (coalesce(case when e.k > 1 then e.at end, x.made, e.at, now()) at time zone 'Europe/Istanbul')::date)::int
      from (select r.id::text as rid, r.status::text as status, (to_jsonb(r)->>'created_at')::timestamptz as made
              from public.%I r
             where r.org_id = (select public.current_org()) and lower(r.status::text) !~ %L offset 0) x
      cross join lateral (select max(z.at) as at, count(*) as k from (select w.at from public.work_events w where w.record_type = %L and w.record_id = x.rid order by w.at desc limit 2) z) e
      group by x.status
    $q$, a.t, a.m, a.l, case when a.t = 'rfq' then 'rfq_r' else a.t end, '^(' || a.f || ')$', a.t);
  end loop;
end $function$;
revoke all on function public.work_overview() from public, anon;
grant execute on function public.work_overview() to authenticated, service_role;

insert into ops.schema_versions(version) values ('0161_open_work') on conflict do nothing;
