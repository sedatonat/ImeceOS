-- Usage statistics, part 2.
--  Outside: sign-up steps (events), where visitors click (clicks), the funnel and a card per traffic source.
--  Inside: which module and screen signed-in people use, for how long and at what hours.
-- Nothing typed by a person is stored. Outside figures keep no name; inside figures are read only by
-- installation administrators, and every look at the per-person list is written to the audit log.

-- ───────────── Outside: events and clicks ─────────────
create table if not exists public.site_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  visitor uuid not null,
  session uuid not null,
  path text not null,
  kind text not null check (kind in ('scroll_50', 'signup_open', 'signup_start', 'signup_done'))
);
create index if not exists site_events_at_idx on public.site_events (at);
create index if not exists site_events_session_idx on public.site_events (session);
alter table public.site_events enable row level security;
revoke all on public.site_events from anon, authenticated;

create table if not exists public.site_clicks (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  session uuid not null,
  path text not null,
  x int not null check (x between 0 and 1000),   -- per mille of the page width
  y int not null check (y between 0 and 1000),   -- per mille of the page height
  device text not null default 'desktop' check (device in ('desktop', 'mobile', 'tablet')),
  target text not null default ''                -- label of the button or link, never typed text
);
create index if not exists site_clicks_at_idx on public.site_clicks (at);
create index if not exists site_clicks_path_idx on public.site_clicks (path, at);
alter table public.site_clicks enable row level security;
revoke all on public.site_clicks from anon, authenticated;

create or replace function public.site_event_record(p_visitor uuid, p_session uuid, p_path text, p_kind text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_visitor is null or p_session is null or coalesce(p_path, '') not like '/%' then return; end if;
  if p_kind not in ('scroll_50', 'signup_open', 'signup_start', 'signup_done') then return; end if;
  if (select count(*) from site_events where session = p_session) >= 60 then return; end if;
  if (select count(*) from site_events where at > now() - interval '1 minute') >= 600 then return; end if;
  -- Each step counts once per session.
  if exists (select 1 from site_events where session = p_session and kind = p_kind) then return; end if;
  insert into site_events (visitor, session, path, kind) values (p_visitor, p_session, left(split_part(split_part(p_path, '?', 1), '#', 1), 200), p_kind);
  if random() < 0.002 then delete from site_events where at < now() - interval '13 months'; end if;
end $$;
revoke all on function public.site_event_record(uuid, uuid, text, text) from public;
grant execute on function public.site_event_record(uuid, uuid, text, text) to anon, authenticated;

create or replace function public.site_click_record(p_session uuid, p_path text, p_x int, p_y int, p_device text, p_target text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_session is null or coalesce(p_path, '') not like '/%' or p_x is null or p_y is null then return; end if;
  if (select count(*) from site_clicks where session = p_session) >= 300 then return; end if;
  if (select count(*) from site_clicks where at > now() - interval '1 minute') >= 1200 then return; end if;
  insert into site_clicks (session, path, x, y, device, target)
  values (p_session, left(split_part(split_part(p_path, '?', 1), '#', 1), 200), least(greatest(p_x, 0), 1000), least(greatest(p_y, 0), 1000),
          case when p_device in ('mobile', 'tablet') then p_device else 'desktop' end,
          left(btrim(regexp_replace(coalesce(p_target, ''), '[[:space:]]+', ' ', 'g')), 60));
  if random() < 0.002 then delete from site_clicks where at < now() - interval '13 months'; end if;
end $$;
revoke all on function public.site_click_record(uuid, text, int, int, text, text) from public;
grant execute on function public.site_click_record(uuid, text, int, int, text, text) to anon, authenticated;

-- ───────────── Outside: reports (installation administrators only) ─────────────
-- Funnel: from the home page to an approved account. Each step counts sessions, except the last (accounts approved in the period).
create or replace function public.site_funnel(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 1), 365);
  tz constant text := 'Europe/Istanbul';
  from_ timestamptz := ((date_trunc('day', now() at time zone tz) - make_interval(days => days - 1)) at time zone tz);
begin
  if not public.can_read_site_stats() then raise exception 'Only installation administrators can read site statistics.'; end if;
  return jsonb_build_object(
    'home', (select count(distinct session) from site_visits where at >= from_ and path = '/'),
    'scroll', (select count(distinct session) from site_events where at >= from_ and kind = 'scroll_50'),
    'signup_open', (select count(distinct session) from site_events where at >= from_ and kind = 'signup_open'),
    'signup_start', (select count(distinct session) from site_events where at >= from_ and kind = 'signup_start'),
    'signup_done', (select count(distinct session) from site_events where at >= from_ and kind = 'signup_done'),
    'approved', (select count(*) from profiles where decided_at >= from_ and status = 'active' and not read_only and decided_by is not null));
end $$;

revoke all on function public.site_funnel(int) from public, anon;
grant execute on function public.site_funnel(int) to authenticated;

-- One row per traffic source: sessions, average length, pages per session, sign-ups and the share that signed up.
create or replace function public.site_sources(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 1), 365);
  tz constant text := 'Europe/Istanbul';
  from_ timestamptz := ((date_trunc('day', now() at time zone tz) - make_interval(days => days - 1)) at time zone tz);
