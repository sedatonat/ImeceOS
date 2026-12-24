-- Rental invoices, minimum labour and the social security of subcontractors.
-- A rental invoice is compared, machine by machine, with our own daily slips before the last day to object. At the end of a construction job in Türkiye the
-- social security office asks whether enough labour was declared for the size of the job; the answer is kept here month by month, together with the
-- declarations of the subcontractors, because the main contractor answers for their unpaid premiums.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('equipment.rental_bills.change', 'equipment', 'Rental invoices: compare, accept, object', 'Kira faturası: karşılaştır, kabul et, itiraz et'),
  ('payroll.declarations.view', 'payroll', 'Social security declarations and minimum labour: see', 'SGK bildirgeleri ve asgari işçilik: gör'),
  ('payroll.declarations.change', 'payroll', 'Social security declarations and minimum labour: enter', 'SGK bildirgeleri ve asgari işçilik: gir')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, k.key from public.access_profiles a join public.permissions k on k.key in ('equipment.rental_bills.change', 'payroll.declarations.view', 'payroll.declarations.change')
   where a.is_system and a.code = 'org_admin' on conflict do nothing;

-- ───────────── Settings: periods and rates set by law, so they can be changed without a new version ─────────────
alter table public.fin_company_settings add column invoice_object_days int not null default 8 check (invoice_object_days between 1 and 60);   -- days to object to an invoice, from its arrival
alter table public.pr_settings
  add column declare_day int not null default 26 check (declare_day between 1 and 28),                                                         -- the declaration of a month is due on this day of the next one
  add column labour_share numeric(5,2) not null default 75 check (labour_share > 0 and labour_share <= 100);                                   -- the office asks for this share of the ratio
create or replace function public.fin_object_days(p_org uuid) returns int language sql stable security definer set search_path = public as $$
  select coalesce((select s.invoice_object_days from fin_company_settings s where s.org_id = p_org), (select s.invoice_object_days from fin_company_settings s where s.org_id is null limit 1), 8)
$$;

-- ───────────── Rental invoices ─────────────
alter table public.eq_rentals add column standby_pct numeric(5,2) not null default 50 check (standby_pct between 0 and 100);                  -- rent by the hour: the share paid for an idle hour
create table public.eq_rental_bills (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  vendor_id    uuid not null references public.vendors(id) on delete restrict,
  project_id   uuid references public.projects(id) on delete set null,                              -- empty when the invoice covers more than one site
  period       text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  invoice_id   uuid unique references public.invoices(id) on delete cascade,
  invoice_no   text not null check (btrim(invoice_no) <> '' and length(invoice_no) <= 60),
  invoice_date date not null,
  received_on  date not null,
  due_date     date,
  object_by    date not null default current_date,
  currency     text not null check (currency ~ '^[A-Z]{3}$'),
  amount       numeric(14,2) not null check (amount > 0),                                           -- without VAT, the sum of the lines
  vat_pct      numeric(5,2) not null default 20 check (vat_pct between 0 and 100),
  status       text not null default 'open' check (status in ('open', 'agreed', 'objected')),
  objected     numeric(14,2) not null default 0,
  claim_id     uuid references public.vendor_claims(id) on delete set null,
  note         text check (length(note) <= 500),
  decided_by   uuid references auth.users(id) on delete set null,
  decided_at   timestamptz,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (vendor_id, invoice_no)
);
create index eq_rental_bills_period on public.eq_rental_bills(org_id, period);
create table public.eq_rental_bill_lines (
  bill_id    uuid not null references public.eq_rental_bills(id) on delete cascade,
  rental_id  uuid not null references public.eq_rentals(id) on delete restrict,
  org_id     uuid not null default public.current_org() references public.organizations(id),
  amount     numeric(14,2) not null check (amount >= 0),
  accepted   numeric(14,2) not null default 0 check (accepted >= 0),                                -- above our own count but right: extra hours, transport
  reason     text check (length(reason) <= 300),
  due_amount numeric(14,2),                                                                         -- our count on the day of the decision, with how it was reached
  due        jsonb,
  objected   numeric(14,2) not null default 0,
  primary key (bill_id, rental_id),
  check (accepted = 0 or nullif(btrim(reason), '') is not null)
);
create or replace function public.eq_rental_can() returns boolean language sql stable security definer set search_path = public as $$
  select is_active() and not core_is_external() and (eq_is_dept() or has_perm(current_org(), 'equipment.rental_bills.change'))
$$;
-- Written only by the functions below, so that a decision always carries our own count.
select public.core_setup_table(t, '(select public.eq_rental_can())', null) from unnest(array['eq_rental_bills', 'eq_rental_bill_lines']) t;

