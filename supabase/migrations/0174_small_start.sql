-- 0174: a company that starts small. It opens with seven modules, one approval is enough, and the first page lists what to do first.
-- Everything else is one press away: more modules on /company/modules, more approval steps on /company/approvals.

-- ───────── Modules by the size of the company ─────────
alter table public.modules add column if not exists size smallint not null default 3 check (size between 1 and 3);   -- 1: from the first day, 2: as the company grows, 3: large and special work
update public.modules set size = case when code in ('anaveri', 'gorev', 'procurement', 'warehouse', 'saha', 'maliyet', 'rapor') then 1
  when code in ('hr', 'payroll', 'acc', 'edoc', 'equipment', 'logistics', 'dokuman', 'qaqc', 'hse', 'contracts', 'tender') then 2 else 3 end;

-- ───────── Approval steps ─────────
-- The steps of a company for one kind of document: its own ones as soon as it has any, else the common ones.
create or replace function public.approval_chain(p_org uuid, p_type text) returns table(step int, role_name text, min_amount numeric)
language sql stable security definer set search_path = public as $$
  select a.step, a.role_name, a.min_amount from approval_matrix a
   where a.doc_type = p_type and a.is_active
     and case when exists (select 1 from approval_matrix o where o.org_id = p_org and o.doc_type = p_type) then a.org_id = p_org else a.org_id is null end
   order by a.step
$$;
create or replace function public.approval_steps(p_type text) returns table(step int, role_name text, min_amount numeric)
language sql stable security definer set search_path = public as $$ select * from approval_chain(current_org(), p_type) $$;

-- The three readers of the matrix follow the same rule.
do $do$ declare d text := pg_get_functiondef('public.approval_required_roles(text, uuid)'::regprocedure); a text; begin
  if position('approval_chain' in d) = 0 then
    a := substring(d from 'select a\.role_name from approval_matrix a.*?order by a\.step');
    if a is null then raise exception 'patch: approval_required_roles'; end if;
    execute replace(d, a, 'select a.role_name from approval_chain(v_org, v_type) a where v_amt is null or v_amt >= a.min_amount order by a.step'); end if;
end $do$;
do $do$ declare d text := pg_get_functiondef('public.po_overage_chain(uuid)'::regprocedure); a text := 'from approval_matrix m, amt'; b text := $b$m.doc_type = 'po' and m.is_active and (m.org_id = amt.org_id or m.org_id is null) and $b$; begin
  if position('approval_chain' in d) = 0 then
    if position(a in d) = 0 or position(b in d) = 0 then raise exception 'patch: po_overage_chain'; end if;
    execute replace(replace(d, a, $n$from amt, approval_chain(amt.org_id, 'po') m$n$), b, ''); end if;
