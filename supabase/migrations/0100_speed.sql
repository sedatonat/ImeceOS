-- Speed. Same rules and same answers; only how often a check is asked changes.
-- 1) Access functions that do not depend on the row are asked once per query, not once per row ((select f()) → InitPlan).
-- 2) has_perm(row's org, key) is asked once for the caller's own organisation (the only rows the org wall lets through).
-- 3) Price columns of the _r views are read through views in a schema the API does not expose, instead of a function per line.

do $m$
declare
  p record;
  fn text;
  e text[];
  i int;
begin
  for p in select schemaname, tablename, policyname, qual, with_check from pg_policies
    -- not org_members: a sub-query inside its own policies would read as recursion (and it is a small table)
    where schemaname = 'public' and tablename <> 'org_members' loop
    e := array[p.qual, p.with_check];
    for i in 1..2 loop
      continue when e[i] is null;
      -- the permission is now the cheaper test of the two: ask it first
      e[i] := regexp_replace(e[i], '^\(hr_is_self\(employee_id\) OR has_perm\(org_id, (''[a-z0-9_.]+''::text)\)\)$',
        '(has_perm(org_id, \1) OR hr_is_self(employee_id))');
      foreach fn in array array['is_active', 'is_admin', 'is_installation_admin', 'current_org', 'auth.uid'] loop
        -- keep the ones already wrapped, wrap the bare ones
        e[i] := regexp_replace(e[i], '\( SELECT (public\.)?' || replace(fn, '.', '\.') || '\(\) AS [a-z_]+\)', '<<done>>', 'g');
        e[i] := regexp_replace(e[i], '(?:\mpublic\.)?\m' || replace(fn, '.', '\.') || '\(\)', '(select ' || fn || '())', 'g');
        e[i] := replace(e[i], '<<done>>', '(select ' || fn || '())');
      end loop;
      e[i] := regexp_replace(e[i], '\mhas_perm\(([a-z_]+\.org_id|org_id), (''[a-z0-9_.]+''::text)\)',
        'case when \1 = (select current_org()) then (select has_perm(current_org(), \2)) else has_perm(\1, \2) end', 'g');
    end loop;
    if e[1] is distinct from p.qual or e[2] is distinct from p.with_check then
      execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
        || coalesce(' using (' || e[1] || ')', '') || coalesce(' with check (' || e[2] || ')', '');
    end if;
  end loop;
end $m$;

-- A work item that is not confidential is visible to every active internal user: only the rest need the row by row check.
alter policy tm_read on public.tm_items using (
  (select public.is_active())
  and case when not (select public.tm_is_external()) and not confidential then true else public.tm_can_see(tm_items.*) end
);

-- Prices. Same conditions as price_po_lines / price_mr_lines / price_inventory_items (which stay), asked once per query.
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

create or replace view private.po_line_price as
  select id, unit_price from public.po_lines
  where (select public.can_see_price()) and ((select auth.uid()) is null or org_id = (select public.current_org()));
create or replace view private.mr_line_price as
  select id, est_unit_price from public.mr_lines
  where (select public.can_see_price()) and ((select auth.uid()) is null or org_id = (select public.current_org()));
create or replace view private.inventory_item_price as
  select id, unit_price from public.inventory_items
  where (select public.can_see_price()) and ((select auth.uid()) is null or org_id = (select public.current_org()));
grant select on private.po_line_price, private.mr_line_price, private.inventory_item_price to anon, authenticated, service_role;

do $m$
declare
  v record;
  d text;
  n text;
begin
  for v in select * from (values
    ('po_lines_r', 'price_po_lines', 'po_line_price', 'unit_price'),
    ('mr_lines_r', 'price_mr_lines', 'mr_line_price', 'est_unit_price'),
    ('inventory_items_r', 'price_inventory_items', 'inventory_item_price', 'unit_price')
  ) x(view, fn, priceview, col) loop
    continue when to_regclass('public.' || v.view) is null;
    d := pg_get_viewdef(('public.' || v.view)::regclass);
    n := regexp_replace(d, '(?:\mpublic\.)?\m' || v.fn || '\(([a-z_]+\.)?id\)',
      format('(select p.%I from private.%I p where p.id = t.id)', v.col, v.priceview));
    if n <> d then
      execute format('create or replace view public.%I with (security_invoker = true) as %s', v.view, n);
    end if;
  end loop;

  -- the order list asked "may this user see prices" for every order
  d := pg_get_viewdef('public.v_po'::regclass);
  n := regexp_replace(d, 'WHEN can_see_price\(\) THEN', 'WHEN (select public.can_see_price()) THEN', 'g');
  if n <> d then
    execute 'create or replace view public.v_po with (security_invoker = true) as ' || n;
  end if;
end $m$;

insert into ops.schema_versions(version) values ('0100_speed') on conflict do nothing;
