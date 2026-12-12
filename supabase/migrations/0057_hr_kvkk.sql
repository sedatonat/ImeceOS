-- 0057 · HR and privacy (KVKK): public holidays, working-day count, legal annual leave, consent record,
-- personal-data read log, data-subject requests, retention rules, assets tied to a person, exit, help-desk SLA.
-- İK ve KVKK: resmî tatil, iş günü, kanuna uygun yıllık izin, onay kaydı, kişisel veri okuma kaydı,
-- ilgili kişi talepleri, saklama süreleri, zimmetin personele bağlanması, işten çıkış, BT destek SLA.
-- İlke (FELSEFE 6): saat kaydın üzerinde işler, kişinin değil. Okuma kaydını kişinin kendisi de görür; gizli izleme yok.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('hr.holidays.change','hr','Holidays and work week: change','Resmî tatil ve çalışma haftası: değiştir'),
  ('hr.employees.offboard','hr','Exit: complete (suspends the account)','İşten çıkışı tamamla (hesabı askıya alır)'),
  ('core.privacy.manage','core','Privacy: requests, consents, read log','KVKK: talepler, onaylar, okuma kaydı');
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k from public.access_profiles p cross join (values ('hr.holidays.change'), ('hr.employees.offboard')) v(k)
  where p.code = 'hr_staff' on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'core.privacy.manage' from public.access_profiles p
  where p.code = 'org_admin' and p.is_system on conflict do nothing;

-- ───────────── 1 · Holidays and work week ─────────────
create table public.hr_settings (
  org_id           uuid primary key default public.current_org() references public.organizations(id) on delete cascade,
  saturday_workday boolean not null default true,      -- şantiyede Cumartesi çoğunlukla iş günüdür
  updated_at       timestamptz not null default now()
);
create table public.hr_holidays (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  day         date not null,
  name        text not null check (btrim(name) <> ''),
  half_day    boolean not null default false,          -- arife: öğleden sonra tatil
  needs_check boolean not null default false,          -- dini bayram tarihi: Diyanet takvimiyle doğrulanmalı
  created_at  timestamptz not null default now(),
  unique (org_id, day)
);

-- Türkiye: 2026 ve 2027. Dini bayramlar hesaplanmış tarihlerdir, "doğrulanmalı" işaretlidir.
create or replace function public.hr_seed_holidays(p_org uuid) returns void
language sql security definer set search_path = public as $$
  insert into hr_holidays(org_id, day, name, half_day, needs_check)
  select p_org, d::date, n, h, c from (values
    ('2026-01-01','Yılbaşı',false,false), ('2026-03-19','Ramazan Bayramı arifesi',true,true),
    ('2026-03-20','Ramazan Bayramı 1. gün',false,true), ('2026-03-21','Ramazan Bayramı 2. gün',false,true), ('2026-03-22','Ramazan Bayramı 3. gün',false,true),
    ('2026-04-23','Ulusal Egemenlik ve Çocuk Bayramı',false,false), ('2026-05-01','Emek ve Dayanışma Günü',false,false),
    ('2026-05-19','Atatürk''ü Anma, Gençlik ve Spor Bayramı',false,false), ('2026-05-26','Kurban Bayramı arifesi',true,true),
    ('2026-05-27','Kurban Bayramı 1. gün',false,true), ('2026-05-28','Kurban Bayramı 2. gün',false,true),
    ('2026-05-29','Kurban Bayramı 3. gün',false,true), ('2026-05-30','Kurban Bayramı 4. gün',false,true),
    ('2026-07-15','Demokrasi ve Millî Birlik Günü',false,false), ('2026-08-30','Zafer Bayramı',false,false),
    ('2026-10-28','Cumhuriyet Bayramı arifesi',true,false), ('2026-10-29','Cumhuriyet Bayramı',false,false),
    ('2027-01-01','Yılbaşı',false,false), ('2027-03-08','Ramazan Bayramı arifesi',true,true),
    ('2027-03-09','Ramazan Bayramı 1. gün',false,true), ('2027-03-10','Ramazan Bayramı 2. gün',false,true), ('2027-03-11','Ramazan Bayramı 3. gün',false,true),
    ('2027-04-23','Ulusal Egemenlik ve Çocuk Bayramı',false,false), ('2027-05-01','Emek ve Dayanışma Günü',false,false),
    ('2027-05-15','Kurban Bayramı arifesi',true,true), ('2027-05-16','Kurban Bayramı 1. gün',false,true),
    ('2027-05-17','Kurban Bayramı 2. gün',false,true), ('2027-05-18','Kurban Bayramı 3. gün',false,true), ('2027-05-19','Kurban Bayramı 4. gün; Atatürk''ü Anma, Gençlik ve Spor Bayramı',false,true),
    ('2027-07-15','Demokrasi ve Millî Birlik Günü',false,false), ('2027-08-30','Zafer Bayramı',false,false),
    ('2027-10-28','Cumhuriyet Bayramı arifesi',true,false), ('2027-10-29','Cumhuriyet Bayramı',false,false)
  ) v(d, n, h, c)
  on conflict (org_id, day) do nothing;
