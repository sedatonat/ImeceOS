-- Six gaps around people. The plan of tomorrow for a site, with its clashes. Who needs which paper, and the day of the training. Who goes home when, and is the
-- permit still good on the way back. What we would owe our people if they left today. The same day counted four ways. Who read the paper that changed.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('saha.day_plan.change', 'saha', 'Tomorrow on site: write and send the plan', 'Yarının planı: yaz ve gönder'),
  ('saha.man_days.change', 'saha', 'Man-days: gate book and the lists of the firms', 'Adam-gün: kapı defteri ve firmaların listeleri'),
  ('hr.papers.change', 'hr', 'Training table: which job needs which paper', 'Eğitim tablosu: hangi iş hangi belgeyi ister'),
  ('hr.trainings.change', 'hr', 'Training table: plan trainings and enter the papers', 'Eğitim tablosu: eğitim planla, belgeleri işle'),
  ('hr.trips.change', 'hr', 'Rotation: journeys home and permit renewals', 'Rotasyon: izin yolculukları ve belge yenileme'),
  ('dokuman.reads.change', 'dokuman', 'Read and understood: who has to read a document', 'Okudum, anladım: belgeyi kim okuyacak')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := $a$'warehouse.handed.change') and a.code = 'standard'$a$; begin
  if position('saha.day_plan.change' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
    execute replace(d, a, $b$'warehouse.handed.change', 'saha.day_plan.change', 'saha.man_days.change', 'dokuman.reads.change') and a.code = 'standard' or k.key in ('hr.papers.change', 'hr.trainings.change', 'hr.trips.change') and a.code = 'hr_staff'$b$);
  end if;
end $do$;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, k.key from public.access_profiles a cross join (values ('saha.day_plan.change'), ('saha.man_days.change'), ('dokuman.reads.change')) k(key) where a.is_system and a.code in ('org_admin', 'standard')
  union all select a.org_id, a.id, k.key from public.access_profiles a cross join (values ('hr.papers.change'), ('hr.trainings.change'), ('hr.trips.change')) k(key)
   where a.is_system and a.code = 'org_admin' or exists (select 1 from public.profile_permissions p where p.profile_id = a.id and p.permission = 'hr.employees.change')
on conflict do nothing;

-- ───────────── 1. Tomorrow on site ─────────────
create table public.st_day_plans (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  day         date not null,
  note        text check (length(note) <= 1000),
  sent_at     timestamptz,                                                                           -- the crews were told; a change after this takes it back
  sent_by     uuid references auth.users(id) on delete set null,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (project_id, day)
);
create table public.st_day_plan_lines (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  plan_id     uuid not null references public.st_day_plans(id) on delete cascade,
  sort        int not null default 0,
  crew        text not null check (length(btrim(crew)) between 1 and 120),
  vendor_id   uuid references public.vendors(id) on delete set null,
  people      int not null default 0 check (people between 0 and 2000),
  work        text check (length(work) <= 200),
  place       text check (length(place) <= 120),
  activity_id uuid references public.pl_activities(id) on delete set null,
  from_time   time,
  to_time     time,
  permit      text check (permit in ('hot', 'height', 'confined', 'excavation', 'electrical', 'lifting', 'general')),
  asset_ids   uuid[] not null default '{}' check (cardinality(asset_ids) <= 12),
  check (from_time is null or to_time is null or to_time > from_time)
);
select public.core_setup_table('st_day_plans', null, null);
select public.core_setup_table('st_day_plan_lines', null, null);

-- The next day a site works: Saturdays count, Sundays and full holidays do not.
create or replace function public.st_next_day(p_day date) returns date language sql stable security definer set search_path = public as $$
  select g.d::date from generate_series(p_day + 1, p_day + 21, interval '1 day') g(d)
   where extract(isodow from g.d) < 7 and not exists (select 1 from hr_holidays h where h.org_id = current_org() and h.day = g.d::date and not h.half_day) order by 1 limit 1
$$;
create or replace function public.st__project(p_project uuid) returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not is_active() or core_is_external() or not exists (select 1 from projects p where p.id = p_project and p.org_id = current_org()) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  return current_org();
end $$;

-- Everything the site already knows about a day: the crews of the last days, machines and their faults, pours, loads, vehicles, inspections, permits, people on leave, work that waits.
create or replace function public.st_day_facts(p_project uuid, p_day date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o uuid := st__project(p_project); last date; job text;
begin
  select p.job_no into job from projects p where p.id = p_project;
  select max(t.work_date) into last from timesheets t where t.project_id = p_project and t.org_id = o and t.work_date between p_day - 14 and p_day - 1;
  return jsonb_build_object(
    'last', last,
    'holiday', (select h.name from hr_holidays h where h.org_id = o and h.day = p_day and not h.half_day limit 1),
    'crews', (select coalesce(jsonb_agg(to_jsonb(x) order by x.firm nulls first, x.crew), '[]') from (
        select t.crew, max(t.trade) as trade, max(v.name) as firm, (array_agg(t.vendor_id order by t.work_date desc))[1] as vendor_id, coalesce(sum(t.headcount) filter (where t.work_date = last), 0)::int as people,
               (array_agg(t.wps_code order by t.work_date desc, t.headcount desc))[1] as wps, max(t.work_date) as seen
          from timesheets t left join vendors v on v.id = t.vendor_id
         where t.project_id = p_project and t.org_id = o and t.work_date between p_day - 7 and p_day - 1 and t.crew is not null group by t.crew) x),
    'came', (select coalesce(jsonb_object_agg(x.crew, x.people), '{}') from (select t.crew, sum(t.headcount)::int as people from timesheets t where t.project_id = p_project and t.org_id = o and t.work_date = p_day and t.crew is not null group by t.crew) x),
    'machines', (select coalesce(jsonb_agg(to_jsonb(x) order by x.name), '[]') from (
        select a.id, a.code, a.name, a.class_code, a.plate, w.number as fault, w.title as fault_text, w.id as fault_id, i.next_due as check_due
          from eq_assets a
          left join lateral (select w.id, w.number, w.title from eq_work_orders w where w.asset_id = a.id and w.status in ('OPEN', 'IN_PROGRESS', 'WAIT_PARTS') and w.kind <> 'PM' order by w.opened_at desc limit 1) w on true
          left join lateral (select max(i.next_due) as next_due from eq_inspections i where i.asset_id = a.id) i on true
         where a.project_id = p_project and a.org_id = o and a.status not in ('RETIRED', 'SOLD', 'SCRAPPED')) x),
    'pours', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at, x.number), '[]') from (select c.id, c.number, c.planned_time as at, c.crew, c.element, c.location, c.grade, c.qty_ordered as qty from concrete_orders c where c.project_id = p_project and c.org_id = o and c.pour_date = p_day and c.status <> 'cancelled') x),
    'loads', (select coalesce(jsonb_agg(to_jsonb(x) order by x.number), '[]') from (select l.id, l.number, l.plate, l.arrived_on from fb_loads l where l.project_id = p_project and l.org_id = o and l.planned_on = p_day) x),
    'trips', (select coalesce(jsonb_agg(to_jsonb(x) order by x.code), '[]') from (select t.code, t.vehicle_id as plate, t.status, t.load_type from lg_trip t where t.project_code = job and t.org_id = o and t.status not in ('UNLOADED', 'CANCELLED') and coalesce(t.slot_day, (t.eta_system at time zone 'Europe/Istanbul')::date) = p_day) x),
    'checks', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at, x.number), '[]') from (select i.id, i.number, i.title, i.planned_at as at, i.location_text as location from qc_inspections i where i.project_id = p_project and i.org_id = o and (i.planned_at at time zone 'Europe/Istanbul')::date = p_day and i.status not in ('CLOSED', 'CANCELLED')) x),
    'permits', (select coalesce(jsonb_agg(to_jsonb(x) order by x.number), '[]') from (select w.id, w.number, w.permit_type as kind, w.location from work_permits w where w.project_id = p_project and w.org_id = o and w.status = 'open' and w.valid_from < ((p_day + 1)::timestamp at time zone 'Europe/Istanbul') and w.valid_to > (p_day::timestamp at time zone 'Europe/Istanbul')) x),
    'away', (select count(distinct l.employee_id) from hr_leaves l join hr_employees e on e.id = l.employee_id where e.project_id = p_project and e.org_id = o and l.status = 'approved' and p_day between l.start_date and l.end_date),
    'works', (select coalesce(jsonb_agg(to_jsonb(x) order by x.code), '[]') from (
        select a.id, a.code, a.name, a.wps_code as wps, (select array_agg(k.kind order by k.kind) from pl_constraints k where k.activity_id = a.id and k.status = 'open') as waits
          from pl_activities a join pl_schedules s on s.id = a.schedule_id where s.project_id = p_project and a.org_id = o and a.start_date <= p_day + 3 and (a.finish_date >= p_day or coalesce(a.progress, 0) < 100) and coalesce(a.progress, 0) < 100 limit 200) x));
end $$;

