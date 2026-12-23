-- 0123 · Task Management: card fields (Jira) and recurring cards.
--  Fields: category (list per space), time class A–F, complexity A–E, impact A–E, routine code, related people, current ETA, meeting date, fifth priority.
--  A recurring card opens in "Recurring" with its fields, checklist and subtasks. At 07 and 18 waiting copies go back to "Recurring"; at 23 finished ones go to the archive.

alter table public.tm_items
  add column if not exists category text,
  add column if not exists time_class text check (time_class in ('A', 'B', 'C', 'D', 'E', 'F')),
  add column if not exists complexity text check (complexity in ('A', 'B', 'C', 'D', 'E')),
  add column if not exists impact text check (impact in ('A', 'B', 'C', 'D', 'E')),
  add column if not exists routine_code text,
  add column if not exists eta_date date,
  add column if not exists meeting_date date,
  add column if not exists related_ids uuid[] not null default '{}';
alter table public.tm_items drop constraint if exists tm_items_priority_check;
alter table public.tm_items add constraint tm_items_priority_check check (priority in ('highest', 'high', 'normal', 'low', 'lowest'));
create index if not exists tm_items_recurrence on public.tm_items(recurrence_id, status) where recurrence_id is not null;
comment on column public.tm_items.time_class is 'A 0-5 min, B 5-15, C 15-30, D 30-60, E 60-120, F over 120';

alter table public.tm_spaces add column if not exists categories text[] not null default '{}';

alter table public.tm_recurrences
  add column if not exists priority text not null default 'normal' check (priority in ('highest', 'high', 'normal', 'low', 'lowest')),
  add column if not exists category text,
  add column if not exists time_class text check (time_class in ('A', 'B', 'C', 'D', 'E', 'F')),
  add column if not exists complexity text check (complexity in ('A', 'B', 'C', 'D', 'E')),
  add column if not exists impact text check (impact in ('A', 'B', 'C', 'D', 'E')),
  add column if not exists routine_code text,
  add column if not exists related_ids uuid[] not null default '{}',
  add column if not exists subtasks text[] not null default '{}',
  add column if not exists start_on date;
alter table public.tm_recurrences drop constraint if exists tm_recurrences_freq_check;
alter table public.tm_recurrences add constraint tm_recurrences_freq_check check (freq in ('daily', 'nightly', 'weekly', 'biweekly', 'monthly', 'last_workday', 'yearly') and (freq <> 'yearly' or start_on is not null));

-- Rules are set up by the people who run the space, like Jira automation.
drop policy if exists tm_write on public.tm_recurrences;
create policy tm_write on public.tm_recurrences for all to authenticated using (public.tm_can_run_space(space_id)) with check (public.tm_can_run_space(space_id));

/* Related people see the card, also from another company. */
create or replace function public.tm_can_see(i public.tm_items) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active() and (
    i.assignee_id = auth.uid()
    or exists (select 1 from tm_item_assignees a where a.item_id = i.id and a.user_id = auth.uid())
    or (not public.tm_is_external() and (
      i.reporter_id = auth.uid() or auth.uid() = any(i.related_ids)
      or exists (select 1 from tm_approvals a where a.item_id = i.id and a.decision <> 'void' and auth.uid() in (a.approver_id, a.delegated_from))
      or (i.space_id = any(tm_my_spaces()) and (not i.confidential or public.is_admin()
          or exists (select 1 from tm_space_members m where m.space_id = i.space_id and m.user_id = auth.uid()))))));
$$;
create or replace function public.tm_space_visible(p_space uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tm_items i where i.space_id = p_space and tm_can_see(i) and (i.assignee_id = auth.uid() or i.reporter_id = auth.uid() or auth.uid() = any(i.related_ids)
    or exists (select 1 from tm_item_assignees a where a.item_id = i.id and a.user_id = auth.uid())
    or exists (select 1 from tm_approvals a where a.item_id = i.id and a.decision <> 'void' and auth.uid() in (a.approver_id, a.delegated_from))));
$$;