$$;
revoke all on function public.hr_seed_holidays(uuid) from public, anon, authenticated;

-- Working days between two dates: Sunday never, Saturday by the organisation's setting, holidays off, eve half.
create or replace function public._hr_working_days(p_org uuid, p_start date, p_end date) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when h.half_day then 0.5 when h.id is not null then 0 else 1 end), 0)
  from generate_series(p_start, p_end, interval '1 day') g(d)
  left join hr_holidays h on h.org_id = p_org and h.day = g.d::date
  where extract(isodow from g.d) <> 7
    and (extract(isodow from g.d) <> 6 or coalesce((select s.saturday_workday from hr_settings s where s.org_id = p_org), true));
$$;
revoke all on function public._hr_working_days(uuid, date, date) from public, anon, authenticated;
create or replace function public.hr_working_days(p_start date, p_end date) returns numeric
language sql stable security definer set search_path = public as $$
  select case when p_end >= p_start and p_end - p_start <= 400 and is_org_member(current_org())
    then _hr_working_days(current_org(), p_start, p_end) end;
$$;
grant execute on function public.hr_working_days(date, date) to authenticated;

-- ───────────── 2 · Leave days are counted by the database ─────────────
-- Only a request (pending) is counted; anything else is refused by the row rules anyway.
create or replace function public.hr_leave_days() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.start_date = old.start_date and new.end_date = old.end_date then return new; end if;
  if new.status <> 'pending' then return new; end if;
  if new.end_date < new.start_date then raise exception 'Bitiş tarihi başlangıçtan önce olamaz.' using errcode = '23514'; end if;
  if new.end_date - new.start_date > 366 then raise exception 'Bir izin talebi en çok bir yıl olabilir.' using errcode = '23514'; end if;
  new.days := _hr_working_days(new.org_id, new.start_date, new.end_date);
  if new.days <= 0 then
    raise exception 'Seçilen tarihlerde iş günü yok (hafta sonu ya da resmî tatil).' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger hr_leave_days before insert or update of start_date, end_date on public.hr_leaves
  for each row execute function public.hr_leave_days();

-- ───────────── Private part of the personnel file ─────────────
-- Read only through hr_open_private(), which writes the read log. The person reads their own directly.
create table public.hr_employee_private (
  employee_id       uuid primary key,
  org_id            uuid not null default public.current_org() references public.organizations(id),
  birth_date        date check (birth_date > date '1900-01-01'),
  address           text,
  emergency_contact text,
  updated_at        timestamptz not null default now(),
  updated_by        uuid default auth.uid(),
  foreign key (org_id, employee_id) references public.hr_employees(org_id, id) on delete cascade
);

-- ───────────── 3 · Legal annual leave (İş Kanunu 4857 md. 53) ─────────────
-- 1–5 years (5 included): 14 · more than 5, less than 15: 20 · 15 and more: 26. Age 18 or less, 50 or more: at least 20.
create or replace function public.hr_leave_entitlement(p_years int, p_age int) returns int
language sql immutable as $$
  select case when p_years is null or p_years < 1 then 0 else greatest(
    case when p_years <= 5 then 14 when p_years < 15 then 20 else 26 end,
    case when p_age is not null and (p_age <= 18 or p_age >= 50) then 20 else 0 end) end;
$$;
-- Earned on each anniversary of the start date up to p_until; unused days carry over (sum of all years).
create or replace function public.hr_leave_earned(p_start date, p_birth date, p_until date, p_contract numeric) returns numeric
language sql immutable as $$
  select coalesce(sum(greatest(public.hr_leave_entitlement(k,
           case when p_birth is null then null else extract(year from age((p_start + make_interval(years => k))::date, p_birth))::int end),
           coalesce(p_contract, 0))), 0)
  from generate_series(1, greatest(0, extract(year from age(p_until, p_start))::int)) k;
