-- 0184: the daily look at the data compared every order line with every budget line of its project. With 85,000 order lines it ran past its two minutes
-- and gave no result that day. Each work package of a project is now compared once; what is found stays the same.
do $$
declare d text := pg_get_functiondef('public.dh_find(uuid)'::regprocedure); n text;
  was text := $q$and not exists (select 1 from budget_lines x where x.project_id = q.project_id and (l.wps_code = x.wps_code or starts_with(l.wps_code, x.wps_code || '.')))$q$;
begin
  if position('budgeted as materialized' in d) > 0 then return; end if;
  if position(was in d) = 0 then raise exception 'dh_find could not be changed'; end if;
  n := replace(d, was, $q$and not exists (select 1 from budgeted b where b.project_id = q.project_id and b.wps_code = l.wps_code)$q$);
  n := replace(n, $q$  -- authority$q$, $q$  , budgeted as materialized (select u.project_id, u.wps_code from (select distinct q.project_id, l.wps_code from po q join po_lines l on l.po_id = q.id and not l.deleted where q.org_id = p_org and q.status = 'approved' and l.wps_code is not null) u
    where exists (select 1 from budget_lines x where x.project_id = u.project_id and (u.wps_code = x.wps_code or starts_with(u.wps_code, x.wps_code || '.'))))
  -- authority$q$);
  if position('budgeted as materialized' in n) = 0 then raise exception 'dh_find could not be changed'; end if;
  execute n;
end $$;

insert into ops.schema_versions(version) values ('0184_health_quick') on conflict do nothing;
