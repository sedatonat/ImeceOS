-- M10b · Task management scheduled job in the database (pg_cron) · K-03: Vercel Cron → pg_cron
-- Needs no secret key (CRON_SECRET, service_role); works unchanged in an on-prem install too.
-- Hourly: 1) recurrence rules open tasks for that day  2) due / overdue / stale notifications (if the notifications table exists).
-- Re-runnable. Manual run: select public.tm_run_cron();

create or replace function public.tm_recurs_on(r public.tm_recurrences, d date) returns boolean
language plpgsql stable as $$
declare dow text := extract(isodow from d)::text; x date;
begin
  if r.last_run = d then return false; end if;
  if r.freq = 'daily' then return position(dow in r.weekdays) > 0; end if;
  if r.freq = 'weekly' then return position(dow in r.weekdays) > 0 and (r.last_run is null or r.last_run <= d - 6); end if;
  if r.freq = 'biweekly' then return position(dow in r.weekdays) > 0 and (r.last_run is null or r.last_run <= d - 13); end if;
  if r.freq = 'monthly' then            -- first working day of the month
    x := date_trunc('month', d)::date;
    while extract(isodow from x) > 5 loop x := x + 1; end loop;
    return x = d;
  end if;
  if r.freq = 'last_workday' then       -- last working day of the month
    x := (date_trunc('month', d) + interval '1 month - 1 day')::date;
    while extract(isodow from x) > 5 loop x := x - 1; end loop;
    return x = d;
  end if;
  return false;
end $$;

create or replace function public.tm_run_cron() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Europe/Istanbul')::date;
  hm text := to_char(now() at time zone 'Europe/Istanbul', 'HH24:MI');
  r public.tm_recurrences; it record; n_sp int := 0; n_nt int := 0; c text;
begin
  -- 1) Recurring tasks
  for r in select * from tm_recurrences where active and mode = 'on_schedule' and at_time <= hm loop
    if not public.tm_recurs_on(r, d) then continue; end if;
    if exists (select 1 from tm_items where source = 'recurrence' and source_ref = r.id || ':' || d) then
      update tm_recurrences set last_run = d where id = r.id; continue;
    end if;
    insert into tm_items(space_id, type_code, title, description, status, priority, assignee_id, reporter_id, start_date, due_date, recurrence_id, source, source_ref)
    values (r.space_id, coalesce(r.type_code, 'TSK'), r.title, r.description, 'TODO', 'normal', r.assignee_id, r.created_by, d, d + coalesce(r.due_days, 0), r.id, 'recurrence', r.id || ':' || d)
    returning id into it;
    insert into tm_checklist(item_id, text, sort) select it.id, t, o - 1 from unnest(r.checklist) with ordinality as u(t, o);
    update tm_recurrences set last_run = d where id = r.id;
    n_sp := n_sp + 1;
  end loop;

  -- 2) Notifications (the notifications table comes with 0014; skipped if absent). dedupe_key once a day.
  if to_regclass('public.notifications') is not null then
    execute $q$
      with o as (
        select i.id, i.key, i.title, i.assignee_id, i.due_date, i.updated_at, s.lead_id
        from tm_items i join tm_spaces s on s.id = i.space_id
        where i.resolved_at is null and i.assignee_id is not null
      ), rows as (
        select assignee_id u, 'task_due' e, 'Yarın termin: ' || key t, title b, key k, 'tm-due-' || id || '-' || $1 dk from o where due_date = $1 + 1
        union all select assignee_id, 'task_overdue', 'Gecikti: ' || key, title || ' · termin ' || due_date, key, 'tm-over-' || id || '-' || $1 from o where due_date < $1
        union all select assignee_id, 'task_stale', '7 gündür güncellenmedi: ' || key, title, key, 'tm-stale7-' || id from o where ($1 - updated_at::date) = 7
        union all select lead_id, 'task_stale', '14 gündür güncellenmedi: ' || key, title, key, 'tm-stale14-' || id from o where ($1 - updated_at::date) = 14 and lead_id is not null
      )
      insert into notifications(user_id, event, title, body, link, dedupe_key)
      select u, e, t, b, '/app/tasks/i/' || k, dk from rows
      on conflict (dedupe_key) do nothing
    $q$ using d;
    get diagnostics n_nt = row_count;
  end if;
  return jsonb_build_object('day', d, 'time', hm, 'spawned', n_sp, 'notified', n_nt);
end $$;
revoke all on function public.tm_run_cron() from public, anon, authenticated;

-- pg_cron: hourly (at :05 every hour). On Supabase the extension can also be enabled from Database › Extensions.
create extension if not exists pg_cron;
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'tm-hourly';
  perform cron.schedule('tm-hourly', '5 * * * *', 'select public.tm_run_cron()');
end $$;