$$;
grant execute on function public.hr_leave_entitlement(int, int), public.hr_leave_earned(date, date, date, numeric) to authenticated;
comment on column public.hr_employees.annual_leave_days is 'Contract days per year if above the legal minimum (the legal amount is computed).';

-- Earned days need the birth date, which only the person reads directly; this function reads it for the
-- caller who may see the card (the person or HR) and returns only the counts, never the date.
create or replace function public.hr_leave_parts(p_employee uuid)
returns table(service_years int, earned numeric, next_accrual_on date, next_accrual_days int)
language sql stable security definer set search_path = public as $$
  with b as (
    select e.start_date, e.annual_leave_days, pv.birth_date, least(coalesce(e.end_date, current_date), current_date) as until
    from hr_employees e left join hr_employee_private pv on pv.employee_id = e.id
    where e.id = p_employee and e.org_id = current_org() and (hr_is_self(e.id) or has_perm(e.org_id, 'hr.employees.view'))
  ), y as (select b.*, greatest(0, extract(year from age(b.until, b.start_date))::int) as yrs from b)
  select y.yrs, hr_leave_earned(y.start_date, y.birth_date, y.until, y.annual_leave_days),
    (y.start_date + make_interval(years => y.yrs + 1))::date,
    greatest(hr_leave_entitlement(y.yrs + 1, case when y.birth_date is null then null
      else extract(year from age((y.start_date + make_interval(years => y.yrs + 1))::date, y.birth_date))::int end),
      coalesce(y.annual_leave_days, 0)::int)
  from y;
$$;
grant execute on function public.hr_leave_parts(uuid) to authenticated;

-- Row rules of the caller apply (security_invoker): the person sees their own balance, HR sees all.
create view public.hr_leave_balance with (security_invoker = true) as
select e.org_id, e.id as employee_id, p.service_years, p.earned,
  coalesce(u.used, 0) as used, coalesce(u.pending, 0) as pending, p.earned - coalesce(u.used, 0) as remaining,
  p.next_accrual_on, p.next_accrual_days
from public.hr_employees e
cross join lateral public.hr_leave_parts(e.id) p
left join lateral (
  select sum(l.days) filter (where l.status = 'approved') as used, sum(l.days) filter (where l.status = 'pending') as pending
  from public.hr_leaves l where l.employee_id = e.id and l.kind = 'annual') u on true;
revoke all on public.hr_leave_balance from anon;
grant select on public.hr_leave_balance to authenticated;

-- ───────────── 6 · Consent record (no IP address) ─────────────
-- Belongs to the person, not to an organisation (given before joining one). Append-only.
create table public.core_consents (
  id          bigserial primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('privacy_notice','terms')),
  version     text not null check (btrim(version) <> ''),
  accepted_at timestamptz not null default now(),
  unique (user_id, kind, version)
);
create or replace function public.core_consent_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into core_consents(user_id, kind, version)
  select new.id, c->>'kind', c->>'version'
  from jsonb_array_elements(case when jsonb_typeof(new.raw_user_meta_data->'consents') = 'array' then new.raw_user_meta_data->'consents' else '[]'::jsonb end) c
  where c->>'kind' in ('privacy_notice','terms') and btrim(coalesce(c->>'version', '')) <> ''
  on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_consent after insert on auth.users for each row execute function public.core_consent_on_signup();

-- ───────────── 7 · Personal-data read log ─────────────
create table public.core_pii_access_log (
  id           bigserial primary key,
  org_id       uuid not null references public.organizations(id) on delete cascade,
  actor        uuid not null,
  subject_type text not null default 'hr_employee',
  subject_id   uuid not null,
  fields       text[] not null,
  at           timestamptz not null default now()
);
create index core_pii_access_log_subject on public.core_pii_access_log(subject_id, at desc);

create or replace function public.hr_open_private(p_employee uuid)
returns table(birth_date date, address text, emergency_contact text)
language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org();
begin
  if not exists (select 1 from hr_employees where id = p_employee and org_id = v_org) then
    raise exception 'Yetkiniz yok.' using errcode = '42501';
  end if;
  if not hr_is_self(p_employee) then
    if not has_perm(v_org, 'hr.employees.view') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
    insert into core_pii_access_log(org_id, actor, subject_type, subject_id, fields)
      values (v_org, auth.uid(), 'hr_employee', p_employee, array['birth_date','address','emergency_contact']);
  end if;
  return query select p.birth_date, p.address, p.emergency_contact from hr_employee_private p where p.employee_id = p_employee;