-- The invoice of a rental firm is an invoice like any other: it is opened, corrected and taken back together with the comparison.
create or replace function public.eq_rental_bill_sync() returns trigger language plpgsql security definer set search_path = public as $$
declare i invoices; st text;
begin
  if tg_op = 'DELETE' then
    delete from invoices where id = old.invoice_id and status in ('received', 'matched', 'exception');
    return old;
  end if;
  new.object_by := new.received_on + fin_object_days(new.org_id);
  if new.received_on < new.invoice_date then raise exception 'The invoice cannot arrive before its own date'; end if;
  st := case new.status when 'agreed' then 'matched' when 'objected' then 'exception' else 'received' end;
  if new.invoice_id is null then
    select * into i from invoices x where x.vendor_id = new.vendor_id and x.invoice_no = new.invoice_no;
    if i.id is null then
      insert into invoices(org_id, project_id, vendor_id, invoice_no, invoice_date, due_date, currency, net_amount, vat_amount, status, received_at, created_by, notes)
        values (new.org_id, new.project_id, new.vendor_id, new.invoice_no, new.invoice_date, new.due_date, new.currency, new.amount, round(new.amount * new.vat_pct / 100, 2), st, new.received_on, new.created_by, 'Kira ' || new.period) returning id into new.invoice_id;
      return new;
    end if;
    if i.po_id is not null or exists (select 1 from eq_rental_bills b where b.invoice_id = i.id) then raise exception 'This invoice number is already recorded for the firm'; end if;
    new.invoice_id := i.id;
  end if;
  update invoices x set project_id = new.project_id, invoice_no = new.invoice_no, invoice_date = new.invoice_date, due_date = new.due_date, currency = new.currency, net_amount = new.amount, vat_amount = round(new.amount * new.vat_pct / 100, 2), status = st
   where x.id = new.invoice_id and x.status in ('received', 'matched', 'exception')
     and (x.project_id, x.invoice_no, x.invoice_date, x.due_date, x.currency, x.net_amount, x.vat_amount, x.status) is distinct from (new.project_id, new.invoice_no, new.invoice_date, new.due_date, new.currency, new.amount, round(new.amount * new.vat_pct / 100, 2), st);
  return new;
end $$;
create trigger ab_invoice before insert or update on public.eq_rental_bills for each row execute function public.eq_rental_bill_sync();
create trigger zz_invoice after delete on public.eq_rental_bills for each row execute function public.eq_rental_bill_sync();

-- What we owe for one month by our own slips. The running month counts up to today. A breakdown is not paid; an idle hour is paid by its share when the rent is by the hour.
create or replace function public.eq_rental_due(p_period text, p_vendor uuid default null) returns table(rental_id uuid, vendor_id uuid, project_id uuid, days int, month_days int, work_h numeric, idle_h numeric, down_h numeric, down_days numeric, slips int, no_slip int, extra_days int, qty numeric, due numeric)
language sql stable security definer set search_path = public as $$
  with m as materialized (select (p_period || '-01')::date as a, ((p_period || '-01')::date + interval '1 month')::date - 1 as z, least(((p_period || '-01')::date + interval '1 month')::date - 1, (now() at time zone 'Europe/Istanbul')::date) as till, eq_rental_can() as ok),
    r as (select k.*, greatest(k.on_hire, m.a) as d0, least(coalesce(k.off_hire, m.till), m.till) as d1, extract(day from m.z)::int as md, k.off_hire between m.a and m.z as ends
      from eq_rentals k, m where m.ok and k.org_id = current_org() and (p_vendor is null or k.vendor_id = p_vendor) and k.status in ('ON_HIRE', 'OFF_HIRE_REQ', 'OFF_HIRED') and k.on_hire <= m.till and (k.off_hire is null or k.off_hire >= m.a)),
    u as (select r.id, coalesce(sum(s.work_hours), 0) as w, coalesce(sum(s.standby_hours), 0) as i, coalesce(sum(s.breakdown_hours), 0) as b, count(s.id)::int as n from r left join eq_usage s on s.asset_id = r.asset_id and s.work_date between r.d0 and r.d1 group by 1),
    c as (select r.*, u.w, u.i, u.b, u.n, (r.d1 - r.d0 + 1) as dd, least(round(u.b / coalesce((select e.shift_hours from eq_classes e where e.code = r.class_code and (e.org_id = r.org_id or e.org_id is null) order by e.org_id nulls last limit 1), 10), 1), r.d1 - r.d0 + 1) as bd,
        case when r.ends then greatest(r.min_days - (r.off_hire - r.on_hire + 1), 0) else 0 end as ex,
        (select count(*)::int from generate_series(r.d0, r.d1, interval '1 day') g where extract(isodow from g) < 7) as wd from r join u on u.id = r.id),
    q as (select c.*, case c.rate_basis when 'HOUR' then c.w + c.i * c.standby_pct / 100 when 'DAY' then c.dd - c.bd + c.ex when 'WEEK' then (c.dd - c.bd + c.ex) / 7 else (c.dd - c.bd + c.ex) / c.md end as amount_of from c)
  select q.id, q.vendor_id, q.project_id, q.dd, q.md, q.w, q.i, q.b, q.bd, q.n, case when q.asset_id is null then 0 else greatest(q.wd - q.n, 0) end, q.ex, round(q.amount_of, 4), round(q.amount_of * q.rate, 2) from q
