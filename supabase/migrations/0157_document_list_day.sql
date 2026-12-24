-- The list of employee documents that run out counts from today in Istanbul, like the morning notice about them (0154).
-- The database clock runs in UTC, so between midnight and three in the morning current_date is still yesterday: a document that runs out in exactly 30 days was in the notice but not in the list.
create or replace function public.hr_document_watch()
returns table(employee_id uuid, name text, expires_on date)
language sql stable security invoker set search_path = public as $$
  select c.employee_id, c.name, max(c.expires_on) from hr_certificates c join hr_employees e on e.id = c.employee_id
   where e.exit_completed_at is null and (e.end_date is null or e.end_date >= core_today())
   group by c.employee_id, c.name having bool_and(c.expires_on is not null) and max(c.expires_on) <= core_today() + 30
$$;

insert into ops.schema_versions(version) values ('0157_document_list_day') on conflict do nothing;