create or replace function public.tm_recurs_on(r public.tm_recurrences, d date) returns boolean
language plpgsql stable set search_path = public as $$
declare dow text := extract(isodow from d)::text; x date;
begin
  if r.last_run = d or r.start_on > d then return false; end if;
  if r.freq in ('daily', 'nightly') then return position(dow in r.weekdays) > 0; end if;
  if r.freq = 'weekly' then return position(dow in r.weekdays) > 0 and (r.last_run is null or r.last_run <= d - 6); end if;
  if r.freq = 'biweekly' then return position(dow in r.weekdays) > 0 and (r.last_run is null or r.last_run <= d - 13); end if;
  if r.freq = 'yearly' then             -- 29 February falls on the 28th in other years
    return (r.start_on + make_interval(years => (extract(year from d) - extract(year from r.start_on))::int))::date = d;
  end if;
  if r.freq = 'monthly' then            -- first working day of the month
    x := date_trunc('month', d)::date;
    while extract(isodow from x) > 5 loop x := x + 1; end loop;
    return x = d;
  end if;
  if r.freq = 'last_workday' then
    x := (date_trunc('month', d) + interval '1 month - 1 day')::date;
    while extract(isodow from x) > 5 loop x := x - 1; end loop;
    return x = d;
  end if;
  return false;
end $$;

/* Opens the card of a rule for a day, once. Returns its key, or null if that day already has one. */
create or replace function public.tm_spawn(p_rule uuid, p_day date default null) returns text
language plpgsql security definer set search_path = public as $$
declare r tm_recurrences; v_day date := coalesce(p_day, (now() at time zone 'Europe/Istanbul')::date);
begin
  select * into r from tm_recurrences where id = p_rule;
  if r.id is null then raise exception 'Not found'; end if;
  if auth.uid() is not null and (r.org_id is distinct from current_org() or not tm_can_run_space(r.space_id)) then
    raise exception 'You are not allowed to take this step.' using errcode = '42501'; end if;
  return tm_spawn_card(r, v_day);
end $$;
create or replace function public.tm_spawn_card(r public.tm_recurrences, p_day date) returns text
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_key text; v_status text;
begin
  if exists (select 1 from tm_items where source = 'recurrence' and source_ref = r.id || ':' || p_day) then
    update tm_recurrences set last_run = p_day where id = r.id and last_run is distinct from p_day; return null;
  end if;
  select case when 'RECURRING' = any(w.statuses) then 'RECURRING' else w.initial end into v_status
    from tm_work_types y join tm_workflows w on w.code = y.workflow_code where y.code = r.type_code;
  insert into tm_items (org_id, space_id, type_code, title, description, status, priority, assignee_id, reporter_id, start_date, due_date, recurrence_id, source, source_ref,
      category, time_class, complexity, impact, routine_code, related_ids)
    values (r.org_id, r.space_id, r.type_code, r.title, r.description, v_status, r.priority, r.assignee_id, r.created_by, p_day, p_day + coalesce(r.due_days, 0), r.id, 'recurrence', r.id || ':' || p_day,
      r.category, r.time_class, r.complexity, r.impact, r.routine_code, r.related_ids)
    returning id, key into v_id, v_key;
  insert into tm_checklist (org_id, item_id, text, sort) select r.org_id, v_id, t, o - 1 from unnest(r.checklist) with ordinality u(t, o);
  insert into tm_items (org_id, space_id, type_code, parent_id, title, status, priority, assignee_id, reporter_id, start_date, due_date, rank)
    select r.org_id, r.space_id, 'SUB', v_id, t, 'TODO', r.priority, r.assignee_id, r.created_by, p_day, p_day + coalesce(r.due_days, 0), extract(epoch from now()) + o
    from unnest(r.subtasks) with ordinality u(t, o) order by o;
  update tm_recurrences set last_run = p_day where id = r.id;
  return v_key;
end $$;

/* "New one on completion" rules open the next card when the card is done; subtasks follow their card into and out of the archive. */
create or replace function public.tm_after_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare r tm_recurrences;
begin
  if new.status = 'DONE' and old.resolved_at is null and new.resolved_at is not null and new.recurrence_id is not null then
    select * into r from tm_recurrences where id = new.recurrence_id and active and mode = 'on_complete';
    if r.id is not null then perform tm_spawn_card(r, (now() at time zone 'Europe/Istanbul')::date); end if;
  end if;
  if new.archived_at is distinct from old.archived_at then
    update tm_items set archived_at = new.archived_at where parent_id = new.id and archived_at is distinct from new.archived_at;
  end if;
  return null;
