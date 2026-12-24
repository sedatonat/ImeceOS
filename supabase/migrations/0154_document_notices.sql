-- 0154: every morning everybody who may see the personnel list got one line for each document about to expire: 80 people, dozens of lines each, and nobody read them.
-- Now the employee hears about their own document, and those who keep the records get one line a morning with what is new since the last one.
-- Only the newest document of each name counts (as on the people centre), so a renewed one is no longer reported, nor are people who have left.
create or replace function public.hr_certificate_notices() returns integer
language plpgsql security definer set search_path = public as $$
declare v_day date := core_today(); n int;
begin
  with doc as materialized (
    select c.org_id, c.employee_id, e.user_id, e.first_name || ' ' || e.last_name as who, c.name, max(c.expires_on) as until, (array_agg(c.id order by c.expires_on desc, c.id))[1] as id
      from hr_certificates c join hr_employees e on e.id = c.employee_id
     where e.exit_completed_at is null and (e.end_date is null or e.end_date >= v_day)
     group by c.org_id, c.employee_id, e.user_id, e.first_name, e.last_name, c.name
    having bool_and(c.expires_on is not null) and max(c.expires_on) between v_day - 7 and v_day + 30
  ), own as (
    insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by)
      select d.org_id, d.user_id, 'due', case when d.until < v_day then 'Certificate expired: ' else 'Certificate expiring: ' end || d.name, d.who || ' · ' || to_char(d.until, 'DD.MM.YYYY'),
             '/app/hr?id=' || d.employee_id, 'cert:' || d.id || ':' || d.until || ':' || (d.until < v_day) || ':' || d.user_id, null
        from doc d join org_members m on m.org_id = d.org_id and m.user_id = d.user_id and m.status = 'active'
      on conflict (dedupe_key) do nothing returning 1
  ), keeper as materialized (          -- since their last line, a week at most
    select m.org_id, m.user_id, greatest(v_day - 7, coalesce((select max((o.created_at at time zone 'Europe/Istanbul')::date) from notifications o where o.user_id = m.user_id and o.dedupe_key like 'cert:day:' || m.org_id || ':%'), v_day - 1)) as since
      from org_members m where m.status = 'active' and m.org_id in (select org_id from doc) and (_decide(m.user_id, m.org_id, 'hr.employees.change', null, null)).allowed
  ), news as (
    select k.org_id, k.user_id, count(*) filter (where d.until < v_day) as gone, count(*) filter (where d.until >= v_day) as soon,
           array_agg(d.who || ' · ' || d.name || ' · ' || to_char(d.until, 'DD.MM.YYYY') order by d.until, d.who, d.name) as list
      from keeper k join doc d on d.org_id = k.org_id and d.user_id is distinct from k.user_id and (d.until >= k.since and d.until < v_day or d.until > k.since + 30)
     group by k.org_id, k.user_id
  ), morning as (
    insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by)
      select org_id, user_id, 'due', 'Employee documents: ' || concat_ws(', ', case when gone > 0 then gone || ' expired' end, case when soon > 0 then soon || ' expiring within 30 days' end),
             array_to_string(list[1:3], ' | ') || case when cardinality(list) > 3 then ' +' || (cardinality(list) - 3) else '' end, '/app/hr/centre', 'cert:day:' || org_id || ':' || user_id || ':' || v_day, null
        from news on conflict (dedupe_key) do nothing returning 1
  )
  select (select count(*) from own) + (select count(*) from morning) into n;
  return n;
end $$;
do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('hr-certificates', '50 4 * * *', 'select public.hr_certificate_notices()'); -- 07:50 in Istanbul, just before the morning summary
  end if;
end $do$;

-- How long a document of this name usually lasts, in months: the end date proposed for a renewal.
create or replace function public.hr_document_months(p_name text) returns int
language sql stable security invoker set search_path = public as $$
  select mode() within group (order by round((expires_on - issued_on) / 30.4375)::int) from hr_certificates where name = p_name and issued_on is not null and expires_on > issued_on
$$;
revoke all on function public.hr_document_months(text) from public, anon;
grant execute on function public.hr_document_months(text) to authenticated;

-- The same index twice: each of these has a twin with the same columns.
drop index if exists public.hr_certificates_expires_on, public.hr_holidays_org, public.pl_progress_activity, public.stock_moves_doc_id_fk, public.stock_moves_ref_move_id_fk;

insert into ops.schema_versions(version) values ('0154_document_notices') on conflict do nothing;