end $$;
grant execute on function public.hr_open_private(uuid) to authenticated;

create or replace function public.hr_save_private(p_employee uuid, p_birth date, p_address text, p_emergency text) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org();
begin
  if not exists (select 1 from hr_employees where id = p_employee and org_id = v_org) or not has_perm(v_org, 'hr.employees.change') then
    raise exception 'Yetkiniz yok.' using errcode = '42501';
  end if;
  insert into hr_employee_private(employee_id, org_id, birth_date, address, emergency_contact)
    values (p_employee, v_org, p_birth, nullif(btrim(p_address), ''), nullif(btrim(p_emergency), ''))
  on conflict (employee_id) do update set birth_date = excluded.birth_date, address = excluded.address,
    emergency_contact = excluded.emergency_contact, updated_at = now(), updated_by = auth.uid();
end $$;
grant execute on function public.hr_save_private(uuid, date, text, text) to authenticated;

-- ───────────── 8 · Data-subject requests and retention ─────────────
create table public.core_privacy_requests (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('access','rectify','erase')),
  detail     text,
  status     text not null default 'open' check (status in ('open','in_progress','done','rejected')),
  due_on     date not null default (current_date + 30),   -- KVKK md. 13: en geç 30 gün
  answer     text,
  handled_by uuid,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'rejected' or btrim(coalesce(answer, '')) <> '')
);
create or replace function public.core_privacy_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.due_on := (now() at time zone 'Europe/Istanbul')::date + 30;
    new.status := 'open'; new.handled_by := null; new.handled_at := null;
    return new;
  end if;
  if (new.user_id, new.kind, new.org_id, new.due_on, new.created_at) is distinct from (old.user_id, old.kind, old.org_id, old.due_on, old.created_at)
     or new.detail is distinct from old.detail then
    raise exception 'Talebin kendisi değiştirilemez; yalnız durum ve yanıt yazılır.' using errcode = '42501';
  end if;
  if old.status in ('done','rejected') then raise exception 'Kapanmış talep değiştirilemez.' using errcode = '42501'; end if;
  if new.status in ('done','rejected') then new.handled_by := auth.uid(); new.handled_at := now(); end if;
  return new;
end $$;
create trigger core_privacy_guard before insert or update on public.core_privacy_requests
  for each row execute function public.core_privacy_guard();
create trigger zz_log_status after insert or update on public.core_privacy_requests for each row execute function public.core_log_status();

create table public.core_retention_rules (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  record_type text not null check (btrim(record_type) <> ''),
  label       text not null check (btrim(label) <> ''),
  keep_years  int not null check (keep_years between 1 and 50),
  starts      text not null default 'Kaydın kapanmasından',
  basis       text,
  unique (org_id, record_type)
);
create or replace function public.core_seed_retention(p_org uuid) returns void
language sql security definer set search_path = public as $$
  insert into core_retention_rules(org_id, record_type, label, keep_years, starts, basis) values
    (p_org, 'hr_employees', 'Personel özlük dosyası', 10, 'İşten ayrılıştan', 'İş Kanunu md. 75; genel zamanaşımı (örnek, hukuk onayı gerekir)'),
    (p_org, 'hr_leaves', 'İzin kayıtları', 10, 'İşten ayrılıştan', 'İş Kanunu md. 56; özlük dosyasıyla birlikte (örnek)'),
    (p_org, 'payroll', 'Bordro ve ücret kayıtları', 10, 'Dönem sonundan', 'VUK md. 253, TTK md. 82 (örnek)'),
    (p_org, 'accounting', 'Muhasebe belgeleri', 10, 'Mali yıl sonundan', 'TTK md. 82, VUK md. 253 (örnek)'),
    (p_org, 'core_consents', 'Aydınlatma ve kullanım onayları', 10, 'Hesabın kapanmasından', 'İspat yükü (örnek)'),
    (p_org, 'core_pii_access_log', 'Kişisel veri okuma kaydı', 2, 'Kayıt tarihinden', 'İç kural (örnek)'),
    (p_org, 'core_privacy_requests', 'İlgili kişi başvuruları', 3, 'Kapanıştan', 'İç kural (örnek)')
  on conflict (org_id, record_type) do nothing;
