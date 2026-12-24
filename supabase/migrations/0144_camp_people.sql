-- Camp (who sleeps where, meals against the caterer's invoice, shuttles, what is charged to the firms), the headcount plan of the sites with
-- recruitment, and one list for people who start and people who leave. A person stands on the personnel card that exists already; a bed, a device
-- or an account is looked up where it is kept, not typed again.

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('camp', 'Camp and meals', 'Kamp ve yemek', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'camp' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('camp.beds.view', 'camp', 'Camp: see who stays where', 'Kamp: kimin nerede kaldığını gör'),
  ('camp.beds.change', 'camp', 'Camp: give, move and empty a bed', 'Kamp: yatak ver, değiştir, boşalt'),
  ('camp.meals.change', 'camp', 'Meals: enter the numbers', 'Yemek: sayıları gir'),
  ('camp.shuttles.change', 'camp', 'Shuttles: routes and passengers', 'Servisler: güzergâh ve yolcu sayısı'),
  ('camp.charges.view', 'camp', 'Camp: see prices and amounts', 'Kamp: fiyat ve tutarları gör'),
  ('camp.charges.change', 'camp', 'Camp: check the caterer, charge the firms', 'Kamp: yemek faturasını kontrol et, firmalara yansıt'),
  ('camp.setup.change', 'camp', 'Camp: camps, rooms and prices', 'Kamp: kamplar, odalar ve fiyatlar'),
  ('hr.headcount.change', 'hr', 'Headcount plan of the sites: change', 'Şantiye kadro planı: değiştir'),
  ('hr.openings.create', 'hr', 'Recruitment: ask for people', 'İşe alım: personel iste'),
  ('hr.recruitment.view', 'hr', 'Recruitment: see the candidates', 'İşe alım: adayları gör'),
  ('hr.recruitment.change', 'hr', 'Recruitment: decide and follow', 'İşe alım: karar ver ve takip et'),
  ('hr.moves.view', 'hr', 'Joiners and leavers: see the list', 'Giriş ve çıkış listesi: gör'),
  ('hr.moves.change', 'hr', 'Joiners and leavers: tick what is done', 'Giriş ve çıkış listesi: yapılanı işaretle'),
  ('hr.move_rules.change', 'hr', 'Joiners and leavers: what is on the list', 'Giriş ve çıkış listesi: maddeleri belirle')
on conflict do nothing;

-- ───────────── Tables: camp ─────────────
create table public.cp_camps (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  name        text not null check (btrim(name) <> '' and length(name) <= 80),
  place       text check (length(place) <= 160),
  currency    text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  caterer_id  uuid references public.vendors(id) on delete set null,
  pay_by      text not null default 'eaten' check (pay_by in ('eaten', 'ordered')),               -- what the caterer is paid for
  manager_id  uuid references auth.users(id) on delete set null,
  is_active   boolean not null default true,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (org_id, name)
);
-- What one night or one meal costs us, and what a firm pays for it.
create table public.cp_prices (
  camp_id    uuid not null references public.cp_camps(id) on delete cascade,
  item       text not null check (item in ('bed', 'breakfast', 'lunch', 'dinner', 'night')),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  cost       numeric(12,2) check (cost >= 0),
  charge     numeric(12,2) check (charge >= 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  primary key (camp_id, item)
);
-- What was agreed with a firm: how many beds are kept for it, and what it pays.
create table public.cp_firms (
  camp_id    uuid not null references public.cp_camps(id) on delete cascade,
  vendor_id  uuid not null references public.vendors(id) on delete cascade,
  org_id     uuid not null default public.current_org() references public.organizations(id),
  beds       int not null default 0 check (beds >= 0),
  pays_beds  boolean not null default true,
  pays_empty boolean not null default false,                                                        -- beds that were kept but not used
  pays_meals boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  primary key (camp_id, vendor_id)
);
create table public.cp_rooms (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  camp_id    uuid not null references public.cp_camps(id) on delete cascade,
  block      text not null check (btrim(block) <> '' and length(block) <= 20),
  floor      int not null default 0 check (floor between -2 and 40),
  code       text not null check (btrim(code) <> '' and length(code) <= 20),
  beds       int not null default 4 check (beds between 1 and 24),
  kind       text not null default 'worker' check (kind in ('worker', 'staff', 'guest')),
  closed     text check (length(closed) <= 200),                                                    -- why nobody can be put here
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (camp_id, code)
);
create table public.cp_stays (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  camp_id     uuid not null references public.cp_camps(id) on delete cascade,
  room_id     uuid not null references public.cp_rooms(id) on delete restrict,
  bed         int not null check (bed >= 1),
  employee_id uuid references public.hr_employees(id) on delete set null,
  vendor_id   uuid references public.vendors(id) on delete set null,                                -- the firm of somebody who is not ours
  person      text not null check (btrim(person) <> '' and length(person) <= 120),
  from_on     date not null default (now() at time zone 'Europe/Istanbul')::date,                   -- the bed is kept from this day
  until_on    date,
  arrived_on  date,
  left_on     date,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  check (left_on is null or arrived_on is not null and left_on >= arrived_on)
);
create unique index cp_stays_one_bed on public.cp_stays(room_id, bed) where left_on is null;
create unique index cp_stays_one_person on public.cp_stays(employee_id) where left_on is null and employee_id is not null;
create index cp_stays_camp on public.cp_stays(camp_id, arrived_on);
-- How many were ordered and how many ate, per meal and firm; without a firm it is our own people.
create table public.cp_meals (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  camp_id    uuid not null references public.cp_camps(id) on delete cascade,
  day        date not null,
  meal       text not null check (meal in ('breakfast', 'lunch', 'dinner', 'night')),
  vendor_id  uuid references public.vendors(id) on delete cascade,
  ordered    int check (ordered between 0 and 20000),
  eaten      int check (eaten between 0 and 20000),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz
);
create unique index cp_meals_once on public.cp_meals(camp_id, day, meal, vendor_id) nulls not distinct;
-- What the caterer wrote on the invoice of a month.
create table public.cp_bills (
  camp_id    uuid not null references public.cp_camps(id) on delete cascade,
  month      date not null check (extract(day from month) = 1),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  invoice_no text check (length(invoice_no) <= 60),
  breakfast  int check (breakfast >= 0),
  lunch      int check (lunch >= 0),
  dinner     int check (dinner >= 0),
  night      int check (night >= 0),
  note       text check (length(note) <= 500),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  primary key (camp_id, month)
);
-- A month that was charged to a firm. The amount is a receivable from the firm; the numbers it stands on are kept here.
create table public.cp_charges (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  camp_id    uuid not null references public.cp_camps(id) on delete cascade,
  vendor_id  uuid not null references public.vendors(id) on delete cascade,
  month      date not null check (extract(day from month) = 1),
  nights     int not null, empty_nights int not null, breakfast int not null, lunch int not null, dinner int not null, night int not null,
  amount     numeric(14,2) not null check (amount > 0),
  currency   text not null,
  claim_id   uuid references public.vendor_claims(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (camp_id, vendor_id, month)
);
create table public.cp_routes (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  name       text not null check (btrim(name) <> '' and length(name) <= 80),
  from_place text not null check (btrim(from_place) <> '' and length(from_place) <= 80),
  to_place   text not null check (btrim(to_place) <> '' and length(to_place) <= 80),
  leaves_at  time not null,
  back_at    time,
  seats      int not null check (seats between 1 and 120),
  plate      text check (length(plate) <= 20),
  vendor_id  uuid references public.vendors(id) on delete set null,
  is_active  boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (project_id, name)
);
create table public.cp_route_costs (
  route_id   uuid primary key references public.cp_routes(id) on delete cascade,
  org_id     uuid not null default public.current_org() references public.organizations(id),
  day_price  numeric(12,2) not null check (day_price >= 0),
  currency   text not null default 'TRY' check (currency ~ '^[A-Z]{3}$')
);
create table public.cp_rides (
  route_id   uuid not null references public.cp_routes(id) on delete cascade,
  day        date not null,
  org_id     uuid not null default public.current_org() references public.organizations(id),
  riders     int not null check (riders between 0 and 500),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  primary key (route_id, day)
);

-- ───────────── Tables: people ─────────────
-- Which job title works on site, and in which trade. A title that is not here is office work.
create table public.hr_trade_titles (
  org_id uuid not null default public.current_org() references public.organizations(id),
  title  text not null check (btrim(title) <> ''),
  trade  text not null check (trade ~ '^[a-z_]{2,20}$'),
  primary key (org_id, title)
);
create table public.hr_headcount (
  project_id uuid not null references public.projects(id) on delete cascade,
  trade      text not null check (trade ~ '^[a-z_]{2,20}$'),
  month      date not null check (extract(day from month) = 1),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  planned    int not null check (planned between 0 and 20000),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  primary key (project_id, trade, month)
);
create table public.hr_openings (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  number     text not null default 'OP-0001',
  title      text not null check (btrim(title) <> '' and length(title) <= 120),
  trade      text check (trade ~ '^[a-z_]{2,20}$'),
  project_id uuid references public.projects(id) on delete set null,
  unit_id    uuid references public.org_units(id) on delete set null,
  people     int not null default 1 check (people between 1 and 2000),
  needed_on  date not null,
  reason     text not null default 'new' check (reason in ('new', 'replace')),
  detail     text check (length(detail) <= 1000),
  status     text not null default 'asked' check (status in ('asked', 'open', 'filled', 'cancelled')),
  owner_id   uuid references auth.users(id) on delete set null,                                     -- who looks for the people
  answer     text check (length(answer) <= 500),
  opened_on  date,
  closed_on  date,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (org_id, number)
);
create table public.hr_candidates (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  opening_id  uuid not null references public.hr_openings(id) on delete cascade,
  name        text not null check (btrim(name) <> '' and length(name) <= 120),
  phone       text check (length(phone) <= 40),
  source      text not null default 'other' check (source in ('referral', 'portal', 'agency', 'former', 'walkin', 'other')),
  stage       text not null default 'new' check (stage in ('new', 'talk', 'offer', 'hired', 'refused')),
  stage_on    date not null default (now() at time zone 'Europe/Istanbul')::date,
  refused_by  text check (refused_by in ('us', 'them')),
  note        text check (length(note) <= 1000),
  employee_id uuid references public.hr_employees(id) on delete set null,
  forgotten   boolean not null default false,                                                       -- the personal details were deleted, only the count stays
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz
);
alter table public.hr_settings add column candidate_days int not null default 180 check (candidate_days between 30 and 1095);
-- What has to be done when somebody starts or leaves. `code` names an item the application knows; an own item has a title. `auto` items tick themselves from the records.
create table public.hr_move_rules (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  kind       text not null check (kind in ('join', 'leave')),
  dept       text not null check (dept in ('hr', 'it', 'hse', 'camp', 'site', 'finance')),
  who        text not null default 'all' check (who in ('all', 'office', 'site')),
  code       text check (code ~ '^[a-z_]{2,20}$'),
  title      text check (btrim(title) <> '' and length(title) <= 160),
  days       int not null default 0 check (days between -60 and 90),                                -- counted from the first or the last working day
  auto       boolean not null default false,
  sort       int not null default 0,
  since      date not null default (now() at time zone 'Europe/Istanbul')::date,                    -- asked of people whose day is not before this one: nobody is late with something nobody asked for
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  check (code is not null or title is not null),
  unique (org_id, kind, code)
);
create table public.hr_move_done (
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  rule_id     uuid not null references public.hr_move_rules(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  done_on     date not null default (now() at time zone 'Europe/Istanbul')::date,
  done_by     uuid default auth.uid() references auth.users(id) on delete set null,
  note        text check (length(note) <= 300),
  primary key (employee_id, rule_id)
);

-- Looked up person by person here and on the work permits.
create index if not exists hr_leaves_employee on public.hr_leaves(employee_id, end_date);
create index if not exists hr_certificates_employee on public.hr_certificates(employee_id);

select public.core_setup_table('cp_camps', null, 'camp.setup.change');
select public.core_setup_table('cp_prices', 'camp.charges.view', 'camp.setup.change');
select public.core_setup_table('cp_firms', null, 'camp.setup.change');
select public.core_setup_table('cp_rooms', null, 'camp.setup.change');
select public.core_setup_table('cp_stays', 'camp.beds.view', 'camp.beds.change');
select public.core_setup_table('cp_meals', null, 'camp.meals.change');
select public.core_setup_table('cp_bills', 'camp.charges.view', 'camp.charges.change');
select public.core_setup_table('cp_charges', 'camp.charges.view', null);
select public.core_setup_table('cp_routes', null, 'camp.shuttles.change');
select public.core_setup_table('cp_route_costs', 'camp.charges.view', 'camp.shuttles.change');
select public.core_setup_table('cp_rides', null, 'camp.shuttles.change');
select public.core_setup_table('hr_trade_titles', null, 'hr.headcount.change');
select public.core_setup_table('hr_headcount', null, 'hr.headcount.change');
select public.core_setup_table('hr_openings', null, 'hr.recruitment.change');
select public.core_setup_table('hr_candidates', 'hr.recruitment.view', 'hr.recruitment.change');
select public.core_setup_table('hr_move_rules', 'hr.moves.view', 'hr.move_rules.change');
select public.core_setup_table('hr_move_done', 'hr.moves.view', 'hr.moves.change');
-- Anybody who may ask for people opens a request; the decision is made by others.
create policy ask on public.hr_openings for insert to authenticated with check (status = 'asked' and owner_id is null and (select public.has_perm(public.current_org(), 'hr.openings.create')));
create trigger zz_doc_number before insert on public.hr_openings for each row execute function public.core_doc_number('number', '^(OP-)(\d+)$', 'org');
-- A camp receivable is a kind of its own.
alter table public.vendor_claims drop constraint vendor_claims_kind_check;
alter table public.vendor_claims add constraint vendor_claims_kind_check check (kind in ('overbilling', 'fx_difference', 'return', 'damage', 'penalty', 'advance_refund', 'camp'));

-- ───────────── Rules for every organisation ─────────────
create or replace function public.hr_default_rules(p_org uuid) returns void language sql security definer set search_path = public as $$
  insert into hr_move_rules(org_id, kind, dept, who, code, days, auto, sort)
    select p_org, v.* from (values
      ('join', 'hr', 'all', 'contract', -1, false, 1), ('join', 'hr', 'office', 'sgk_in', -1, false, 2), ('join', 'hr', 'site', 'sgk_in_site', 0, false, 2), ('join', 'hr', 'all', 'health', -1, false, 3),
      ('join', 'hse', 'all', 'safety', 0, true, 4), ('join', 'hse', 'site', 'gear', 0, false, 5), ('join', 'it', 'office', 'account_in', 0, true, 6), ('join', 'it', 'office', 'device_in', 0, true, 7),
      ('join', 'camp', 'site', 'bed_in', 0, true, 8), ('join', 'camp', 'all', 'card_in', 0, false, 9),
      ('leave', 'site', 'office', 'handover', -3, false, 1), ('leave', 'site', 'office', 'tasks_out', 0, true, 2), ('leave', 'site', 'all', 'tools_out', 0, true, 3), ('leave', 'it', 'all', 'device_out', 0, true, 4),
      ('leave', 'it', 'all', 'account_out', 0, true, 5), ('leave', 'camp', 'site', 'bed_out', 0, true, 6), ('leave', 'camp', 'all', 'card_out', 0, false, 7), ('leave', 'hr', 'all', 'sgk_out', 10, false, 8),
      ('leave', 'finance', 'all', 'final_pay', 10, false, 9), ('leave', 'hr', 'all', 'certificate', 10, false, 10)) v(kind, dept, who, code, days, auto, sort)
     where not exists (select 1 from hr_move_rules r where r.org_id = p_org);
$$;
create or replace function public.core_module_profiles(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform core_module_profile(p_org, 'contracts', 'contracts_staff', 'Sözleşme ve hukuk', array['contracts.claims.change', 'contracts.instructions.create', 'contracts.instructions.change']);
  perform core_module_profile(p_org, 'tender', 'tender_staff', 'İhale ve teklif', '{}');
  perform core_module_profile(p_org, 'design', 'design_staff', 'Tasarım ve teknik ofis', array['design.questions.change', 'design.interfaces.change']);
  perform core_module_profile(p_org, 'completions', 'completions_staff', 'Devreye alma ve teslim', array['completions.steps.result', 'completions.papers.change', 'completions.defects.change']);
  perform core_module_profile(p_org, 'camp', 'camp_staff', 'Kamp ve idari işler', '{}');
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, a.id, k.key from access_profiles a join permissions k on k.key in ('hr.moves.view', 'hr.moves.change') and a.code in ('it_staff', 'camp_staff', 'payroll_staff') or k.key = 'hr.openings.create' and a.code = 'standard'
     where a.org_id = p_org on conflict do nothing;
  perform hr_default_rules(p_org);
end $$;
-- An organisation opened from now on starts like the ones that are there: ordinary members get of these modules only what the line above gives them, not every button.
create or replace function public.core_department_modules() returns text[] language sql immutable set search_path = public as $$ select array['contracts', 'tender', 'design', 'completions', 'camp'] $$;
create or replace function public.core_standard_profile(p_org uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from access_profiles where org_id = p_org and code = 'standard';
  if v is null then
    insert into access_profiles(org_id, code, name) values (p_org, 'standard', 'Standart') returning id into v;
    insert into profile_permissions(org_id, profile_id, permission)
      select p_org, v, key from permissions
      where (module <> all (array['core','hr','it'] || core_department_modules()) and key ~ '\.(create|change|delete|decide)$'
             and key not in ('maliyet.invoices.decide','maliyet.hakedis.decide','maliyet.expenses.decide'))
         or key in ('it.tickets.create', 'procurement.po_line.unit_price.view');
    perform core_module_profiles(p_org);
  end if;
  return v;
end $$;
revoke all on function public.core_standard_profile(uuid), public.core_department_modules() from public, anon, authenticated;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, k.key from public.access_profiles a join public.permissions k on k.key in ('hr.headcount.change', 'hr.openings.create', 'hr.recruitment.view', 'hr.recruitment.change', 'hr.moves.view', 'hr.moves.change', 'hr.move_rules.change')
   where a.code = 'hr_staff' or a.is_system and a.code = 'org_admin' on conflict do nothing;

-- ───────────── Beds ─────────────
create or replace function public.cp_stay_check() returns trigger language plpgsql security definer set search_path = public as $$
declare r cp_rooms; e hr_employees; today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  select * into r from cp_rooms where id = new.room_id;
  new.camp_id := r.camp_id;
  if new.left_on is null and (tg_op = 'INSERT' or new.room_id <> old.room_id or new.bed <> old.bed or old.left_on is not null) then
    if new.bed > r.beds then raise exception 'This room has only % beds', r.beds; end if;
    if r.closed is not null then raise exception 'This room is closed'; end if;
    if exists (select 1 from cp_stays s where s.room_id = new.room_id and s.bed = new.bed and s.left_on is null and s.id <> new.id) then raise exception 'This bed is taken'; end if;
    if new.employee_id is not null and exists (select 1 from cp_stays s where s.employee_id = new.employee_id and s.left_on is null and s.id <> new.id) then raise exception 'This person already has a bed'; end if;
  end if;
  if new.employee_id is not null then
    new.vendor_id := null;
    if tg_op = 'INSERT' then
      select * into e from hr_employees where id = new.employee_id;
      if new.left_on is null and (e.exit_completed_at is not null or e.end_date < today) then raise exception 'This person has left the company'; end if;
      new.person := e.first_name || ' ' || e.last_name;
    end if;
  elsif tg_op = 'INSERT' and new.vendor_id is null then raise exception 'Choose the firm of the person';
  end if;
  if new.arrived_on > today or new.left_on > today then raise exception 'The day cannot be in the future'; end if;
  return new;
end $$;
create trigger ab_check before insert or update on public.cp_stays for each row execute function public.cp_stay_check();
-- A room cannot become smaller than the beds that are in use.
create or replace function public.cp_room_check() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.beds < old.beds and exists (select 1 from cp_stays s where s.room_id = new.id and s.left_on is null and s.bed > new.beds) then raise exception 'Somebody still sleeps in a bed you take away'; end if;
  return new;
end $$;
create trigger ab_check before update on public.cp_rooms for each row execute function public.cp_room_check();
-- Everybody who has a bed now, with what the personnel records know: on leave today, or no longer with us. `p_check`: only the beds somebody should look at.
create or replace function public.cp_people(p_camp uuid default null, p_check boolean default false)
returns table(id uuid, camp_id uuid, room_id uuid, room text, bed int, employee_id uuid, vendor_id uuid, person text, reg_no text, title text, from_on date, until_on date, arrived_on date, state text, since date)
language sql stable security definer set search_path = public as $$
  with t as (select (now() at time zone 'Europe/Istanbul')::date as d), p as (
    select s.id, s.camp_id, s.room_id, r.code as room, s.bed, s.employee_id, s.vendor_id, s.person, e.reg_no, e.title, s.from_on, s.until_on, s.arrived_on, coalesce(e.end_date, e.exit_completed_at::date) as gone, t.d,
        case when e.exit_completed_at is not null or e.end_date < t.d then 'gone' when s.arrived_on is null then 'booked' when s.until_on < t.d then 'over' when l.id is not null then 'away' else 'in' end as state, l.start_date
      from t cross join cp_stays s join cp_rooms r on r.id = s.room_id left join hr_employees e on e.id = s.employee_id
        left join lateral (select v.id, v.start_date from hr_leaves v where v.employee_id = s.employee_id and v.status = 'approved' and t.d between v.start_date and v.end_date limit 1) l on true
     where s.org_id = current_org() and s.left_on is null and (p_camp is null or s.camp_id = p_camp) and has_perm(current_org(), 'camp.beds.view') and not core_is_external())
  select p.id, p.camp_id, p.room_id, p.room, p.bed, p.employee_id, p.vendor_id, p.person, p.reg_no, p.title, p.from_on, p.until_on, p.arrived_on, p.state, case p.state when 'gone' then p.gone when 'booked' then p.from_on when 'over' then p.until_on when 'away' then p.start_date else p.arrived_on end
    from p where not p_check or p.state in ('gone', 'over') or p.state = 'booked' and p.from_on < p.d - 3
$$;
-- One line per camp: how full it is and how many beds somebody should look at.
create or replace function public.cp_fill() returns table(camp_id uuid, beds int, closed int, own int, firms int, booked int, check_n int)
language sql stable security definer set search_path = public as $$
  select c.id, coalesce(r.beds, 0)::int, coalesce(r.closed, 0)::int, coalesce(s.own, 0)::int, coalesce(s.firms, 0)::int, coalesce(s.booked, 0)::int, coalesce(k.n, 0)::int
    from cp_camps c left join (select camp_id, sum(beds) filter (where closed is null) as beds, sum(beds) filter (where closed is not null) as closed from cp_rooms where org_id = current_org() group by 1) r on r.camp_id = c.id
      left join (select camp_id, count(*) filter (where arrived_on is not null and vendor_id is null) as own, count(*) filter (where arrived_on is not null and vendor_id is not null) as firms, count(*) filter (where arrived_on is null) as booked from cp_stays where org_id = current_org() and left_on is null group by 1) s on s.camp_id = c.id
      left join (select p.camp_id, count(*) as n from cp_people(null, true) p group by 1) k on k.camp_id = c.id
   where c.org_id = current_org() and is_active() and not core_is_external()
$$;
-- Our own people by name or number, with the bed they already have.
create or replace function public.cp_find_people(p_q text) returns table(id uuid, reg_no text, name text, title text, unit text, bed text)
language sql stable security definer set search_path = public as $$
  with f as (select translate(lower(replace(trim(p_q), 'İ', 'i')), 'ışğüçö', 'isguco') as q)
  select e.id, e.reg_no, e.first_name || ' ' || e.last_name, e.title, u.name, (select c.name || ' · ' || r.code from cp_stays s join cp_rooms r on r.id = s.room_id join cp_camps c on c.id = s.camp_id where s.employee_id = e.id and s.left_on is null)
    from f cross join hr_employees e left join org_units u on u.id = e.unit_id
   where length(f.q) >= 2 and e.org_id = current_org() and not core_is_external() and has_perm(current_org(), 'camp.beds.change')
     and e.exit_completed_at is null and (e.end_date is null or e.end_date >= (now() at time zone 'Europe/Istanbul')::date)
     and position(f.q in translate(lower(replace(e.reg_no || ' ' || e.first_name || ' ' || e.last_name, 'İ', 'i')), 'ışğüçö', 'isguco')) > 0
   order by e.last_name, e.first_name limit 12
$$;
-- Rooms in one go: block A, floors 1 to 3, twenty rooms of four beds.
create or replace function public.cp_add_rooms(p_camp uuid, p_block text, p_from int, p_to int, p_rooms int, p_beds int, p_kind text default 'worker') returns int
language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  if p_to < p_from or (p_to - p_from + 1) * p_rooms > 1000 or p_rooms < 1 then raise exception 'Between 1 and 1000 rooms in one go'; end if;
  if p_rooms > 99 then raise exception 'At most 99 rooms on a floor'; end if;
  insert into cp_rooms(camp_id, block, floor, code, beds, kind)
    select p_camp, upper(btrim(p_block)), f, upper(btrim(p_block)) || '-' || (f * 100 + r), p_beds, p_kind from generate_series(p_from, p_to) f, generate_series(1, p_rooms) r on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- A crew that arrives together: first the rooms where only people of the same firm sleep, then empty rooms in their block, then other empty rooms, then any free bed. Returns who got which bed.
create or replace function public.cp_place(p_camp uuid, p_people jsonb, p_vendor uuid, p_from date, p_arrived boolean, p_kind text default 'worker', p_block text default null) returns table(person text, room text, bed int)
language plpgsql security definer set search_path = public as $$
declare c cp_camps; who jsonb; spot record; today date := (now() at time zone 'Europe/Istanbul')::date; free int; want int := jsonb_array_length(p_people);
begin
  select * into c from cp_camps where id = p_camp and org_id = current_org();
  if c.id is null then raise exception 'Record not found'; end if;
  if not has_perm(c.org_id, 'camp.beds.change') or core_is_external() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  if want = 0 or want > 200 then raise exception 'Between 1 and 200 people in one go'; end if;
  if p_arrived and p_from > today then raise exception 'The day cannot be in the future'; end if;
  select count(*) into free from cp_rooms r, generate_series(1, r.beds) b where r.camp_id = p_camp and r.closed is null and r.kind = p_kind and (p_block is null or r.block = p_block) and not exists (select 1 from cp_stays s where s.room_id = r.id and s.bed = b and s.left_on is null);
  if free < want then raise exception 'Only % free beds of this kind', free; end if;
  for who in select value from jsonb_array_elements(p_people) loop
    select r.id, r.code, b as bed into spot from cp_rooms r cross join lateral generate_series(1, r.beds) b
        left join lateral (select count(*) as n, count(*) filter (where x.vendor_id is not distinct from p_vendor) as mine from cp_stays x where x.room_id = r.id and x.left_on is null) q on true
     where r.camp_id = p_camp and r.closed is null and r.kind = p_kind and (p_block is null or r.block = p_block) and not exists (select 1 from cp_stays s where s.room_id = r.id and s.bed = b and s.left_on is null)
     order by q.mine > 0 and q.mine = q.n desc, exists (select 1 from cp_stays x join cp_rooms y on y.id = x.room_id where y.camp_id = p_camp and y.block = r.block and x.left_on is null and x.vendor_id is not distinct from p_vendor) desc,
        q.n = 0 desc, r.block, r.floor, length(r.code), r.code, b limit 1;
    insert into cp_stays(org_id, camp_id, room_id, bed, employee_id, vendor_id, person, from_on, arrived_on) values (c.org_id, p_camp, spot.id, spot.bed, (who->>'employee')::uuid, p_vendor, coalesce(nullif(btrim(who->>'name'), ''), '—'), p_from, case when p_arrived then p_from end) returning cp_stays.person into person;
    room := spot.code; bed := spot.bed;
    return next;
  end loop;
end $$;
-- The beds to look at, in one go: whoever has left the company gets the last working day as the day of leaving the camp, a booking nobody used is deleted.
create or replace function public.cp_clear(p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if not has_perm(current_org(), 'camp.beds.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  for r in select * from cp_people(null, true) p where p.id = any(p_ids) loop
    if r.arrived_on is null then delete from cp_stays where id = r.id;
    else update cp_stays set left_on = least(today, greatest(arrived_on, r.since)) where id = r.id; end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ───────────── Meals ─────────────
-- How many people of each firm should be at the table: those who sleep in the camp that night, without the ones on leave.
create or replace function public.cp_expected(p_camp uuid, p_day date) returns table(vendor_id uuid, people int)
language sql stable security definer set search_path = public as $$
  select s.vendor_id, count(*)::int from cp_stays s left join hr_employees e on e.id = s.employee_id
   where s.camp_id = p_camp and s.org_id = current_org() and is_active() and not core_is_external() and s.arrived_on <= p_day and (s.left_on is null or s.left_on > p_day)
     and (e.id is null or e.end_date is null or e.end_date >= p_day)
     and not exists (select 1 from hr_leaves v where v.employee_id = s.employee_id and v.status = 'approved' and p_day between v.start_date and v.end_date) group by 1
$$;
create or replace function public.cp_save_meals(p_camp uuid, p_day date, p_what text, p_rows jsonb) returns int
language plpgsql security invoker set search_path = public as $$
declare n int; today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if not has_perm(current_org(), 'camp.meals.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  if p_what not in ('ordered', 'eaten') then raise exception 'Record not found'; end if;
  if p_what = 'eaten' and p_day > today or p_day > today + 14 then raise exception 'The day cannot be in the future'; end if;
  insert into cp_meals as m (camp_id, day, meal, vendor_id, ordered, eaten)
    select p_camp, p_day, r->>'meal', (r->>'vendor')::uuid, case when p_what = 'ordered' then (r->>'n')::int end, case when p_what = 'eaten' then (r->>'n')::int end from jsonb_array_elements(p_rows) r where nullif(r->>'n', '') is not null
    on conflict (camp_id, day, meal, vendor_id) do update set ordered = coalesce(excluded.ordered, m.ordered), eaten = coalesce(excluded.eaten, m.eaten);
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function public.cp_meal_days(p_camp uuid, p_from date, p_to date) returns table(day date, meal text, ordered int, eaten int)
language sql stable security invoker set search_path = public as $$
  select day, meal, sum(ordered)::int, sum(eaten)::int from cp_meals where camp_id = p_camp and day between p_from and p_to group by 1, 2 order by 1, 2
$$;

-- Per month and meal: ordered, eaten, and what the caterer is paid for.
create or replace function public.cp_meal_months(p_from date) returns table(camp_id uuid, month date, meal text, ordered int, eaten int, days int)
language sql stable security invoker set search_path = public as $$
  select camp_id, date_trunc('month', day)::date, meal, sum(ordered)::int, sum(eaten)::int, count(distinct day)::int from cp_meals where day >= p_from group by 1, 2, 3
$$;

-- ───────────── What a firm owes for a month ─────────────
create or replace function public.cp_month(p_camp uuid, p_month date) returns table(vendor_id uuid, people int, nights int, empty_nights int, breakfast int, lunch int, dinner int, night int, amount numeric)
language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', p_month)::date as a, least((date_trunc('month', p_month) + interval '1 month')::date, (now() at time zone 'Europe/Istanbul')::date) as b),
    ok as (select c.id from cp_camps c where c.id = p_camp and c.org_id = current_org() and has_perm(current_org(), 'camp.charges.view') and not core_is_external()),
    n as (select s.vendor_id, count(*)::int as people, sum(greatest(0, least(coalesce(s.left_on, m.b), m.b) - greatest(s.arrived_on, m.a)))::int as nights from ok join cp_stays s on s.camp_id = ok.id cross join m
           where s.vendor_id is not null and s.arrived_on < m.b and (s.left_on is null or s.left_on > m.a) group by 1),
    e as (select q.vendor_id, sum(q.eaten) filter (where q.meal = 'breakfast')::int as b, sum(q.eaten) filter (where q.meal = 'lunch')::int as l, sum(q.eaten) filter (where q.meal = 'dinner')::int as d, sum(q.eaten) filter (where q.meal = 'night')::int as n
            from ok join cp_meals q on q.camp_id = ok.id cross join m where q.vendor_id is not null and q.day >= m.a and q.day < (m.a + interval '1 month')::date group by 1),
    p as (select max(charge) filter (where item = 'bed') as bed, max(charge) filter (where item = 'breakfast') as b, max(charge) filter (where item = 'lunch') as l, max(charge) filter (where item = 'dinner') as d, max(charge) filter (where item = 'night') as n from ok join cp_prices q on q.camp_id = ok.id),
    x as (select v.id, coalesce(n.people, 0) as people, coalesce(n.nights, 0) as nights, case when f.pays_empty then greatest(0, f.beds * greatest(0, m.b - m.a) - coalesce(n.nights, 0)) else 0 end as empty_nights,
            coalesce(e.b, 0) as b, coalesce(e.l, 0) as l, coalesce(e.d, 0) as d, coalesce(e.n, 0) as n, coalesce(f.pays_beds, true) as pays_beds, coalesce(f.pays_meals, true) as pays_meals
            from (select vendor_id as id from n union select vendor_id from e union select q.vendor_id from ok join cp_firms q on q.camp_id = ok.id) v cross join m left join n on n.vendor_id = v.id left join e on e.vendor_id = v.id left join cp_firms f on f.camp_id = p_camp and f.vendor_id = v.id)
  select x.id, x.people, x.nights, x.empty_nights, x.b, x.l, x.d, x.n,
      round(case when x.pays_beds then (x.nights + x.empty_nights) * coalesce(p.bed, 0) else 0 end + case when x.pays_meals then x.b * coalesce(p.b, 0) + x.l * coalesce(p.l, 0) + x.d * coalesce(p.d, 0) + x.n * coalesce(p.n, 0) else 0 end, 2)
    from x cross join p
$$;
create or replace function public.cp_charge(p_camp uuid, p_vendor uuid, p_month date) returns uuid
language plpgsql security definer set search_path = public as $$
declare c cp_camps; r record; claim uuid; today date := (now() at time zone 'Europe/Istanbul')::date; m date := date_trunc('month', p_month)::date;
begin
  select * into c from cp_camps where id = p_camp and org_id = current_org();
  if c.id is null then raise exception 'Record not found'; end if;
  if not has_perm(c.org_id, 'camp.charges.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  if (m + interval '1 month')::date > today then raise exception 'The month is not over yet'; end if;
  if exists (select 1 from cp_charges q where q.camp_id = p_camp and q.vendor_id = p_vendor and q.month = m) then raise exception 'This month has been charged already'; end if;
  select * into r from cp_month(p_camp, m) q where q.vendor_id = p_vendor;
  if coalesce(r.amount, 0) <= 0 then raise exception 'There is nothing to charge'; end if;
  insert into vendor_claims(org_id, vendor_id, kind, amount, currency, due_date, owner, notes) values (c.org_id, p_vendor, 'camp', r.amount, c.currency, today + 30, auth.uid(), c.name || ' · ' || to_char(m, 'MM.YYYY')) returning id into claim;
  insert into cp_charges(org_id, camp_id, vendor_id, month, nights, empty_nights, breakfast, lunch, dinner, night, amount, currency, claim_id)
    values (c.org_id, p_camp, p_vendor, m, r.nights, r.empty_nights, r.breakfast, r.lunch, r.dinner, r.night, r.amount, c.currency, claim);
  return claim;
end $$;
-- Taken back as long as nobody has settled it with the firm.
create or replace function public.cp_charge_undo(p_camp uuid, p_vendor uuid, p_month date) returns void
language plpgsql security definer set search_path = public as $$
declare c cp_charges; s text;
begin
  select * into c from cp_charges where camp_id = p_camp and vendor_id = p_vendor and month = date_trunc('month', p_month)::date and org_id = current_org();
  if c.id is null then raise exception 'Record not found'; end if;
  if not has_perm(c.org_id, 'camp.charges.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  select status into s from vendor_claims where id = c.claim_id;
  if s is not null and s <> 'open' then raise exception 'This amount is already settled with the firm'; end if;
  delete from cp_charges where id = c.id;
  delete from vendor_claims where id = c.claim_id;
end $$;

-- ───────────── Headcount and recruitment ─────────────
-- On site by trade: the average of the days with a timesheet, the last day of each project, and how many of the trade are on our personnel cards.
create or replace function public.hr_headcount_board(p_from date) returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (select t.project_id, t.trade, t.work_date, sum(t.headcount)::int as n from timesheets t where t.org_id = current_org() and t.work_date >= p_from and t.trade is not null and is_active() and not core_is_external() group by 1, 2, 3),
    days as (select project_id, date_trunc('month', work_date)::date as m, count(distinct work_date)::numeric as k from d group by 1, 2), l as (select project_id, max(work_date) as on_day from d group by 1)
  select jsonb_build_object(
    'months', coalesce((select jsonb_agg(jsonb_build_object('p', x.project_id, 't', x.trade, 'm', x.m, 'n', x.n)) from (select d.project_id, d.trade, days.m, round(sum(d.n) / max(days.k))::int as n from d join days on days.project_id = d.project_id and days.m = date_trunc('month', d.work_date)::date group by 1, 2, 3) x), '[]'),
    'last', coalesce((select jsonb_agg(jsonb_build_object('p', d.project_id, 't', d.trade, 'n', d.n, 'd', l.on_day)) from d join l on l.project_id = d.project_id and l.on_day = d.work_date), '[]'),
    'cards', coalesce((select jsonb_object_agg(y.trade, y.n) from (select t.trade, count(*)::int as n from hr_employees e join hr_trade_titles t on t.org_id = e.org_id and t.title = e.title
        where e.org_id = current_org() and is_active() and not core_is_external() and e.exit_completed_at is null and (e.end_date is null or e.end_date >= (now() at time zone 'Europe/Istanbul')::date) group by 1) y), '{}'))
$$;
create or replace function public.hr_opening_moved() returns trigger language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' and nullif(btrim(new.answer), '') is null then raise exception 'Say why it is turned down'; end if;
  if new.status = 'open' then new.opened_on := coalesce(new.opened_on, today); end if;
  new.closed_on := case when new.status in ('filled', 'cancelled') then coalesce(new.closed_on, today) end;
  if new.status is distinct from old.status and new.created_by is distinct from auth.uid() and new.status <> 'asked' and exists (select 1 from org_members m where m.org_id = new.org_id and m.user_id = new.created_by and m.status = 'active') then
    insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by) values (new.created_by, 'info',
      case new.status when 'open' then 'We are looking for people: ' when 'filled' then 'The people you asked for were found: ' else 'Your request for people was turned down: ' end || new.number || ' ' || new.title, new.answer, '/app/hr/recruitment?id=' || new.id, false, 'op:' || new.id || ':' || new.status || ':' || clock_timestamp(), auth.uid()) on conflict (dedupe_key) do nothing;
  end if;
  return new;
end $$;
create trigger ab_moved before update on public.hr_openings for each row execute function public.hr_opening_moved();
-- The day of the last step is kept; when enough people have said yes the opening closes itself.
create or replace function public.hr_candidate_moved() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stage is distinct from old.stage then
    new.stage_on := (now() at time zone 'Europe/Istanbul')::date;
    if new.stage = 'refused' and new.refused_by is null then raise exception 'Say who said no'; end if;
    if new.stage <> 'refused' then new.refused_by := null; end if;
  end if;
  return new;
end $$;
create trigger ab_moved before update on public.hr_candidates for each row execute function public.hr_candidate_moved();
create or replace function public.hr_opening_fills() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stage = 'hired' and (tg_op = 'INSERT' or old.stage <> 'hired') then
    update hr_openings o set status = 'filled' where o.id = new.opening_id and o.status = 'open' and (select count(*) from hr_candidates c where c.opening_id = o.id and c.stage = 'hired') >= o.people;
  end if;
  return null;
end $$;
create trigger zz_fills after insert or update on public.hr_candidates for each row execute function public.hr_opening_fills();
-- The candidate becomes a personnel card with the first day of work; nothing is typed twice.
create or replace function public.hr_hire(p_candidate uuid, p_start date, p_reg_no text default null) returns uuid
language plpgsql security invoker set search_path = public as $$
declare c hr_candidates; o hr_openings; no text; last text; emp uuid; words text[];
begin
  select * into c from hr_candidates q where q.id = p_candidate;
  if c.id is null then raise exception 'Record not found'; end if;
  if c.employee_id is not null then raise exception 'This person has a personnel card already'; end if;
  if p_start is null then raise exception 'Enter the first day of work'; end if;
  if not has_perm(c.org_id, 'hr.employees.create') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  select * into o from hr_openings q where q.id = c.opening_id;
  words := regexp_split_to_array(btrim(c.name), '\s+');
  no := nullif(btrim(p_reg_no), '');
  if no is null then                                                                                 -- the next number after the highest one, in the same form
    select e.reg_no into last from hr_employees e where e.org_id = c.org_id and e.reg_no ~ '\d+$' order by length(e.reg_no) desc, e.reg_no desc limit 1;
    no := coalesce(regexp_replace(last, '\d+$', '') || lpad((substring(last from '\d+$')::bigint + 1)::text, length(substring(last from '\d+$')), '0'), '1');
  end if;
  insert into hr_employees(org_id, reg_no, first_name, last_name, title, unit_id, phone, start_date)
    values (c.org_id, no, case when array_length(words, 1) > 1 then array_to_string(words[1:array_length(words, 1) - 1], ' ') else words[1] end, case when array_length(words, 1) > 1 then words[array_length(words, 1)] else '—' end, o.title, o.unit_id, c.phone, p_start) returning id into emp;
  update hr_candidates q set stage = 'hired', employee_id = emp where q.id = c.id;
  if not found then raise exception 'You are not authorised' using errcode = '42501'; end if;
  return emp;
end $$;
-- Details of people who did not get the job are not kept for ever.
create or replace function public.hr_forget_candidates() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update hr_candidates c set name = '—', phone = null, note = null, forgotten = true from (select o.id, coalesce((select max(s.candidate_days) from hr_settings s where s.org_id = o.id), 180) as days from organizations o) o
   where o.id = c.org_id and not c.forgotten and c.employee_id is null and (c.stage = 'refused' or exists (select 1 from hr_openings p where p.id = c.opening_id and p.status in ('filled', 'cancelled'))) and c.stage_on < (now() at time zone 'Europe/Istanbul')::date - o.days;
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────── People who start, people who leave ─────────────
-- Each person with every item that applies: what the records know ticks itself, the rest is ticked by hand. A joiner may be marked as not needing a bed or a
-- device; for somebody who leaves only the record itself counts.
create or replace function public.hr_moves(p_kind text, p_from date, p_to date) returns table(employee_id uuid, reg_no text, name text, title text, unit text, day date, office boolean, closed boolean, items jsonb)
language sql stable security definer set search_path = public as $$
  with t as (select (now() at time zone 'Europe/Istanbul')::date as d), e as (
    select e.*, case p_kind when 'join' then e.start_date else e.end_date end as day, not exists (select 1 from hr_trade_titles q where q.org_id = e.org_id and q.title = e.title) as office
      from hr_employees e, t where e.org_id = current_org() and has_perm(current_org(), 'hr.moves.view') and not core_is_external()
       and case when p_kind = 'join' then e.start_date between p_from and p_to and (e.end_date is null or e.end_date >= t.d) else e.end_date between p_from and p_to or e.end_date < p_from and e.exit_completed_at is null end
     order by case p_kind when 'join' then e.start_date else e.end_date end limit 500)
  select e.id, e.reg_no, e.first_name || ' ' || e.last_name, e.title, u.name, e.day, e.office, e.exit_completed_at is not null,
      (select coalesce(jsonb_agg(jsonb_build_object('r', r.id, 'ok', case when r.auto and p_kind = 'leave' then a.ok else coalesce(a.ok, false) or d.rule_id is not null end, 'n', a.n, 'on', d.done_on, 'by', d.done_by, 'note', d.note) order by r.sort), '[]')
         from hr_move_rules r left join hr_move_done d on d.rule_id = r.id and d.employee_id = e.id
           left join lateral (select q.n, case when r.code in ('safety', 'account_in', 'device_in', 'bed_in') then q.n > 0 else q.n = 0 end as ok from (select case r.code
               when 'safety' then case when (hse_training(e.id)).training = 'valid' then 1 else 0 end
               when 'account_in' then (select count(*)::int from org_members m where m.org_id = e.org_id and m.user_id = e.user_id and m.status = 'active')
               when 'account_out' then (select count(*)::int from org_members m where m.org_id = e.org_id and m.user_id = e.user_id and m.status = 'active')
               when 'device_in' then (select count(*)::int from it_assets i where i.employee_id = e.id and i.status in ('in_use', 'repair'))
               when 'device_out' then (select count(*)::int from it_assets i where i.employee_id = e.id and i.status in ('in_use', 'repair'))
               when 'tools_out' then (select count(*)::int from eq_tool_checkouts c where c.employee_id = e.id and c.status = 'OUT')
               when 'tasks_out' then (select count(*)::int from tm_items k where k.org_id = e.org_id and k.assignee_id = e.user_id and k.resolved_at is null)
               when 'bed_in' then (select count(*)::int from cp_stays s where s.employee_id = e.id and s.left_on is null)
               when 'bed_out' then (select count(*)::int from cp_stays s where s.employee_id = e.id and s.left_on is null) else 0 end as n) q) a on r.auto
        where r.org_id = e.org_id and r.kind = p_kind and (r.who = 'all' or (r.who = 'office') = e.office)
          and (e.day >= r.since or r.auto and p_kind = 'leave')                                     -- an item counts from the day it was put on the list; what somebody still holds always counts
          and (r.code is distinct from 'bed_in' or a.n > 0 or exists (select 1 from hr_candidates c join hr_openings o on o.id = c.opening_id join cp_camps k on k.project_id = o.project_id and k.is_active where c.employee_id = e.id)))
    from e left join org_units u on u.id = e.unit_id
$$;

-- ───────────── Reminders ─────────────
-- The camp manager hears of beds to check when the list changes; whoever looks for people is told on Monday about candidates without an answer.
create or replace function public.cp_remind() returns int
language plpgsql security definer set search_path = public as $$
declare r record; today date := (now() at time zone 'Europe/Istanbul')::date; n int := 0; k int;
begin
  for r in select c.org_id, c.manager_id as who, 'Beds to check in ' || c.name || ': ' || count(*) as title, '/app/camp?c=' || c.id || '#check' as link, 'camp:' || c.id || ':' || md5(string_agg(s.id::text, ',' order by s.id)) as rec, 'camp' as module
      from cp_camps c join cp_stays s on s.camp_id = c.id and s.left_on is null left join hr_employees e on e.id = s.employee_id
     where c.is_active and c.manager_id is not null and (e.exit_completed_at is not null or e.end_date < today or s.arrived_on is null and s.from_on < today - 3 or s.until_on < today) group by c.id
    union all select o.org_id, o.owner_id, 'Candidates wait for an answer: ' || count(*), '/app/hr/recruitment?mine=1', 'cand:' || today, 'hr' from hr_openings o join hr_candidates c on c.opening_id = o.id
     where extract(isodow from today) = 1 and o.status = 'open' and o.owner_id is not null and c.stage in ('new', 'talk', 'offer') and c.stage_on <= today - 7 group by 1, 2 loop
    continue when not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = r.module and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  perform hr_forget_candidates();
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'cp-remind';
    perform cron.schedule('cp-remind', '45 5 * * *', 'select public.cp_remind()');
  end if;
end $$;

revoke all on function public.hr_default_rules(uuid), public.cp_stay_check(), public.cp_room_check(), public.hr_opening_moved(), public.hr_candidate_moved(), public.hr_opening_fills(), public.hr_forget_candidates(), public.cp_remind() from public, anon, authenticated;
revoke all on function public.cp_people(uuid, boolean), public.cp_fill(), public.cp_find_people(text), public.cp_add_rooms(uuid, text, int, int, int, int, text), public.cp_place(uuid, jsonb, uuid, date, boolean, text, text), public.cp_clear(uuid[]), public.cp_expected(uuid, date), public.cp_save_meals(uuid, date, text, jsonb),
  public.cp_meal_days(uuid, date, date), public.cp_meal_months(date), public.cp_month(uuid, date),
  public.cp_charge(uuid, uuid, date), public.cp_charge_undo(uuid, uuid, date), public.hr_headcount_board(date), public.hr_hire(uuid, date, text), public.hr_moves(text, date, date) from public, anon;
grant execute on function public.cp_people(uuid, boolean), public.cp_fill(), public.cp_find_people(text), public.cp_add_rooms(uuid, text, int, int, int, int, text), public.cp_place(uuid, jsonb, uuid, date, boolean, text, text), public.cp_clear(uuid[]), public.cp_expected(uuid, date), public.cp_save_meals(uuid, date, text, jsonb),
  public.cp_meal_days(uuid, date, date), public.cp_meal_months(date), public.cp_month(uuid, date),
  public.cp_charge(uuid, uuid, date), public.cp_charge_undo(uuid, uuid, date), public.hr_headcount_board(date), public.hr_hire(uuid, date, text), public.hr_moves(text, date, date) to authenticated;

insert into ops.schema_versions(version) values ('0144_camp_people') on conflict do nothing;
