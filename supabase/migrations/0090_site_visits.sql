-- Site visit report: our own cookieless page counter for signed-out people and read-only visitors.
-- Signed-in staff accounts are not counted (the web server skips them). No IP address, name or e-mail is stored.
create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  visitor uuid not null,            -- random id kept in the browser
  session uuid not null,            -- random id per browser tab session
  path text not null,
  source text not null default '',  -- referring host, empty = direct
  device text not null default 'desktop' check (device in ('desktop', 'mobile', 'tablet')),
  country text not null default ''  -- two-letter code from the hosting provider
);
create index if not exists site_visits_at_idx on public.site_visits (at);
create index if not exists site_visits_session_idx on public.site_visits (session, at);
create index if not exists site_visits_visitor_idx on public.site_visits (visitor, at);

-- No direct access: rows are written and read only through the functions below.
alter table public.site_visits enable row level security;
revoke all on public.site_visits from anon, authenticated;

create or replace function public.site_visit_record(p_visitor uuid, p_session uuid, p_path text, p_source text, p_device text, p_country text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_visitor is null or p_session is null or coalesce(p_path, '') not like '/%' then return; end if;
  -- Guards against flooding: one session cannot write without limit, nor can everyone together.
  if (select count(*) from site_visits where session = p_session) >= 500 then return; end if;
  if (select count(*) from site_visits where at > now() - interval '1 minute') >= 600 then return; end if;
  insert into site_visits (visitor, session, path, source, device, country)
  values (p_visitor, p_session, left(split_part(split_part(p_path, '?', 1), '#', 1), 200), left(coalesce(p_source, ''), 100),
          case when p_device in ('mobile', 'tablet') then p_device else 'desktop' end,
          case when p_country ~ '^[A-Z]{2}$' then p_country else '' end);
  -- Keep 13 months (enough to compare a year with the one before).
  if random() < 0.002 then delete from site_visits where at < now() - interval '13 months'; end if;
end $$;
revoke all on function public.site_visit_record(uuid, uuid, text, text, text, text) from public;
grant execute on function public.site_visit_record(uuid, uuid, text, text, text, text) to anon, authenticated;

-- The figures are about the whole installation, so only installation administrators read them;
-- read-only visitors are administrators too, so they are excluded.
create or replace function public.can_read_site_stats() returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_installation_admin() and not public.is_read_only() $$;

-- Totals of one period: sessions, visitors, views, average session length, pages per session, one-page share.
create or replace function public.site_totals(p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  with v as (select * from site_visits where at >= p_from and at < p_to),
  s as (select session, count(*) as n, extract(epoch from max(at) - min(at)) as secs from v group by session)
  select jsonb_build_object(
    'sessions', (select count(*) from s),
    'visitors', (select count(distinct visitor) from v),
    'views', (select count(*) from v),
    'seconds', coalesce((select round(avg(secs)) from s), 0),
    'per_session', coalesce((select round(avg(n), 2) from s), 0),
    'bounce', coalesce((select round(100.0 * count(*) filter (where n = 1) / nullif(count(*), 0), 1) from s), 0),
    'guest_accounts', (select count(*) from profiles where read_only and created_at >= p_from and created_at < p_to))
$$;
revoke all on function public.site_totals(timestamptz, timestamptz) from public, anon, authenticated;

create or replace function public.site_report(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 1), 365);
  tz constant text := 'Europe/Istanbul';
  until_ timestamptz := now() + interval '1 minute';
  from_ timestamptz := ((date_trunc('day', now() at time zone tz) - make_interval(days => days - 1)) at time zone tz);
  result jsonb;
begin
  if not public.can_read_site_stats() then raise exception 'Only installation administrators can read site statistics.'; end if;
  with v as materialized (
    select at, visitor, session, path, source, device, country,
      row_number() over w as step,
      lead(at) over w as next_at,
      lead(path) over w as next_path
    from site_visits where at >= from_ and at < until_
    window w as (partition by session order by at, id)
  ),
  first_hit as (select * from v where step = 1),
  day_list as (
    select d::date as day from generate_series((from_ at time zone tz)::date, (now() at time zone tz)::date, interval '1 day') d
  )
  select jsonb_build_object(
    'now', public.site_totals(from_, until_),
    'before', public.site_totals(from_ - make_interval(days => days), from_),
    'daily', (select jsonb_agg(jsonb_build_object('day', l.day, 'sessions', coalesce(x.sessions, 0), 'views', coalesce(x.views, 0)) order by l.day)
      from day_list l left join (select (at at time zone tz)::date as day, count(distinct session) as sessions, count(*) as views from v group by 1) x using (day)),
    'hours', coalesce((select jsonb_agg(jsonb_build_object('dow', dow, 'hour', hour, 'n', n))
      from (select extract(isodow from at at time zone tz)::int as dow, extract(hour from at at time zone tz)::int as hour, count(*) as n from v group by 1, 2) x), '[]'),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc)
      from (select source as name, count(*) as n from first_hit group by 1 order by 2 desc limit 20) x), '[]'),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc)
      from (select device as name, count(*) as n from first_hit group by 1) x), '[]'),
    'countries', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc)
      from (select country as name, count(*) as n from first_hit group by 1 order by 2 desc limit 20) x), '[]'),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'n', n, 'visitors', visitors, 'seconds', seconds, 'exits', exits) order by n desc)
      from (select path as name, count(*) as n, count(distinct visitor) as visitors,
              round(avg(extract(epoch from next_at - at)) filter (where next_at - at < interval '30 minutes')) as seconds,
              count(*) filter (where next_at is null) as exits
            from v group by path order by 2 desc limit 30) x), '[]'),
    'flow', coalesce((select jsonb_agg(jsonb_build_object('first', first, 'second', second, 'n', n) order by n desc)
      from (select path as first, next_path as second, count(*) as n from v where step = 1 and next_path is not null group by 1, 2 order by 3 desc limit 15) x), '[]'),
    'returning', (select count(distinct visitor) from v where exists (select 1 from site_visits o where o.visitor = v.visitor and o.at < from_))
  ) into result;
  return result;
end $$;
revoke all on function public.site_report(int) from public, anon;
grant execute on function public.site_report(int) to authenticated;

create or replace function public.site_live() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare result jsonb;
begin
  if not public.can_read_site_stats() then raise exception 'Only installation administrators can read site statistics.'; end if;
  with v as materialized (select * from site_visits where at > now() - interval '30 minutes')
  select jsonb_build_object(
    'online', (select count(distinct visitor) from v where at > now() - interval '5 minutes'),
    'last30', (select count(distinct visitor) from v),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc)
      from (select path as name, count(*) as n from v group by 1 order by 2 desc limit 8) x), '[]'),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc)
      from (select source as name, count(distinct session) as n from v group by 1 order by 2 desc limit 8) x), '[]'),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc)
      from (select device as name, count(distinct session) as n from v group by 1) x), '[]'),
    'visitors', coalesce((select jsonb_agg(to_jsonb(x) order by x.last desc)
      from (select visitor, max(at) as last, count(*) as views, max(device) as device, max(country) as country, max(source) as source
            from site_visits where at > now() - interval '7 days' group by visitor order by max(at) desc limit 10) x), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc)
      from (select at, path, device, country from site_visits where at > now() - interval '7 days' order by at desc limit 15) x), '[]')
  ) into result;
  return result;
end $$;
revoke all on function public.site_live() from public, anon;
grant execute on function public.site_live() to authenticated;

insert into ops.schema_versions(version) values ('0090_site_visits') on conflict do nothing;
