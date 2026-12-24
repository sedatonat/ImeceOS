-- Rows that all companies of an installation share carry no organisation: the standard approval steps, the material catalogue, the standard work items.
-- Two functions looked only at the rows of the organisation itself and never saw the shared ones:
--   the health page did not notice a standard approval step that nobody can sign, or the same material under two shared codes;
--   a tender handed over to a project lost the names of the shared work items in its budget.
do $do$ declare r record; v_def text; begin
  for r in select * from (values
    ('dh_find', 'from approval_matrix x where x.org_id = p_org', 'from approval_matrix x where coalesce(x.org_id, p_org) = p_org'),
    ('dh_find', 'where c.org_id = p_org and c.status not in', 'where coalesce(c.org_id, p_org) = p_org and c.status not in'),
    ('td_hand_over', 'and w.org_id = i.org_id', 'and coalesce(w.org_id, i.org_id) = i.org_id')
  ) t(fn, was, becomes) loop
    select pg_get_functiondef(p.oid) into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = r.fn;
    if v_def is null or position(r.was in v_def) = 0 then raise exception 'text not found in %: %', r.fn, r.was; end if;
    execute replace(v_def, r.was, r.becomes);
  end loop;
end $do$;

insert into ops.schema_versions(version) values ('0152_shared_rows') on conflict do nothing;