$$;

-- p: { id, vendor, period, invoice_no, invoice_date, received_on, due_date, vat_pct, note, lines: [{ rental, amount, accepted, reason }] }
create or replace function public.eq_rental_bill_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid := nullif(p->>'id', '')::uuid; org uuid := current_org(); firm uuid := nullif(p->>'vendor', '')::uuid; b eq_rental_bills; n int; found_n int; cur_n int; cur text; prj uuid; total numeric;
begin
  if not eq_rental_can() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  n := jsonb_array_length(coalesce(p->'lines', '[]'));
  if n = 0 then raise exception 'Choose the machines that are on the invoice.'; end if;
  if nullif(btrim(p->>'invoice_no'), '') is null or nullif(p->>'invoice_date', '') is null or nullif(p->>'received_on', '') is null then raise exception 'Enter the number and the date of the invoice, and the day it arrived.'; end if;
  if v is not null then
    select * into b from eq_rental_bills x where x.id = v and x.org_id = org for update;
    if b.id is null then raise exception 'Record not found'; end if;
    if b.status <> 'open' then raise exception 'This invoice is decided. Open it again first.'; end if;
    firm := b.vendor_id;
  end if;
  select count(*), count(distinct r.currency), min(r.currency), case when count(distinct r.project_id) = 1 and count(r.project_id) = count(*) then (array_agg(r.project_id))[1] end, sum((l->>'amount')::numeric) into found_n, cur_n, cur, prj, total
    from jsonb_array_elements(p->'lines') l join eq_rentals r on r.id = (l->>'rental')::uuid and r.vendor_id = firm and r.org_id = org;
  if found_n <> n then raise exception 'Record not found'; end if;
  if cur_n > 1 then raise exception 'Machines with different currencies cannot be on one invoice.'; end if;
  if coalesce(total, 0) <= 0 then raise exception 'Enter the amounts on the invoice.'; end if;
  if exists (select 1 from jsonb_array_elements(p->'lines') l where coalesce((l->>'accepted')::numeric, 0) > 0 and nullif(btrim(l->>'reason'), '') is null) then raise exception 'Say why more than our own count is accepted.'; end if;
  if v is null then
    insert into eq_rental_bills(org_id, vendor_id, project_id, period, invoice_no, invoice_date, received_on, due_date, currency, amount, vat_pct, note)
      values (org, firm, prj, p->>'period', btrim(p->>'invoice_no'), (p->>'invoice_date')::date, (p->>'received_on')::date, nullif(p->>'due_date', '')::date, cur, total, coalesce((p->>'vat_pct')::numeric, 20), nullif(btrim(p->>'note'), '')) returning id into v;
  else
    update eq_rental_bills set project_id = prj, invoice_no = btrim(p->>'invoice_no'), invoice_date = (p->>'invoice_date')::date, received_on = (p->>'received_on')::date, due_date = nullif(p->>'due_date', '')::date, currency = cur, amount = total,
      vat_pct = coalesce((p->>'vat_pct')::numeric, 20), note = nullif(btrim(p->>'note'), '') where id = v;
    delete from eq_rental_bill_lines where bill_id = v;
  end if;
  insert into eq_rental_bill_lines(bill_id, rental_id, org_id, amount, accepted, reason)
    select v, (l->>'rental')::uuid, org, (l->>'amount')::numeric, coalesce((l->>'accepted')::numeric, 0), nullif(btrim(l->>'reason'), '') from jsonb_array_elements(p->'lines') l;
  return v;
end $$;

-- What other invoices of the same month already took for a machine: a second invoice for the same days is objected in full.
create or replace function public.eq_rental_taken(p_bill uuid) returns table(rental_id uuid, amount numeric) language sql stable security definer set search_path = public as $$
  select l.rental_id, sum(o.amount - o.objected - o.accepted) from eq_rental_bills b join eq_rental_bill_lines l on l.bill_id = b.id
    join eq_rental_bill_lines o on o.rental_id = l.rental_id and o.bill_id <> b.id join eq_rental_bills x on x.id = o.bill_id and x.period = b.period and (x.status <> 'open' or (x.received_on, x.created_at) < (b.received_on, b.created_at))
   where b.id = p_bill and b.org_id = current_org() and eq_rental_can() group by 1
$$;

