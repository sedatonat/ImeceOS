-- Speed, same rules and same answers (method of 0100).
-- 1) Quote totals and RFQ budgets: "may this user see prices" is asked once per query, not once per row
--    (the vendor list read 5,000 invitations in 6 seconds). price_rfq / price_rfq_vendors stay.
create or replace view private.rfq_budget as
  select id, budget from public.rfq
  where (select public.can_see_price()) and ((select auth.uid()) is null or org_id = (select public.current_org()));
create or replace view private.rfq_vendor_quote as
  select rfq_id, vendor_id, quote_total from public.rfq_vendors
  where (select public.can_see_price()) and ((select auth.uid()) is null or org_id = (select public.current_org()));
grant select on private.rfq_budget, private.rfq_vendor_quote to anon, authenticated, service_role;

do $m$
declare
  v record;
  p record;
  d text;
  n text;
  e text[];
begin
  for v in select * from (values
    ('rfq_r', 'price_rfq\(([a-z_]+\.)?id\)', '(select p.budget from private.rfq_budget p where p.id = t.id)'),
    ('rfq_vendors_r', 'price_rfq_vendors\(([a-z_]+\.)?rfq_id, ([a-z_]+\.)?vendor_id\)',
      '(select p.quote_total from private.rfq_vendor_quote p where p.rfq_id = t.rfq_id and p.vendor_id = t.vendor_id)')
  ) x(view, call, sub) loop
    d := pg_get_viewdef(('public.' || v.view)::regclass);
    n := regexp_replace(d, '(?:\mpublic\.)?\m' || v.call, v.sub);
    if n = d then raise exception '0105: % not changed', v.view; end if;
    execute format('create or replace view public.%I with (security_invoker = true) as %s', v.view, n);
  end loop;

  -- 2) Documents: dc_can_see_* starts with "administrator or …"; that half does not depend on the row, so it is asked once.
  for p in select tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public' and (qual ~ 'dc_can_see_(doc|mail|review)\(' or with_check ~ 'dc_can_see_(doc|mail|review)\(') loop
    e := array[p.qual, p.with_check];
    for i in 1..2 loop
      e[i] := regexp_replace(e[i], '(?:\mpublic\.)?\m(dc_can_see_(?:doc|mail|review)\([a-z_.]+\))', '((select public.is_admin()) or public.\1)', 'g');
    end loop;
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using (' || e[1] || ')', '') || coalesce(' with check (' || e[2] || ')', '');
  end loop;
end $m$;

insert into ops.schema_versions(version) values ('0105_speed_rfq_documents') on conflict do nothing;