-- All rows of the day at once. A saved plan that had been sent has to be sent again.
create or replace function public.st_day_plan_save(p_project uuid, p_day date, p_note text, p_lines jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('saha.day_plan.change'); v uuid; r jsonb; i int := 0; ids uuid[];
begin
  perform st__project(p_project);
  if p_day < core_today() then raise exception 'A day that is over cannot be planned'; end if;
  if p_day > core_today() + 30 then raise exception 'The plan of a day is written at most 30 days ahead'; end if;
  insert into st_day_plans(org_id, project_id, day, note) values (o, p_project, p_day, nullif(btrim(p_note), ''))
    on conflict (project_id, day) do update set note = excluded.note, sent_at = null, sent_by = null returning id into v;
  delete from st_day_plan_lines where plan_id = v;
  for r in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    continue when nullif(btrim(r->>'crew'), '') is null;
    i := i + 1; if i > 80 then raise exception 'A plan holds at most 80 rows'; end if;
    select coalesce(array_agg(distinct a.id), '{}') into ids from eq_assets a where a.org_id = o and a.project_id = p_project and a.id::text in (select jsonb_array_elements_text(case when jsonb_typeof(r->'assets') = 'array' then r->'assets' else '[]' end));
    insert into st_day_plan_lines(org_id, plan_id, sort, crew, vendor_id, people, work, place, activity_id, from_time, to_time, permit, asset_ids)
    values (o, v, i, btrim(r->>'crew'), (select c.vendor_id from st_crews c where c.project_id = p_project and c.crew = btrim(r->>'crew')), coalesce((r->>'people')::int, 0), nullif(btrim(r->>'work'), ''), nullif(btrim(r->>'place'), ''),
            (select a.id from pl_activities a join pl_schedules s on s.id = a.schedule_id where a.id = nullif(r->>'activity', '')::uuid and s.project_id = p_project and a.org_id = o), nullif(r->>'from', '')::time, nullif(r->>'to', '')::time, nullif(r->>'permit', ''), ids);
  end loop;
  return v;
end $$;
create or replace function public.st_day_plan_send(p_project uuid, p_day date) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('saha.day_plan.change'); v uuid;
begin
  select p.id into v from st_day_plans p where p.org_id = o and p.project_id = p_project and p.day = p_day and exists (select 1 from st_day_plan_lines l where l.plan_id = p.id);
  if v is null then raise exception 'Write the plan first'; end if;
  update st_day_plans set sent_at = now(), sent_by = auth.uid() where id = v;
end $$;
-- The sites side by side: is the plan of the day there, was it sent, how many came the last time against the plan.
create or replace function public.st_day_sites(p_day date) returns table(project_id uuid, plan_id uuid, sent_at timestamptz, crews int, people int, known_crews int, known_people int, last_day date) language sql stable security definer set search_path = public as $$
  with t as (select t.project_id, t.crew, t.work_date, sum(t.headcount)::int as people from timesheets t where t.org_id = current_org() and t.work_date between p_day - 7 and p_day - 1 and t.crew is not null group by 1, 2, 3),
       d as (select t.project_id, max(t.work_date) as last from t group by 1),
       k as (select t.project_id, count(distinct t.crew)::int as crews, coalesce(sum(t.people) filter (where t.work_date = d.last), 0)::int as people, max(d.last) as last from t join d on d.project_id = t.project_id group by 1)
  select p.id, x.id, x.sent_at, coalesce(l.crews, 0), coalesce(l.people, 0), coalesce(k.crews, 0), coalesce(k.people, 0), k.last
    from projects p left join k on k.project_id = p.id left join st_day_plans x on x.project_id = p.id and x.day = p_day
    left join lateral (select count(distinct l.crew) filter (where l.people > 0)::int as crews, sum(l.people)::int as people from st_day_plan_lines l where l.plan_id = x.id) l on true
   where p.org_id = current_org() and p.is_active and (select is_active()) and not (select core_is_external()) and (k.last >= p_day - 5 or x.id is not null)
$$;

-- ───────────── 2. Papers and trainings ─────────────
create table public.hr_papers (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  name        text not null check (length(btrim(name)) between 2 and 120),                           -- the same name as on the papers of the personnel card
  kind        text not null default 'training' check (kind in ('training', 'office')),               -- we can hold a training for it, or an office gives it
  months      int check (months between 1 and 240),                                                  -- how long it is good for; empty = for good
  lead_days   int not null default 60 check (lead_days between 0 and 365),                           -- how early the renewal starts
  scope       text not null default 'titles' check (scope in ('all', 'titles', 'holders')),          -- everybody, these jobs, or whoever has one on file (a work permit)
  titles      text[] not null default '{}',
  is_active   boolean not null default true,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);
create table public.hr_paper_exempt (
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  paper_id    uuid not null references public.hr_papers(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  why         text not null check (length(btrim(why)) between 3 and 300),
  until       date,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (employee_id, paper_id)
);
create table public.hr_trainings (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  paper_id    uuid not null references public.hr_papers(id) on delete cascade,
  project_id  uuid references public.projects(id) on delete set null,
  day         date not null,
  place       text check (length(place) <= 120),
  trainer     text check (length(trainer) <= 120),
  seats       int check (seats between 1 and 1000),
  note        text check (length(note) <= 500),
  held_on     date,                                                                                  -- took place, the papers are entered
  dropped_on  date,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  check (held_on is null or dropped_on is null)
);
create table public.hr_training_people (
  training_id    uuid not null references public.hr_trainings(id) on delete cascade,
  employee_id    uuid not null references public.hr_employees(id) on delete cascade,
  org_id         uuid not null default public.current_org() references public.organizations(id),
  came           boolean,
  certificate_id uuid references public.hr_certificates(id) on delete set null,
  primary key (training_id, employee_id)
);
-- A paper that is being renewed at an office: asked when, expected when.
create table public.hr_renewals (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  paper_id    uuid not null references public.hr_papers(id) on delete cascade,
  asked_on    date not null,
  expected_on date,
  office      text check (length(office) <= 160),
  ref         text check (length(ref) <= 60),
  done_on     date,                                                                                  -- the new paper is on the card
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  check (expected_on is null or expected_on >= asked_on)
);
create unique index hr_renewals_one on public.hr_renewals(employee_id, paper_id) where done_on is null;
select public.core_setup_table('hr_papers', '(select public.has_perm(public.current_org(), ''hr.employees.view''))', 'hr.papers.change');
select public.core_setup_table('hr_paper_exempt', 'hr.employees.view', null);
select public.core_setup_table('hr_trainings', 'hr.employees.view', null);
select public.core_setup_table('hr_training_people', 'hr.employees.view', null);
select public.core_setup_table('hr_renewals', 'hr.employees.view', null);

-- Who needs which paper, and how it stands today. The newest paper of a name counts.
create or replace function public.hr__paper_state(o uuid) returns table(employee_id uuid, project_id uuid, title text, paper_id uuid, state text, until date, booked_on date, booked_id uuid, asked_on date, expected_on date)
language sql stable security definer set search_path = public as $$
  with e as materialized (select e.id, e.project_id, e.title from hr_employees e where e.org_id = o and e.exit_completed_at is null and (e.end_date is null or e.end_date >= core_today())),
       c as materialized (select c.employee_id, p.id as paper_id, case when bool_or(c.expires_on is null) then 'infinity'::date else max(c.expires_on) end as until
                            from hr_certificates c join hr_papers p on p.org_id = o and p.is_active and lower(btrim(p.name)) = lower(btrim(c.name)) where c.org_id = o group by 1, 2),
       n as (select e.id, e.project_id, e.title, p.id as paper_id, p.lead_days from e join hr_papers p on p.org_id = o and p.is_active and (p.scope = 'all' or (p.scope = 'titles' and e.title = any(p.titles)))
             union all select e.id, e.project_id, e.title, p.id, p.lead_days from c join hr_papers p on p.id = c.paper_id and p.scope = 'holders' join e on e.id = c.employee_id)
  select n.id, n.project_id, n.title, n.paper_id,
         case when x.employee_id is not null then 'exempt' when c.until is null then 'missing' when c.until < core_today() then 'expired' when c.until <= core_today() + n.lead_days then 'soon' else 'ok' end,
         case when c.until = 'infinity' then null else c.until end, b.day, b.id, r.asked_on, r.expected_on
    from n left join c on c.employee_id = n.id and c.paper_id = n.paper_id
    left join hr_paper_exempt x on x.employee_id = n.id and x.paper_id = n.paper_id and (x.until is null or x.until >= core_today())
    left join lateral (select t.day, t.id from hr_training_people q join hr_trainings t on t.id = q.training_id where q.employee_id = n.id and t.paper_id = n.paper_id and t.held_on is null and t.dropped_on is null order by t.day limit 1) b on true
    left join hr_renewals r on r.employee_id = n.id and r.paper_id = n.paper_id and r.done_on is null
$$;
create or replace function public.hr_paper_gaps() returns table(project_id uuid, paper_id uuid, need int, ok int, soon int, expired int, missing int, exempt int, booked int) language sql stable security definer set search_path = public as $$
  select s.project_id, s.paper_id, count(*)::int, count(*) filter (where s.state = 'ok')::int, count(*) filter (where s.state = 'soon')::int, count(*) filter (where s.state = 'expired')::int, count(*) filter (where s.state = 'missing')::int,
         count(*) filter (where s.state = 'exempt')::int, count(*) filter (where s.state in ('soon', 'expired', 'missing') and (s.booked_on is not null or s.asked_on is not null))::int
    from hr__paper_state(core_may('hr.employees.view')) s group by 1, 2
$$;
-- The people of one site (or of the head office), a cell for every paper; whoever has the most gaps stands first.
create or replace function public.hr_paper_people(p_project uuid, p_paper uuid default null, p_gaps boolean default true) returns table(employee_id uuid, name text, reg_no text, title text, gaps int, cells jsonb)
language sql stable security definer set search_path = public as $$
  select s.employee_id, btrim(e.first_name || ' ' || e.last_name), e.reg_no, e.title, count(*) filter (where s.state in ('expired', 'missing'))::int,
         jsonb_agg(jsonb_build_object('paper', s.paper_id, 'state', s.state, 'until', s.until, 'booked', s.booked_on, 'training', s.booked_id, 'asked', s.asked_on, 'expected', s.expected_on))
    from hr__paper_state(core_may('hr.employees.view')) s join hr_employees e on e.id = s.employee_id
   where s.project_id is not distinct from p_project group by s.employee_id, e.first_name, e.last_name, e.reg_no, e.title
  having (not p_gaps or bool_or(s.state in ('expired', 'missing', 'soon') and (p_paper is null or s.paper_id = p_paper))) and (p_paper is null or bool_or(s.paper_id = p_paper))
   order by 5 desc, min(s.until) nulls first, 2, 1
$$;

-- Papers that stand on the cards but have no rule yet: how many people, which jobs mostly, how long one lasts. A rule starts from here.
create or replace function public.hr_paper_names() returns table(name text, people int, titles text[], months int) language sql stable security definer set search_path = public as $$
  with c as (select btrim(c.name) as name, c.employee_id, e.title, c.issued_on, c.expires_on from hr_certificates c join hr_employees e on e.id = c.employee_id
              where c.org_id = core_may('hr.employees.view') and e.exit_completed_at is null and not exists (select 1 from hr_papers p where p.org_id = c.org_id and lower(btrim(p.name)) = lower(btrim(c.name))))
  select c.name, count(distinct c.employee_id)::int,
         (select coalesce(array_agg(t.title order by t.n desc), '{}') from (select x.title, count(distinct x.employee_id) as n from c x where x.name = c.name and x.title is not null group by 1 order by 2 desc limit 8) t),
         (percentile_disc(0.5) within group (order by round((c.expires_on - c.issued_on) / 30.4375)))::int
    from c group by c.name order by 2 desc, 1 limit 60
$$;

create or replace function public.hr_exempt_save(p_employee uuid, p_paper uuid, p_why text, p_until date) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('hr.trainings.change');
begin
  if not exists (select 1 from hr_employees where id = p_employee and org_id = o) or not exists (select 1 from hr_papers where id = p_paper and org_id = o) then raise exception 'Record not found'; end if;
  if nullif(btrim(p_why), '') is null then delete from hr_paper_exempt where employee_id = p_employee and paper_id = p_paper; return; end if;
  if p_until < core_today() then raise exception 'The day of the exemption is over'; end if;
  insert into hr_paper_exempt(employee_id, paper_id, org_id, why, until) values (p_employee, p_paper, o, btrim(p_why), p_until) on conflict (employee_id, paper_id) do update set why = excluded.why, until = excluded.until;
end $$;

create or replace function public.hr_training_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('hr.trainings.change'); v uuid := nullif(p->>'id', '')::uuid; t hr_trainings; d date := (p->>'day')::date; who uuid[]; s int := nullif(p->>'seats', '')::int; n int;
begin
  if d is null then raise exception 'The day of the training is missing'; end if;
  if v is null then
    if d < core_today() - 30 then raise exception 'A training is entered at most 30 days after its day'; end if;
    if not exists (select 1 from hr_papers where id = (p->>'paper')::uuid and org_id = o and kind = 'training') then raise exception 'Choose the training'; end if;
    insert into hr_trainings(org_id, paper_id, project_id, day, place, trainer, seats, note)
    values (o, (p->>'paper')::uuid, (select id from projects where id = nullif(p->>'project', '')::uuid and org_id = o), d, nullif(btrim(p->>'place'), ''), nullif(btrim(p->>'trainer'), ''), s, nullif(btrim(p->>'note'), '')) returning id into v;
  else
    select * into t from hr_trainings where id = v and org_id = o for update;
    if t.id is null then raise exception 'Record not found'; end if;
    if t.held_on is not null or t.dropped_on is not null then raise exception 'This training is closed'; end if;
    update hr_trainings set day = d, place = nullif(btrim(p->>'place'), ''), trainer = nullif(btrim(p->>'trainer'), ''), seats = s, note = nullif(btrim(p->>'note'), '') where id = v;
    select count(*) into n from hr_training_people where training_id = v;
    if jsonb_typeof(p->'people') is distinct from 'array' and n > s then raise exception 'There are % people for % seats', n, s; end if;
  end if;
  if jsonb_typeof(p->'people') = 'array' then
    select coalesce(array_agg(distinct e.id), '{}') into who from hr_employees e where e.org_id = o and e.id::text in (select jsonb_array_elements_text(p->'people'));
    if cardinality(who) = 0 then raise exception 'Choose who takes part'; end if;
    if cardinality(who) > s then raise exception 'There are % people for % seats', cardinality(who), s; end if;
    delete from hr_training_people where training_id = v and employee_id <> all(who);
    insert into hr_training_people(training_id, employee_id, org_id) select v, x, o from unnest(who) x on conflict do nothing;
  end if;
  return v;
end $$;
-- The training took place: whoever came gets the new paper on the card, in one step.
create or replace function public.hr_training_held(p_id uuid, p_day date, p_came uuid[], p_until date default null) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('hr.trainings.change'); t hr_trainings; b hr_papers; r record; c uuid; n int := 0; ends date;
begin
  select * into t from hr_trainings where id = p_id and org_id = o for update;
  if t.id is null then raise exception 'Record not found'; end if;
  if t.held_on is not null or t.dropped_on is not null then raise exception 'This training is closed'; end if;
  if p_day is null or p_day > core_today() then raise exception 'The training has not taken place yet'; end if;
  if coalesce(cardinality(p_came), 0) = 0 then raise exception 'Tick who came'; end if;
  select * into b from hr_papers where id = t.paper_id;
  ends := coalesce(p_until, case when b.months is not null then (p_day + make_interval(months => b.months))::date end);
  if ends <= p_day then raise exception 'The paper would run out before the training'; end if;
  for r in select q.employee_id from hr_training_people q where q.training_id = t.id and q.employee_id = any(p_came) loop
    insert into hr_certificates(org_id, employee_id, name, issued_on, expires_on, note) values (o, r.employee_id, b.name, p_day, ends, nullif(concat_ws(' · ', t.trainer, t.place), '')) returning id into c;
    update hr_training_people set came = true, certificate_id = c where training_id = t.id and employee_id = r.employee_id; n := n + 1;
  end loop;
  update hr_training_people set came = false where training_id = t.id and came is null;
  update hr_trainings set held_on = p_day where id = t.id;
  return n;
end $$;
create or replace function public.hr_training_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('hr.trainings.change');
begin
  update hr_trainings set dropped_on = core_today() where id = p_id and org_id = o and held_on is null and dropped_on is null;
  if not found then raise exception 'This training is closed'; end if;
end $$;
create or replace function public.hr_renewal_save(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('hr.trips.change'); e uuid := (p->>'employee')::uuid; b hr_papers; a date := nullif(p->>'asked', '')::date; x date := nullif(p->>'expected', '')::date; ends date := nullif(p->>'until', '')::date;
begin
  select * into b from hr_papers where id = (p->>'paper')::uuid and org_id = o;
  if b.id is null or not exists (select 1 from hr_employees where id = e and org_id = o) then raise exception 'Record not found'; end if;
  if ends is not null then
    -- The new paper came: it goes on the card and the renewal is closed.
    if ends <= core_today() then raise exception 'The new paper has run out already'; end if;
    insert into hr_certificates(org_id, employee_id, name, issued_on, expires_on, note) values (o, e, b.name, core_today(), ends, nullif(btrim(p->>'ref'), ''));
    update hr_renewals set done_on = core_today() where employee_id = e and paper_id = b.id and done_on is null;
    return;
  end if;
  if a is null then raise exception 'The day of the application is missing'; end if;
  if a > core_today() then raise exception 'The application lies in the future'; end if;
  insert into hr_renewals(org_id, employee_id, paper_id, asked_on, expected_on, office, ref) values (o, e, b.id, a, x, nullif(btrim(p->>'office'), ''), nullif(btrim(p->>'ref'), ''))
    on conflict (employee_id, paper_id) where done_on is null do update set asked_on = excluded.asked_on, expected_on = excluded.expected_on, office = excluded.office, ref = excluded.ref;
end $$;

-- ───────────── 3. Who goes home when ─────────────
create table public.hr_rotations (
  project_id  uuid primary key references public.projects(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  weeks_on    int not null check (weeks_on between 1 and 104),
  days_home   int not null check (days_home between 1 and 120),
  who         text not null default 'all' check (who in ('all', 'permit')),                          -- everybody, or only people from abroad (a work permit is on the card)
  ticket_days int not null default 21 check (ticket_days between 0 and 180),                         -- the ticket is bought this long before
  permit_days int not null default 60 check (permit_days between 0 and 365),                         -- on the way back the permit still has to last this long
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now()
);
create table public.hr_trips (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  project_id  uuid references public.projects(id) on delete set null,
  out_on      date not null,
  back_on     date not null,                                                                         -- the day of the planned return
  ticket_out  text check (length(ticket_out) <= 40),
  ticket_back text check (length(ticket_back) <= 40),
  cover_id    uuid references public.hr_employees(id) on delete set null,                            -- who does the job meanwhile
  note        text check (length(note) <= 300),
  returned_on date,
  dropped_on  date,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  check (back_on > out_on and back_on <= out_on + 180), check (returned_on is null or returned_on > out_on), check (cover_id is distinct from employee_id)
);
create index hr_trips_open on public.hr_trips(employee_id, out_on);
create unique index hr_trips_one on public.hr_trips(employee_id) where returned_on is null and dropped_on is null;
select public.core_setup_table('hr_rotations', 'hr.employees.view', 'hr.trips.change');
select public.core_setup_table('hr_trips', 'hr.employees.view', null);

-- One row per person of a site with a rotation rule: on site since when, due when, the next journey, and whether the permit lasts for the way back.
create or replace function public.hr__rotation(o uuid) returns table(employee_id uuid, project_id uuid, since date, due_on date, trip_id uuid, out_on date, back_on date, ticket_out text, ticket_back text, cover_id uuid, leave_from date, leave_to date, leave_status text,
  permit_id uuid, permit_until date, asked_on date, expected_on date, state text, no_ticket boolean, permit_bad boolean, permit_days int) language sql stable security definer set search_path = public as $$
  with e as materialized (select e.id, e.project_id, e.start_date, r.weeks_on, r.days_home, r.who, r.ticket_days, r.permit_days from hr_employees e join hr_rotations r on r.project_id = e.project_id
                           where e.org_id = o and e.exit_completed_at is null and (e.end_date is null or e.end_date >= core_today())),
       l as (select l.employee_id, max(l.end_date) filter (where l.status = 'approved' and l.end_date < core_today()) as last_end from hr_leaves l where l.org_id = o and l.kind = 'annual' and l.days >= 5 group by 1),
       h as (select t.employee_id, max(t.returned_on) as back from hr_trips t where t.org_id = o and t.returned_on is not null and t.dropped_on is null group by 1),
       w as (select distinct on (c.employee_id) c.employee_id, p.id as paper_id, c.expires_on as until from hr_certificates c join hr_papers p on p.org_id = o and p.is_active and p.scope = 'holders' and lower(btrim(p.name)) = lower(btrim(c.name))
              where c.org_id = o order by c.employee_id, c.expires_on desc nulls first),
       x as (select e.*, greatest(e.start_date, l.last_end + 1, h.back) as since, t.id as trip_id, t.out_on, t.back_on, t.ticket_out, t.ticket_back, t.cover_id, n.start_date as leave_from, n.end_date as leave_to, n.status as leave_status,
                    w.paper_id, w.until, q.asked_on, q.expected_on
               from e left join l on l.employee_id = e.id left join h on h.employee_id = e.id left join w on w.employee_id = e.id
               left join hr_trips t on t.employee_id = e.id and t.returned_on is null and t.dropped_on is null
               left join lateral (select n.start_date, n.end_date, n.status from hr_leaves n where n.employee_id = e.id and n.kind = 'annual' and n.days >= 5 and n.status in ('approved', 'pending') and n.end_date >= core_today() order by n.start_date limit 1) n on true
               left join hr_renewals q on q.employee_id = e.id and q.paper_id = w.paper_id and q.done_on is null)
  select x.id, x.project_id, x.since, x.since + x.weeks_on * 7, x.trip_id, x.out_on, x.back_on, x.ticket_out, x.ticket_back, x.cover_id, x.leave_from, x.leave_to, x.leave_status, x.paper_id, x.until, x.asked_on, x.expected_on,
         case when x.trip_id is not null and x.out_on <= core_today() then case when x.back_on < core_today() then 'late_back' else 'away' end
              when x.trip_id is not null then 'planned'
              when x.since + x.weeks_on * 7 < core_today() then 'over'
              when x.since + x.weeks_on * 7 <= core_today() + 42 then 'due' else 'on_site' end,
         x.trip_id is not null and (x.ticket_out is null or x.ticket_back is null) and x.back_on >= core_today() and x.out_on <= core_today() + x.ticket_days,
         x.paper_id is not null and x.until is not null and x.until < coalesce(x.back_on, core_today()) + x.permit_days, x.permit_days
    from x where x.who = 'all' or x.paper_id is not null
$$;
create or replace function public.hr_rotation_sites() returns table(project_id uuid, people int, away int, late_back int, over int, due int, planned int, no_ticket int, permit_bad int, weeks int[]) language sql stable security definer set search_path = public as $$
  with r as materialized (select * from hr__rotation(core_may('hr.employees.view')))
  select r.project_id, count(*)::int, count(*) filter (where r.state = 'away')::int, count(*) filter (where r.state = 'late_back')::int, count(*) filter (where r.state = 'over')::int, count(*) filter (where r.state = 'due')::int,
         count(*) filter (where r.state = 'planned')::int, count(*) filter (where r.no_ticket)::int, count(*) filter (where r.permit_bad)::int,
         (select array_agg((select count(*)::int from r y where y.project_id = r.project_id and y.out_on < core_today() + (g.w + 1) * 7 and y.back_on > core_today() + g.w * 7) order by g.w) from generate_series(0, 11) g(w))
    from r group by r.project_id
$$;
create or replace function public.hr_rotation_people(p_project uuid default null, p_tab text default 'todo', p_employee uuid default null) returns table(employee_id uuid, name text, reg_no text, title text, project_id uuid, since date, due_on date, trip_id uuid, out_on date, back_on date,
  ticket_out text, ticket_back text, cover_id uuid, cover text, leave_from date, leave_to date, leave_status text, permit_id uuid, permit_until date, asked_on date, expected_on date, state text, no_ticket boolean, permit_bad boolean, permit_days int, note text, office text, ref text)
language sql stable security definer set search_path = public as $$
  select r.employee_id, btrim(e.first_name || ' ' || e.last_name), e.reg_no, e.title, r.project_id, r.since, r.due_on, r.trip_id, r.out_on, r.back_on, r.ticket_out, r.ticket_back, r.cover_id, btrim(c.first_name || ' ' || c.last_name), r.leave_from, r.leave_to, r.leave_status,
         r.permit_id, r.permit_until, r.asked_on, r.expected_on, r.state, r.no_ticket, r.permit_bad, r.permit_days, t.note, q.office, q.ref
    from hr__rotation(core_may('hr.employees.view')) r join hr_employees e on e.id = r.employee_id left join hr_employees c on c.id = r.cover_id left join hr_trips t on t.id = r.trip_id left join hr_renewals q on q.employee_id = r.employee_id and q.paper_id = r.permit_id and q.done_on is null
   where (p_project is null or r.project_id = p_project)
     and case when p_employee is not null then r.employee_id = p_employee
              when p_tab = 'todo' then r.state in ('over', 'late_back') or r.no_ticket or r.permit_bad and r.asked_on is null
              when p_tab = 'away' then r.state in ('away', 'late_back') when p_tab = 'next' then r.state in ('planned', 'due') when p_tab = 'permit' then r.permit_bad else true end
   order by case r.state when 'late_back' then 0 when 'over' then 1 else 2 end, least(coalesce(r.out_on, r.due_on), case when r.permit_bad then r.permit_until end), 2, 1
$$;
create or replace function public.hr_trip_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('hr.trips.change'); v uuid := nullif(p->>'id', '')::uuid; e hr_employees; t hr_trips; a date := nullif(p->>'out', '')::date; b date := nullif(p->>'back', '')::date; c uuid;
begin
  if a is null or b is null then raise exception 'Both days of the journey are needed'; end if;
  if b <= a then raise exception 'The return lies before the way out'; end if;
  if b > a + 180 then raise exception 'A journey home lasts at most 180 days'; end if;
  select x.id into c from hr_employees x where x.id = nullif(p->>'cover', '')::uuid and x.org_id = o;
  if v is null then
    select * into e from hr_employees where id = (p->>'employee')::uuid and org_id = o and exit_completed_at is null;
    if e.id is null then raise exception 'Record not found'; end if;
    if exists (select 1 from hr_trips where employee_id = e.id and returned_on is null and dropped_on is null) then raise exception 'This person has an open journey already'; end if;
    insert into hr_trips(org_id, employee_id, project_id, out_on, back_on, ticket_out, ticket_back, cover_id, note)
    values (o, e.id, e.project_id, a, b, nullif(btrim(p->>'ticket_out'), ''), nullif(btrim(p->>'ticket_back'), ''), c, nullif(btrim(p->>'note'), '')) returning id into v;
  else
    select * into t from hr_trips where id = v and org_id = o for update;
    if t.id is null then raise exception 'Record not found'; end if;
    if t.returned_on is not null or t.dropped_on is not null then raise exception 'This journey is closed'; end if;
    update hr_trips set out_on = a, back_on = b, ticket_out = nullif(btrim(p->>'ticket_out'), ''), ticket_back = nullif(btrim(p->>'ticket_back'), ''), cover_id = c, note = nullif(btrim(p->>'note'), '') where id = v;
  end if;
  return v;
end $$;
create or replace function public.hr_trip_back(p_id uuid, p_day date) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('hr.trips.change'); t hr_trips;
begin
  select * into t from hr_trips where id = p_id and org_id = o for update;
  if t.id is null then raise exception 'Record not found'; end if;
  if t.returned_on is not null or t.dropped_on is not null then raise exception 'This journey is closed'; end if;
  if p_day is null or p_day > core_today() then raise exception 'The day of the return lies in the future'; end if;
  if p_day <= t.out_on then raise exception 'The return lies before the way out'; end if;
  update hr_trips set returned_on = p_day where id = t.id;
end $$;
create or replace function public.hr_trip_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('hr.trips.change');
begin
  update hr_trips set dropped_on = core_today() where id = p_id and org_id = o and returned_on is null and dropped_on is null;
  if not found then raise exception 'This journey is closed'; end if;
end $$;

-- ───────────── 4. What we would owe our people ─────────────
-- The ceiling of the severance pay changed on 1 July 2026 (73,729.87 TL); everything else in the row stays as it was.
insert into public.pr_params(org_id, valid_from, min_wage_gross, sgk_floor, sgk_ceiling, sgk_employee_rate, unemp_employee_rate, sgk_employer_rate, employer_incentive_rate, unemp_employer_rate, stamp_rate, tax_brackets, mw_tax_exempt, mw_stamp_exempt, severance_ceiling, note, responsible)
  select null, '2026-07-01', p.min_wage_gross, p.sgk_floor, p.sgk_ceiling, p.sgk_employee_rate, p.unemp_employee_rate, p.sgk_employer_rate, p.employer_incentive_rate, p.unemp_employer_rate, p.stamp_rate, p.tax_brackets, p.mw_tax_exempt, p.mw_stamp_exempt,
         73729.87, '2026 ikinci yarı: yalnız kıdem tazminatı tavanı değişti, diğer değerler ilk yarıyla aynı. Sorumlu kişi doğrulamalı.', p.responsible
    from public.pr_params p where p.org_id is null and p.valid_from = '2026-01-01' and not exists (select 1 from public.pr_params q where q.org_id is null and q.valid_from = '2026-07-01') limit 1;
-- The two accounts of the provision, in every chart that exists and in the ones to come.
insert into public.acc_accounts(org_id, code, name, party_mode, is_system)
  select distinct a.org_id, v.code, v.name, 'none', true from public.acc_accounts a cross join (values ('372', 'Kıdem tazminatı karşılığı'), ('472', 'Kıdem tazminatı karşılığı (uzun vadeli)')) v(code, name) where a.code = '335'
  on conflict (org_id, code) do nothing;
do $do$ declare d text := pg_get_functiondef('public.acc__seed_chart(uuid)'::regprocedure); a text := $a$('380','Gelecek aylara ait gelirler','none')$a$; begin
  if position($a$('472',$a$ in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: acc__seed_chart'; end if;
    execute replace(d, a, $b$('372','Kıdem tazminatı karşılığı','none'), $b$ || a || $b$, ('472','Kıdem tazminatı karşılığı (uzun vadeli)','none')$b$);
  end if;
end $do$;

-- A company that starts with us has people with years of service: the leave they used before our records began is written once on the personnel card.
alter table public.hr_employees add column if not exists leave_before numeric(6,1) not null default 0 check (leave_before between 0 and 2000);
-- The same column in the bulk change of personnel cards.
do $do$ declare d text := pg_get_functiondef('public.bulk_target(text)'::regprocedure); a text := '"annual_leave_days","note"'; begin
  if position('leave_before' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: bulk_target'; end if;
    execute replace(d, a, '"annual_leave_days","leave_before","note"');
  end if;
end $do$;
create or replace view public.hr_leave_balance with (security_invoker = true) as
  select e.org_id, e.id as employee_id, p.service_years, p.earned, coalesce(u.used, 0) + e.leave_before as used, coalesce(u.pending, 0) as pending, p.earned - coalesce(u.used, 0) - e.leave_before as remaining, p.next_accrual_on, p.next_accrual_days
    from hr_employees e cross join lateral hr_leave_parts(e.id) p(service_years, earned, next_accrual_on, next_accrual_days)
    left join lateral (select sum(l.days) filter (where l.status = 'approved') as used, sum(l.days) filter (where l.status = 'pending') as pending from hr_leaves l where l.employee_id = e.id and l.kind = 'annual') u on true;

-- As if everybody left on the day, by Turkish law: 30 days of gross pay a year up to the ceiling (from one year on), 2 to 8 weeks of notice, unused leave with the premiums of the employer.
create or replace function public.pr__burden(o uuid, p_day date) returns table(employee_id uuid, project_id uuid, start_date date, days int, gross numeric, capped boolean, severance numeric, coming numeric, notice_weeks int, notice numeric, leave_days numeric, leave_pay numeric, end_on date, at_end numeric)
language sql stable security definer set search_path = public as $$
  with p as (select q.severance_ceiling as top, q.sgk_employer_rate - q.employer_incentive_rate + q.unemp_employer_rate as extra from pr_params q where (q.org_id is null or q.org_id = o) and q.valid_from <= p_day order by q.valid_from desc, q.org_id nulls last limit 1),
       e as materialized (select e.id, e.project_id, e.start_date, e.annual_leave_days, e.leave_before, v.birth_date from hr_employees e left join hr_employee_private v on v.employee_id = e.id
                           where e.org_id = o and e.exit_completed_at is null and (e.end_date is null or e.end_date >= p_day) and e.start_date <= p_day),
       w as (select distinct on (y.employee_id) y.employee_id, y.wage, y.wage_kind from hr_employee_pay y where y.org_id = o and y.valid_from <= p_day order by y.employee_id, y.valid_from desc),
       u as (select l.employee_id, sum(l.days) as used from hr_leaves l where l.org_id = o and l.kind = 'annual' and l.status = 'approved' and l.start_date <= p_day group by 1),
       f as (select c.project_id, max(c.end_date) as end_on from fin_prime_contracts c where c.org_id = o and c.status = 'active' group by 1),
       x as (select e.*, (p_day - e.start_date) as days, f.end_on, p.top, p.extra,
                    case when w.wage_kind = 'gross' then w.wage else (select l.total_gross from pr_lines l join pr_runs r on r.id = l.run_id where l.employee_id = e.id order by r.period desc limit 1) end as gross,
                    greatest(hr_leave_earned(e.start_date, e.birth_date, p_day, e.annual_leave_days) - coalesce(u.used, 0) - e.leave_before, 0) as left_days,
                    (extract(year from age(p_day, e.start_date)) * 12 + extract(month from age(p_day, e.start_date)))::int as months
               from e cross join p join w on w.employee_id = e.id left join u on u.employee_id = e.id left join f on f.project_id = e.project_id)
  select x.id, x.project_id, x.start_date, x.days, x.gross, x.gross > x.top, case when x.days >= 365 then round(least(x.gross, x.top) * x.days / 365, 2) else 0 end, case when x.days < 365 then round(least(x.gross, x.top) * x.days / 365, 2) else 0 end,
         n.weeks, round(x.gross / 30 * 7 * n.weeks, 2), x.left_days, round(x.gross / 30 * x.left_days * (1 + x.extra), 2), x.end_on,
         case when x.end_on > p_day and x.end_on - x.start_date >= 365 then round(least(x.gross, x.top) * (x.end_on - x.start_date) / 365, 2) end
    from x cross join lateral (select case when x.months < 6 then 2 when x.months < 18 then 4 when x.months < 36 then 6 else 8 end as weeks) n where x.gross is not null
$$;
create or replace function public.pr__burden_sites(o uuid, p_day date) returns table(project_id uuid, people int, severance numeric, coming numeric, notice numeric, leave_days numeric, leave_pay numeric, capped int, soon int, end_on date, at_end numeric, booked numeric, no_pay int) language sql stable security definer set search_path = public as $$
  with b as (select l.project_id, sum(l.credit - l.debit) as amount from acc_journal_lines l join acc_journals j on j.id = l.journal_id join acc_accounts a on a.id = l.account_id
              where l.org_id = o and j.status = 'posted' and j.entry_date <= p_day and split_part(a.code, '.', 1) in ('372', '472') group by 1),
       x as (select x.project_id, count(*)::int as people, sum(x.severance) as severance, sum(x.coming) as coming, sum(x.notice) as notice, sum(x.leave_days) as leave_days, sum(x.leave_pay) as leave_pay, count(*) filter (where x.capped)::int as capped,
                    count(*) filter (where x.days between 305 and 364)::int as soon, max(x.end_on) as end_on, sum(x.at_end) as at_end from pr__burden(o, p_day) x group by 1),
       m as (select e.project_id, count(*)::int as n from hr_employees e where e.org_id = o and e.exit_completed_at is null and (e.end_date is null or e.end_date >= p_day) and e.start_date <= p_day
              and not exists (select 1 from hr_employee_pay y where y.employee_id = e.id and y.valid_from <= p_day) group by 1)
  select k.project_id, coalesce(x.people, 0), coalesce(x.severance, 0), coalesce(x.coming, 0), coalesce(x.notice, 0), coalesce(x.leave_days, 0), coalesce(x.leave_pay, 0), coalesce(x.capped, 0), coalesce(x.soon, 0), x.end_on, x.at_end, coalesce(b.amount, 0), coalesce(m.n, 0)
    from (select project_id from x union select project_id from b union select project_id from m) k left join x on x.project_id is not distinct from k.project_id left join b on b.project_id is not distinct from k.project_id left join m on m.project_id is not distinct from k.project_id
$$;
create or replace function public.pr_burden_sites(p_day date default null) returns table(project_id uuid, people int, severance numeric, coming numeric, notice numeric, leave_days numeric, leave_pay numeric, capped int, soon int, end_on date, at_end numeric, booked numeric, no_pay int) language plpgsql stable security definer set search_path = public as $$
declare o uuid := current_org();
begin
  -- Sums per project, no single pay: the payroll clerk and the accountant both need them.
  if not is_active() or core_is_external() or not (has_perm(o, 'payroll.runs.view') or has_perm(o, 'acc.journal.post')) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  return query select * from pr__burden_sites(o, coalesce(p_day, core_today()));
end $$;
create or replace function public.pr_burden_people(p_project uuid, p_day date default null) returns table(employee_id uuid, name text, reg_no text, title text, start_date date, days int, gross numeric, capped boolean, severance numeric, coming numeric, notice_weeks int, notice numeric, leave_days numeric, leave_pay numeric)
language sql stable security definer set search_path = public as $$
  select x.employee_id, btrim(e.first_name || ' ' || e.last_name), e.reg_no, e.title, x.start_date, x.days, x.gross, x.capped, x.severance, x.coming, x.notice_weeks, x.notice, x.leave_days, x.leave_pay
    from pr__burden(core_may('payroll.pay.view'), coalesce(p_day, core_today())) x join hr_employees e on e.id = x.employee_id where x.project_id is not distinct from p_project order by x.severance + x.notice + x.leave_pay desc, 2, 1
$$;
-- The difference between the severance of the day and what stands in the books, as a draft voucher: the accountant looks at it and posts it.
create or replace function public.pr_burden_book(p_day date) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.journal.post'); v uuid; r record; dir uuid; ovh uuid; prov uuid; n int := 0;
begin
  if p_day is null or p_day > core_today() then raise exception 'The day of the voucher lies in the future'; end if;
  select a.id into prov from acc_accounts a where a.org_id = o and a.code = '472' and a.is_active and a.is_postable;
  select a.id into dir from acc_accounts a where a.org_id = o and a.code = '720' and a.is_active and a.is_postable;
  select a.id into ovh from acc_accounts a where a.org_id = o and a.code = '770' and a.is_active and a.is_postable;
  if prov is null or dir is null or ovh is null then raise exception 'The accounts 472, 720 and 770 are needed in the chart of accounts'; end if;
  if exists (select 1 from acc_journal_lines l join acc_journals j on j.id = l.journal_id join acc_accounts a on a.id = l.account_id where j.org_id = o and j.status = 'draft' and split_part(a.code, '.', 1) = '472') then raise exception 'There is a draft voucher for the provision already'; end if;
  for r in select b.project_id, round(b.severance - b.booked, 2) as diff, p.job_no from pr__burden_sites(o, p_day) b left join projects p on p.id = b.project_id where abs(b.severance - b.booked) >= 1 order by p.job_no nulls last loop
    if v is null then insert into acc_journals(org_id, entry_date, description, kind) values (o, p_day, 'Kıdem tazminatı karşılığı', 'manual') returning id into v; end if;
    insert into acc_journal_lines(org_id, journal_id, account_id, project_id, description, debit, credit) values
      (o, v, case when r.project_id is null then ovh else dir end, r.project_id, r.job_no, greatest(r.diff, 0), greatest(-r.diff, 0)), (o, v, prov, r.project_id, r.job_no, greatest(-r.diff, 0), greatest(r.diff, 0));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'The books already hold the severance of this day'; end if;
  return v;
end $$;
-- The end of the month asks for it: projects whose provision lies more than one percent apart.
do $do$ declare d text := pg_get_functiondef('public.acc_month_end(uuid)'::regprocedure); a text := $a$    union all select 'earlier_open', count(*) from acc_periods$a$; begin
  if position('pr__burden_sites' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: acc_month_end'; end if;
    execute replace(d, a, $b$    union all select 'severance', count(*) from pr__burden_sites(org, b) q where b <= core_today() and abs(q.severance - q.booked) > greatest(1, q.severance * 0.01) and exists (select 1 from org_modules m where m.org_id = org and m.module = 'payroll' and m.enabled)
$b$ || a);
  end if;
end $do$;

-- ───────────── 5. The same day counted four ways ─────────────
create table public.st_gate_days (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  day         date not null,
  vendor_id   uuid references public.vendors(id) on delete cascade,                                  -- empty: our own people
  people      int not null check (people between 0 and 20000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now()
);
create unique index st_gate_days_one on public.st_gate_days(project_id, day, coalesce(vendor_id, '00000000-0000-0000-0000-000000000000'::uuid));
create table public.st_man_claims (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  vendor_id   uuid not null references public.vendors(id) on delete cascade,
  month       text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  man_days    numeric(10,1) not null check (man_days >= 0),                                          -- what the firm writes on its own list
  ref         text check (length(ref) <= 60),
  agreed      numeric(10,1) check (agreed >= 0),                                                     -- what we settled on
  why         text check (length(why) <= 300),
  agreed_by   uuid references auth.users(id) on delete set null,
  agreed_at   timestamptz,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (project_id, vendor_id, month)
);
select public.core_setup_table('st_gate_days', null, null);
select public.core_setup_table('st_man_claims', null, null);
create or replace function public.st_man_days(p_project uuid, p_from date, p_to date) returns table(vendor_id uuid, day date, sheet int, gate int, lunch int) language sql stable security definer set search_path = public as $$
  with o as (select st__project(p_project) as id),
       t as (select t.vendor_id, t.work_date as day, sum(t.headcount)::int as n from timesheets t where t.org_id = (select id from o) and t.project_id = p_project and t.work_date between p_from and p_to group by 1, 2),
       g as (select g.vendor_id, g.day, g.people as n from st_gate_days g where g.org_id = (select id from o) and g.project_id = p_project and g.day between p_from and p_to),
       m as (select m.vendor_id, m.day, sum(m.eaten)::int as n from cp_meals m join cp_camps c on c.id = m.camp_id where c.org_id = (select id from o) and c.project_id = p_project and m.meal = 'lunch' and m.day between p_from and p_to group by 1, 2),
       k as (select vendor_id, day from t union select vendor_id, day from g union select vendor_id, day from m)
  select k.vendor_id, k.day, t.n, g.n, m.n from k left join t on t.day = k.day and t.vendor_id is not distinct from k.vendor_id left join g on g.day = k.day and g.vendor_id is not distinct from k.vendor_id left join m on m.day = k.day and m.vendor_id is not distinct from k.vendor_id
$$;
-- By month. A source is compared with the timesheet only on the days on which both have a figure.
create or replace function public.st_man_months(p_from date, p_project uuid default null) returns table(project_id uuid, vendor_id uuid, month text, sheet int, days int, gate int, gate_days int, sheet_gate int, lunch int, sheet_lunch int, claim numeric, agreed numeric) language sql stable security definer set search_path = public as $$
  with o as (select current_org() as id where is_active() and not core_is_external()),
       t as (select t.project_id, t.vendor_id, t.work_date as day, sum(t.headcount)::int as n from timesheets t join o on o.id = t.org_id where t.work_date >= p_from and (p_project is null or t.project_id = p_project) group by 1, 2, 3),
       g as (select g.project_id, g.vendor_id, g.day, g.people as n from st_gate_days g join o on o.id = g.org_id where g.day >= p_from and (p_project is null or g.project_id = p_project)),
       m as (select c.project_id, m.vendor_id, m.day, sum(m.eaten)::int as n from cp_meals m join cp_camps c on c.id = m.camp_id join o on o.id = c.org_id where m.meal = 'lunch' and m.day >= p_from and (p_project is null or c.project_id = p_project) group by 1, 2, 3),
       a as (select project_id, vendor_id, day, sum(s) as s, sum(g) as g, sum(m) as m, sum(cs) as cs, sum(cg) as cg, sum(cm) as cm from (
               select project_id, vendor_id, day, n as s, 0 as g, 0 as m, 1 as cs, 0 as cg, 0 as cm from t union all select project_id, vendor_id, day, 0, n, 0, 0, 1, 0 from g union all select project_id, vendor_id, day, 0, 0, n, 0, 0, 1 from m) u group by 1, 2, 3),
       x as (select a.project_id, a.vendor_id, to_char(a.day, 'YYYY-MM') as month, sum(a.s)::int as sheet, sum(a.cs)::int as days, (sum(a.g) filter (where a.cs > 0 and a.cg > 0))::int as gate, (count(*) filter (where a.cs > 0 and a.cg > 0))::int as gate_days, (sum(a.s) filter (where a.cs > 0 and a.cg > 0))::int as sheet_gate,
                    (sum(a.m) filter (where a.cs > 0 and a.cm > 0))::int as lunch, (sum(a.s) filter (where a.cs > 0 and a.cm > 0))::int as sheet_lunch from a group by 1, 2, 3),
       k as (select k.* from st_man_claims k join o on o.id = k.org_id where k.month >= to_char(p_from, 'YYYY-MM') and (p_project is null or k.project_id = p_project))
  select coalesce(x.project_id, k.project_id), coalesce(x.vendor_id, k.vendor_id), coalesce(x.month, k.month), coalesce(x.sheet, 0), coalesce(x.days, 0), x.gate, coalesce(x.gate_days, 0), x.sheet_gate, x.lunch, x.sheet_lunch, k.man_days, k.agreed
    from x full join k on k.project_id = x.project_id and k.vendor_id = x.vendor_id and k.month = x.month where coalesce(x.days, 1) > 0
$$;
create or replace function public.st_gate_save(p_project uuid, p_day date, p_rows jsonb) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('saha.man_days.change'); r jsonb; v uuid; n int;
begin
  perform st__project(p_project);
  if p_day is null or p_day > core_today() then raise exception 'The gate book of a day to come cannot be written'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    v := nullif(r->>'vendor', '')::uuid; n := nullif(r->>'people', '')::int;
    if v is not null and not exists (select 1 from vendors x where x.id = v and x.org_id = o) then raise exception 'Record not found'; end if;
    if n is null then delete from st_gate_days g where g.project_id = p_project and g.day = p_day and g.vendor_id is not distinct from v;
    else insert into st_gate_days(org_id, project_id, day, vendor_id, people) values (o, p_project, p_day, v, n) on conflict (project_id, day, (coalesce(vendor_id, '00000000-0000-0000-0000-000000000000'::uuid))) do update set people = excluded.people; end if;
  end loop;
end $$;
create or replace function public.st_claim_save(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('saha.man_days.change'); n numeric := nullif(p->>'man_days', '')::numeric; a numeric := nullif(p->>'agreed', '')::numeric; pr uuid := (p->>'project')::uuid; v uuid := (p->>'vendor')::uuid;
begin
  perform st__project(pr);
  if not exists (select 1 from vendors x where x.id = v and x.org_id = o) then raise exception 'Record not found'; end if;
  if n is null then delete from st_man_claims where project_id = pr and vendor_id = v and month = p->>'month'; return; end if;
  if a > n then raise exception 'You cannot agree on more than the firm asks for'; end if;
  -- The lower of the two figures needs no word; anything else does.
  if a is not null and nullif(btrim(p->>'why'), '') is null and a <> least(n, (select coalesce(sum(t.headcount), 0) from timesheets t where t.project_id = pr and t.vendor_id = v and to_char(t.work_date, 'YYYY-MM') = p->>'month')) then
    raise exception 'Write why you settle at another figure than our timesheets'; end if;
  insert into st_man_claims(org_id, project_id, vendor_id, month, man_days, ref, agreed, why, agreed_by, agreed_at) values (o, pr, v, p->>'month', n, nullif(btrim(p->>'ref'), ''), a, nullif(btrim(p->>'why'), ''), case when a is not null then auth.uid() end, case when a is not null then now() end)
    on conflict (project_id, vendor_id, month) do update set man_days = excluded.man_days, ref = excluded.ref, agreed = excluded.agreed, why = excluded.why,
      agreed_by = case when st_man_claims.agreed is not distinct from excluded.agreed then st_man_claims.agreed_by else excluded.agreed_by end, agreed_at = case when st_man_claims.agreed is not distinct from excluded.agreed then st_man_claims.agreed_at else excluded.agreed_at end;
end $$;

-- ───────────── 6. Read and understood ─────────────
create table public.dc_read_rules (
  document_id uuid primary key references public.dc_documents(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  days        int not null default 7 check (days between 1 and 90),
  users       uuid[] not null default '{}' check (cardinality(users) <= 500),
  crews       text[] not null default '{}' check (cardinality(crews) <= 60),                         -- crews sign a list on paper
  note        text check (length(note) <= 300),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now()
);
-- A confirmation belongs to one revision: the next one asks again.
create table public.dc_reads (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  document_id uuid not null references public.dc_documents(id) on delete cascade,
  revision_id uuid not null references public.dc_revisions(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete cascade,
  crew        text check (length(crew) between 1 and 120),
  asked_on    date not null default public.core_today(),
  due_on      date not null,
  done_at     timestamptz,
  done_by     uuid references auth.users(id) on delete set null,
  how         text check (how in ('screen', 'paper')),
  people      int check (people between 1 and 2000),
  note        text check (length(note) <= 300),
  check ((user_id is null) <> (crew is null)), check ((done_at is null) = (how is null))
);
create unique index dc_reads_user on public.dc_reads(revision_id, user_id) where user_id is not null;
create unique index dc_reads_crew on public.dc_reads(revision_id, crew) where crew is not null;
create index dc_reads_open on public.dc_reads(user_id) where done_at is null;
select public.core_setup_table('dc_read_rules', null, null);
select public.core_setup_table('dc_reads', null, null);

-- The revision people have to know: the newest one that was approved or is valid on site.
create or replace function public.dc__read_rev(p_document uuid) returns uuid language sql stable security definer set search_path = public as $$
  select r.id from dc_revisions r where r.document_id = p_document and en_rev_stage(r.purpose, r.doc_status, r.review_code, r.review_status, r.placeholder) >= 2 order by r.created_at desc, r.id limit 1
$$;
create or replace function public.dc__read_ask(p_document uuid) returns int language plpgsql security definer set search_path = public as $$
declare r dc_read_rules; d dc_documents; v uuid := dc__read_rev(p_document); u uuid; c text; n int := 0; k int; rv text;
begin
  select * into r from dc_read_rules where document_id = p_document;
  select * into d from dc_documents where id = p_document;
  if r.document_id is null or v is null or d.status = 'void' then return 0; end if;
  select x.rev into rv from dc_revisions x where x.id = v;
  -- Whoever was taken off the list and has not confirmed is not asked any more; requests for older revisions are over.
  delete from dc_reads x where x.document_id = p_document and x.done_at is null and (x.revision_id <> v or (x.user_id is not null and x.user_id <> all(r.users)) or (x.crew is not null and x.crew <> all(r.crews)));
  foreach u in array r.users loop
    continue when core_user_is_external(r.org_id, u) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = u and m.status = 'active');
    insert into dc_reads(org_id, document_id, revision_id, user_id, due_on) values (r.org_id, p_document, v, u, core_today() + r.days) on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
    if k > 0 then
      insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by) values (u, 'due', 'Read and confirm: ' || d.number || ' rev ' || coalesce(rv, '—'), d.title, '/app/dcc/read?mine=1', false, 'read:' || v || ':' || u, null) on conflict (dedupe_key) do nothing;
    end if;
  end loop;
  foreach c in array r.crews loop
    insert into dc_reads(org_id, document_id, revision_id, crew, due_on) values (r.org_id, p_document, v, c, core_today() + r.days) on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
create or replace function public.dc_reads_new() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from dc_read_rules where document_id = new.document_id) then perform dc__read_ask(new.document_id); end if;
  return null;
end $$;
create trigger dc_reads_new after insert or update of purpose, doc_status, review_code, review_status, placeholder on public.dc_revisions for each row execute function public.dc_reads_new();

create or replace function public.dc_read_save(p jsonb) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('dokuman.reads.change'); v uuid := (p->>'document')::uuid; us uuid[]; cs text[]; n int := coalesce(nullif(p->>'days', '')::int, 7);
begin
  if not exists (select 1 from dc_documents d where d.id = v and d.org_id = o and d.status <> 'void' and dc_can_see_doc(d.id)) then raise exception 'Record not found'; end if;
  select coalesce(array_agg(distinct m.user_id), '{}') into us from org_members m where m.org_id = o and m.status = 'active' and m.user_id::text in (select jsonb_array_elements_text(coalesce(p->'users', '[]')));
  select coalesce(array_agg(distinct left(btrim(x), 120)), '{}') into cs from jsonb_array_elements_text(coalesce(p->'crews', '[]')) x where btrim(x) <> '';
  if exists (select 1 from unnest(us) u where core_user_is_external(o, u)) then raise exception 'People of other firms cannot confirm here'; end if;
  if cardinality(us) + cardinality(cs) = 0 then
    delete from dc_reads where document_id = v and done_at is null; delete from dc_read_rules where document_id = v; return 0;
  end if;
  insert into dc_read_rules(document_id, org_id, days, users, crews, note) values (v, o, n, us, cs, nullif(btrim(p->>'note'), ''))
    on conflict (document_id) do update set days = excluded.days, users = excluded.users, crews = excluded.crews, note = excluded.note;
  return dc__read_ask(v);
end $$;
-- Only for oneself, and only after the document was opened.
create or replace function public.dc_read_ok(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare r dc_reads; seen boolean;
begin
  if not is_active() then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select * into r from dc_reads where id = p_id and org_id = current_org() and user_id = auth.uid() for update;
  if r.id is null then raise exception 'Record not found'; end if;
  if r.done_at is not null then return; end if;
  select exists (select 1 from dc_doc_events e where e.document_id = r.document_id and e.actor = auth.uid() and e.event in ('viewed', 'downloaded') and e.at >= (select v.created_at from dc_revisions v where v.id = r.revision_id)) into seen;
  if not seen then raise exception 'Open the document first'; end if;
  update dc_reads set done_at = now(), done_by = auth.uid(), how = 'screen' where id = r.id;
end $$;
create or replace function public.dc_read_crew(p_id uuid, p_people int, p_on date, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('dokuman.reads.change'); r dc_reads;
begin
  select * into r from dc_reads where id = p_id and org_id = o and crew is not null for update;
  if r.id is null then raise exception 'Record not found'; end if;
  if p_people is null then update dc_reads set done_at = null, done_by = null, how = null, people = null, note = null where id = r.id; return; end if;
  if p_on is null or p_on > core_today() then raise exception 'The day of the signatures lies in the future'; end if;
  if p_on < (select coalesce(v.revision_date, v.created_at::date) from dc_revisions v where v.id = r.revision_id) then raise exception 'The list was signed before this revision was issued'; end if;
  update dc_reads set done_at = p_on::timestamp at time zone 'Europe/Istanbul', done_by = auth.uid(), how = 'paper', people = p_people, note = nullif(btrim(p_note), '') where id = r.id;
end $$;
create or replace function public.dc_read_list(p_project uuid default null) returns table(document_id uuid, number text, title text, doc_type text, project_id uuid, revision_id uuid, rev text, valid_on date, need int, done int, late int, due_on date, newer text) language sql stable security definer set search_path = public as $$
  select d.id, d.number, d.title, d.doc_type, d.project_id, v.id, v.rev, coalesce(v.revision_date, v.created_at::date), count(x.id)::int, count(x.id) filter (where x.done_at is not null)::int, count(x.id) filter (where x.done_at is null and x.due_on < core_today())::int,
         min(x.due_on) filter (where x.done_at is null), (select c.rev from dc_revisions c where c.id = d.current_rev_id and c.id <> v.id and c.created_at > v.created_at)
    from dc_read_rules r join dc_documents d on d.id = r.document_id left join dc_revisions v on v.id = dc__read_rev(d.id) left join dc_reads x on x.revision_id = v.id
   where r.org_id = current_org() and is_active() and not core_is_external() and d.status <> 'void' and (p_project is null or d.project_id = p_project) and dc_can_see_doc(d.id)
   group by d.id, v.id
$$;
create or replace function public.dc_read_people(p_document uuid) returns table(id uuid, user_id uuid, name text, title text, crew text, asked_on date, due_on date, done_at timestamptz, how text, people int, note text, opened boolean) language sql stable security definer set search_path = public as $$
  select x.id, x.user_id, nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.title, x.crew, x.asked_on, x.due_on, x.done_at, x.how, x.people, x.note,
         exists (select 1 from dc_doc_events e where e.document_id = x.document_id and e.actor = x.user_id and e.event in ('viewed', 'downloaded') and e.at >= v.created_at)
    from dc_reads x join dc_documents d on d.id = x.document_id join dc_revisions v on v.id = x.revision_id left join profiles p on p.id = x.user_id
   where x.document_id = p_document and x.revision_id = dc__read_rev(p_document) and x.org_id = current_org() and is_active() and not core_is_external() and dc_can_see_doc(d.id) order by x.done_at nulls first, 3, x.crew, x.id
$$;
create or replace function public.dc_read_mine() returns table(id uuid, document_id uuid, number text, title text, rev text, project_id uuid, asked_on date, due_on date, opened boolean, note text) language sql stable security definer set search_path = public as $$
  select x.id, d.id, d.number, d.title, v.rev, d.project_id, x.asked_on, x.due_on, exists (select 1 from dc_doc_events e where e.document_id = d.id and e.actor = x.user_id and e.event in ('viewed', 'downloaded') and e.at >= v.created_at), r.note
    from dc_reads x join dc_documents d on d.id = x.document_id join dc_revisions v on v.id = x.revision_id left join dc_read_rules r on r.document_id = d.id
   where x.user_id = auth.uid() and x.org_id = current_org() and x.done_at is null and is_active() and d.status <> 'void' order by x.due_on, d.number, x.id
$$;
create or replace function public.dc_read_remind(p_document uuid) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('dokuman.reads.change'); n int;
begin
  insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by)
    select x.user_id, 'due', 'Please read and confirm: ' || d.number, d.title, '/app/dcc/read?mine=1', false, 'read:again:' || x.id || ':' || core_today(), auth.uid()
      from dc_reads x join dc_documents d on d.id = x.document_id where x.document_id = p_document and x.org_id = o and x.revision_id = dc__read_rev(p_document) and x.done_at is null and x.user_id is not null on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Everybody was reminded today already'; end if;
  return n;
end $$;

-- ───────────── Files, reminders, rights ─────────────
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := $a$when 'fin_final' then 'maliyet.hakedis.create'$a$; begin
  if position('hr_training' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
    execute replace(d, a, a || $q$ when 'hr_training' then 'hr.trainings.change' when 'hr_trip' then 'hr.trips.change' when 'dc_read' then 'dokuman.reads.change'$q$);
  end if;
end $do$;

create or replace function public.hr_people_remind() returns int language plpgsql security definer set search_path = public as $$
declare r record; today date := core_today(); n int := 0; k int;
begin
  for r in
    select t.org_id, t.created_by as who, 'hr' as module, 'Training tomorrow: ' || b.name as title, '/app/hr/training?t=' || t.id as link, 'training:day:' || t.id || ':' || t.day as rec from hr_trainings t join hr_papers b on b.id = t.paper_id where t.held_on is null and t.dropped_on is null and t.day = today + 1
    union all select t.org_id, t.created_by, 'hr', 'Enter who came to the training: ' || b.name, '/app/hr/training?t=' || t.id, 'training:held:' || t.id from hr_trainings t join hr_papers b on b.id = t.paper_id where t.held_on is null and t.dropped_on is null and t.day between today - 10 and today - 1
    union all select t.org_id, t.created_by, 'hr', 'No ticket yet: ' || btrim(e.first_name || ' ' || e.last_name), '/app/hr/rotation?id=' || t.employee_id, 'trip:ticket:' || t.id || ':' || t.out_on
      from hr_trips t join hr_employees e on e.id = t.employee_id where t.returned_on is null and t.dropped_on is null and t.out_on between today and today + 7 and (t.ticket_out is null or t.ticket_back is null)
    union all select t.org_id, t.created_by, 'hr', 'Not back from leave: ' || btrim(e.first_name || ' ' || e.last_name), '/app/hr/rotation?id=' || t.employee_id, 'trip:back:' || t.id || ':' || t.back_on
      from hr_trips t join hr_employees e on e.id = t.employee_id where t.returned_on is null and t.dropped_on is null and t.back_on between today - 10 and today - 1
    union all select q.org_id, q.created_by, 'hr', 'The new paper is late: ' || btrim(e.first_name || ' ' || e.last_name), '/app/hr/rotation?id=' || q.employee_id, 'renewal:' || q.id || ':' || q.expected_on
      from hr_renewals q join hr_employees e on e.id = q.employee_id where q.done_on is null and q.expected_on between today - 10 and today - 1
    union all select x.org_id, x.user_id, 'dokuman', 'Please read and confirm: ' || d.number, '/app/dcc/read?mine=1', 'read:due:' || x.id || ':' || case when x.due_on < today then 'late' else 'due' end
      from dc_reads x join dc_documents d on d.id = x.document_id where x.done_at is null and x.user_id is not null and d.status <> 'void' and (x.due_on = today or x.due_on between today - 10 and today - 3) loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = r.module and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
-- At five in the afternoon: whoever wrote the last plan of a site hears that tomorrow is still open.
create or replace function public.st_plan_remind() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; k int; next date;
begin
  for r in select distinct on (p.id) p.id, p.org_id, p.name, x.created_by as who, x.day from projects p join st_day_plans x on x.project_id = p.id where p.is_active and x.day >= core_today() - 7 order by p.id, x.day desc loop
    select g.d::date into next from generate_series(core_today() + 1, core_today() + 14, interval '1 day') g(d) where extract(isodow from g.d) < 7 and not exists (select 1 from hr_holidays h where h.org_id = r.org_id and h.day = g.d::date and not h.half_day) order by 1 limit 1;
    continue when next is null or next > core_today() + 3 or r.who is null or exists (select 1 from st_day_plans y where y.project_id = r.id and y.day = next and y.sent_at is not null)
      or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = 'saha' and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', 'The plan for the next day was not sent: ' || r.name, '/app/site/tomorrow?p=' || r.id, false, 'dayplan:' || r.id || ':' || next || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname in ('hr-people-remind', 'st-plan-remind');
    perform cron.schedule('hr-people-remind', '6 6 * * *', 'select public.hr_people_remind()');
    perform cron.schedule('st-plan-remind', '0 14 * * 1-6', 'select public.st_plan_remind()');
  end if;
end $$;

revoke all on function public.st__project(uuid), public.hr__paper_state(uuid), public.hr__rotation(uuid), public.pr__burden(uuid, date), public.pr__burden_sites(uuid, date), public.dc__read_rev(uuid), public.dc__read_ask(uuid), public.dc_reads_new(), public.hr_people_remind(), public.st_plan_remind() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('st_next_day', 'st_day_facts', 'st_day_plan_save', 'st_day_plan_send', 'st_day_sites', 'hr_paper_gaps', 'hr_paper_people', 'hr_paper_names', 'hr_exempt_save', 'hr_training_save', 'hr_training_held', 'hr_training_drop', 'hr_renewal_save',
      'hr_rotation_sites', 'hr_rotation_people', 'hr_trip_save', 'hr_trip_back', 'hr_trip_drop', 'pr_burden_sites', 'pr_burden_people', 'pr_burden_book', 'st_man_days', 'st_man_months', 'st_gate_save', 'st_claim_save',
      'dc_read_save', 'dc_read_ok', 'dc_read_crew', 'dc_read_list', 'dc_read_people', 'dc_read_mine', 'dc_read_remind') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0168_people_gaps') on conflict do nothing;