-- The decision: right, or an objection to the difference with a claim against the firm. p_expect is the difference the person saw on the screen.
create or replace function public.eq_rental_decide(p_bill uuid, p_expect numeric default null) returns text language plpgsql security definer set search_path = public as $$
declare b eq_rental_bills; total numeric; claim uuid; list text;
begin
  if not eq_rental_can() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  select * into b from eq_rental_bills x where x.id = p_bill and x.org_id = current_org() for update;
  if b.id is null then raise exception 'Record not found'; end if;
  if b.status <> 'open' then raise exception 'This invoice is decided. Open it again first.'; end if;
  update eq_rental_bill_lines l set due_amount = s.net, due = s.how, objected = case when l.amount - s.net - l.accepted < 1 then 0 else l.amount - s.net - l.accepted end
    from (select k.rental_id, greatest(coalesce(d.due, 0) - coalesce(t.amount, 0), 0) as net, coalesce(to_jsonb(d), '{}') - 'rental_id' - 'vendor_id' - 'project_id' || jsonb_build_object('taken', coalesce(t.amount, 0), 'rate', r.rate, 'basis', r.rate_basis) as how
      from eq_rental_bill_lines k join eq_rentals r on r.id = k.rental_id left join eq_rental_due(b.period, b.vendor_id) d on d.rental_id = k.rental_id left join eq_rental_taken(b.id) t on t.rental_id = k.rental_id where k.bill_id = b.id) s
   where l.bill_id = b.id and l.rental_id = s.rental_id;
  select coalesce(sum(l.objected), 0), string_agg(r.number, ', ' order by r.number) filter (where l.objected > 0) into total, list from eq_rental_bill_lines l join eq_rentals r on r.id = l.rental_id where l.bill_id = b.id;
  if p_expect is not null and abs(p_expect - total) > 0.01 then raise exception 'The count has changed since you opened the page. Look at the lines again.'; end if;
  if total > 0 then
    insert into vendor_claims(org_id, vendor_id, invoice_id, kind, amount, currency, due_date, owner, notes)
      values (b.org_id, b.vendor_id, b.invoice_id, 'overbilling', total, b.currency, b.object_by, auth.uid(), b.invoice_no || ' · ' || right(b.period, 2) || '.' || left(b.period, 4) || ' · ' || list) returning id into claim;
  end if;
  update eq_rental_bills set status = case when total > 0 then 'objected' else 'agreed' end, objected = total, claim_id = claim, decided_by = auth.uid(), decided_at = now() where id = b.id;
  return case when total > 0 then 'objected' else 'agreed' end;
end $$;
create or replace function public.eq_rental_reopen(p_bill uuid) returns void language plpgsql security definer set search_path = public as $$
declare b eq_rental_bills;
begin
  if not eq_rental_can() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  select * into b from eq_rental_bills x where x.id = p_bill and x.org_id = current_org() for update;
  if b.id is null then raise exception 'Record not found'; end if;
  if exists (select 1 from invoices i where i.id = b.invoice_id and i.status in ('approved', 'paid')) then raise exception 'This invoice is already approved for payment'; end if;
  if exists (select 1 from vendor_claims c where c.id = b.claim_id and c.status <> 'open') then raise exception 'This amount is already settled with the firm'; end if;
  update eq_rental_bills set status = 'open', objected = 0, claim_id = null, decided_by = null, decided_at = null where id = b.id;
  update eq_rental_bill_lines set objected = 0, due = null, due_amount = null where bill_id = b.id;
  delete from vendor_claims where id = b.claim_id;
