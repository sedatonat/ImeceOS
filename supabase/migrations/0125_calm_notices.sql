-- 0125: calm notifications. One line per topic, a chosen time per topic, and a task that stays late no longer opens a new notice every day.
-- Nothing is deleted: a repeated notice raises the counter of the first one; a topic that is off is stored as read.
alter table public.notifications
  add column topic text generated always as (case when dedupe_key like 'cert:%' then 'documents' when dedupe_key like 'permit-training:%' then 'permit_training' when dedupe_key like 'todo-%' then 'todo_reminder' else event end) stored,
  add column subject text generated always as (case when dedupe_key like 'tm-%' then regexp_replace(dedupe_key, '-\d{4}-\d{2}-\d{2}$', '') end) stored,  -- the task the notice is about
  add column times int not null default 1,       -- how many days the same notice came up
  add column last_at timestamptz,                -- the last of them
  add column hold_until timestamptz;             -- shown from then on (morning or weekly summary)
create index notifications_subject on public.notifications(user_id, subject, created_at desc) where subject is not null;
create index notifications_topic on public.notifications(user_id, topic) where dismissed_at is null;
alter table public.notify_settings add column timing jsonb not null default '{}' check (jsonb_typeof(timing) = 'object');   -- {"task_overdue": "weekly", …}

-- now | daily (08:00) | weekly (Monday 08:00) | off. The person's choice, else the calm default.
create or replace function public.notice_timing(p_chosen text, p_topic text) returns text
language sql immutable set search_path = public as $$
  select case when p_chosen in ('now', 'daily', 'weekly', 'off') then p_chosen
              when p_topic in ('task_overdue', 'task_stale') then 'weekly' when p_topic in ('due', 'documents') then 'daily' else 'now' end
$$;
create or replace function public.notice_hold(p_timing text, p_now timestamptz default now()) returns timestamptz
language sql stable set search_path = public as $$
  with l as (select p_now at time zone 'Europe/Istanbul' as t), d as (
    select case p_timing when 'daily' then date_trunc('day', t) + interval '8 hours' when 'weekly' then date_trunc('week', t) + interval '8 hours' end as at, t from l)
  select (case when at > t then at else at + case p_timing when 'daily' then interval '1 day' else interval '7 days' end end) at time zone 'Europe/Istanbul' from d
$$;

create or replace function public.notice_calm() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_topic text; v_subject text; chosen text; way text; o record; today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if new.critical then return new; end if;
  -- generated columns are not filled yet in a BEFORE trigger
  v_topic := case when new.dedupe_key like 'cert:%' then 'documents' when new.dedupe_key like 'permit-training:%' then 'permit_training' when new.dedupe_key like 'todo-%' then 'todo_reminder' else new.event end;
  select timing->>v_topic into chosen from notify_settings where user_id = new.user_id;
  way := notice_timing(chosen, v_topic);
  if new.dedupe_key like 'tm-%' then
    v_subject := regexp_replace(new.dedupe_key, '-\d{4}-\d{2}-\d{2}$', '');
    select id, read_at, coalesce(last_at, created_at) as seen into o from notifications where user_id = new.user_id and subject = v_subject order by created_at desc limit 1;
    if found then
      if (o.seen at time zone 'Europe/Istanbul')::date < today then
        -- read a week ago and still not solved: the same line comes back
        update notifications set times = times + 1, last_at = now(), body = new.body,
               read_at = case when way <> 'off' and read_at < now() - interval '7 days' then null else read_at end,
               dismissed_at = case when way <> 'off' and read_at < now() - interval '7 days' then null else dismissed_at end,
               hold_until = case when way in ('daily', 'weekly') and read_at < now() - interval '7 days' then notice_hold(way) else hold_until end
         where id = o.id;
      end if;
      return null;
    end if;
  end if;
  if way = 'off' then new.read_at := coalesce(new.read_at, now());
  elsif way in ('daily', 'weekly') then new.hold_until := notice_hold(way); end if;
  -- somebody who chose a later time, or none, does not want the mail and the phone notice at once either
  if chosen is not null and way <> 'now' then new.email_wanted := false; new.push_wanted := false; new.emailed_at := null; end if;
  return new;
end $$;
create trigger ac_notice_calm before insert on public.notifications for each row execute function public.notice_calm();
revoke all on function public.notice_calm() from public, anon, authenticated;

-- One line per topic for the reader. The same task counts once, however many days it was late.
create or replace function public.notice_groups()
returns table(topic text, unread int, lines int, waiting int, latest timestamptz, critical boolean, timing text)
language sql stable security invoker set search_path = public as $$
  with n as (select n.topic, coalesce(n.subject, n.id::text) as s, n.read_at, n.critical, coalesce(n.last_at, n.created_at) as at, coalesce(n.hold_until > now(), false) as held
               from notifications n where n.user_id = (select auth.uid()) and n.dismissed_at is null),
       t as (select timing from notify_settings where user_id = (select auth.uid()))
  select n.topic, (count(distinct s) filter (where read_at is null and not held))::int, (count(*) filter (where read_at is null and not held))::int, (count(distinct s) filter (where held and read_at is null))::int,
         max(at), coalesce(bool_or(critical) filter (where read_at is null), false), notice_timing((select timing->>n.topic from t), n.topic)
    from n group by n.topic
$$;
-- The figure on the bell: topics with something new.
create or replace function public.notice_count() returns bigint
language sql stable security invoker set search_path = public as $$
  select count(distinct topic) from notifications where user_id = (select auth.uid()) and read_at is null and dismissed_at is null and (hold_until is null or hold_until <= now())
$$;

create or replace function public.notice_set_timing(p_topic text, p_timing text) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if p_timing not in ('now', 'daily', 'weekly', 'off') or p_topic !~ '^[a-z_]{2,40}$' then raise exception 'NOTICE: unknown time.'; end if;
  insert into notify_settings(user_id, timing) values (auth.uid(), jsonb_build_object(p_topic, p_timing))
    on conflict (user_id) do update set timing = notify_settings.timing || excluded.timing;
  if p_timing = 'now' then update notifications set hold_until = null where user_id = auth.uid() and topic = p_topic and hold_until > now(); end if;
end $$;
revoke all on function public.notice_groups(), public.notice_count(), public.notice_set_timing(text, text) from public, anon;
grant execute on function public.notice_groups(), public.notice_count(), public.notice_set_timing(text, text) to authenticated;

do $$ declare d text; begin
  select pg_get_functiondef('public.shell_data'::regproc) into d;
  if position('(select count(*) from notifications where read_at is null)' in d) = 0 then raise exception 'shell_data changed; patch the notification count by hand'; end if;
  execute replace(d, '(select count(*) from notifications where read_at is null)', '(select public.notice_count())');
end $$;

insert into ops.schema_versions(version) values ('0125_calm_notices') on conflict do nothing;