end $do$;
do $do$ declare d text := pg_get_functiondef('public.dh_find(uuid)'::regprocedure); a text := $a$from approval_matrix x where coalesce(x.org_id, p_org) = p_org and x.is_active and x.role_name <> 'originator'$a$; begin
  if position('approval_chain' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: dh_find'; end if;
    execute replace(d, a, $n$from unnest(array['mr', 'po', 'receipt']) t(kind) cross join lateral approval_chain(p_org, t.kind) x where x.role_name <> 'originator'$n$); end if;
end $do$;

-- Who approves, and who holds which role, decides over money. The pages for it asked for an administrator, the database did not: any colleague could have changed both.
create or replace function public.core_leads() returns boolean
language plpgsql stable security definer set search_path = public as $$ begin return coalesce(is_admin(), false) or coalesce(is_org_admin(current_org()), false); end $$;
do $do$ declare t text; begin
  foreach t in array array['approval_matrix', 'user_roles'] loop
    if not exists (select 1 from pg_policy where polrelid = ('public.' || t)::regclass and polname = 'leads_add') then
      execute format('create policy leads_add on public.%I as restrictive for insert to authenticated with check ((select core_leads()))', t);
      execute format('create policy leads_change on public.%I as restrictive for update to authenticated using ((select core_leads())) with check ((select core_leads()))', t);
      execute format('create policy leads_remove on public.%I as restrictive for delete to authenticated using ((select core_leads()))', t);
    end if;
  end loop;
end $do$;

-- Both changes stand in the change history of the company, like members, modules and profiles.
do $do$ declare t text; begin
  foreach t in array array['approval_matrix', 'user_roles'] loop
    if not exists (select 1 from pg_trigger where tgrelid = ('public.' || t)::regclass and tgname = t || '_audit') then
      execute format('create trigger %I after insert or update or delete on public.%I for each row execute function core_audit()', t || '_audit', t); end if;
  end loop;
end $do$;

-- Writes the own steps of a company for one kind of document. An empty list means: no approval, the record counts as approved when it is sent.
create or replace function public.approval_write(p_org uuid, p_type text, p_steps jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from approval_matrix where org_id = p_org and doc_type = p_type;
  insert into approval_matrix(org_id, doc_type, step, role_name, min_amount, is_active)
    select p_org, p_type, row_number() over (order by x.ord)::int, x.v->>'role', greatest(coalesce((x.v->>'from')::numeric, 0), 0), true from jsonb_array_elements(coalesce(p_steps, '[]')) with ordinality x(v, ord);
  if not found then insert into approval_matrix(org_id, doc_type, step, role_name, min_amount, is_active) values (p_org, p_type, 1, 'general_manager', 0, false); end if;
end $$;
create or replace function public.approval_one_step(p_org uuid) returns void
language sql security definer set search_path = public as $$
  select approval_write(p_org, k, case k when 'receipt' then '[]' else '[{"role": "general_manager"}]' end::jsonb) from unnest(array['mr', 'po', 'receipt']) k
$$;

-- Records that wait when the steps change: a waiting step that is no longer asked goes, a new one is added at the end, what was approved stays. A record with nothing left to approve is approved.
do $do$ declare d text := pg_get_functiondef('public.approval_guard_delete()'::regprocedure); a text := $a$if not has_perm(old.org_id, modname || '.' || tg_table_name || '.decide', null, v_project) then$a$; begin
  if position('ime.may' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: approval_guard_delete'; end if;
    execute replace(d, a, $n$if not (coalesce(modname || '.' || tg_table_name || '.decide' = any(string_to_array(current_setting('ime.may', true), ' ')), false) or has_perm(old.org_id, modname || '.' || tg_table_name || '.decide', null, v_project)) then$n$); end if;
end $do$;
create or replace function public.approval_renew(p_org uuid, p_type text, p_old text[]) returns int
language plpgsql security definer set search_path = public as $$
declare t text := case p_type when 'receipt' then 'stock_docs' else p_type end; a text := proc_appr_table(t); c text := proc_appr_col(t); m text := case p_type when 'receipt' then 'warehouse' else 'procurement' end; d uuid; req text[]; rest int; n int := 0;
begin
  perform set_config('ime.may', format('%1$s.%2$s.decide %1$s.%3$s.change', m, a, t), true);
  for d in execute format('select id from public.%I where org_id = $1 and status = ''waiting'' %s', t, case when p_type = 'receipt' then 'and doc_type = ''receipt''' else '' end) using p_org loop
    begin
      req := approval_required_roles(t, d);
      execute format('delete from public.%I where %I = $1 and step > 0 and decision in (''waiting'', ''suspended'') and role_name = any($2) and role_name <> all($3)', a, c) using d, p_old, req;
      execute format('insert into public.%1$I(org_id, %2$I, step, role_name, decision) select $3, $1, (select max(step) from public.%1$I where %2$I = $1) + x.n, x.r, ''waiting'' from unnest($2) with ordinality x(r, n)
        where not exists (select 1 from public.%1$I s where s.%2$I = $1 and s.step > 0 and s.role_name = x.r)', a, c) using d, req, p_org;
      execute format('select count(*) from public.%I where %I = $1 and decision <> ''approved''', a, c) into rest using d;
      if rest = 0 then execute format('update public.%I set status = ''approved'' where id = $1', t) using d; end if;
      n := n + 1;
    exception when others then null;   -- another rule stops this record: it keeps the steps it was sent with
    end;
  end loop;
  perform set_config('ime.may', '', true);
  return n;
end $$;

-- From the page: 'one' = one approval, 'roles' = the common steps, 'own' = the steps of one kind of document as they were typed. Answers how many waiting records follow the new steps.
create or replace function public.approval_set(p_plan text, p_type text default null, p_steps jsonb default null) returns int
language plpgsql security definer set search_path = public as $$
declare o uuid := current_org(); k text; old jsonb; n int := 0;
begin
  if o is null or not core_leads() then raise exception 'You are not authorized for this action.' using errcode = '42501'; end if;
  select jsonb_object_agg(t, (select coalesce(jsonb_agg(x.role_name), '[]') from approval_chain(o, t) x)) into old from unnest(array['mr', 'po', 'receipt']) t;
  if p_plan = 'one' then perform approval_one_step(o);
  elsif p_plan = 'roles' then delete from approval_matrix where org_id = o and (p_type is null or doc_type = p_type);
  elsif p_plan = 'own' and p_type in ('mr', 'po', 'receipt') then
    if jsonb_array_length(coalesce(p_steps, '[]')) > 8 then raise exception 'At most eight steps.'; end if;
    if exists (select 1 from jsonb_array_elements(coalesce(p_steps, '[]')) x where not exists (select 1 from access_roles a where a.code = x->>'role' and coalesce(a.org_id, o) = o)) then raise exception 'Choose a role for every step.'; end if;
    if (select count(distinct x->>'role') <> count(*) from jsonb_array_elements(coalesce(p_steps, '[]')) x) then raise exception 'A role can stand in the steps only once.'; end if;
    perform approval_write(o, p_type, p_steps);
  else raise exception 'Unknown choice'; end if;
  foreach k in array array['mr', 'po', 'receipt'] loop
    if p_type is null or k = p_type then n := n + approval_renew(o, k, array(select jsonb_array_elements_text(old->k))); end if;
  end loop;
  return n;
end $$;

-- ───────── One or two people ─────────
-- Nobody decides on what they prepared themselves, except where nobody else could: a firm of one person would stand still.
do $do$ declare r record; d text; begin
  for r in select * from (values
    ('fin_guard_approval', 'is_org_admin(v_org)) then', 'is_org_admin(v_org)) and not approval_alone(null, ''maliyet.'' || tg_table_name || ''.decide'') then'),
    ('fin_invoice_sod', 'new.created_by = auth.uid() then', 'new.created_by = auth.uid() and not approval_alone(null, ''maliyet.invoices.decide'') then'),
    ('wh_receipt_sod_guard', 'if po_user_involved(v_po, auth.uid()) or po_user_involved(v_po, d.created_by) then', 'if (po_user_involved(v_po, auth.uid()) or po_user_involved(v_po, d.created_by)) and not approval_alone(null, ''warehouse.stock_docs.create'') then'),
    ('wh_count_guard', 'if u = old.created_by or u = old.submitted_by then', 'if (u = old.created_by or u = old.submitted_by) and not approval_alone(null, ''warehouse.stock_doc_approvals.decide'') then'),
    ('hse_ra_guard', 'if new.prepared_by = auth.uid() then', 'if new.prepared_by = auth.uid() and not approval_alone(null, ''hse.hse_risk_assessments.decide'') then'),
    ('vendor_prequal_guard', 'if auth.uid() = old.created_by then', 'if auth.uid() = old.created_by and not approval_alone(null, ''procurement.prequal.decide'') then'),
    ('proc_deviation_guard', 'if auth.uid() = old.requested_by then', 'if auth.uid() = old.requested_by and not approval_alone(null, ''procurement.deviations.approve'') then'),
    ('pr_run_guard', 'if old.calculated_by = auth.uid() then', 'if old.calculated_by = auth.uid() and not approval_alone(null, ''payroll.runs.approve'') then'),
    ('qc_inspection_guard', 'new.hold_override_by = auth.uid() and not is_admin() then', 'new.hold_override_by = auth.uid() and not is_admin() and not approval_alone(null, ''qaqc.qc_holds.decide'') then')
  ) x(fn, was, now) loop
    d := pg_get_functiondef(('public.' || r.fn)::regproc);
    if position(r.now in d) = 0 then
      if position(r.was in d) = 0 then raise exception 'patch: %', r.fn; end if;
      execute replace(d, r.was, r.now); end if;
  end loop;
end $do$;
do $do$ declare q text := pg_get_expr((select polqual from pg_policy where polrelid = 'public.exp_claims'::regclass and polname = 'decide'), 'public.exp_claims'::regclass); begin
  if position('approval_alone' in q) = 0 then
    q := replace(q, '(requested_by <> ( SELECT auth.uid() AS uid))', $n$((requested_by <> (select auth.uid())) or (select approval_alone(null, 'maliyet.expenses.decide')))$n$);
    if position('approval_alone' in q) = 0 then raise exception 'patch: exp_claims'; end if;
    execute format('alter policy decide on public.exp_claims using (%s) with check (%s)', q, q); end if;
end $do$;

-- Orders whose goods have not all arrived, the newest first: a delivery finds its order by number, supplier or material, with or without Turkish letters.
create or replace function public.wh_open_orders(p_text text default null, p_limit int default 12)
returns table (id uuid, number text, title text, vendor text, items int) language sql stable set search_path = public as $$
  with x as (select po_id, count(*)::int as items, string_agg(description, ' ') as what from inventory_summary where po_id is not null and qty > received group by po_id),
  o as (select p.id, p.number, p.title, v.name, x.items, p.created_at, translate(lower(concat_ws(' ', p.number, p.title, v.name, x.what)), 'çğıöşüâîû', 'cgiosuaiu') as text
    from x join po p on p.id = x.po_id left join vendors v on v.id = p.vendor_id where p.status = 'approved' and p.po_type = 'PO' and not coalesce(p.is_blanket, false))
  select o.id, o.number, o.title, o.name, o.items from o
  where not exists (select 1 from regexp_split_to_table(translate(lower(coalesce(p_text, '')), 'çğıöşüâîû', 'cgiosuaiu'), '\s+') w where w <> '' and position(w in o.text) = 0)
  order by o.created_at desc, o.number desc limit least(greatest(p_limit, 1), 50)
$$;

-- ───────── The start ─────────
alter table public.organizations add column if not exists first_steps boolean not null default true;
grant update (first_steps) on public.organizations to authenticated;   -- the rule of 0035 asks for an administrator
update public.organizations o set first_steps = false where first_steps and (exists (select 1 from public.mr m where m.org_id = o.id) or exists (select 1 from public.po p where p.org_id = o.id));

create or replace function public.core_start_size() returns int language sql immutable as $$ select 1 $$;   -- the tests look at companies that use everything
create or replace function public.core_start(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into org_modules(org_id, module, enabled) select p_org, code, size <= core_start_size() from modules where not is_core on conflict do nothing;
  if core_start_size() > 1 then return; end if;
  perform approval_one_step(p_org);
  if not exists (select 1 from warehouses where org_id = p_org) then   -- the first delivery needs a place to go to
    perform set_config('ime.may', 'warehouse.warehouses.create', true);
    insert into warehouses(org_id, code, name) values (p_org, 'ANA', 'Ana ambar');
    perform set_config('ime.may', '', true);
  end if;
end $$;
do $do$ declare d text := pg_get_functiondef('public.core_join_single_org()'::regprocedure); a text := $a$insert into org_modules(org_id, module) select core_new_org('My organisation', new.id), code from modules where not is_core;$a$; begin
  if position('core_start' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_join_single_org'; end if;
    execute replace(d, a, $n$perform core_start(core_new_org('My organisation', new.id));$n$); end if;
end $do$;
do $do$ declare d text := pg_get_functiondef('public.create_organization_for(text, text)'::regprocedure); a text := 'insert into org_modules(org_id, module) select v_org, code from modules where not is_core on conflict do nothing;'; begin
  if position('core_start' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: create_organization_for'; end if;
    execute replace(d, a, 'perform core_start(v_org);'); end if;
end $do$;

-- A fresh installation holds its company already (0035), still without people: it starts small too.
do $do$ declare o uuid; begin
  for o in select g.id from organizations g where not exists (select 1 from org_members m where m.org_id = g.id) loop
    update org_modules x set enabled = false from modules m where x.org_id = o and m.code = x.module and m.size > core_start_size();
    perform core_start(o);
  end loop;
end $do$;

-- What a new company has done already. Null: nothing to show (an old company, the list was put away, or the reader is no administrator).
create or replace function public.core_first_steps() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o record;
begin
  select g.id, g.name into o from organizations g where g.id = current_org() and g.first_steps;
  if o.id is null or not core_leads() then return null; end if;
  return jsonb_build_object('name', o.name, 'company', o.name <> 'My organisation',
    'project', exists (select 1 from projects x where x.org_id = o.id and x.job_no <> '99997'),   -- the sample project of the installation (0001)
    'people', (select count(*) > 1 from org_members x where x.org_id = o.id and x.status = 'active' and x.kind = 'member'),
    'vendor', exists (select 1 from vendors x where x.org_id = o.id),
    'mr', exists (select 1 from mr x where x.org_id = o.id),
    'mr_id', (select x.id from mr x where x.org_id = o.id and x.status in ('draft', 'waiting', 'approved') order by x.created_at desc limit 1),
    'po', exists (select 1 from po x where x.org_id = o.id and x.status in ('approved', 'closed')),
    'modules', (select count(*) from org_modules x where x.org_id = o.id and x.enabled),
    'one', exists (select 1 from approval_matrix x where x.org_id = o.id));
end $$;

revoke all on function public.approval_chain(uuid, text), public.approval_write(uuid, text, jsonb), public.approval_one_step(uuid), public.approval_renew(uuid, text, text[]), public.core_start(uuid), public.core_start_size() from public, anon, authenticated;
revoke all on function public.approval_steps(text), public.approval_set(text, text, jsonb), public.core_leads(), public.core_first_steps() from public, anon;
revoke all on function public.wh_open_orders(text, int) from public, anon;
grant execute on function public.wh_open_orders(text, int) to authenticated, service_role;
grant execute on function public.approval_steps(text), public.approval_set(text, text, jsonb), public.core_leads(), public.core_first_steps() to authenticated, service_role;

insert into ops.schema_versions(version) values ('0174_small_start') on conflict do nothing;