end $$;
create or replace function public.eq_rental_bill_drop(p_bill uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not eq_rental_can() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  delete from eq_rental_bills x where x.id = p_bill and x.org_id = current_org() and x.status = 'open';
  if not found then raise exception 'This invoice is decided. Open it again first.'; end if;
end $$;

-- ───────────── People and their site ─────────────
alter table public.hr_employees add column project_id uuid references public.projects(id) on delete set null;
create index hr_employees_project_id on public.hr_employees(project_id);
create trigger aa_project_wall before insert or update of project_id on public.hr_employees for each row execute function public.core_fill_wall('org_id', 'project_id:projects:id');
do $do$ declare d text := pg_get_functiondef('public.hr_hire(uuid, date, text)'::regprocedure); begin
  if position('title, unit_id, phone, start_date)' in d) = 0 or position('c.phone, p_start)' in d) = 0 then raise exception 'patch: hr_hire'; end if;
  execute replace(replace(d, 'title, unit_id, phone, start_date)', 'title, unit_id, phone, start_date, project_id)'), 'c.phone, p_start)', 'c.phone, p_start, o.project_id)');
end $do$;

-- ───────────── Minimum labour ─────────────
create table public.pr_labour_ratios (
  org_id    uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  code      text not null check (btrim(code) <> '' and length(code) <= 40),
  name      text not null check (btrim(name) <> '' and length(name) <= 160),
  name_en   text check (length(name_en) <= 160),
  ratio     numeric(5,2) not null check (ratio > 0 and ratio <= 100),
  sort      int not null default 100,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  primary key (org_id, code)
);
create table public.pr_unit_costs (
  org_id  uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  year    int not null check (year between 2000 and 2100),
  class   text not null check (class ~ '^(I|II|III|IV|V)-[A-F]$'),
  amount  numeric(12,2) not null check (amount > 0),                                                -- TRY for a square metre
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  primary key (org_id, year, class)
);
create table public.pr_sites (
  project_id  uuid primary key references public.projects(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  file_no     text check (length(file_no) <= 60),                                                   -- the number of the workplace at the social security office
  kind        text not null default 'contract' check (kind in ('contract', 'building')),            -- by the progress payments, or by the area of the building
  ratio_code  text,
  ratio       numeric(5,2) not null check (ratio > 0 and ratio <= 100),
  area_m2     numeric(12,2) check (area_m2 > 0),
  class       text,
  started_on  date,
  finished_on date,
  cleared_on  date,                                                                                 -- the letter that nothing is owed
  note        text check (length(note) <= 500),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  check (kind = 'contract' or (area_m2 is not null and class is not null)),
  check (finished_on is null or started_on is null or finished_on >= started_on)
);
-- One line per site, firm and month; the line without a firm is our own.
create table public.pr_declarations (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  vendor_id  uuid references public.vendors(id) on delete restrict,
  period     text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  people     int not null check (people >= 0),
  days       int not null check (days >= 0),
  base       numeric(16,2) not null check (base >= 0),                                              -- the earnings the premium is counted on
  premium    numeric(16,2) check (premium >= 0),
  paid_on    date,
  note       text check (length(note) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique nulls not distinct (project_id, vendor_id, period)
);
create index pr_declarations_period on public.pr_declarations(org_id, period);
select public.core_setup_table(t, 'payroll.declarations.view', 'payroll.declarations.change') from unnest(array['pr_labour_ratios', 'pr_unit_costs', 'pr_sites', 'pr_declarations']) t;

-- The start of every organisation: who works with these pages, and the official lists (labour ratios: the list as amended on 23 June 2020; unit costs: the notices of the ministry), which it then keeps itself.
create or replace function public.pr_defaults(p_org uuid) returns void language sql security definer set search_path = public as $$
  insert into profile_permissions(org_id, profile_id, permission)
    select a.org_id, a.id, v.p from access_profiles a join (values ('accountant', 'equipment.rental_bills.change'), ('finance_approver', 'equipment.rental_bills.change'), ('accountant', 'payroll.declarations.view'), ('accountant', 'payroll.declarations.change'),
      ('payroll_staff', 'payroll.declarations.view'), ('payroll_staff', 'payroll.declarations.change'), ('finance_approver', 'payroll.declarations.view'), ('hr_staff', 'payroll.declarations.view')) v(code, p) on v.code = a.code where a.org_id = p_org on conflict do nothing;
  insert into pr_labour_ratios(org_id, code, name, name_en, ratio, sort) select p_org, v.* from (values
    ('building', 'Betonarme karkas bina, bütün işler', 'Reinforced concrete building, all works', 9, 10), ('prefab', 'Prefabrik bina', 'Prefabricated building', 7, 20),
    ('hospital_repair', 'Hastane onarımı', 'Hospital renovation', 11, 30), ('landscape', 'Çevre düzenleme ve toplu konut altyapısı', 'Landscaping and housing infrastructure', 9, 40),
    ('road', 'Yol inşaatı, sanat yapıları hariç', 'Road, without its structures', 4, 50), ('asphalt', 'Asfalt kaplama', 'Asphalt paving', 4, 60), ('earth', 'Makineli kazı', 'Excavation by machine', 4, 70),
    ('bridge_rc', 'Köprü ve viyadük, betonarme', 'Bridge or viaduct, reinforced concrete', 7.5, 80), ('bridge_steel', 'Köprü ve viyadük, çelik', 'Bridge or viaduct, steel', 8, 90),
    ('tunnel_big', 'Tünel, kesiti 10 m² ve üstü', 'Tunnel, section 10 m² and above', 5, 100), ('tunnel_small', 'Tünel, kesiti 10 m² altı', 'Tunnel, section below 10 m²', 9, 110),
    ('gas_plant', 'Doğalgaz santrali', 'Natural gas power plant', 7, 120), ('thermal_plant', 'Termik santral', 'Thermal power plant', 8, 130), ('geo_plant', 'Jeotermal santral', 'Geothermal power plant', 6.5, 140),
    ('solar_plant', 'Güneş enerjisi santrali', 'Solar power plant', 6, 150), ('wind_plant', 'Rüzgâr enerjisi santrali', 'Wind power plant', 6, 160),
    ('mechanical', 'Bina içi müşterek tesisat', 'Building services, all together', 8, 170), ('electrical', 'Elektrik tesisatı', 'Electrical installation', 10, 180)) v(code, name, name_en, ratio, sort)
   where not exists (select 1 from pr_labour_ratios t where t.org_id = p_org);
  insert into pr_unit_costs(org_id, year, class, amount) select p_org, v.* from (values
    (2023, 'III-B', 9000), (2023, 'IV-A', 10200), (2024, 'III-B', 14400), (2024, 'IV-A', 15300),
    (2025, 'II-A', 6600), (2025, 'II-B', 10200), (2025, 'II-C', 12400), (2025, 'III-A', 17100), (2025, 'III-B', 18200), (2025, 'III-C', 19150), (2025, 'IV-A', 21500), (2025, 'IV-B', 27500), (2025, 'IV-C', 32600),
    (2025, 'V-A', 34400), (2025, 'V-B', 35600), (2025, 'V-C', 39500), (2025, 'V-D', 43400), (2025, 'V-E', 86250),
    (2026, 'II-A', 8100), (2026, 'II-B', 12500), (2026, 'II-C', 15100), (2026, 'III-A', 19800), (2026, 'III-B', 21050), (2026, 'III-C', 23400), (2026, 'IV-A', 26450), (2026, 'IV-B', 33900), (2026, 'IV-C', 40500),
    (2026, 'V-A', 42350), (2026, 'V-B', 43850), (2026, 'V-C', 48750), (2026, 'V-D', 53500), (2026, 'V-E', 103500)) v(year, class, amount)
   where not exists (select 1 from pr_unit_costs t where t.org_id = p_org);
$$;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); begin
  if position('perform hse_default_topics(p_org);' in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
  execute replace(d, 'perform hse_default_topics(p_org);', 'perform hse_default_topics(p_org); perform pr_defaults(p_org);');
end $do$;
select public.pr_defaults(id) from public.organizations;

-- The cost of a square metre: the average of the years from the start up to the year before the completion (the year itself when both are the same). A year without a price takes the nearest one.
create or replace function public.pr_unit_cost(p_org uuid, p_class text, p_from int, p_to int) returns numeric language sql stable security definer set search_path = public as $$
  select round(avg((select c.amount from pr_unit_costs c where c.org_id = p_org and c.class = p_class order by abs(c.year - y), c.year desc limit 1)), 2) from generate_series(p_from, greatest(p_from, p_to - 1)) y
$$;

-- Every site in Türkiye: how much labour the size of the job asks for, now and at the end, against what was declared. Amounts in TRY.
create or replace function public.pr_labour_state() returns table(project_id uuid, contract numeric, billed numeric, progress numeric, base_total numeric, base_now numeric, unit_cost numeric, need_total numeric, need_now numeric, own numeric, firms numeric, months int, last_period text, premium_rate numeric)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, (now() at time zone 'Europe/Istanbul')::date as today, has_perm(current_org(), 'payroll.declarations.view') and is_active() and not core_is_external() as ok),
    s as (select p.id, coalesce(t.kind, 'contract') as kind, t.ratio, t.area_m2, t.class, coalesce(t.started_on, (select min(k.start_date) from fin_prime_contracts k where k.project_id = p.id)) as a, coalesce(t.finished_on, (select max(k.end_date) from fin_prime_contracts k where k.project_id = p.id)) as z, p.org_id
      from projects p join o on o.ok and p.org_id = o.id left join pr_sites t on t.project_id = p.id where p.country = 'TR' and (t.project_id is not null or p.is_active)),
    k as (select c.project_id, c.id, c.currency, coalesce((select sum(v.amount) from fin_prime_sov v where v.contract_id = c.id), 0) as amount from fin_prime_contracts c join s on s.id = c.project_id where c.status <> 'draft'),
    b as (select k.project_id, k.amount * coalesce(rp_fx(k.currency, o.today), 0) as amount,
        coalesce((select sum(v.amount * l.cum_pct / 100) from fin_client_billing_lines l join fin_prime_sov v on v.id = l.sov_id
          where l.billing_id = (select x.id from fin_client_billings x where x.contract_id = k.id and x.status <> 'draft' order by x.period_no desc limit 1)), 0) * coalesce(rp_fx(k.currency, o.today), 0) as done,
        coalesce((select sum(x.escalation_amount) from fin_client_billings x where x.contract_id = k.id and x.status <> 'draft'), 0) * coalesce(rp_fx(k.currency, o.today), 0) as esc from k, o),
    c as (select b.project_id, sum(b.amount) as amount, sum(b.done) as done, sum(b.esc) as esc from b group by 1),
    d as (select x.project_id, sum(x.base) filter (where x.vendor_id is null) as own, sum(x.base) filter (where x.vendor_id is not null) as firms, count(distinct x.period)::int as months, max(x.period) as last_period from pr_declarations x join s on s.id = x.project_id group by 1),
    q as (select s.*, coalesce(c.amount, 0) as amount, coalesce(c.done, 0) as done, coalesce(c.esc, 0) as esc, case when c.amount > 0 then least(c.done / c.amount, 1) else 0 end as pr,
        case when s.kind = 'building' then pr_unit_cost(s.org_id, s.class, coalesce(extract(year from s.a), extract(year from o.today))::int, coalesce(extract(year from s.z), extract(year from o.today))::int) end as uc from s cross join o left join c on c.project_id = s.id),
    w as (select q.*, case when q.kind = 'building' then q.area_m2 * q.uc else q.amount + q.esc end as bt, case when q.kind = 'building' then q.area_m2 * q.uc * q.pr else q.done + q.esc end as bn, coalesce((select g.labour_share from pr_settings g where g.org_id = q.org_id), 75) / 100 as sh from q)
  select w.id, round(w.amount, 2), round(w.done + w.esc, 2), round(w.pr, 4), round(w.bt, 2), round(w.bn, 2), w.uc, round(w.bt * w.ratio / 100 * w.sh, 2), round(w.bn * w.ratio / 100 * w.sh, 2), coalesce(d.own, 0), coalesce(d.firms, 0), coalesce(d.months, 0), d.last_period,
      (select x.sgk_employee_rate + x.sgk_employer_rate from pr_params x where (x.org_id = w.org_id or x.org_id is null) and x.valid_from <= (select o.today from o) order by x.valid_from desc, x.org_id nulls last limit 1)
    from w left join d on d.project_id = w.id
$$;

-- Our own line of a month, taken from payroll: the people whose personnel card carries the site.
create or replace function public.pr_take_own(p_period text) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); n int;
begin
  if not has_perm(org, 'payroll.declarations.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  if not exists (select 1 from pr_runs r where r.org_id = org and r.period = p_period) then raise exception 'There is no payroll for this month yet.'; end if;
  insert into pr_declarations(org_id, project_id, vendor_id, period, people, days, base, premium)
    select org, e.project_id, null, p_period, count(distinct l.employee_id), sum(l.days), round(sum(l.sgk_base), 2), round(sum(l.sgk_employee + l.unemp_employee + l.sgk_employer + l.unemp_employer), 2)
      from pr_lines l join pr_runs r on r.id = l.run_id and r.org_id = org and r.period = p_period join hr_employees e on e.id = l.employee_id join projects p on p.id = e.project_id and p.country = 'TR' group by e.project_id
  on conflict (project_id, vendor_id, period) do update set people = excluded.people, days = excluded.days, base = excluded.base, premium = excluded.premium where pr_declarations.paid_on is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────── Subcontractors ─────────────
-- Who was on our sites: working days, people a day and man-days of each firm in each month, from the timesheets of its crews.
create or replace function public.pr_firm_months(p_from text) returns table(project_id uuid, vendor_id uuid, period text, days int, people int, man_days int)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, has_perm(current_org(), 'payroll.declarations.view') and is_active() and not core_is_external() as ok)
  select t.project_id, coalesce(t.vendor_id, k.vendor_id), to_char(t.work_date, 'YYYY-MM'), count(distinct t.work_date)::int, round(sum(t.headcount)::numeric / count(distinct t.work_date))::int, sum(t.headcount)::int
    from o join timesheets t on o.ok and t.org_id = o.id and t.work_date >= (p_from || '-01')::date join projects p on p.id = t.project_id and p.country = 'TR' left join st_crews k on k.project_id = t.project_id and k.crew = t.crew
   where coalesce(t.vendor_id, k.vendor_id) is not null group by 1, 2, 3
$$;
-- The last month whose declaration and payment are both overdue: the premium of a month is paid by the end of the next one.
create or replace function public.pr_due_period(p_day date default (now() at time zone 'Europe/Istanbul')::date) returns text language sql immutable set search_path = public as $$
  select to_char(date_trunc('month', p_day) - interval '2 months', 'YYYY-MM')
$$;
-- 'missing' when the firm worked on a site in Türkiye in that month and its declaration is not here or not paid; empty when the question does not arise.
create or replace function public.pr_firm_gap(p_org uuid, p_vendor uuid, p_project uuid) returns text language sql stable security definer set search_path = public as $$
  with m as (select pr_due_period() as period), s as (select distinct t.project_id from m, timesheets t join projects p on p.id = t.project_id and p.country = 'TR' left join st_crews k on k.project_id = t.project_id and k.crew = t.crew
      where t.org_id = p_org and coalesce(t.vendor_id, k.vendor_id) = p_vendor and (p_project is null or t.project_id = p_project) and t.work_date >= (m.period || '-01')::date and t.work_date < ((m.period || '-01')::date + interval '1 month') and t.headcount > 0)
  select case when count(*) = 0 then null when bool_and(exists (select 1 from pr_declarations d, m where d.project_id = s.project_id and d.vendor_id = p_vendor and d.period = m.period and d.paid_on is not null)) then 'ok' else 'missing' end from s
$$;
alter table public.payment_doc_rules drop constraint payment_doc_rules_kind_check;
alter table public.payment_doc_rules add constraint payment_doc_rules_kind_check check (kind in ('insurance', 'sgk_clearance', 'tax_clearance', 'payroll', 'tax_certificate', 'activity_certificate', 'iso45001', 'sgk_month'));
create or replace function public.payment_doc_state(p_org uuid, p_vendor uuid, p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.j order by x.kind), '[]') from (
    select r.kind, jsonb_build_object('kind', r.kind, 'until', d.valid_until, 'state', case when d.id is null then 'missing' when d.valid_until < current_date then 'expired'
        when d.valid_until <= current_date + 30 then 'soon' else 'ok' end) as j
      from payment_doc_rules r
        left join lateral (select v.id, v.valid_until from vendor_documents v where v.org_id = p_org and v.vendor_id = p_vendor and v.kind = r.kind and (v.scope = 'company' or (v.scope = 'project' and v.project_id = p_project))
          order by v.valid_until desc nulls first limit 1) d on true
      where r.org_id = p_org and r.kind <> 'sgk_month' and (r.applies_to = 'all' or exists (select 1 from po o where o.org_id = p_org and o.vendor_id = p_vendor and o.po_type = 'SC' and o.status not in ('draft', 'declined', 'cancelled')))
    union all
    select r.kind, jsonb_build_object('kind', r.kind, 'until', null, 'state', g.state) from payment_doc_rules r cross join lateral (select pr_firm_gap(p_org, p_vendor, p_project) as state) g where r.org_id = p_org and r.kind = 'sgk_month' and g.state is not null) x
