-- Land and neighbours: which part of the route may be entered, on what day the crew reaches the first closed parcel, what was promised to whom, and what the
-- people next door complain about. Everybody sees where the site may go; names, talks and complaints are seen by the land office only.
-- Two more gaps are closed here: the chain of papers before the occupancy permit, and machines that stand abroad on a temporary import permit.

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('land', 'Land and neighbours', 'Arazi ve komşular', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'land' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('land.records.view', 'land', 'Land: see owners, talks, payments and complaints', 'Arazi: sahipleri, görüşmeleri, ödemeleri ve şikâyetleri gör'),
  ('land.parcels.change', 'land', 'Land: enter parcels, talks and crews', 'Arazi: parsel, görüşme ve ekip gir'),
  ('land.promises.change', 'land', 'Land: enter promises, mark them as kept', 'Arazi: söz gir, yerine getirildi diye işaretle'),
  ('land.complaints.create', 'land', 'Neighbours: enter a complaint', 'Komşular: şikâyet gir'),
  ('land.complaints.change', 'land', 'Neighbours: answer and close complaints', 'Komşular: şikâyeti cevapla ve kapat'),
  ('completions.permits.change', 'completions', 'Handover: papers before the occupancy permit', 'Teslim: iskân iznine giden belgeler'),
  ('logistics.stays.change', 'logistics', 'Temporary import permits: enter, extend, close', 'Geçici ithalat izinleri: gir, uzat, kapat')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := $a$perform core_module_profile(p_org, 'fabrication', 'fabrication_staff', 'İmalat ve montaj', array['fabrication.records.view']);$a$; b text := $a$k.key = 'hr.openings.create' and a.code = 'standard'$a$; begin
  if position('land_staff' in d) = 0 then
    if position(a in d) = 0 or position(b in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
    execute replace(replace(d, a, a || $b$
  perform core_module_profile(p_org, 'land', 'land_staff', 'Arazi ve komşular', array['land.complaints.create']);$b$), b, $b$k.key in ('hr.openings.create', 'hse.scaffolds.change', 'completions.permits.change', 'logistics.stays.change') and a.code = 'standard'$b$);
  end if;
end $do$;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, k from public.access_profiles a, unnest(array['completions.permits.change', 'logistics.stays.change']) k where a.is_system and a.code = 'org_admin' or a.code = 'completions_staff' and k like 'completions.%' on conflict do nothing;

-- ───────────── Land ─────────────
-- A parcel as the land register names it. On a route it covers a stretch of it; without a stretch it is a yard, a spoil area or an access road.
create table public.la_parcels (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  name        text not null check (btrim(name) <> '' and length(name) <= 60),                       -- block / parcel
  place       text check (length(place) <= 120),
  km_from     numeric(9,3) check (km_from >= 0),
  km_to       numeric(9,3),
  side        text not null default 'both' check (side in ('both', 'left', 'right')),
  area_m2     numeric(14,1) check (area_m2 > 0),
  used_as     text not null default 'field' check (used_as in ('field', 'orchard', 'building', 'yard', 'public', 'forest', 'other')),
  how         text not null default 'buy' check (how in ('buy', 'expropriate', 'rent', 'permit')),
  state       text not null default 'new' check (state in ('new', 'talks', 'agreed', 'court', 'free', 'back')),
  expected_on date,                                                                                 -- the day on which the crew should be allowed in
  free_on     date,                                                                                 -- the crew may enter since
  until_on    date,                                                                                 -- rented: it goes back on this day at the latest
  note        text check (length(note) <= 1000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (project_id, name),
  check ((km_from is null) = (km_to is null) and (km_to is null or km_to > km_from)),
  check (state not in ('free', 'back') or free_on is not null)
);
-- One parcel often belongs to several people: it is free only when all of them have signed or a court has decided.
create table public.la_owners (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  parcel_id  uuid not null references public.la_parcels(id) on delete cascade,
  name       text not null check (btrim(name) <> '' and length(name) <= 160),
  phone      text check (length(phone) <= 40),
  share      text check (length(share) <= 20),                                                      -- as the title deed writes it: 1/4
  signed_on  date,
  note       text check (length(note) <= 500),
  created_at timestamptz not null default now()
);
create table public.la_talks (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  parcel_id  uuid not null references public.la_parcels(id) on delete cascade,
  on_day     date not null,
  kind       text not null check (kind in ('visit', 'call', 'letter', 'office')),
  mood       text not null check (mood in ('good', 'hard', 'none')),                                -- none: nobody was met
  note       text not null check (btrim(note) <> '' and length(note) <= 1000),
  state      text,                                                                                  -- what the parcel became with this talk
  next_on    date,
  by_user    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
-- A crew that moves along the route.
create table public.la_fronts (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  name       text not null check (btrim(name) <> '' and length(name) <= 120),
  km_from    numeric(9,3) not null check (km_from >= 0),                                             -- where it begins; it may run backwards
  km_to      numeric(9,3) not null check (km_to >= 0),
  per_day    numeric(8,1) not null check (per_day > 0 and per_day <= 20000),                        -- metres in a working day
  begins_on  date not null,
  at_km      numeric(9,3),                                                                          -- where it stands now
  at_on      date,
  closed_on  date,
  note       text check (length(note) <= 1000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  check (km_from <> km_to),
  check ((at_km is null) = (at_on is null) and (at_km is null or at_km between least(km_from, km_to) and greatest(km_from, km_to)))
);

-- ───────────── Neighbours ─────────────
create table public.la_complaints (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  number      text not null,
  on_day      date not null,
  person      text check (length(person) <= 160),
  phone       text check (length(phone) <= 40),
  parcel_id   uuid references public.la_parcels(id) on delete set null,
  km          numeric(9,3) check (km >= 0),
  place       text check (length(place) <= 160),
  kind        text not null check (kind in ('noise', 'dust', 'crack', 'water', 'road', 'access', 'crop', 'other')),
  what        text not null check (btrim(what) <> '' and length(what) <= 2000),
  answer_by   date not null,
  state       text not null default 'open' check (state in ('open', 'answered', 'closed')),
  answered_on date,
  closed_on   date,
  owner_id    uuid references auth.users(id) on delete set null,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (org_id, number)
);
create table public.la_complaint_steps (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  complaint_id uuid not null references public.la_complaints(id) on delete cascade,
  kind         text not null check (kind in ('answered', 'closed', 'again', 'note')),
  on_day       date not null,
  note         text not null check (btrim(note) <> '' and length(note) <= 2000),
  by_user      uuid default auth.uid() references auth.users(id) on delete set null,
  at           timestamptz not null default clock_timestamp()
);
-- Said at the kitchen table and forgotten a month later: money, a fence, water, a road, a call before the machines come.
create table public.la_promises (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  project_id   uuid not null references public.projects(id) on delete cascade,
  parcel_id    uuid references public.la_parcels(id) on delete cascade,
  complaint_id uuid references public.la_complaints(id) on delete cascade,
  kind         text not null check (kind in ('pay', 'restore', 'access', 'water', 'fence', 'notice', 'other')),
  what         text not null check (btrim(what) <> '' and length(what) <= 500),
  amount       numeric(16,2) check (amount > 0),
  currency     text check (length(currency) = 3),
  due_on       date,                                                                                -- empty: it holds all the time, such as a call before entering
  who          uuid references auth.users(id) on delete set null,
  done_on      date,
  done_note    text check (length(done_note) <= 500),
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz,
  check ((amount is null) = (currency is null) and (kind <> 'pay' or amount is not null))
);
-- Where the site may go and what it has to respect is no secret; who owns the land, what he is paid and what he said is.
select public.core_setup_table('la_parcels', null, 'land.parcels.change'), public.core_setup_table('la_fronts', null, 'land.parcels.change'),
       public.core_setup_table('la_owners', 'land.records.view', 'land.parcels.change'), public.core_setup_table('la_talks', 'land.records.view', null),
       public.core_setup_table('la_complaints', '(select public.has_perm(public.current_org(), ''land.records.view'')) or created_by = (select auth.uid()) or owner_id = (select auth.uid())', null),
       public.core_setup_table('la_complaint_steps', 'exists (select 1 from public.la_complaints c where c.id = complaint_id)', null),
       public.core_setup_table('la_promises', '(select public.has_perm(public.current_org(), ''land.records.view'')) or who = (select auth.uid()) or kind <> ''pay'' and (select public.is_active())', 'land.promises.change');

create or replace function public.la__may(p_key text) returns uuid language plpgsql stable security definer set search_path = public as $$
declare o uuid := current_org();
begin
  if not is_active() or core_is_external() or not has_perm(o, p_key) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  return o;
end $$;
-- Rows of a pasted parcel list: { name, place, km_from, km_to, side, area, used_as, how, owner, phone, share, expected, note }. A known parcel is brought up to date; empty cells change nothing.
create or replace function public.la_parcels_save(p_project uuid, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare org uuid := la__may('land.parcels.change'); r jsonb; x la_parcels; f numeric; t numeric; added int := 0; changed int := 0; people int := 0; n int := 0; nm text; ow text;
begin
  if not exists (select 1 from projects y where y.id = p_project and y.org_id = org) then raise exception 'Choose the project.'; end if;
  if coalesce(jsonb_array_length(p_rows), 0) = 0 then raise exception 'Paste the rows of the list first.'; end if;
  if jsonb_array_length(p_rows) > 3000 then raise exception 'At most 3,000 rows at a time.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1; nm := btrim(r->>'name'); f := nullif(r->>'km_from', '')::numeric; t := nullif(r->>'km_to', '')::numeric; ow := nullif(btrim(r->>'owner'), '');
    if coalesce(nm, '') = '' then raise exception 'Row % has no parcel.', n; end if;
    if f > t then select t, f into f, t; end if;
    if (f is null) <> (t is null) or f = t then raise exception 'Row %: a stretch needs a beginning and an end.', n; end if;
    select * into x from la_parcels where project_id = p_project and lower(name) = lower(nm) for update;
    if x.id is null then
      insert into la_parcels(org_id, project_id, name, place, km_from, km_to, side, area_m2, used_as, how, expected_on, note) values (org, p_project, nm, nullif(btrim(r->>'place'), ''), f, t, coalesce(nullif(r->>'side', ''), 'both'), nullif(r->>'area', '')::numeric,
        coalesce(nullif(r->>'used_as', ''), 'field'), coalesce(nullif(r->>'how', ''), 'buy'), nullif(r->>'expected', '')::date, nullif(btrim(r->>'note'), '')) returning * into x;
      added := added + 1;
    else
      update la_parcels set place = coalesce(nullif(btrim(r->>'place'), ''), place), km_from = coalesce(f, km_from), km_to = coalesce(t, km_to), side = coalesce(nullif(r->>'side', ''), side), area_m2 = coalesce(nullif(r->>'area', '')::numeric, area_m2),
        used_as = coalesce(nullif(r->>'used_as', ''), used_as), how = coalesce(nullif(r->>'how', ''), how), expected_on = coalesce(nullif(r->>'expected', '')::date, expected_on), note = coalesce(nullif(btrim(r->>'note'), ''), note), updated_by = auth.uid(), updated_at = now() where id = x.id;
      changed := changed + 1;
    end if;
    -- the same parcel on several rows: one row for each owner
    if ow is not null then
      if exists (select 1 from la_owners o where o.parcel_id = x.id and lower(o.name) = lower(ow)) then
        update la_owners o set phone = coalesce(nullif(btrim(r->>'phone'), ''), phone), share = coalesce(nullif(btrim(r->>'share'), ''), share) where o.parcel_id = x.id and lower(o.name) = lower(ow);
      else insert into la_owners(org_id, parcel_id, name, phone, share) values (org, x.id, ow, nullif(btrim(r->>'phone'), ''), nullif(btrim(r->>'share'), '')); people := people + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('added', added, 'changed', changed, 'owners', people);
end $$;
-- A visit, a call or a letter, and what came out of it. p: { on, kind, mood, note, next_on, state, expected_on, free_on, until_on, signed: [owner ids] }
create or replace function public.la_talk(p_parcel uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := la__may('land.parcels.change'); x la_parcels; d date := coalesce(nullif(p->>'on', '')::date, core_today()); s text := nullif(p->>'state', ''); fr date := nullif(p->>'free_on', '')::date;
begin
  select * into x from la_parcels where id = p_parcel and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if coalesce(btrim(p->>'note'), '') = '' then raise exception 'Write what was said.'; end if;
  if s = 'free' then fr := coalesce(fr, x.free_on, d); elsif s = 'back' then fr := coalesce(x.free_on, d); else fr := case when s is null then x.free_on end; end if;
  insert into la_talks(org_id, parcel_id, on_day, kind, mood, note, state, next_on) values (org, x.id, d, coalesce(nullif(p->>'kind', ''), 'visit'), coalesce(nullif(p->>'mood', ''), 'good'), btrim(p->>'note'), nullif(s, x.state), nullif(p->>'next_on', '')::date);
  update la_owners set signed_on = d where parcel_id = x.id and signed_on is null and id::text in (select jsonb_array_elements_text(coalesce(p->'signed', '[]')));
  update la_parcels set state = coalesce(s, state), free_on = fr, expected_on = case when p ? 'expected_on' then nullif(p->>'expected_on', '')::date else expected_on end, until_on = case when p ? 'until_on' then nullif(p->>'until_on', '')::date else until_on end, updated_by = auth.uid(), updated_at = now() where id = x.id;
end $$;
create or replace function public.la_promise_done(p_id uuid, p_on date default null, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); x la_promises; d date := coalesce(p_on, core_today());
begin
  select * into x from la_promises where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.who is distinct from auth.uid() or not is_active() or core_is_external() then perform la__may('land.promises.change'); end if; -- whoever has to do it may say that it is done
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  update la_promises set done_on = d, done_note = nullif(btrim(p_note), ''), updated_by = auth.uid(), updated_at = now() where id = x.id;
end $$;
create or replace function public.la_complaint_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid := nullif(p->>'id', '')::uuid; org uuid := la__may(case when nullif(p->>'id', '') is null and not has_perm(current_org(), 'land.complaints.change') then 'land.complaints.create' else 'land.complaints.change' end); x la_complaints; pr uuid := nullif(p->>'project_id', '')::uuid;
        d date := coalesce(nullif(p->>'on', '')::date, core_today()); pa uuid := nullif(p->>'parcel_id', '')::uuid; by_day date; o uuid := nullif(p->>'owner_id', '')::uuid;
begin
  if v is not null then
    select * into x from la_complaints where id = v and org_id = org for update;
    if x.id is null then raise exception 'Record not found'; end if;
    pr := x.project_id;
  elsif not exists (select 1 from projects y where y.id = pr and y.org_id = org) then raise exception 'Choose the project.'; end if;
  if coalesce(btrim(p->>'what'), '') = '' then raise exception 'Write what the neighbour said.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  by_day := coalesce(nullif(p->>'answer_by', '')::date, d + 7);
  if by_day < d then raise exception 'The answer cannot be due before the complaint came.'; end if;
  if pa is not null and not exists (select 1 from la_parcels y where y.id = pa and y.project_id = pr) or o is not null and not exists (select 1 from org_members m where m.org_id = org and m.user_id = o) then raise exception 'Record not found'; end if;
  if v is null then
    insert into la_complaints(org_id, project_id, number, on_day, kind, what, answer_by)
      select org, pr, 'KS-' || y.job_no || '-' || lpad(next_doc_no(org, 'la-KS-' || y.id)::text, 3, '0'), d, p->>'kind', btrim(p->>'what'), by_day from projects y where y.id = pr returning id into v;
  end if;
  update la_complaints set on_day = d, kind = p->>'kind', what = btrim(p->>'what'), answer_by = by_day, person = nullif(btrim(p->>'person'), ''), phone = nullif(btrim(p->>'phone'), ''), parcel_id = pa, km = nullif(p->>'km', '')::numeric, place = nullif(btrim(p->>'place'), ''),
    owner_id = o, updated_by = auth.uid(), updated_at = now() where id = v;
  return v;
end $$;
-- p: { kind: answered | closed | again | note, on, note, answer_by }. "Again" opens it once more: the same trouble came back.
create or replace function public.la_complaint_step(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); x la_complaints; k text := p->>'kind'; d date := coalesce(nullif(p->>'on', '')::date, core_today()); w text := btrim(p->>'note');
begin
  select * into x from la_complaints where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.owner_id is distinct from auth.uid() or not is_active() or core_is_external() then perform la__may('land.complaints.change'); end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if d < x.on_day then raise exception 'This day is before the complaint came.'; end if;
  if coalesce(w, '') = '' then raise exception 'Write what was done or said.'; end if;
  if k in ('answered', 'closed') and x.state = 'closed' then raise exception 'It is closed already.'; end if;
  insert into la_complaint_steps(org_id, complaint_id, kind, on_day, note) values (org, x.id, k, d, w);
  update la_complaints set state = case k when 'answered' then 'answered' when 'closed' then 'closed' when 'again' then 'open' else state end, answered_on = case when k in ('answered', 'closed') then coalesce(answered_on, d) when k = 'again' then null else answered_on end,
    closed_on = case when k = 'closed' then d when k = 'again' then null else closed_on end, answer_by = case when k = 'again' then coalesce(nullif(p->>'answer_by', '')::date, d + 7) else answer_by end, updated_by = auth.uid(), updated_at = now() where id = x.id;
end $$;

-- ───────────── Papers before the occupancy permit ─────────────
-- One set for each building or part that gets a permit of its own.
create table public.cm_permit_sets (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  title      text not null check (btrim(title) <> '' and length(title) <= 120),
  target_on  date,                                                                                  -- the day on which the permit is needed
  note       text check (length(note) <= 1000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (project_id, title)
);
create table public.cm_permits (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  set_id      uuid not null references public.cm_permit_sets(id) on delete cascade,
  sort        int not null default 0,
  title       text not null check (btrim(title) <> '' and length(title) <= 160),
  office      text check (length(office) <= 160),                                                   -- who gives it
  days        int not null default 10 check (days between 0 and 365),                               -- usual time from the application to the paper
  after       uuid[] not null default '{}',                                                         -- papers that must be there before it can be asked for
  asked_on    date,
  returned_on date,                                                                                 -- the office sent it back; it has to be asked for again
  got_on      date,
  ref_no      text check (length(ref_no) <= 80),
  owner_id    uuid references auth.users(id) on delete set null,
  note        text check (length(note) <= 1000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz
);
create table public.cm_permit_moves (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null default public.current_org() references public.organizations(id),
  permit_id uuid not null references public.cm_permits(id) on delete cascade,
  kind      text not null check (kind in ('asked', 'returned', 'got', 'back')),
  on_day    date not null,
  note      text check (length(note) <= 1000),
  by_user   uuid default auth.uid() references auth.users(id) on delete set null,
  at        timestamptz not null default clock_timestamp()
);
select public.core_setup_table('cm_permit_sets', null, null), public.core_setup_table('cm_permits', null, null), public.core_setup_table('cm_permit_moves', null, null);

-- p: { id, project_id, title, target_on, note, rows: [{ title, office, days, after: [numbers of the rows, from 0] }] }; the rows only when the set is opened.
create or replace function public.cm_permit_set_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := la__may('completions.permits.change'); v uuid := nullif(p->>'id', '')::uuid; pr uuid := nullif(p->>'project_id', '')::uuid; ids uuid[] := '{}'; r record; i uuid; t text := btrim(p->>'title');
begin
  if coalesce(t, '') = '' then raise exception 'Write which building or part it is.'; end if;
  if v is not null then
    update cm_permit_sets set title = t, target_on = nullif(p->>'target_on', '')::date, note = nullif(btrim(p->>'note'), ''), updated_by = auth.uid(), updated_at = now() where id = v and org_id = org;
    if not found then raise exception 'Record not found'; end if;
    return v;
  end if;
  if not exists (select 1 from projects y where y.id = pr and y.org_id = org) then raise exception 'Choose the project.'; end if;
  if exists (select 1 from cm_permit_sets s where s.project_id = pr and lower(s.title) = lower(t)) then raise exception '% has its list already.', t; end if;
  insert into cm_permit_sets(org_id, project_id, title, target_on, note) values (org, pr, t, nullif(p->>'target_on', '')::date, nullif(btrim(p->>'note'), '')) returning id into v;
  for r in select e.value as row, e.ordinality::int as n from jsonb_array_elements(coalesce(p->'rows', '[]')) with ordinality e order by e.ordinality loop
    insert into cm_permits(org_id, set_id, sort, title, office, days, after) values (org, v, r.n * 10, btrim(r.row->>'title'), nullif(btrim(r.row->>'office'), ''), coalesce(nullif(r.row->>'days', '')::int, 10),
      array(select ids[a.x::int + 1] from jsonb_array_elements_text(coalesce(r.row->'after', '[]')) a(x) where a.x::int + 1 < r.n)) returning id into i;
    ids := ids || i;
  end loop;
  return v;
end $$;
create or replace function public.cm_permit_set_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := la__may('completions.permits.change');
begin
  if exists (select 1 from cm_permits x where x.set_id = p_id and x.org_id = org and (x.asked_on is not null or x.got_on is not null or x.returned_on is not null)) then raise exception 'A paper of this list has been asked for already, so the list stays.'; end if;
  delete from cm_permit_sets where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
-- p: { id, set_id, title, office, days, after: [ids], owner_id, ref_no, note }
create or replace function public.cm_permit_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := la__may('completions.permits.change'); x cm_permits; v uuid := nullif(p->>'id', '')::uuid; s uuid := nullif(p->>'set_id', '')::uuid; a uuid[] := array(select e::uuid from jsonb_array_elements_text(coalesce(p->'after', '[]')) e); o uuid := nullif(p->>'owner_id', '')::uuid;
begin
  if coalesce(btrim(p->>'title'), '') = '' then raise exception 'Write the name of the paper.'; end if;
  if v is not null then
    select * into x from cm_permits where id = v and org_id = org for update;
    if x.id is null then raise exception 'Record not found'; end if;
    s := x.set_id;
  elsif not exists (select 1 from cm_permit_sets y where y.id = s and y.org_id = org) then raise exception 'Record not found'; end if;
  if exists (select 1 from unnest(a) q where not exists (select 1 from cm_permits y where y.id = q and y.set_id = s)) or o is not null and not exists (select 1 from org_members m where m.org_id = org and m.user_id = o) then raise exception 'Record not found'; end if;
  -- a paper cannot wait for itself, not even through others
  if v is not null and exists (with recursive w(id) as (select unnest(a) union select unnest(y.after) from cm_permits y join w on w.id = y.id) select 1 from w where w.id = v) then raise exception 'These papers would wait for each other.'; end if;
  if v is null then insert into cm_permits(org_id, set_id, sort, title) values (org, s, coalesce((select max(y.sort) from cm_permits y where y.set_id = s), 0) + 10, btrim(p->>'title')) returning id into v; end if;
  update cm_permits set title = btrim(p->>'title'), office = nullif(btrim(p->>'office'), ''), days = coalesce(nullif(p->>'days', '')::int, 10), after = a, owner_id = o, ref_no = nullif(btrim(p->>'ref_no'), ''), note = nullif(btrim(p->>'note'), ''), updated_by = auth.uid(), updated_at = now() where id = v;
  return v;
end $$;
-- p: { kind: asked | returned | got | back, on, note, ref_no }
create or replace function public.cm_permit_step(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); x cm_permits; k text := p->>'kind'; d date := coalesce(nullif(p->>'on', '')::date, core_today()); w text := nullif(btrim(p->>'note'), '');
begin
  select * into x from cm_permits where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.owner_id is distinct from auth.uid() or not is_active() or core_is_external() then perform la__may('completions.permits.change'); end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if k in ('asked', 'returned', 'got') and x.got_on is not null then raise exception 'This paper is there already.'; end if;
  if k = 'returned' and x.asked_on is null then raise exception 'It has not been asked for yet.'; end if;
  if k = 'returned' and w is null then raise exception 'Write why it came back.'; end if;
  if k in ('returned', 'got') and d < x.asked_on then raise exception 'This day is before the application.'; end if;
  insert into cm_permit_moves(org_id, permit_id, kind, on_day, note) values (org, x.id, k, d, w);
  update cm_permits set asked_on = case k when 'asked' then d when 'got' then coalesce(asked_on, d) when 'returned' then null else case when x.got_on is not null then asked_on end end,
    returned_on = case k when 'returned' then d when 'back' then returned_on else null end, got_on = case when k = 'got' then d end, ref_no = coalesce(nullif(btrim(p->>'ref_no'), ''), ref_no), updated_by = auth.uid(), updated_at = now() where id = x.id;
end $$;
create or replace function public.cm_permit_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := la__may('completions.permits.change'); x cm_permits;
begin
  select * into x from cm_permits where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.asked_on is not null or x.got_on is not null or x.returned_on is not null then raise exception 'This paper has been asked for already, so it stays in the list.'; end if;
  -- whatever waited for it now waits for what it waited for
  update cm_permits y set after = array(select distinct q from unnest(array_remove(y.after, x.id) || x.after) q), updated_by = auth.uid(), updated_at = now() where y.set_id = x.set_id and x.id = any(y.after);
  delete from cm_permits where id = x.id;
end $$;

-- ───────────── Machines abroad on a temporary import permit ─────────────
create table public.lg_stays (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  project_id     uuid not null references public.projects(id) on delete cascade,
  number         text not null check (btrim(number) <> '' and length(number) <= 60),                -- number of the declaration
  title          text not null check (btrim(title) <> '' and length(title) <= 160),
  point          text check (length(point) <= 120),                                                 -- where it came in
  in_on          date not null,
  until_on       date not null,                                                                     -- everything on it has to be out, extended or imported for good by then
  deposit        numeric(16,2) check (deposit > 0),                                                 -- lost when it stays longer
  currency       text check (length(currency) = 3),
  asked_on       date,                                                                              -- an extension was asked for
  asked_until    date,
  closed_on      date,
  outcome        text check (outcome in ('left', 'final')),
  consignment_id uuid references public.consignments(id) on delete set null,
  owner_id       uuid references auth.users(id) on delete set null,
  note           text check (length(note) <= 1000),
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_by     uuid references auth.users(id) on delete set null,
  updated_at     timestamptz,
  unique (org_id, number),
  check (until_on >= in_on and (deposit is null) = (currency is null) and (closed_on is null) = (outcome is null))
);
create table public.lg_stay_items (
  id       uuid primary key default gen_random_uuid(),
  org_id   uuid not null default public.current_org() references public.organizations(id),
  stay_id  uuid not null references public.lg_stays(id) on delete cascade,
  asset_id uuid references public.eq_assets(id) on delete cascade,                                  -- a machine of ours
  what     text check (length(what) <= 200),                                                        -- or anything else: formwork, a measuring set
  out_on   date,
  check ((asset_id is null) <> (nullif(btrim(what), '') is null))
);
create table public.lg_stay_moves (
  id       uuid primary key default gen_random_uuid(),
  org_id   uuid not null default public.current_org() references public.organizations(id),
  stay_id  uuid not null references public.lg_stays(id) on delete cascade,
  kind     text not null check (kind in ('asked', 'extended', 'refused', 'out', 'final', 'back')),
  on_day   date not null,
  until_on date,
  ref_no   text check (length(ref_no) <= 80),
  note     text check (length(note) <= 1000),
  by_user  uuid default auth.uid() references auth.users(id) on delete set null,
  at       timestamptz not null default clock_timestamp()
);
select public.core_setup_table('lg_stays', null, null), public.core_setup_table('lg_stay_items', null, null), public.core_setup_table('lg_stay_moves', null, null);

-- p: { id, project_id, number, title, point, in_on, until_on, deposit, currency, owner_id, note, assets: [ids], things: [texts] }. After the first save the last day changes through an extension only.
create or replace function public.lg_stay_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := la__may('logistics.stays.change'); x lg_stays; v uuid := nullif(p->>'id', '')::uuid; pr uuid := nullif(p->>'project_id', '')::uuid; i date := nullif(p->>'in_on', '')::date; u date := nullif(p->>'until_on', '')::date; o uuid := nullif(p->>'owner_id', '')::uuid; m text;
        a uuid[] := array(select distinct e::uuid from jsonb_array_elements_text(coalesce(p->'assets', '[]')) e); w text[] := array(select distinct btrim(e) from jsonb_array_elements_text(coalesce(p->'things', '[]')) e where btrim(e) <> '');
begin
  if v is not null then
    select * into x from lg_stays where id = v and org_id = org for update;
    if x.id is null then raise exception 'Record not found'; end if;
    if x.closed_on is not null then raise exception 'This permit is closed.'; end if;
    pr := x.project_id; u := x.until_on;
  elsif not exists (select 1 from projects y where y.id = pr and y.org_id = org) then raise exception 'Choose the project.'; end if;
  if coalesce(btrim(p->>'number'), '') = '' then raise exception 'Enter the number of the declaration.'; end if;
  if coalesce(btrim(p->>'title'), '') = '' then raise exception 'Write what came in.'; end if;
  if i is null or u is null then raise exception 'Enter the day it came in and the last day of the permit.'; end if;
  if u < i then raise exception 'The last day is before the day it came in.'; end if;
  if cardinality(a) + cardinality(w) = 0 then raise exception 'Choose the machines, or write what came in.'; end if;
  if exists (select 1 from lg_stays y where y.org_id = org and lower(y.number) = lower(btrim(p->>'number')) and y.id is distinct from v) then raise exception 'Declaration % is entered already.', btrim(p->>'number'); end if;
  if exists (select 1 from unnest(a) q where not exists (select 1 from eq_assets y where y.id = q and y.org_id = org)) or o is not null and not exists (select 1 from org_members k where k.org_id = org and k.user_id = o) then raise exception 'Record not found'; end if;
  select e.code into m from lg_stay_items t join lg_stays y on y.id = t.stay_id join eq_assets e on e.id = t.asset_id where t.asset_id = any(a) and t.out_on is null and y.closed_on is null and y.id is distinct from v limit 1;
  if m is not null then raise exception 'Machine % stands on another permit.', m; end if;
  if v is null then insert into lg_stays(org_id, project_id, number, title, in_on, until_on) values (org, pr, btrim(p->>'number'), btrim(p->>'title'), i, u) returning id into v; end if;
  update lg_stays set number = btrim(p->>'number'), title = btrim(p->>'title'), point = nullif(btrim(p->>'point'), ''), in_on = i, deposit = nullif(p->>'deposit', '')::numeric, currency = case when nullif(p->>'deposit', '') is not null then nullif(p->>'currency', '') end,
    owner_id = o, note = nullif(btrim(p->>'note'), ''), updated_by = auth.uid(), updated_at = now() where id = v;
  delete from lg_stay_items t where t.stay_id = v and t.out_on is null and (t.asset_id is not null and t.asset_id <> all(a) or t.what is not null and t.what <> all(w));
  insert into lg_stay_items(org_id, stay_id, asset_id) select org, v, q from unnest(a) q where not exists (select 1 from lg_stay_items t where t.stay_id = v and t.asset_id = q);
  insert into lg_stay_items(org_id, stay_id, what) select org, v, q from unnest(w) q where not exists (select 1 from lg_stay_items t where t.stay_id = v and t.what = q);
  return v;
end $$;
-- p: { kind: asked | extended | refused | out | final | back, on, until_on, ref_no, note, items: [ids] }
create or replace function public.lg_stay_step(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); x lg_stays; k text := p->>'kind'; d date := coalesce(nullif(p->>'on', '')::date, core_today()); u date := nullif(p->>'until_on', '')::date; n int; m lg_stay_moves;
begin
  select * into x from lg_stays where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.owner_id is distinct from auth.uid() or not is_active() or core_is_external() then perform la__may('logistics.stays.change'); end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if x.closed_on is not null and k <> 'back' then raise exception 'This permit is closed.'; end if;
  if d < x.in_on then raise exception 'This day is before the machines came in.'; end if;
  if k in ('asked', 'extended') and coalesce(u, x.asked_until) is null then raise exception 'Enter the new last day.'; end if;
  if k in ('asked', 'extended') and coalesce(u, x.asked_until) <= x.until_on then raise exception 'The new last day has to be after %.', to_char(x.until_on, 'DD.MM.YYYY'); end if;
  if k = 'refused' and x.asked_on is null then raise exception 'No extension has been asked for.'; end if;
  if k = 'out' then
    update lg_stay_items set out_on = d where stay_id = x.id and out_on is null and id::text in (select jsonb_array_elements_text(coalesce(p->'items', '[]')));
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Tick what has left the country.'; end if;
  end if;
  if k = 'back' then -- a permit that was closed by mistake is open again
    if x.closed_on is null then raise exception 'This permit is open.'; end if;
    update lg_stay_items set out_on = null where stay_id = x.id and out_on = x.closed_on;
  end if;
  insert into lg_stay_moves(org_id, stay_id, kind, on_day, until_on, ref_no, note) values (org, x.id, k, d, case when k in ('asked', 'extended') then coalesce(u, x.asked_until) end, nullif(btrim(p->>'ref_no'), ''), nullif(btrim(p->>'note'), ''));
  update lg_stays set until_on = case when k = 'extended' then coalesce(u, asked_until) else until_on end, asked_on = case when k = 'asked' then d when k in ('extended', 'refused') then null else asked_on end, asked_until = case when k = 'asked' then u when k in ('extended', 'refused') then null else asked_until end,
    closed_on = case when k = 'final' or k = 'out' and not exists (select 1 from lg_stay_items t where t.stay_id = x.id and t.out_on is null) then d end, outcome = case when k = 'final' then 'final' when k = 'out' and not exists (select 1 from lg_stay_items t where t.stay_id = x.id and t.out_on is null) then 'left' end,
    updated_by = auth.uid(), updated_at = now() where id = x.id;
end $$;
create or replace function public.lg_stay_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := la__may('logistics.stays.change');
begin
  if exists (select 1 from lg_stay_moves m where m.stay_id = p_id and m.org_id = org) then raise exception 'This permit has a history, so it stays.'; end if;
  delete from lg_stays where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;

-- ───────────── Files ─────────────
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := $q$when 'hse_scaffold' then 'hse.scaffolds.change'$q$; begin
  if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
  if position('la_parcel' in d) = 0 then execute replace(d, a, a || $q$ when 'la_parcel' then 'land.parcels.change' when 'la_complaint' then 'land.complaints.change' when 'cm_permit' then 'completions.permits.change' when 'lg_stay' then 'logistics.stays.change'$q$); end if;
end $do$;

-- ───────────── Reminders ─────────────
-- Once a day, only to the person who has to act: a promise that falls due, a neighbour who waits for his answer, a paper the office keeps longer than usual, a permit that ends.
create or replace function public.la_remind() returns int language plpgsql security definer set search_path = public as $$
declare r record; today date := core_today(); n int := 0; k int;
begin
  for r in
    select p.org_id, coalesce(p.who, p.created_by) as who, 'land' as module, 'A promise to a neighbour falls due: ' || p.what || ' · ' || to_char(p.due_on, 'DD.MM.YYYY') as title, '/app/land/promises?id=' || p.id as link, 'lapromise:' || p.id || ':' || p.due_on as rec
      from la_promises p where p.done_on is null and p.due_on between today - 1 and today + 3
    union all select c.org_id, coalesce(c.owner_id, c.created_by), 'land', 'A neighbour waits for an answer: ' || c.number || ' · ' || to_char(c.answer_by, 'DD.MM.YYYY'), '/app/land/complaints?id=' || c.id, 'lacomplaint:' || c.id || ':' || c.answer_by
      from la_complaints c where c.state = 'open' and c.answer_by between today - 1 and today + 1
    union all select x.org_id, coalesce(x.owner_id, x.created_by), 'completions', 'The office keeps this paper longer than usual: ' || x.title || ' · ' || s.title, '/app/completions/occupancy?set=' || s.id || '&id=' || x.id, 'cmpermit:' || x.id || ':' || x.asked_on
      from cm_permits x join cm_permit_sets s on s.id = x.set_id where x.got_on is null and x.asked_on + x.days between today - 3 and today - 1
    union all select s.org_id, coalesce(s.owner_id, s.created_by), 'logistics', 'A temporary import permit ends: ' || s.number || ' · ' || to_char(s.until_on, 'DD.MM.YYYY'), '/app/shipments/permits?id=' || s.id, 'lgstay:' || s.id || ':' || s.until_on || ':' || case when s.until_on - today > 15 then 45 when s.until_on - today > 5 then 15 else 5 end
      from lg_stays s where s.closed_on is null and s.until_on <= today + 45 loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = r.module and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'la-remind';
    perform cron.schedule('la-remind', '56 5 * * *', 'select public.la_remind()');
  end if;
end $$;

revoke all on function public.la__may(text), public.la_remind() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('la_parcels_save', 'la_talk', 'la_promise_done', 'la_complaint_save', 'la_complaint_step', 'cm_permit_set_save', 'cm_permit_set_drop', 'cm_permit_save', 'cm_permit_step', 'cm_permit_drop',
      'lg_stay_save', 'lg_stay_step', 'lg_stay_drop') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0164_land') on conflict do nothing;