$$;
revoke all on function public.core_seed_retention(uuid) from public, anon, authenticated;

-- New organisations get the holiday calendar and the retention table.
create or replace function public.hr_org_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform hr_seed_holidays(new.id);
  perform core_seed_retention(new.id);
  return null;
end $$;
create trigger organizations_hr_defaults after insert on public.organizations for each row execute function public.hr_org_defaults();
do $$ declare o record; begin
  for o in select id from public.organizations loop
    perform public.hr_seed_holidays(o.id);
    perform public.core_seed_retention(o.id);
  end loop;
end $$;

-- Erase request: the HR file is anonymised; records kept by law stay, without the name.
create or replace function public.core_privacy_erase(p_request uuid) returns int
language plpgsql security definer set search_path = public as $$
declare r core_privacy_requests; n int;
begin
  select * into r from core_privacy_requests where id = p_request and org_id = current_org();
  if not found or not has_perm(r.org_id, 'core.privacy.manage') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  if r.kind <> 'erase' or r.status not in ('open','in_progress') then raise exception 'Yalnız açık silme talebi işlenir.' using errcode = '42501'; end if;
  delete from hr_employee_private p using hr_employees e where p.employee_id = e.id and e.org_id = r.org_id and e.user_id = r.user_id;
  update hr_employees set first_name = 'Anonim', last_name = upper(left(md5(id::text), 6)), email = null, phone = null, note = null, user_id = null
    where org_id = r.org_id and user_id = r.user_id;
  get diagnostics n = row_count;
  update core_privacy_requests set status = 'done',
    answer = coalesce(nullif(btrim(answer), ''), 'Personel kaydındaki kişisel veriler anonimleştirildi; yasal saklama süresi olan işlem kayıtları adsız tutulur.')
    where id = r.id;
  return n;
end $$;
grant execute on function public.core_privacy_erase(uuid) to authenticated;

-- ───────────── 9 · Assets tied to a person (free text stays) ─────────────
alter table public.it_assets add column employee_id uuid;
alter table public.it_assets add constraint it_assets_employee foreign key (org_id, employee_id)
  references public.hr_employees(org_id, id) on delete set null (employee_id);
create index it_assets_employee on public.it_assets(employee_id) where employee_id is not null;
alter table public.eq_tool_checkouts add column employee_id uuid;
alter table public.eq_tool_checkouts add constraint eq_tool_checkouts_employee foreign key (org_id, employee_id)
  references public.hr_employees(org_id, id) on delete set null (employee_id);
create index eq_tool_checkouts_employee on public.eq_tool_checkouts(employee_id) where employee_id is not null;

-- The free-text name finds the card when exactly one active person has that name; a chosen card fills the name.
create or replace function public.hr_link_holder() returns trigger
language plpgsql security definer set search_path = public as $$
declare col text := tg_argv[0]; v_name text := to_jsonb(new)->>tg_argv[0]; v_ids uuid[];
begin
  if tg_table_name = 'it_assets' and new.status in ('stock','retired') then
    new.employee_id := null;     -- depoya dönen ya da hurdaya ayrılan varlık kimsenin üzerinde değildir
    return new;
  end if;
  if tg_op = 'UPDATE' and btrim(coalesce(v_name, '')) <> '' and v_name is distinct from (to_jsonb(old)->>col)
     and new.employee_id is not distinct from old.employee_id then
    new.employee_id := null;     -- ad değişti: kart yeniden aranır
  end if;
  if new.employee_id is null and btrim(coalesce(v_name, '')) <> ''
     and (tg_table_name <> 'eq_tool_checkouts' or to_jsonb(new)->>'to_kind' = 'PERSON') then
    select array_agg(id) into v_ids from hr_employees
      where org_id = new.org_id and lower(first_name || ' ' || last_name) = lower(btrim(v_name)) and (end_date is null or end_date >= current_date);
    if cardinality(v_ids) = 1 then new.employee_id := v_ids[1]; end if;
  elsif new.employee_id is not null and btrim(coalesce(v_name, '')) = '' then
    select first_name || ' ' || last_name into v_name from hr_employees where id = new.employee_id and org_id = new.org_id;
    new := jsonb_populate_record(new, jsonb_build_object(col, v_name));
  end if;
  return new;