$$;

-- ───────────── Files ─────────────
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); begin
  if position($q$when 'hse_talk' then 'hse.talks.create'$q$ in d) = 0 then raise exception 'patch: core_file_perm'; end if;
  execute replace(d, $q$when 'hse_talk' then 'hse.talks.create'$q$, $q$when 'hse_talk' then 'hse.talks.create' when 'pr_declaration' then 'payroll.declarations.change' when 'pr_site' then 'payroll.declarations.change' when 'eq_rental_bill' then 'equipment.rental_bills.change'$q$);
end $do$;
-- A declaration lists people by name: its file is seen by those who see the declaration.
create or replace function public.pr_file_seen(p_type text, p_id uuid) returns boolean language sql stable security invoker set search_path = public as $$
  select case p_type when 'pr_declaration' then exists (select 1 from pr_declarations d where d.id = p_id) when 'pr_site' then exists (select 1 from pr_sites d where d.project_id = p_id) when 'eq_rental_bill' then exists (select 1 from eq_rental_bills d where d.id = p_id) else true end
$$;
create policy pr_file_wall on public.attachments as restrictive for all to public using (doc_type not in ('pr_declaration', 'pr_site', 'eq_rental_bill') or public.pr_file_seen(doc_type, doc_id)) with check (doc_type not in ('pr_declaration', 'pr_site', 'eq_rental_bill') or public.pr_file_seen(doc_type, doc_id));