begin
  if not public.can_read_site_stats() then raise exception 'Only installation administrators can read site statistics.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.sessions desc) from (
    with s as (
      select session, (array_agg(source order by at, id))[1] as source, count(*) as n,
             extract(epoch from max(at) - min(at)) as secs
      from site_visits where at >= from_ group by session)
    select s.source as name, count(*) as sessions, round(avg(s.secs)) as seconds, round(avg(s.n), 1) as per_session,
           count(*) filter (where exists (select 1 from site_events e where e.session = s.session and e.kind = 'signup_done')) as signups
    from s group by s.source order by count(*) desc limit 20) x), '[]'::jsonb);
end $$;
revoke all on function public.site_sources(int) from public, anon;
grant execute on function public.site_sources(int) to authenticated;

-- Click map of one page: a 40 × 40 grid of counts plus the buttons and links people clicked most.
create or replace function public.site_click_map(p_path text, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 1), 365);
  tz constant text := 'Europe/Istanbul';
  from_ timestamptz := ((date_trunc('day', now() at time zone tz) - make_interval(days => days - 1)) at time zone tz);
begin
  if not public.can_read_site_stats() then raise exception 'Only installation administrators can read site statistics.'; end if;
  return jsonb_build_object(
    'total', (select count(*) from site_clicks where at >= from_ and path = p_path),
    'cells', coalesce((select jsonb_agg(jsonb_build_object('x', cx, 'y', cy, 'n', n)) from (
      select least(x / 25, 39) as cx, least(y / 25, 39) as cy, count(*) as n from site_clicks
      where at >= from_ and path = p_path group by 1, 2 order by 3 desc limit 400) c), '[]'::jsonb),
    'targets', coalesce((select jsonb_agg(jsonb_build_object('name', target, 'n', n) order by n desc) from (
      select target, count(*) as n from site_clicks where at >= from_ and path = p_path and target <> ''
      group by target order by 2 desc limit 12) t), '[]'::jsonb));
end $$;
revoke all on function public.site_click_map(text, int) from public, anon;
grant execute on function public.site_click_map(text, int) to authenticated;

-- ───────────── Inside: use of the application by signed-in people ─────────────
create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  org_id uuid,
  user_id uuid not null,
  path text not null,
  module text not null default 'other',
  kind text not null check (kind in ('view', 'beat')),   -- view = a screen opened, beat = about 30 seconds of real activity
  secs int not null default 0
);
create index if not exists usage_events_at_idx on public.usage_events (at);
create index if not exists usage_events_user_idx on public.usage_events (user_id, at);
alter table public.usage_events enable row level security;
revoke all on public.usage_events from anon, authenticated;

create or replace function public.usage_record(p_path text, p_module text, p_kind text, p_secs int default 0)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or coalesce(p_path, '') not like '/%' or p_kind not in ('view', 'beat') then return; end if;
  -- Read-only accounts are counted with the visitors, not with staff.
  if public.is_read_only() then return; end if;
  if (select count(*) from usage_events where user_id = uid and at > now() - interval '1 minute') >= 60 then return; end if;
  insert into usage_events (org_id, user_id, path, module, kind, secs)
  values (public.current_org(), uid, left(split_part(split_part(p_path, '?', 1), '#', 1), 200),
          left(regexp_replace(coalesce(nullif(p_module, ''), 'other'), '[^a-z0-9_-]', '', 'g'), 40),
          p_kind, case when p_kind = 'beat' then least(greatest(coalesce(p_secs, 0), 0), 60) else 0 end);
  if random() < 0.002 then delete from usage_events where at < now() - interval '13 months'; end if;
end $$;
revoke all on function public.usage_record(text, text, text, int) from public, anon;
grant execute on function public.usage_record(text, text, text, int) to authenticated;

-- Module and screen report of the whole installation.
create or replace function public.usage_report(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 1), 365);
  tz constant text := 'Europe/Istanbul';
  from_ timestamptz := ((date_trunc('day', now() at time zone tz) - make_interval(days => days - 1)) at time zone tz);
  result jsonb;