end $$;
create trigger ab_hr_link before insert or update on public.it_assets for each row execute function public.hr_link_holder('holder');
create trigger ab_hr_link before insert or update on public.eq_tool_checkouts for each row execute function public.hr_link_holder('to_name');

-- What a person still holds: IT assets in use or in repair, tools out.
create or replace function public._hr_holdings(p_org uuid, p_employee uuid)
returns table(source text, id uuid, code text, name text, since timestamptz)
language sql stable security definer set search_path = public as $$
  select 'it'::text, a.id, a.tag, coalesce(a.model, a.kind), a.created_at from it_assets a
    where a.org_id = p_org and a.employee_id = p_employee and a.status in ('in_use','repair')
  union all
  select 'tool'::text, c.id, x.code, x.name, c.out_at from eq_tool_checkouts c join eq_assets x on x.id = c.asset_id
    where c.org_id = p_org and c.employee_id = p_employee and c.status = 'OUT';
$$;
revoke all on function public._hr_holdings(uuid, uuid) from public, anon, authenticated;
create or replace function public.hr_employee_holdings(p_employee uuid)
returns table(source text, id uuid, code text, name text, since timestamptz)
language sql stable security definer set search_path = public as $$
  select h.* from _hr_holdings(current_org(), p_employee) h
  where hr_is_self(p_employee) or has_perm(current_org(), 'hr.employees.view');
$$;
grant execute on function public.hr_employee_holdings(uuid) to authenticated;

-- Names for pickers: HR, and IT staff who hand out assets. Only names and register numbers.
create or replace function public.hr_employee_picker()
returns table(id uuid, reg_no text, name text)
language sql stable security definer set search_path = public as $$
  select e.id, e.reg_no, e.first_name || ' ' || e.last_name from hr_employees e
  where e.org_id = current_org() and (e.end_date is null or e.end_date >= current_date)
    and (has_perm(current_org(), 'hr.employees.view') or has_perm(current_org(), 'it.assets.change') or has_perm(current_org(), 'it.assets.create'))
  order by e.last_name, e.first_name;
$$;
grant execute on function public.hr_employee_picker() to authenticated;

-- Accounts that can be linked to a personnel card (members of this organisation).
create or replace function public.hr_account_choices()
returns table(user_id uuid, name text)
language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email)
  from org_members m join profiles p on p.id = m.user_id
  where m.org_id = current_org() and m.kind = 'member' and has_perm(current_org(), 'hr.employees.change')
  order by 2;
$$;
grant execute on function public.hr_account_choices() to authenticated;

-- Who may receive a notice for a decision (for notifications only; fixed list of keys).
create or replace function public.core_holders_of(p_key text)
returns table(user_id uuid, name text)
language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email)
  from org_members m join profiles p on p.id = m.user_id
  where p_key in ('hr.leaves.decide','maliyet.expenses.decide','it.tickets.change')
    and is_org_member(current_org()) and m.org_id = current_org() and m.status = 'active'
    and (_decide(m.user_id, m.org_id, p_key, null, null)).allowed
  order by 2;
$$;
grant execute on function public.core_holders_of(text) to authenticated;

-- ───────────── 10 · Exit ─────────────
alter table public.hr_employees add column exit_completed_at timestamptz, add column exit_completed_by uuid;
create or replace function public.hr_exit_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.exit_completed_at, new.exit_completed_by) is distinct from (old.exit_completed_at, old.exit_completed_by)
     and coalesce(current_setting('hr.exit', true), '') <> 'on' then
    raise exception 'Çıkış yalnız “Çıkışı tamamla” ile işlenir.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger hr_exit_lock before update on public.hr_employees for each row execute function public.hr_exit_lock();