end $$;
drop trigger if exists zz_after_status on public.tm_items;
create trigger zz_after_status after update of status, archived_at on public.tm_items for each row execute function public.tm_after_status();

/* Hourly: opens due cards; 07 and 18: waiting copies back to "Recurring"; 23: finished copies to the archive. */
create or replace function public.tm_run_recurring(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d date := (p_now at time zone 'Europe/Istanbul')::date; hm text := to_char(p_now at time zone 'Europe/Istanbul', 'HH24:MI');
  r tm_recurrences; n_new int := 0; n_back int := 0; n_arch int := 0;
begin
  for r in select * from tm_recurrences where active and mode = 'on_schedule' and at_time <= hm loop
    if tm_recurs_on(r, d) and tm_spawn_card(r, d) is not null then n_new := n_new + 1; end if;
  end loop;
  if left(hm, 2) in ('07', '18') then
    update tm_items i set status = 'RECURRING' from tm_work_types y join tm_workflows w on w.code = y.workflow_code
      where y.code = i.type_code and 'RECURRING' = any(w.statuses) and i.status = 'TODO' and i.recurrence_id is not null and i.archived_at is null;
    get diagnostics n_back = row_count;
  end if;
  if left(hm, 2) = '23' then
    update tm_items i set status = 'ARCHIVED', archived_at = p_now from tm_work_types y join tm_workflows w on w.code = y.workflow_code
      where y.code = i.type_code and 'ARCHIVED' = any(w.statuses) and i.status = 'DONE' and i.recurrence_id is not null and i.archived_at is null;
    get diagnostics n_arch = row_count;
  end if;
  return jsonb_build_object('day', d, 'time', hm, 'spawned', n_new, 'recurring', n_back, 'archived', n_arch);
end $$;

create or replace function public.tm_run_cron() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb := tm_run_recurring(); d date := (now() at time zone 'Europe/Istanbul')::date; n_nt int := 0;
begin
  with o as (
    select i.id, i.key, i.title, i.assignee_id, i.due_date, i.updated_at, s.lead_id
    from tm_items i join tm_spaces s on s.id = i.space_id where i.resolved_at is null and i.assignee_id is not null
  ), rows as (
    select assignee_id u, 'task_due' e, 'Due tomorrow: ' || key t, title b, key k, 'tm-due-' || id || '-' || d dk from o where due_date = d + 1
    union all select assignee_id, 'task_overdue', 'Overdue: ' || key, title || ' · due ' || due_date, key, 'tm-over-' || id || '-' || d from o where due_date < d
    union all select assignee_id, 'task_stale', 'Not updated for 7 days: ' || key, title, key, 'tm-stale7-' || id from o where d - updated_at::date = 7
    union all select lead_id, 'task_stale', 'Not updated for 14 days: ' || key, title, key, 'tm-stale14-' || id from o where d - updated_at::date = 14 and lead_id is not null
  )
  insert into notifications (user_id, event, title, body, link, dedupe_key)
  select u, e, t, b, '/app/tasks/i/' || k, dk from rows on conflict (dedupe_key) do nothing;
  get diagnostics n_nt = row_count;
  return v || jsonb_build_object('notified', n_nt);
end $$;

revoke all on function public.tm_run_cron(), public.tm_run_recurring(timestamptz), public.tm_spawn_card(public.tm_recurrences, date), public.tm_after_status(), public.tm_spawn(uuid, date) from public, anon, authenticated;
grant execute on function public.tm_spawn(uuid, date) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function public.tm_run_recurring(timestamptz) to service_role; end if; end $$;

-- Copies that are waiting today move to their own column.
update public.tm_items i set status = 'RECURRING' from public.tm_work_types y join public.tm_workflows w on w.code = y.workflow_code
  where y.code = i.type_code and 'RECURRING' = any(w.statuses) and i.status = 'TODO' and i.recurrence_id is not null and i.archived_at is null;

insert into ops.schema_versions(version) values ('0123_task_fields_recurrence') on conflict do nothing;
