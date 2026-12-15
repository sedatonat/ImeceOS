-- 0104: everything the app frame needs on every page (menu counts, company, modules, permissions) in one request.
-- It used to be 18 separate requests, each on its own database connection. SECURITY INVOKER: the RLS of the
-- signed-in user applies to every row, exactly as in the separate queries.
create or replace function public.shell_data() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'uid', (select auth.uid()),
    'org_id', o.id,
    'org', (select jsonb_build_object('name', g.name) from organizations g where g.id = o.id),
    'modules', (select coalesce(jsonb_agg(jsonb_build_object('module', m.module, 'enabled', m.enabled)), '[]') from org_modules m where m.org_id = o.id),
    'sees_price', can_see_price(),
    'user_roles', (select coalesce(jsonb_agg(jsonb_build_object('role_name', r.role_name, 'project_id', r.project_id)), '[]') from user_roles r where r.user_id = (select auth.uid())),
    'module_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_module_perms p),
    'field_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_field_perms p),
    'overrides', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from user_perm_overrides p where p.user_id = (select auth.uid())),
    'counts', jsonb_build_object(
      'mrOpen', (select count(*) from mr where status in ('draft', 'waiting', 'approved')),
      'mrWaiting', (select count(*) from mr where status = 'waiting'),
      'poOpen', (select count(*) from po where status in ('draft', 'waiting', 'approved')),
      'rfqOpen', (select count(*) from rfq_r where status = 'open'),
      'pending', (select count(*) from profiles where status = 'pending'),
      'notif', (select count(*) from notifications where read_at is null),
      'dccOpen', (select count(*) from dc_mail_recipients where user_id = (select auth.uid()) and read_at is null),
      'dccTasks', (select count(*) from dc_review_tasks where user_id = (select auth.uid()) and status = 'pending')))
  from (select current_org() as id) o;
$$;
revoke all on function public.shell_data() from public, anon;
grant execute on function public.shell_data() to authenticated, service_role;

insert into ops.schema_versions(version) values ('0104_shell_data') on conflict do nothing;