create or replace function public.hr_complete_exit(p_employee uuid) returns text
language plpgsql security definer set search_path = public as $$
declare e hr_employees; v_member uuid; n int;
begin
  select * into e from hr_employees where id = p_employee and org_id = current_org();
  if not found or not has_perm(e.org_id, 'hr.employees.offboard') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  if e.user_id = auth.uid() then raise exception 'Kendi çıkışınızı tamamlayamazsınız.' using errcode = '42501'; end if;
  if e.exit_completed_at is not null then raise exception 'Bu kişinin çıkışı zaten tamamlandı.' using errcode = '42501'; end if;
  if e.end_date is null or e.end_date > current_date then
    raise exception 'Önce işten ayrılış tarihini girin (bugün ya da geçmiş bir gün).' using errcode = '23514';
  end if;
  select count(*) into n from _hr_holdings(e.org_id, e.id);
  if n > 0 then raise exception 'Önce % zimmet iade alınmalı.', n using errcode = '23514'; end if;
  if e.user_id is not null then
    select m.id into v_member from org_members m where m.org_id = e.org_id and m.user_id = e.user_id;
    if v_member is not null then
      if exists (select 1 from member_profiles mp join access_profiles p on p.id = mp.profile_id and p.is_system and p.code = 'org_admin'
                 where mp.member_id = v_member) and not is_org_admin(e.org_id) then
        raise exception 'Kuruluş yöneticisinin hesabını yalnız bir kuruluş yöneticisi askıya alabilir.' using errcode = '42501';
      end if;
      update org_members set status = 'suspended' where id = v_member;
    end if;
  end if;
  perform set_config('hr.exit', 'on', true);
  update hr_employees set exit_completed_at = now(), exit_completed_by = auth.uid() where id = e.id;
  perform set_config('hr.exit', '', true);
  insert into work_events(org_id, actor, record_type, record_id, event, detail)
    values (e.org_id, auth.uid(), 'hr_employees', e.id::text, 'exit_completed', jsonb_build_object('account_suspended', v_member is not null));
  return case when v_member is not null then 'suspended' else 'no_account' end;
end $$;
grant execute on function public.hr_complete_exit(uuid) to authenticated;

-- ───────────── 11 · Help-desk SLA ─────────────
alter table public.it_tickets
  add column category text not null default 'other' check (category in ('hardware','software','account','network','other')),
  add column assigned_to uuid references auth.users(id),
  add column response_due_at timestamptz,
  add column resolve_due_at timestamptz,
  add column first_response_at timestamptz;
-- Hours by priority: urgent 1 / 8, normal 4 / 24, low 8 / 72 (response / resolution).
create or replace function public.it_sla_hours(p_priority text, out response int, out resolve int)
language sql immutable as $$
  select case p_priority when 'urgent' then 1 when 'low' then 8 else 4 end, case p_priority when 'urgent' then 8 when 'low' then 72 else 24 end;
$$;
grant execute on function public.it_sla_hours(text) to authenticated;
create or replace function public.it_ticket_sla() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if tg_op = 'INSERT' or new.priority is distinct from old.priority then
    select * into s from it_sla_hours(new.priority);
    new.response_due_at := coalesce(new.created_at, now()) + make_interval(hours => s.response);
    new.resolve_due_at := coalesce(new.created_at, now()) + make_interval(hours => s.resolve);
  end if;
  if tg_op = 'INSERT' then
    new.first_response_at := null;
    if not has_perm(new.org_id, 'it.tickets.change') then new.assigned_to := null; end if;
  elsif new.first_response_at is null and (new.status <> 'open' or btrim(coalesce(new.answer, '')) <> '') then
    new.first_response_at := now();
  elsif tg_op = 'UPDATE' then
    new.first_response_at := old.first_response_at;
  end if;
  if new.assigned_to is not null and not exists (select 1 from org_members m where m.org_id = new.org_id and m.user_id = new.assigned_to) then
    raise exception 'Atanan kişi bu kuruluşun üyesi değil.' using errcode = '23514';
  end if;
  return new;
end $$;
-- Existing tickets get their targets from the moment they were opened.
update public.it_tickets t set response_due_at = t.created_at + make_interval(hours => (public.it_sla_hours(t.priority)).response),
  resolve_due_at = t.created_at + make_interval(hours => (public.it_sla_hours(t.priority)).resolve);
create trigger it_ticket_sla before insert or update on public.it_tickets for each row execute function public.it_ticket_sla();