begin
  if not public.can_read_site_stats() then raise exception 'Only installation administrators can read site statistics.'; end if;
  with e as materialized (select * from usage_events where at >= from_),
  p as (select * from usage_events where at >= from_ - make_interval(days => days) and at < from_),
  day_list as (select d::date as day from generate_series((from_ at time zone tz)::date, (now() at time zone tz)::date, interval '1 day') d)
  select jsonb_build_object(
    'now', jsonb_build_object('users', (select count(distinct user_id) from e), 'seconds', coalesce((select sum(secs) from e), 0), 'views', (select count(*) from e where kind = 'view')),
    'before', jsonb_build_object('users', (select count(distinct user_id) from p), 'seconds', coalesce((select sum(secs) from p), 0), 'views', (select count(*) from p where kind = 'view')),
    'members', (select count(*) from profiles where status = 'active' and not read_only),
    'daily', (select jsonb_agg(jsonb_build_object('day', l.day, 'users', coalesce(x.users, 0), 'views', coalesce(x.views, 0)) order by l.day)
      from day_list l left join (select (at at time zone tz)::date as day, count(distinct user_id) as users, count(*) filter (where kind = 'view') as views from e group by 1) x using (day)),
    'hours', coalesce((select jsonb_agg(jsonb_build_object('dow', dow, 'hour', hour, 'n', n))
      from (select extract(isodow from at at time zone tz)::int as dow, extract(hour from at at time zone tz)::int as hour, count(*) as n from e where kind = 'beat' group by 1, 2) x), '[]'),
    'modules', coalesce((select jsonb_agg(jsonb_build_object('name', module, 'seconds', seconds, 'views', views, 'users', users) order by seconds desc, views desc)
      from (select module, sum(secs) as seconds, count(*) filter (where kind = 'view') as views, count(distinct user_id) as users from e group by module) x), '[]'),
    'screens', coalesce((select jsonb_agg(jsonb_build_object('name', path, 'module', module, 'views', views, 'users', users, 'seconds', seconds) order by views desc)
      from (select path, max(module) as module, count(*) filter (where kind = 'view') as views, count(distinct user_id) as users, sum(secs) as seconds
            from e group by path order by 3 desc limit 30) x), '[]')
  ) into result;
  return result;
end $$;
revoke all on function public.usage_report(int) from public, anon;
grant execute on function public.usage_report(int) to authenticated;

-- Per-person list. Reading it is itself recorded in the audit log.
create or replace function public.usage_people(p_days int default 30) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 1), 365);
  tz constant text := 'Europe/Istanbul';
  from_ timestamptz := ((date_trunc('day', now() at time zone tz) - make_interval(days => days - 1)) at time zone tz);
  workdays int;
  result jsonb;
begin
  if not public.can_read_site_stats() then raise exception 'Only installation administrators can read site statistics.'; end if;
  select count(*) into workdays from generate_series((from_ at time zone tz)::date, (now() at time zone tz)::date, interval '1 day') d where extract(isodow from d) < 6;
  insert into audit_log (actor, action, target, detail) values (auth.uid(), 'usage_people_view', 'usage_events', jsonb_build_object('days', days));
  with e as materialized (select * from usage_events where at >= from_),
  per as (
    select user_id, count(distinct (at at time zone tz)::date) as active_days, coalesce(sum(secs), 0) as seconds, max(at) as last_at
    from e group by user_id),
  hr as (select distinct on (user_id) user_id, extract(hour from at at time zone tz)::int as hour
         from (select user_id, at, count(*) over (partition by user_id, extract(hour from at at time zone tz)) as c from e where kind = 'beat') q
         order by user_id, c desc, hour),
  top as (select distinct on (user_id) user_id, path from (select user_id, path, count(*) as c from e where kind = 'view' group by 1, 2) q order by user_id, c desc, path)
  select coalesce(jsonb_agg(to_jsonb(r) order by r.seconds desc, r.name), '[]'::jsonb) into result from (
    select coalesce(nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), split_part(p.email, '@', 1)) as name,
           coalesce(p.department, '') as department, coalesce(per.active_days, 0) as active_days, workdays as workdays,
           coalesce(per.seconds, 0) as seconds, hr.hour as peak_hour, top.path as top_screen, per.last_at as last_at
    from profiles p
    left join per on per.user_id = p.id left join hr on hr.user_id = p.id left join top on top.user_id = p.id
    where p.status = 'active' and not p.read_only) r;
  return result;
end $$;
revoke all on function public.usage_people(int) from public, anon;
grant execute on function public.usage_people(int) to authenticated;

insert into ops.schema_versions(version) values ('0113_usage_stats') on conflict do nothing;
