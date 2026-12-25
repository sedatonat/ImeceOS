-- Five gaps of the people who steer. What changed since the last meeting, project by project. Whether a correction really held. Who used electricity and water,
-- and who paid for it. The lowest price at which the flats that are left still cover the cost. Which software seats nobody uses before the contract renews itself.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('rapor.words.change', 'rapor', 'What changed: write the word of a project', 'Ne değişti: projenin sözünü yaz'),
  ('camp.meters.change', 'camp', 'Meters: enter readings', 'Sayaçlar: okuma gir'),
  ('property.floor.view', 'property', 'Lowest price: see it with the cost behind it', 'En düşük fiyat: arkasındaki maliyetle gör'),
  ('it.subs.view', 'it', 'Subscriptions: see seats and cost', 'Abonelikler: lisansları ve maliyeti gör'),
  ('it.subs.change', 'it', 'Subscriptions: give seats, decide on the renewal', 'Abonelikler: lisans ver, yenilemeye karar ver')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := $a$k.key in ('hr.papers.change', 'hr.trainings.change', 'hr.trips.change') and a.code = 'hr_staff'$a$; begin
  if position('rapor.words.change' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
    execute replace(d, a, a || $b$ or k.key = 'rapor.words.change' and a.code = 'risk_staff' or k.key = 'camp.meters.change' and a.code = 'camp_staff' or k.key = 'property.floor.view' and a.code in ('property_staff', 'finance_approver') or k.key in ('it.subs.view', 'it.subs.change') and a.code = 'it_staff'$b$);
  end if;
end $do$;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, k.key from public.access_profiles a cross join (values ('rapor.words.change', 'rapor.risks.change'), ('camp.meters.change', 'camp.meals.change'), ('property.floor.view', 'property.sales.decide'), ('property.floor.view', 'maliyet.finals.agree'),
      ('it.subs.view', 'it.assets.view'), ('it.subs.change', 'it.assets.change')) k(key, like_key)
   where a.is_system and a.code = 'org_admin' or exists (select 1 from public.profile_permissions p where p.profile_id = a.id and p.permission = k.like_key)
on conflict do nothing;

-- ───────────── 1. What changed ─────────────
-- Every change of a finish date in the programme. Without it nobody can say when the end of a project moved, and through which work.
create table public.pl_moves (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  schedule_id uuid not null references public.pl_schedules(id) on delete cascade,
  code        text not null,
  name        text,
  old_finish  date not null,
  new_finish  date,                                                                                  -- empty: the work was taken out of the programme
  since       timestamptz,                                                                           -- when the work had come into the programme
  moved_at    timestamptz not null default now(),
  moved_by    uuid default auth.uid() references auth.users(id) on delete set null
);
create index pl_moves_code on public.pl_moves(schedule_id, code, moved_at);
select public.core_setup_table('pl_moves', null, null);

create or replace function public.pl_moved() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    insert into pl_moves(org_id, schedule_id, code, name, old_finish, new_finish, since)
      select n.org_id, n.schedule_id, n.code, n.name, o.finish_date, n.finish_date, n.created_at from new_rows n join old_rows o on o.id = n.id where o.finish_date <> n.finish_date;
  elsif tg_op = 'DELETE' then
    insert into pl_moves(org_id, schedule_id, code, name, old_finish, since)
      select o.org_id, o.schedule_id, o.code, o.name, o.finish_date, o.created_at from old_rows o where o.finish_date is not null and exists (select 1 from pl_schedules s where s.id = o.schedule_id);
  else
    -- A programme that is loaded again as a whole: the same code within the hour is the same work, not a new one
    with back as (select distinct on (n.id) n.id, n.finish_date, m.id as move, m.old_finish, m.since from new_rows n join pl_moves m on m.schedule_id = n.schedule_id and m.code = n.code and m.new_finish is null and m.moved_at > now() - interval '1 hour'
                   where n.finish_date is not null order by n.id, m.moved_at desc, m.id),
      age as (update pl_activities x set created_at = b.since from back b where x.id = b.id and b.since < x.created_at),
      same as (delete from pl_moves m using back b where m.id = b.move and b.old_finish = b.finish_date)
    update pl_moves m set new_finish = b.finish_date from back b where m.id = b.move and b.old_finish <> b.finish_date;
  end if;
  return null;
end $$;
create trigger pl_moved_add after insert on public.pl_activities referencing new table as new_rows for each statement execute function public.pl_moved();
create trigger pl_moved_change after update on public.pl_activities referencing old table as old_rows new table as new_rows for each statement execute function public.pl_moved();
create trigger pl_moved_remove after delete on public.pl_activities referencing old table as old_rows for each statement execute function public.pl_moved();

-- The programme as it stood in the evening of a day, against today. The main programme of a project is its first one, as in ct_forecast.
create or replace function public.pl__then(p_org uuid, p_day date) returns table(project_id uuid, code text, name text, was date, is_now date, planned date, moved_at timestamptz, moved_by uuid) language sql stable security definer set search_path = public as $$
  with t as (select (p_day + 1)::timestamp at time zone 'Europe/Istanbul' as at),
    s as (select distinct on (x.project_id) x.project_id, x.id, x.baseline_at from pl_schedules x where x.org_id = p_org order by x.project_id, x.created_at),
    m as (select distinct on (m.schedule_id, m.code) m.schedule_id, m.code, m.name, m.old_finish from s join pl_moves m on m.schedule_id = s.id cross join t
           where m.moved_at >= t.at and (m.since is null or m.since < t.at or s.baseline_at < t.at) order by m.schedule_id, m.code, m.moved_at, m.id)
  select s.project_id, a.code, a.name, case when m.code is not null then m.old_finish when a.created_at < t.at or s.baseline_at < t.at then a.finish_date end, a.finish_date, a.bl_finish, l.moved_at, l.moved_by
    from s cross join t join pl_activities a on a.schedule_id = s.id left join m on m.schedule_id = s.id and m.code = a.code
      left join lateral (select x.moved_at, x.moved_by from pl_moves x where m.code is not null and x.schedule_id = s.id and x.code = a.code order by x.moved_at desc, x.id limit 1) l on true
  union all
  select s.project_id, m.code, m.name, m.old_finish, null, null, null, null from s join m on m.schedule_id = s.id where not exists (select 1 from pl_activities a where a.schedule_id = s.id and a.code = m.code)
$$;
create or replace function public.pl_finish_on(p_day date) returns table(project_id uuid, was date, is_now date, planned date, moved int) language sql stable security definer set search_path = public as $$
  select x.project_id, max(x.was), max(x.is_now), max(x.planned), (count(*) filter (where x.was <> x.is_now))::int from pl__then(current_org(), p_day) x where (select is_active()) and not (select core_is_external()) group by 1
$$;
create or replace function public.pl_moved_list(p_project uuid, p_day date) returns table(code text, name text, was date, is_now date, moved_at timestamptz, moved_by uuid) language sql stable security definer set search_path = public as $$
  select x.code, x.name, x.was, x.is_now, x.moved_at, x.moved_by from pl__then(current_org(), p_day) x
   where x.project_id = p_project and x.was is distinct from x.is_now and x.was is not null and (select is_active()) and not (select core_is_external()) order by x.is_now desc nulls last, x.code limit 300
$$;

-- One or two sentences of the project for the meeting. They stand where the figures stand.
create table public.rp_words (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  body        text not null check (length(btrim(body)) between 3 and 600),
  written_by  uuid default auth.uid() references auth.users(id) on delete set null,
  written_at  timestamptz not null default now()
);
create index rp_words_project on public.rp_words(project_id, written_at desc);
select public.core_setup_table('rp_words', null, null);
create or replace function public.rp_word_save(p_project uuid, p_body text) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('rapor.words.change'); v uuid;
begin
  if not exists (select 1 from projects p where p.id = p_project and p.org_id = o) then raise exception 'Record not found'; end if;
  if length(btrim(coalesce(p_body, ''))) < 3 then raise exception 'Write at least one sentence'; end if;
  if length(btrim(p_body)) > 600 then raise exception 'Keep it to 600 characters; nobody reads more in a meeting'; end if;
  update rp_words w set body = btrim(p_body), written_at = now()                                      -- the same person on the same day corrects the sentence, a new day writes a new one
   where w.id = (select x.id from rp_words x where x.project_id = p_project order by x.written_at desc, x.id limit 1) and w.written_by = auth.uid() and (w.written_at at time zone 'Europe/Istanbul')::date = core_today() returning w.id into v;
  if v is null then insert into rp_words(org_id, project_id, body) values (o, p_project, btrim(p_body)) returning id into v; end if;
  return v;
end $$;

-- ───────────── 2. Did the correction hold? ─────────────
alter table public.ncr add column fix_kind text check (fix_kind in ('repair', 'training', 'check', 'method', 'supplier', 'document', 'talk'));
create index ncr_cause on public.ncr(org_id, root_cause_code, created_at);
-- Every closed report with the same fault afterwards. What counts as the same, and for how long, is the rule of the company (ncr_chronic_policy).
create or replace function public.qc_effects(p_from date) returns table(id uuid, project_id uuid, vendor_id uuid, number text, title text, cause text, fix text, fix_kind text, raised_on date, closed_on date, check_on date, result text, checked_on date, checked_by uuid, note text,
    again int, again_on date, again_list jsonb, until_on date) language sql stable security definer set search_path = public as $$
  with r as materialized (select coalesce((select q.window_days from ncr_chronic_policy q where q.org_id = current_org()), 90) as days, coalesce((select q.same_by from ncr_chronic_policy q where q.org_id = current_org()), 'cause_vendor') as same_by)
  select n.id, n.project_id, n.vendor_id, n.number, n.title, n.root_cause_code, n.corrective_action, n.fix_kind, (n.created_at at time zone 'Europe/Istanbul')::date, n.closed_date, n.effectiveness_due, n.effectiveness_result, n.effectiveness_checked_at, n.effectiveness_by, n.effectiveness_note,
         coalesce(x.n, 0), x.first_on, x.list, n.closed_date + r.days
    from r cross join ncr n left join lateral (
      select count(*)::int as n, min(k.on_day) as first_on, jsonb_agg(jsonb_build_object('id', k.id, 'number', k.number, 'title', k.title, 'on', k.on_day) order by k.on_day, k.id) filter (where k.rn <= 6) as list from (
        select a.id, a.number, a.title, (a.created_at at time zone 'Europe/Istanbul')::date as on_day, row_number() over (order by a.created_at, a.id) as rn from ncr a
         where a.org_id = n.org_id and a.id <> n.id and a.status not in ('draft', 'void') and a.created_at >= (n.closed_date + 1)::timestamp at time zone 'Europe/Istanbul' and a.created_at < (n.closed_date + r.days + 1)::timestamp at time zone 'Europe/Istanbul'
           and (r.same_by = 'vendor' or a.root_cause_code = n.root_cause_code) and (r.same_by = 'cause' or a.vendor_id = n.vendor_id or r.same_by = 'cause_vendor' and a.vendor_id is null and n.vendor_id is null and a.project_id = n.project_id)) k) x on true
   where n.org_id = current_org() and n.status = 'closed' and n.closed_date >= p_from and (select is_active()) and not (select core_is_external())
$$;
-- The result with its proof. "It held" against a fault that came back needs a reason.
create or replace function public.qc_effect_save(p_ids uuid[], p_result text, p_note text, p_kind text) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('qaqc.ncr.change'); r record; n int := 0; says text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_result is not null and p_result not in ('effective', 'not_effective') then raise exception 'Unknown result'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Choose at least one report'; end if;
  for r in select q.* from qc_effects('1990-01-01') q where q.id = any(p_ids) order by q.number loop
    if p_result = 'effective' and r.again > 0 and says is null then raise exception 'The same fault came again after %. Write why the correction still counts as good.', r.number; end if;
    if p_result = 'not_effective' and says is null then raise exception 'Write what will be done now'; end if;
    update ncr set effectiveness_result = coalesce(p_result, effectiveness_result), effectiveness_note = case when p_result is null then effectiveness_note else says end, effectiveness_checked_at = case when p_result is null then effectiveness_checked_at else core_today() end,
           effectiveness_by = case when p_result is null then effectiveness_by else auth.uid() end, fix_kind = coalesce(p_kind, ncr.fix_kind), updated_at = now() where ncr.id = r.id and ncr.org_id = o;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Only a closed report can be judged'; end if;
  return n;
end $$;

-- ───────────── 3. Meters: who used it, who paid it ─────────────
create table public.cp_meters (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  camp_id     uuid references public.cp_camps(id) on delete set null,
  kind        text not null check (kind in ('power', 'water', 'gas', 'fuel')),
  code        text not null check (length(btrim(code)) between 1 and 40),                            -- the number on the meter
  place       text not null check (length(btrim(place)) between 1 and 120),                          -- what it feeds
  main_id     uuid references public.cp_meters(id) on delete restrict,                               -- the supplier's meter it hangs behind; empty: it is the supplier's meter
  vendor_id   uuid references public.vendors(id) on delete set null,                                 -- the firm that uses it; empty: ourselves
  pays        boolean not null default true,
  factor      numeric(10,3) not null default 1 check (factor > 0),                                   -- one turn of the counter is so many units (current transformer)
  price       numeric(14,4) check (price >= 0),                                                      -- agreed with the firm; empty: what the supplier's bill comes to
  currency    text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  supplier    text check (length(supplier) <= 120),
  start_on    date not null,
  start_value numeric(14,3) not null default 0 check (start_value >= 0),
  ended_on    date,
  note        text check (length(note) <= 500),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (project_id, code),
  check (main_id is null or main_id <> id),
  check (ended_on is null or ended_on >= start_on)
);
create table public.cp_readings (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  meter_id    uuid not null references public.cp_meters(id) on delete cascade,
  on_day      date not null,
  value       numeric(14,3) not null check (value >= 0),
  new_from    numeric(14,3) check (new_from >= 0),                                                   -- the meter was changed on this day: what the new one showed
  guess       boolean not null default false,                                                        -- nobody could get to it
  note        text check (length(note) <= 300),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (meter_id, on_day)
);
create table public.cp_meter_bills (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  meter_id    uuid not null references public.cp_meters(id) on delete cascade,
  from_on     date not null,
  to_on       date not null,                                                                         -- the last day the bill counts
  qty         numeric(14,3) not null check (qty > 0),
  amount      numeric(14,2) not null check (amount > 0),
  number      text check (length(number) <= 60),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (meter_id, from_on),
  check (to_on >= from_on)
);
create table public.cp_meter_charges (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  vendor_id   uuid not null references public.vendors(id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  currency    text not null,
  amount      numeric(14,2) not null check (amount > 0),
  lines       jsonb not null default '[]',                                                           -- the proof: meter, units, price as they were on the day of the charge
  claim_id    uuid references public.vendor_claims(id) on delete set null,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (project_id, vendor_id, month, currency)
);
select public.core_setup_table('cp_meters', null, null);
select public.core_setup_table('cp_readings', null, null);
select public.core_setup_table('cp_meter_bills', 'camp.charges.view', null);
select public.core_setup_table('cp_meter_charges', 'camp.charges.view', null);
alter table public.vendor_claims drop constraint vendor_claims_kind_check, add constraint vendor_claims_kind_check check (kind in ('overbilling', 'fx_difference', 'return', 'damage', 'penalty', 'advance_refund', 'camp', 'property', 'material', 'utility'));

-- Every reading as a running total in units, also over a changed meter.
create or replace function public.cp__meter_curve(p_org uuid) returns table(meter_id uuid, on_day date, total numeric, guess boolean) language sql stable security definer set search_path = public as $$
  select m.id, m.start_on, 0::numeric, false from cp_meters m where m.org_id = p_org
  union all
  select x.meter_id, x.on_day, sum((x.value - x.before) * x.factor) over (partition by x.meter_id order by x.on_day), x.guess
    from (select r.meter_id, r.on_day, r.value, r.guess, m.factor, coalesce(lag(coalesce(r.new_from, r.value)) over (partition by r.meter_id order by r.on_day), m.start_value) as before from cp_readings r join cp_meters m on m.id = r.meter_id where m.org_id = p_org) x
$$;
-- Units used in whole months. A reading in the middle of a month is shared out by days; after the last reading nothing is made up.
create or replace function public.cp__meter_use(p_org uuid, p_months date[]) returns table(meter_id uuid, month date, used numeric, until_on date, guess boolean) language sql stable security definer set search_path = public as $$
  with c as materialized (select q.meter_id, q.on_day, q.total, q.guess, lead(q.on_day) over w as next_on, lead(q.total) over w as next_total, min(q.on_day) over (partition by q.meter_id) as first_on, max(q.on_day) over (partition by q.meter_id) as last_on
                            from cp__meter_curve(p_org) q window w as (partition by q.meter_id order by q.on_day, q.total)),
    d as (select distinct g.day from unnest(p_months) x(month) cross join lateral (values (x.month), ((x.month + interval '1 month')::date)) g(day)),
    v as (select c.meter_id, d.day, max(c.first_on) as first_on, max(c.last_on) as last_on,
                 sum(case when c.next_on is null then c.total else c.total + (c.next_total - c.total) * (d.day - c.on_day)::numeric / (c.next_on - c.on_day) end) as total
            from c join d on d.day >= c.on_day and (c.next_on is null or d.day < c.next_on) group by 1, 2)
  select z.meter_id, x.month, round(z.total - coalesce(a.total, 0), 3), least(z.last_on, (x.month + interval '1 month')::date), exists (select 1 from c where c.meter_id = z.meter_id and c.guess and c.on_day > x.month and c.on_day <= (x.month + interval '1 month')::date)
    from unnest(p_months) x(month) join v z on z.day = (x.month + interval '1 month')::date left join v a on a.meter_id = z.meter_id and a.day = x.month
   where z.last_on > x.month and z.first_on < z.day
$$;
-- One month of every meter: units, against the three months before, and the price of a unit with where it comes from.
create or replace function public.cp_meter_month(p_month date) returns table(meter_id uuid, used numeric, until_on date, guess boolean, usual numeric, unit_price numeric, price_from text, amount numeric, last_on date, last_value numeric, bill_id uuid, billed numeric, counted numeric)
language sql stable security definer set search_path = public as $$
  with t as materialized (select current_org() as org, date_trunc('month', p_month)::date as m, has_perm(current_org(), 'camp.charges.view') as sees where is_active() and not core_is_external()),
    u as materialized (select q.* from t cross join lateral cp__meter_use(t.org, array[t.m, (t.m - interval '1 month')::date, (t.m - interval '2 months')::date, (t.m - interval '3 months')::date]) q),
    c as materialized (select q.*, lead(q.on_day) over w as next_on, lead(q.total) over w as next_total from t cross join lateral cp__meter_curve(t.org) q window w as (partition by q.meter_id order by q.on_day, q.total))
  select m.id, n.used, n.until_on, coalesce(n.guess, false), w.usual, p.price, p.src, round(n.used * p.price, 2), coalesce(l.on_day, m.start_on), coalesce(l.new_from, l.value, m.start_value), case when t.sees and b.hits then b.id end,
         case when t.sees and b.hits and m.main_id is null then b.qty end, round(k.units, 3)
    from t join cp_meters m on m.org_id = t.org
      left join u n on n.meter_id = m.id and n.month = t.m
      left join lateral (select round(avg(q.used), 3) as usual from u q where q.meter_id = m.id and q.month < t.m) w on true
      left join lateral (select r.on_day, r.value, r.new_from from cp_readings r where r.meter_id = m.id order by r.on_day desc limit 1) l on true
      left join lateral (select x.id, x.from_on, x.to_on, x.qty, x.amount / x.qty as price, x.to_on >= t.m as hits from cp_meter_bills x where x.meter_id = coalesce(m.main_id, m.id) and x.from_on < (t.m + interval '1 month')::date
                          order by greatest(0, least(x.to_on, (t.m + interval '1 month')::date - 1) - greatest(x.from_on, t.m) + 1) desc, x.to_on desc limit 1) b on true
      left join lateral (select case when not t.sees then null when m.price is not null then m.price else round(b.price, 4) end as price, case when not t.sees then null when m.price is not null then 'agreed' when b.id is null then null when b.hits then 'bill' else 'last' end as src) p on true
      left join lateral (select case when count(q.at) = 2 then sum(q.at * q.way) end as units                                -- our own count of the days on the bill
                           from (select v.way, case when y.next_on is not null then y.total + (y.next_total - y.total) * (v.day - y.on_day)::numeric / (y.next_on - y.on_day) when y.on_day = v.day then y.total end as at
                                   from (values (b.from_on, -1), (b.to_on + 1, 1)) v(day, way) join c y on y.meter_id = m.id and y.on_day <= v.day and (y.next_on is null or v.day < y.next_on)) q) k on t.sees and b.hits and m.main_id is null
$$;
-- What each firm owes for its meters of a month.
create or replace function public.cp_meter_firms(p_month date) returns table(project_id uuid, vendor_id uuid, currency text, amount numeric, lines jsonb, ready boolean, charge_id uuid, charged numeric, claim_id uuid, claim_status text) language sql stable security definer set search_path = public as $$
  with t as materialized (select current_org() as org, date_trunc('month', p_month)::date as m where has_perm(current_org(), 'camp.charges.view') and not core_is_external()),
    w as (select m.project_id, m.vendor_id, m.currency, coalesce(sum(q.amount), 0) as amount, jsonb_agg(jsonb_build_object('meter', m.id, 'code', m.code, 'place', m.place, 'kind', m.kind, 'used', q.used, 'price', q.unit_price, 'amount', q.amount, 'until', q.until_on) order by m.kind, m.code) as lines,
                 bool_and(coalesce(q.until_on, m.start_on) >= least((t.m + interval '1 month')::date, coalesce(m.ended_on, 'infinity'::date)) and q.unit_price is not null) and (t.m + interval '1 month')::date <= core_today() as ready
            from t cross join lateral cp_meter_month(t.m) q join cp_meters m on m.id = q.meter_id where m.vendor_id is not null and m.pays and m.start_on < (t.m + interval '1 month')::date and (m.ended_on is null or m.ended_on > t.m) group by 1, 2, 3, t.m),
    c as (select x.* from t join cp_meter_charges x on x.org_id = t.org and x.month = t.m)
  select coalesce(w.project_id, c.project_id), coalesce(w.vendor_id, c.vendor_id), coalesce(w.currency, c.currency), coalesce(w.amount, 0), coalesce(w.lines, c.lines), coalesce(w.ready, false), c.id, c.amount, c.claim_id, k.status
    from w full join c on c.project_id = w.project_id and c.vendor_id = w.vendor_id and c.currency = w.currency left join vendor_claims k on k.id = c.claim_id
$$;

create or replace function public.cp_meter_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('camp.setup.change'); v uuid := nullif(p->>'id', '')::uuid; m cp_meters; mainm cp_meters; prj uuid := nullif(p->>'project_id', '')::uuid; main uuid := nullif(p->>'main_id', '')::uuid; f numeric := coalesce(nullif(p->>'factor', '')::numeric, 1); s numeric := coalesce(nullif(p->>'start_value', '')::numeric, 0);
begin
  if v is not null then select * into m from cp_meters where id = v and org_id = o; if m.id is null then raise exception 'Record not found'; end if; prj := m.project_id; end if;
  if not exists (select 1 from projects x where x.id = prj and x.org_id = o) then raise exception 'Choose the project'; end if;
  if nullif(btrim(p->>'code'), '') is null or nullif(btrim(p->>'place'), '') is null then raise exception 'Write the number of the meter and what it feeds'; end if;
  if nullif(p->>'start_on', '') is null then raise exception 'Write from which day the meter counts'; end if;
  if exists (select 1 from cp_meters x where x.project_id = prj and lower(x.code) = lower(btrim(p->>'code')) and x.id is distinct from v) then raise exception 'This site already has a meter with this number'; end if;
  if main is not null then
    select * into mainm from cp_meters x where x.id = main and x.org_id = o;
    if mainm.id is null or mainm.project_id <> prj or mainm.kind <> (p->>'kind') then raise exception 'The main meter belongs to the same site and measures the same thing'; end if;
    if mainm.main_id is not null or exists (select 1 from cp_meters x where x.main_id = v) then raise exception 'A meter hangs behind the supplier''s meter, not behind another one'; end if;
  end if;
  if v is not null and exists (select 1 from cp_readings r where r.meter_id = v) then
    if f <> m.factor or (p->>'kind') <> m.kind then raise exception 'This meter has readings. A change of its factor would change every month before; take it off and enter a new one.'; end if;
    if (p->>'start_on')::date >= (select min(r.on_day) from cp_readings r where r.meter_id = v) or s > (select r.value from cp_readings r where r.meter_id = v order by r.on_day limit 1) then raise exception 'The start lies after the first reading'; end if;
  end if;
  if nullif(p->>'ended_on', '') is not null and (p->>'ended_on')::date < coalesce((select max(r.on_day) from cp_readings r where r.meter_id = v), (p->>'start_on')::date) then raise exception 'There are readings after this day'; end if;
  if v is null then
    insert into cp_meters(org_id, project_id, camp_id, kind, code, place, main_id, vendor_id, pays, factor, price, currency, supplier, start_on, start_value, note)
    values (o, prj, (select c.id from cp_camps c where c.id = nullif(p->>'camp_id', '')::uuid and c.org_id = o), p->>'kind', btrim(p->>'code'), btrim(p->>'place'), main, (select x.id from vendors x where x.id = nullif(p->>'vendor_id', '')::uuid and x.org_id = o), coalesce((p->>'pays')::boolean, true), f,
            nullif(p->>'price', '')::numeric, coalesce(nullif(p->>'currency', ''), 'TRY'), nullif(btrim(p->>'supplier'), ''), (p->>'start_on')::date, s, nullif(btrim(p->>'note'), '')) returning id into v;
  else
    update cp_meters set camp_id = (select c.id from cp_camps c where c.id = nullif(p->>'camp_id', '')::uuid and c.org_id = o), kind = p->>'kind', code = btrim(p->>'code'), place = btrim(p->>'place'), main_id = main, vendor_id = (select x.id from vendors x where x.id = nullif(p->>'vendor_id', '')::uuid and x.org_id = o),
           pays = coalesce((p->>'pays')::boolean, true), factor = f, price = nullif(p->>'price', '')::numeric, currency = coalesce(nullif(p->>'currency', ''), 'TRY'), supplier = nullif(btrim(p->>'supplier'), ''), start_on = (p->>'start_on')::date, start_value = s, ended_on = nullif(p->>'ended_on', '')::date, note = nullif(btrim(p->>'note'), '') where id = v;
  end if;
  return v;
end $$;
create or replace function public.cp_meter_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('camp.setup.change');
begin
  if not exists (select 1 from cp_meters where id = p_id and org_id = o) then raise exception 'Record not found'; end if;
  if exists (select 1 from cp_readings where meter_id = p_id) or exists (select 1 from cp_meter_bills where meter_id = p_id) or exists (select 1 from cp_meters where main_id = p_id) then raise exception 'This meter has readings or bills. Write the day it was taken off instead.'; end if;
  delete from cp_meters where id = p_id;
end $$;

-- The round of a day: all meters of a site in one go. A number that runs backwards or jumps is refused with the figure it is compared with.
create or replace function public.cp_meter_read(p_day date, p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('camp.meters.change'); r jsonb; m cp_meters; b_on date; b_value numeric; a_on date; a_value numeric; v numeric; nf numeric; usual numeric; per_day numeric; n int := 0;
begin
  if p_day is null then raise exception 'Choose the day of the reading'; end if;
  if p_day > core_today() then raise exception 'A reading cannot lie in the future'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    continue when nullif(btrim(coalesce(r->>'value', '')), '') is null;
    select * into m from cp_meters x where x.id = (r->>'meter')::uuid and x.org_id = o for update;
    if m.id is null then raise exception 'Record not found'; end if;
    if p_day <= m.start_on or p_day > coalesce(m.ended_on, p_day) then raise exception 'Meter % did not count on this day', m.code; end if;
    v := (r->>'value')::numeric; nf := nullif(btrim(coalesce(r->>'new_from', '')), '')::numeric;
    b_on := m.start_on; b_value := m.start_value; a_on := null; a_value := null;
    select q.on_day, coalesce(q.new_from, q.value) into b_on, b_value from cp_readings q where q.meter_id = m.id and q.on_day < p_day order by q.on_day desc limit 1;
    if not found then b_on := m.start_on; b_value := m.start_value; end if;
    select q.on_day, q.value into a_on, a_value from cp_readings q where q.meter_id = m.id and q.on_day > p_day order by q.on_day limit 1;
    if v < b_value then raise exception 'Meter % showed % on %. It cannot run backwards.', m.code, trim_scale(b_value), to_char(b_on, 'DD.MM.YYYY'); end if;
    if a_on is not null and coalesce(nf, v) > a_value then raise exception 'Meter % showed only % on %', m.code, trim_scale(a_value), to_char(a_on, 'DD.MM.YYYY'); end if;
    select (max(c.total) - min(c.total)) / nullif(max(c.on_day) - min(c.on_day), 0) into usual from cp__meter_curve(o) c where c.meter_id = m.id and c.on_day between b_on - 125 and b_on;
    per_day := (v - b_value) * m.factor / (p_day - b_on);
    if usual > 0 and per_day > usual * 5 and not coalesce((r->>'sure')::boolean, false) then raise exception 'Meter %: % a day, until now it was %. Look at the number again. If it is right, tick “The number is right”.', m.code, trim_scale(round(per_day, case when per_day < 10 then 1 else 0 end)), trim_scale(round(usual, case when usual < 10 then 1 else 0 end)); end if;
    insert into cp_readings(org_id, meter_id, on_day, value, new_from, guess, note) values (o, m.id, p_day, v, nf, coalesce((r->>'guess')::boolean, false), nullif(btrim(coalesce(r->>'note', '')), ''))
      on conflict (meter_id, on_day) do update set value = excluded.value, new_from = excluded.new_from, guess = excluded.guess, note = coalesce(excluded.note, cp_readings.note);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Enter at least one number'; end if;
  return n;
end $$;
create or replace function public.cp_meter_unread(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('camp.meters.change'); r cp_readings;
begin
  select * into r from cp_readings where id = p_id and org_id = o;
  if r.id is null then raise exception 'Record not found'; end if;
  delete from cp_readings where id = p_id;
end $$;
create or replace function public.cp_meter_bill_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('camp.charges.change'); v uuid := nullif(p->>'id', '')::uuid; m cp_meters; a date := nullif(p->>'from_on', '')::date; b date := nullif(p->>'to_on', '')::date; other text;
begin
  select * into m from cp_meters where id = nullif(p->>'meter_id', '')::uuid and org_id = o;
  if m.id is null then raise exception 'Record not found'; end if;
  if m.main_id is not null then raise exception 'The bill of the supplier belongs to the main meter'; end if;
  if a is null or b is null or b < a then raise exception 'Write the first and the last day of the bill'; end if;
  if coalesce(nullif(p->>'qty', '')::numeric, 0) <= 0 or coalesce(nullif(p->>'amount', '')::numeric, 0) <= 0 then raise exception 'Write the units and the amount of the bill'; end if;
  select to_char(x.from_on, 'DD.MM.YYYY') || ' – ' || to_char(x.to_on, 'DD.MM.YYYY') into other from cp_meter_bills x where x.meter_id = m.id and x.id is distinct from v and x.from_on <= b and x.to_on >= a limit 1;
  if other is not null then raise exception 'These days are in another bill already: %', other; end if;
  if v is null then insert into cp_meter_bills(org_id, meter_id, from_on, to_on, qty, amount, number) values (o, m.id, a, b, (p->>'qty')::numeric, (p->>'amount')::numeric, nullif(btrim(p->>'number'), '')) returning id into v;
  else update cp_meter_bills set from_on = a, to_on = b, qty = (p->>'qty')::numeric, amount = (p->>'amount')::numeric, number = nullif(btrim(p->>'number'), '') where id = v and org_id = o and meter_id = m.id; if not found then raise exception 'Record not found'; end if; end if;
  return v;
end $$;
create or replace function public.cp_meter_bill_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('camp.charges.change');
begin delete from cp_meter_bills where id = p_id and org_id = o; if not found then raise exception 'Record not found'; end if; end $$;

create or replace function public.cp_meter_charge(p_project uuid, p_vendor uuid, p_month date) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('camp.charges.change'); mon date := date_trunc('month', p_month)::date; r record; v uuid; job text; n int := 0;
begin
  select p.job_no into job from projects p where p.id = p_project and p.org_id = o;
  if job is null then raise exception 'Record not found'; end if;
  if (mon + interval '1 month')::date > core_today() then raise exception 'The month is not over yet'; end if;
  for r in select * from cp_meter_firms(mon) f where f.project_id = p_project and f.vendor_id = p_vendor and f.charge_id is null loop
    if not r.ready then raise exception 'Read the meters of this firm up to the end of the month first, and enter the bill of the supplier'; end if;
    continue when r.amount <= 0;
    insert into vendor_claims(org_id, vendor_id, kind, amount, currency, due_date, owner, notes) values (o, p_vendor, 'utility', r.amount, r.currency, core_today() + 30, auth.uid(), job || ' · ' || to_char(mon, 'MM.YYYY')) returning id into v;
    insert into cp_meter_charges(org_id, project_id, vendor_id, month, currency, amount, lines, claim_id) values (o, p_project, p_vendor, mon, r.currency, r.amount, r.lines, v);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'There is nothing to charge'; end if;
  return n;
end $$;
create or replace function public.cp_meter_charge_undo(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('camp.charges.change'); c cp_meter_charges; s text;
begin
  select * into c from cp_meter_charges where id = p_id and org_id = o;
  if c.id is null then raise exception 'Record not found'; end if;
  select status into s from vendor_claims where id = c.claim_id;
  if s is not null and s <> 'open' then raise exception 'This amount is already settled with the firm'; end if;
  delete from cp_meter_charges where id = c.id;
  delete from vendor_claims where id = c.claim_id;
end $$;

-- ───────────── 4. The lowest price of what is left to sell ─────────────
create table public.re_floors (
  building_id uuid primary key references public.re_buildings(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  share_pct   numeric(7,4) check (share_pct > 0 and share_pct <= 100),                               -- the part of the project's expected cost that belongs to this building; it follows the monthly forecast
  cost        numeric(16,2) check (cost >= 0),                                                       -- typed, when no project stands behind it
  land        numeric(16,2) not null default 0 check (land >= 0),
  other       numeric(16,2) not null default 0 check (other >= 0),
  sell_pct    numeric(5,2) not null default 0 check (sell_pct between 0 and 50),                     -- agency, title deed, advertising: a part of every price
  margin_pct  numeric(6,2) not null default 0 check (margin_pct between 0 and 500),                  -- profit wanted, of the cost
  month_cost  numeric(16,2) not null default 0 check (month_cost >= 0),                              -- every month until the last sale costs this much
  last_sale   date,
  note        text check (length(note) <= 600),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now()
);
select public.core_setup_table('re_floors', 'property.floor.view', null);
-- Sums only: who bought stays with the people who may see buyers. The flats of a landowner are not ours to sell.
create or replace function public.re_floor_facts() returns table(building_id uuid, project_id uuid, currency text, sold int, sold_amount numeric, sold_list numeric, sold_m2 numeric, left_n int, held int, left_list numeric, left_m2 numeric, no_price int, new_n int, new_amount numeric, new_m2 numeric, forecasts jsonb)
language sql stable security definer set search_path = public as $$
  with t as materialized (select current_org() as org where has_perm(current_org(), 'property.floor.view') and not core_is_external()),
    s as (select u.building_id, count(*)::int as n, sum(d.amount) as amount, sum(coalesce(d.list_amount, d.amount)) as list, sum(coalesce(u.net_m2, 0)) as m2, (count(*) filter (where d.signed_on > core_today() - 180))::int as new_n, sum(d.amount) filter (where d.signed_on > core_today() - 180) as new_amount,
                 sum(coalesce(u.net_m2, 0)) filter (where d.signed_on > core_today() - 180) as new_m2
            from t join re_deals d on d.org_id = t.org and d.kind = 'sale' and d.status = 'active' join re_units u on u.id = d.unit_id where coalesce(u.side, '') <> 'landowner' group by 1),
    l as (select u.building_id, count(*)::int as n, (count(*) filter (where h.id is not null))::int as held, sum(coalesce(u.list_price, 0)) as list, sum(coalesce(u.net_m2, 0)) as m2, (count(*) filter (where coalesce(u.list_price, 0) = 0))::int as no_price
            from t join re_units u on u.org_id = t.org and u.offer in ('sale', 'both') and coalesce(u.side, '') <> 'landowner' left join re_holds h on h.unit_id = u.id and h.closed_on is null
           where not exists (select 1 from re_deals d where d.unit_id = u.id and d.kind = 'sale' and d.status = 'active') group by 1)
  select b.id, b.project_id, b.currency, coalesce(s.n, 0), coalesce(s.amount, 0), coalesce(s.list, 0), coalesce(s.m2, 0), coalesce(l.n, 0), coalesce(l.held, 0), coalesce(l.list, 0), coalesce(l.m2, 0), coalesce(l.no_price, 0), coalesce(s.new_n, 0), coalesce(s.new_amount, 0), coalesce(s.new_m2, 0),
         (select jsonb_agg(jsonb_build_object('month', x.period, 'eac', x.eac) order by x.period desc) from (select f.period, f.eac from fin_forecast_snapshots f where f.project_id = b.project_id and f.eac is not null order by f.period desc limit 13) x)
    from t join re_buildings b on b.org_id = t.org and b.is_active left join s on s.building_id = b.id left join l on l.building_id = b.id where s.building_id is not null or l.building_id is not null
$$;
create or replace function public.re_floor_save(p_building uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('property.floor.view'); b re_buildings;
begin
  if not has_perm(o, 'property.setup.change') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select * into b from re_buildings where id = p_building and org_id = o;
  if b.id is null then raise exception 'Record not found'; end if;
  if nullif(p->>'share_pct', '') is not null and b.project_id is null then raise exception 'This building has no project. Write its cost as an amount.'; end if;
  if nullif(p->>'share_pct', '') is null and nullif(p->>'cost', '') is null then raise exception 'Write the share of the project''s cost, or the cost itself'; end if;
  insert into re_floors(building_id, org_id, share_pct, cost, land, other, sell_pct, margin_pct, month_cost, last_sale, note)
  values (b.id, o, nullif(p->>'share_pct', '')::numeric, case when nullif(p->>'share_pct', '') is null then nullif(p->>'cost', '')::numeric end, coalesce(nullif(p->>'land', '')::numeric, 0), coalesce(nullif(p->>'other', '')::numeric, 0), coalesce(nullif(p->>'sell_pct', '')::numeric, 0),
          coalesce(nullif(p->>'margin_pct', '')::numeric, 0), coalesce(nullif(p->>'month_cost', '')::numeric, 0), nullif(p->>'last_sale', '')::date, nullif(btrim(p->>'note'), ''))
  on conflict (building_id) do update set share_pct = excluded.share_pct, cost = excluded.cost, land = excluded.land, other = excluded.other, sell_pct = excluded.sell_pct, margin_pct = excluded.margin_pct, month_cost = excluded.month_cost, last_sale = excluded.last_sale, note = excluded.note;
end $$;

-- ───────────── 5. Subscriptions ─────────────
create table public.it_subs (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  name        text not null check (length(btrim(name)) between 2 and 120),
  supplier    text check (length(supplier) <= 120),
  vendor_id   uuid references public.vendors(id) on delete set null,
  use_for     text check (length(use_for) <= 200),
  per         text not null check (per in ('seat', 'whole')),                                         -- paid for every person, or once for the company
  seats       int check (seats between 1 and 100000),
  price       numeric(14,2) not null check (price >= 0),
  every       text not null check (every in ('month', 'year')),
  currency    text not null check (currency ~ '^[A-Z]{3}$'),
  owner_id    uuid references auth.users(id) on delete set null,
  renews_on   date not null,
  months      int not null default 12 check (months between 1 and 60),
  notice_days int not null default 30 check (notice_days between 0 and 365),                         -- so many days before the renewal it has to be cancelled
  self_renews boolean not null default true,
  next_step   text check (next_step in ('keep', 'fewer', 'end')),
  next_seats  int check (next_seats >= 1),
  next_why    text check (length(next_why) <= 400),
  decided_on  date,
  decided_by  uuid references auth.users(id) on delete set null,
  used_on     date,                                                                                  -- the day of the last list of sign-ins that was read in
  ended_on    date,
  note        text check (length(note) <= 600),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (org_id, name),
  check (per = 'whole' or seats is not null)
);
create table public.it_sub_people (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  sub_id      uuid not null references public.it_subs(id) on delete cascade,
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  since       date not null default public.core_today(),
  last_used   date,
  back_on     date,                                                                                  -- the seat was taken back
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (sub_id, employee_id)
);
-- What happened at each renewal, also when it renewed itself because nobody had said a word.
create table public.it_sub_turns (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  sub_id      uuid not null references public.it_subs(id) on delete cascade,
  on_day      date not null,
  what        text not null check (what in ('keep', 'fewer', 'end', 'self', 'ran_out')),
  seats       int,
  yearly      numeric(16,2),
  why         text,
  by_user     uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
select public.core_setup_table('it_subs', 'it.subs.view', null);
select public.core_setup_table('it_sub_people', 'it.subs.view', null);
select public.core_setup_table('it_sub_turns', 'it.subs.view', null);

create or replace function public.it__sub_seats(p_org uuid) returns table(sub_id uuid, seat_id uuid, employee_id uuid, name text, reg_no text, title text, email text, project_id uuid, since date, last_used date, gone_on date, idle boolean) language sql stable security definer set search_path = public as $$
  select s.id, p.id, e.id, btrim(e.first_name || ' ' || e.last_name), e.reg_no, e.title, e.email, e.project_id, p.since, p.last_used, case when e.end_date < core_today() then e.end_date end,
         s.used_on is not null and coalesce(e.end_date >= core_today(), true) and p.since < s.used_on - 30 and coalesce(p.last_used, p.since) < s.used_on - 60
    from it_subs s join it_sub_people p on p.sub_id = s.id and p.back_on is null join hr_employees e on e.id = p.employee_id where s.org_id = p_org and s.ended_on is null
$$;
create or replace function public.it_sub_counts() returns table(sub_id uuid, people int, gone int, idle int) language sql stable security definer set search_path = public as $$
  select x.sub_id, count(*)::int, count(x.gone_on)::int, (count(*) filter (where x.idle))::int from it__sub_seats(current_org()) x where (select has_perm(current_org(), 'it.subs.view')) and not (select core_is_external()) group by 1
$$;
create or replace function public.it_sub_seats(p_sub uuid) returns table(seat_id uuid, employee_id uuid, name text, reg_no text, title text, project_id uuid, since date, last_used date, gone_on date, idle boolean) language sql stable security definer set search_path = public as $$
  select x.seat_id, x.employee_id, x.name, x.reg_no, x.title, x.project_id, x.since, x.last_used, x.gone_on, x.idle from it__sub_seats(current_org()) x
   where x.sub_id = p_sub and (select has_perm(current_org(), 'it.subs.view')) and not (select core_is_external()) order by x.gone_on is null, not x.idle, x.name, x.seat_id
$$;
create or replace function public.it_sub_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('it.subs.change'); v uuid := nullif(p->>'id', '')::uuid; s it_subs; n int; want int := nullif(p->>'seats', '')::int;
begin
  if nullif(btrim(p->>'name'), '') is null then raise exception 'Write a name'; end if;
  if exists (select 1 from it_subs x where x.org_id = o and lower(x.name) = lower(btrim(p->>'name')) and x.id is distinct from v) then raise exception 'There is a subscription with this name already'; end if;
  if nullif(p->>'price', '') is null then raise exception 'Write the price'; end if;
  if nullif(p->>'renews_on', '') is null then raise exception 'Write the day on which it renews'; end if;
  if (p->>'per') = 'seat' and want is null then raise exception 'Write how many seats were bought'; end if;
  if v is not null then
    select * into s from it_subs x where x.id = v and x.org_id = o; if s.id is null then raise exception 'Record not found'; end if;
    select count(*) into n from it_sub_people q where q.sub_id = v and q.back_on is null;
    if (p->>'per') = 'seat' and want < n then raise exception '% people hold a seat. Take seats back first.', n; end if;
    update it_subs set name = btrim(p->>'name'), supplier = nullif(btrim(p->>'supplier'), ''), vendor_id = (select x.id from vendors x where x.id = nullif(p->>'vendor_id', '')::uuid and x.org_id = o), use_for = nullif(btrim(p->>'use_for'), ''), per = p->>'per', seats = case when (p->>'per') = 'seat' then want end,
           price = (p->>'price')::numeric, every = p->>'every', currency = p->>'currency', owner_id = (select x.user_id from org_members x where x.org_id = o and x.user_id = nullif(p->>'owner_id', '')::uuid), renews_on = (p->>'renews_on')::date, months = coalesce(nullif(p->>'months', '')::int, 12), notice_days = coalesce(nullif(p->>'notice_days', '')::int, 0),
           self_renews = coalesce((p->>'self_renews')::boolean, false), note = nullif(btrim(p->>'note'), '') where id = v;
  else
    if (p->>'renews_on')::date <= core_today() then raise exception 'The next renewal lies in the past'; end if;
    insert into it_subs(org_id, name, supplier, vendor_id, use_for, per, seats, price, every, currency, owner_id, renews_on, months, notice_days, self_renews, note)
    values (o, btrim(p->>'name'), nullif(btrim(p->>'supplier'), ''), (select x.id from vendors x where x.id = nullif(p->>'vendor_id', '')::uuid and x.org_id = o), nullif(btrim(p->>'use_for'), ''), p->>'per', case when (p->>'per') = 'seat' then want end, (p->>'price')::numeric, p->>'every', p->>'currency',
            coalesce((select x.user_id from org_members x where x.org_id = o and x.user_id = nullif(p->>'owner_id', '')::uuid), auth.uid()), (p->>'renews_on')::date, coalesce(nullif(p->>'months', '')::int, 12), coalesce(nullif(p->>'notice_days', '')::int, 0), coalesce((p->>'self_renews')::boolean, false), nullif(btrim(p->>'note'), '')) returning id into v;
  end if;
  return v;
end $$;
create or replace function public.it_sub_give(p_sub uuid, p_people uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('it.subs.change'); s it_subs; n int; have int;
begin
  select * into s from it_subs where id = p_sub and org_id = o for update;
  if s.id is null or s.ended_on is not null then raise exception 'Record not found'; end if;
  if s.per <> 'seat' then raise exception 'This one is not paid by the seat'; end if;
  select count(*) into have from it_sub_people q where q.sub_id = s.id and q.back_on is null;
  select count(*) into n from hr_employees e where e.org_id = o and e.id = any(p_people) and (e.end_date is null or e.end_date >= core_today()) and not exists (select 1 from it_sub_people q where q.sub_id = s.id and q.employee_id = e.id and q.back_on is null);
  if n = 0 then raise exception 'Choose at least one person without a seat'; end if;
  if have + n > s.seats then raise exception 'Only % of % seats are free. Take seats back first, or buy more.', greatest(0, s.seats - have), s.seats; end if;
  insert into it_sub_people(org_id, sub_id, employee_id) select o, s.id, e.id from hr_employees e where e.org_id = o and e.id = any(p_people) and (e.end_date is null or e.end_date >= core_today())
    on conflict (sub_id, employee_id) do update set since = core_today(), last_used = null, back_on = null where it_sub_people.back_on is not null;
  return n;
end $$;
-- Seats back: the chosen ones, or without a choice all of people who have left the company.
create or replace function public.it_sub_take(p_sub uuid, p_seats uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('it.subs.change'); n int;
begin
  update it_sub_people q set back_on = core_today() from hr_employees e where e.id = q.employee_id and q.org_id = o and q.back_on is null and (p_sub is null or q.sub_id = p_sub) and (q.id = any(p_seats) or p_seats is null and e.end_date < core_today());
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No seat to take back'; end if;
  return n;
end $$;
-- The list of sign-ins from the supplier's own page: who used it last, and when. People are found by e-mail, number or name.
create or replace function public.it_sub_used(p_sub uuid, p_day date, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('it.subs.change'); n int; others jsonb;
begin
  if not exists (select 1 from it_subs s where s.id = p_sub and s.org_id = o and s.ended_on is null) then raise exception 'Record not found'; end if;
  if p_day is null or p_day > core_today() then raise exception 'The day of the list lies in the future'; end if;
  -- a name that two holders share is not used to find anybody
  with f as (select core_plain(x->>'who') as who, min(btrim(x->>'who')) as shown, max(nullif(x->>'on', '')::date) as on_day from jsonb_array_elements(coalesce(p_rows, '[]')) x where core_plain(x->>'who') <> '' group by 1),
    h as (select q.id, core_plain(coalesce(e.email, u.email)) as mail, core_plain(e.reg_no) as reg, core_plain(e.first_name || ' ' || e.last_name) as name, count(*) over (partition by core_plain(e.first_name || ' ' || e.last_name)) as twins
            from it_sub_people q join hr_employees e on e.id = q.employee_id left join profiles u on u.id = e.user_id where q.sub_id = p_sub and q.back_on is null),
    k as materialized (select h.id, f.who, f.on_day from h join f on f.who = h.mail or f.who = h.reg or f.who = h.name and h.twins = 1),
    w as (update it_sub_people q set last_used = case when z.on_day is null then q.last_used else greatest(q.last_used, least(z.on_day, p_day)) end from (select k.id, max(k.on_day) as on_day from k group by 1) z where q.id = z.id returning q.id)
  select (select count(*) from w), (select coalesce(jsonb_agg(f.shown order by f.shown), '[]') from f where not exists (select 1 from k where k.who = f.who)) into n, others;
  if n = 0 then raise exception 'Nobody in this list holds a seat here. The first column must be the e-mail, the number or the name.'; end if;
  update it_subs set used_on = greatest(used_on, p_day) where id = p_sub;
  return jsonb_build_object('found', n, 'others', others);
end $$;
create or replace function public.it_sub_decide(p_sub uuid, p_what text, p_seats int, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('it.subs.change'); s it_subs;
begin
  select * into s from it_subs where id = p_sub and org_id = o and ended_on is null;
  if s.id is null then raise exception 'Record not found'; end if;
  if p_what is not null and p_what not in ('keep', 'fewer', 'end') then raise exception 'Unknown result'; end if;
  if p_what = 'fewer' and (s.per <> 'seat' or coalesce(p_seats, 0) < 1 or p_seats >= s.seats) then raise exception 'Write a number of seats below today''s'; end if;
  update it_subs set next_step = p_what, next_seats = case when p_what = 'fewer' then p_seats end, next_why = case when p_what is null then null else nullif(btrim(coalesce(p_why, '')), '') end, decided_on = case when p_what is null then null else core_today() end, decided_by = case when p_what is null then null else auth.uid() end where id = s.id;
end $$;
-- Every morning: what renewed yesterday moves on by its term. Without a word it renews itself, and that is written down.
create or replace function public.it_sub_turn() returns int language plpgsql security definer set search_path = public as $$
declare s it_subs; n int := 0; w text; seats_now int;
begin
  for s in select * from it_subs x where x.ended_on is null and x.renews_on <= core_today() order by x.renews_on, x.id loop
    w := coalesce(s.next_step, case when s.self_renews then 'self' else 'ran_out' end);
    seats_now := case when w = 'fewer' then s.next_seats else s.seats end;
    insert into it_sub_turns(org_id, sub_id, on_day, what, seats, yearly, why, by_user) values (s.org_id, s.id, s.renews_on, w, seats_now, s.price * case when s.every = 'month' then 12 else 1 end * case when s.per = 'seat' then seats_now else 1 end, s.next_why, s.decided_by);
    if w in ('end', 'ran_out') then update it_subs set ended_on = s.renews_on where id = s.id;
    else update it_subs set renews_on = (s.renews_on + make_interval(months => s.months * (1 + case when s.renews_on + make_interval(months => s.months) <= core_today() then floor(extract(epoch from (core_today()::timestamp - s.renews_on::timestamp)) / 86400 / 30.44 / s.months)::int else 0 end)))::date, seats = seats_now, next_step = null, next_seats = null, next_why = null, decided_on = null, decided_by = null where id = s.id; end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ───────────── Files, reminders, rights ─────────────
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := $a$when 'dc_read' then 'dokuman.reads.change'$a$; begin
  if position('cp_meter' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
    execute replace(d, a, a || $q$ when 'cp_meter' then 'camp.meters.change' when 'it_sub' then 'it.subs.change'$q$);
  end if;
end $do$;
create or replace function public.rp_gap_remind() returns int language plpgsql security definer set search_path = public as $$
declare r record; today date := core_today(); first date := date_trunc('month', core_today())::date; n int := 0; k int;
begin
  for r in
    -- the round of the month: whoever read the meters of a site last
    select distinct on (m.project_id) m.org_id, x.created_by as who, 'camp' as module, 'Read the meters: ' || p.name as title, '/app/camp/meters?p=' || m.project_id as link, 'meters:' || m.project_id || ':' || first as rec
      from cp_meters m join projects p on p.id = m.project_id join cp_readings x on x.meter_id = m.id where m.ended_on is null and today between first and first + 9 and not exists (select 1 from cp_readings y join cp_meters z on z.id = y.meter_id where z.project_id = m.project_id and y.on_day >= first - 2) order by m.project_id, x.on_day desc, x.id loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = r.module and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  for r in
    select s.org_id, s.owner_id as who, 'it' as module, 'Decide on the renewal: ' || s.name as title, '/app/it/subscriptions?id=' || s.id as link, 'sub:' || s.id || ':' || s.renews_on || ':' || case when s.renews_on - s.notice_days <= today + 7 then 'last' else 'first' end as rec
      from it_subs s where s.ended_on is null and s.next_step is null and s.renews_on - s.notice_days between today and today + 30
    union all select c.org_id, coalesce(c.verified_by, c.created_by), 'qaqc', 'Did the correction hold? ' || c.number, '/app/qaqc/effects?id=' || c.id, 'effect:' || c.id from ncr c where c.status = 'closed' and c.effectiveness_result is null and c.effectiveness_due between today - 3 and today loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = r.module and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname in ('it-sub-turn', 'rp-gap-remind');
    perform cron.schedule('it-sub-turn', '2 3 * * *', 'select public.it_sub_turn()');
    perform cron.schedule('rp-gap-remind', '10 6 * * *', 'select public.rp_gap_remind()');
  end if;
end $$;

revoke all on function public.pl_moved(), public.pl__then(uuid, date), public.cp__meter_curve(uuid), public.cp__meter_use(uuid, date[]), public.it__sub_seats(uuid), public.it_sub_turn(), public.rp_gap_remind() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('pl_finish_on', 'pl_moved_list', 'rp_word_save', 'qc_effects', 'qc_effect_save', 'cp_meter_month', 'cp_meter_firms', 'cp_meter_save', 'cp_meter_drop', 'cp_meter_read', 'cp_meter_unread', 'cp_meter_bill_save', 'cp_meter_bill_drop', 'cp_meter_charge', 'cp_meter_charge_undo',
      're_floor_facts', 're_floor_save', 'it_sub_counts', 'it_sub_seats', 'it_sub_save', 'it_sub_give', 'it_sub_take', 'it_sub_used', 'it_sub_decide') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0169_management_gaps') on conflict do nothing;