-- ───────────── The shared payroll figures were a guess for 2026 ─────────────
-- Ceiling nine times the minimum wage, employer share one point higher, incentive two points outside manufacturing (Law 7566, from January 2026); four points in 2025 (Law 7524).
update public.pr_params set sgk_ceiling = 297270, sgk_employer_rate = 0.2175, employer_incentive_rate = 0.02,
    note = '2026: SGK tavanı asgari ücretin 9 katı, işveren payı %21,75, imalat dışı teşvik 2 puan (7566 sayılı Kanun). Kıdem tavanını ve gelir vergisi dilimlerini sorumlu kişi doğrulamalı.'
  where org_id is null and valid_from = date '2026-01-01' and sgk_ceiling = 247725 and sgk_employer_rate = 0.2075;
update public.pr_params set employer_incentive_rate = 0.04 where org_id is null and valid_from in (date '2025-01-01', date '2025-07-01') and employer_incentive_rate = 0.05;

revoke all on function public.fin_object_days(uuid), public.eq_rental_bill_sync(), public.pr_defaults(uuid), public.pr_unit_cost(uuid, text, int, int), public.pr_firm_gap(uuid, uuid, uuid), public.payment_doc_state(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.eq_rental_can(), public.eq_rental_due(text, uuid), public.eq_rental_bill_save(jsonb), public.eq_rental_taken(uuid), public.eq_rental_decide(uuid, numeric), public.eq_rental_reopen(uuid), public.eq_rental_bill_drop(uuid),
  public.pr_labour_state(), public.pr_take_own(text), public.pr_firm_months(text), public.pr_due_period(date), public.pr_file_seen(text, uuid) from public, anon;
grant execute on function public.eq_rental_can(), public.eq_rental_due(text, uuid), public.eq_rental_bill_save(jsonb), public.eq_rental_taken(uuid), public.eq_rental_decide(uuid, numeric), public.eq_rental_reopen(uuid), public.eq_rental_bill_drop(uuid),
  public.pr_labour_state(), public.pr_take_own(text), public.pr_firm_months(text), public.pr_due_period(date), public.pr_file_seen(text, uuid) to authenticated;

insert into ops.schema_versions(version) values ('0148_rent_labour') on conflict do nothing;