-- ───────────── 12 · Certificate expiry notices (in-app, once per state) ─────────────
create or replace function public.hr_certificate_notices() returns int
language plpgsql security definer set search_path = public as $$
declare c record; u uuid; n int := 0; k int;
begin
  for c in select x.*, e.user_id, e.first_name || ' ' || e.last_name as who
           from hr_certificates x join hr_employees e on e.id = x.employee_id
           where x.expires_on is not null and x.expires_on <= current_date + 30 and x.expires_on >= current_date - 7
             and e.exit_completed_at is null loop
    for u in select m.user_id from org_members m where m.org_id = c.org_id and m.status = 'active'
               and ((_decide(m.user_id, m.org_id, 'hr.employees.view', null, null)).allowed or m.user_id = c.user_id) loop
      insert into notifications(user_id, event, title, body, link, dedupe_key, created_by)
        values (u, 'due', case when c.expires_on < current_date then 'Belgenin süresi doldu: ' else 'Belgenin süresi doluyor: ' end || c.name,
                c.who || ' · ' || to_char(c.expires_on, 'DD.MM.YYYY'), '/app/ik?id=' || c.employee_id,
                'cert:' || c.id || ':' || c.expires_on || ':' || (c.expires_on < current_date) || ':' || u, null)
        on conflict (dedupe_key) do nothing;
      get diagnostics k = row_count; n := n + k;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.hr_certificate_notices() from public, anon, authenticated;
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'hr-certificates';
  perform cron.schedule('hr-certificates', '0 6 * * *', 'select public.hr_certificate_notices()');
exception when others then raise notice 'pg_cron yok: belge bildirimleri elle çağrılır (select public.hr_certificate_notices())';
end $$;

-- ───────────── Row rules ─────────────
do $$ declare t text; begin
  foreach t in array array['hr_settings','hr_holidays','hr_employee_private','core_pii_access_log','core_privacy_requests','core_retention_rules'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
  end loop;
end $$;
create index hr_holidays_org on public.hr_holidays(org_id, day);
create index core_privacy_requests_org on public.core_privacy_requests(org_id, status);
create index core_pii_access_log_org on public.core_pii_access_log(org_id, at desc);

create policy read on public.hr_settings for select to authenticated using (public.is_org_member(org_id));
create policy add on public.hr_settings for insert to authenticated with check (public.has_perm(org_id, 'hr.holidays.change'));
create policy change on public.hr_settings for update to authenticated
  using (public.has_perm(org_id, 'hr.holidays.change')) with check (public.has_perm(org_id, 'hr.holidays.change'));

create policy read on public.hr_holidays for select to authenticated using (public.is_org_member(org_id));
create policy add on public.hr_holidays for insert to authenticated with check (public.has_perm(org_id, 'hr.holidays.change'));
create policy change on public.hr_holidays for update to authenticated
  using (public.has_perm(org_id, 'hr.holidays.change')) with check (public.has_perm(org_id, 'hr.holidays.change'));
create policy remove on public.hr_holidays for delete to authenticated using (public.has_perm(org_id, 'hr.holidays.change'));

-- Only the person reads their own private part directly; HR goes through hr_open_private (logged).
create policy read on public.hr_employee_private for select to authenticated using (public.hr_is_self(employee_id));
revoke insert, update, delete on public.hr_employee_private from authenticated;

create policy read on public.core_pii_access_log for select to authenticated
  using (public.has_perm(org_id, 'core.privacy.manage') or (subject_type = 'hr_employee' and public.hr_is_self(subject_id)));
revoke insert, update, delete on public.core_pii_access_log from authenticated;

alter table public.core_consents enable row level security;
revoke all on public.core_consents from anon;
revoke update, delete on public.core_consents from authenticated;
-- The wall for a personal record: one's own, or people of the organisation one is working in.
create policy org_wall_person on public.core_consents as restrictive for all to public
  using (user_id = auth.uid() or public.shares_current_org(user_id)) with check (user_id = auth.uid());
create policy read on public.core_consents for select to authenticated
  using (user_id = auth.uid() or (public.shares_current_org(user_id) and public.has_perm(public.current_org(), 'core.privacy.manage')));
create policy add on public.core_consents for insert to authenticated with check (user_id = auth.uid() and public.is_active());

create policy read on public.core_privacy_requests for select to authenticated
  using (user_id = auth.uid() or public.has_perm(org_id, 'core.privacy.manage'));
create policy add on public.core_privacy_requests for insert to authenticated
  with check (user_id = auth.uid() and public.is_org_member(org_id));
create policy change on public.core_privacy_requests for update to authenticated
  using (public.has_perm(org_id, 'core.privacy.manage')) with check (public.has_perm(org_id, 'core.privacy.manage'));

create policy read on public.core_retention_rules for select to authenticated using (public.is_org_member(org_id));
create policy change on public.core_retention_rules for update to authenticated
  using (public.has_perm(org_id, 'core.privacy.manage')) with check (public.has_perm(org_id, 'core.privacy.manage'));
