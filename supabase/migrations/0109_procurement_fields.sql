-- 0109: procurement fields and screens.
--   MR / RFQ / PO header and line fields, sealed bids, list views for the search screens, blanket agreements
--   (header, items, registered projects, registration requests), forward rates, PO awaiting reserves,
--   BLIO 1-3 on cost codes, "updated by" on exchange rates, dismissible notifications.
-- Additive: new tables, columns, views and triggers; a few functions are redefined.

-- ───────────── Header fields ─────────────
alter table public.mr add column if not exists company_id uuid references public.companies(id) on delete set null;
alter table public.mr add column if not exists job_number_id uuid references public.job_numbers(id) on delete set null;
alter table public.mr add column if not exists status_changed_at timestamptz;

alter table public.po add column if not exists company_id uuid references public.companies(id) on delete set null;
alter table public.po add column if not exists job_number_id uuid references public.job_numbers(id) on delete set null;
alter table public.po add column if not exists status_changed_at timestamptz;
alter table public.po add column if not exists opening_date date;
alter table public.po alter column opening_date set default current_date;
alter table public.po add column if not exists country text;
alter table public.po add column if not exists city text;
alter table public.po add column if not exists delivery_address text;

alter table public.rfq add column if not exists company_id uuid references public.companies(id) on delete set null;
alter table public.rfq add column if not exists job_number_id uuid references public.job_numbers(id) on delete set null;
alter table public.rfq add column if not exists status_changed_at timestamptz;
alter table public.rfq add column if not exists division text;
alter table public.rfq add column if not exists commodity text;
alter table public.rfq add column if not exists time_zone text;
alter table public.rfq add column if not exists qa_close_at timestamptz;
alter table public.rfq add column if not exists bid_close_at timestamptz;
alter table public.rfq add column if not exists sealed_bid boolean not null default false;
alter table public.rfq add column if not exists originator uuid references auth.users(id) on delete set null;
alter table public.rfq add column if not exists contact_to uuid references auth.users(id) on delete set null;
alter table public.rfq add column if not exists contact_cc uuid[];
alter table public.rfq add column if not exists incoterm_code text;
alter table public.rfq add column if not exists country text;
alter table public.rfq add column if not exists city text;
alter table public.rfq add column if not exists delivery_address text;
alter table public.rfq add column if not exists latest_delivery_date date;
alter table public.rfq add column if not exists allow_partial_delivery boolean not null default false;
alter table public.rfq add column if not exists instructions text;
alter table public.rfq add column if not exists payment_terms text;
alter table public.rfq add column if not exists pricing_type text;
alter table public.rfq add column if not exists price_validity date;
alter table public.rfq add column if not exists currency text;
alter table public.rfq add column if not exists bonds_warranties text;
grant select (company_id, job_number_id, status_changed_at, division, commodity, time_zone, qa_close_at, bid_close_at, sealed_bid, originator,
  contact_to, contact_cc, incoterm_code, country, city, delivery_address, latest_delivery_date, allow_partial_delivery, instructions, payment_terms,
  pricing_type, price_validity, currency, bonds_warranties) on public.rfq to authenticated;

-- ───────────── Line fields ─────────────
alter table public.mr_lines add column if not exists category_code text;
alter table public.mr_lines add column if not exists third_party_code text;
alter table public.mr_lines add column if not exists brand text;
alter table public.mr_lines add column if not exists model text;
alter table public.mr_lines add column if not exists classification_1 text;
alter table public.mr_lines add column if not exists classification_2 text;
grant select (category_code, third_party_code, brand, model, classification_1, classification_2) on public.mr_lines to authenticated;

alter table public.po_lines add column if not exists category_code text;
alter table public.po_lines add column if not exists stock_code_2 text;
alter table public.po_lines add column if not exists third_party_code text;
alter table public.po_lines add column if not exists brand text;
alter table public.po_lines add column if not exists model text;
alter table public.po_lines add column if not exists equipment_brand text;
alter table public.po_lines add column if not exists classification_1 text;
alter table public.po_lines add column if not exists classification_2 text;
alter table public.po_lines add column if not exists mr_ref_2 text;
alter table public.po_lines add column if not exists stock_status text;
alter table public.po_lines add column if not exists is_closed boolean not null default false;
alter table public.po_lines add column if not exists initial_supply_days int check (initial_supply_days >= 0);
alter table public.po_lines add column if not exists current_supply_days int check (current_supply_days >= 0);
alter table public.po_lines add column if not exists initial_eta date;
alter table public.po_lines add column if not exists current_eta date;
alter table public.po_lines add column if not exists confirmed_eta date;
grant select (category_code, stock_code_2, third_party_code, brand, model, equipment_brand, classification_1, classification_2, mr_ref_2,
  stock_status, is_closed, initial_supply_days, current_supply_days, initial_eta, current_eta, confirmed_eta) on public.po_lines to authenticated;

alter table public.rfq_lines add column if not exists material_type text;
alter table public.rfq_lines add column if not exists cost_code text;
alter table public.rfq_lines add column if not exists category_code text;
alter table public.rfq_lines add column if not exists stock_code text;
alter table public.rfq_lines add column if not exists third_party_code text;
alter table public.rfq_lines add column if not exists brand text;
alter table public.rfq_lines add column if not exists model text;
alter table public.rfq_lines add column if not exists required_date date;
alter table public.rfq_lines add column if not exists drawing_no text;
alter table public.rfq_lines add column if not exists manufacturer text;
alter table public.rfq_lines add column if not exists system_code text;
alter table public.rfq_lines add column if not exists size_info text;
alter table public.rfq_lines add column if not exists supplier_part_no text;

-- The "_r" views get the new columns at the end.
do $$
declare r record; d text; n text;
begin
  for r in select * from (values
    ('mr_lines_r', 't.category_code, t.third_party_code, t.brand, t.model, t.classification_1, t.classification_2'),
    ('po_lines_r', 't.category_code, t.stock_code_2, t.third_party_code, t.brand, t.model, t.equipment_brand, t.classification_1, t.classification_2, t.mr_ref_2, t.stock_status, t.is_closed, t.initial_supply_days, t.current_supply_days, t.initial_eta, t.current_eta, t.confirmed_eta'),
    ('rfq_r', 't.company_id, t.job_number_id, t.status_changed_at, t.division, t.commodity, t.time_zone, t.qa_close_at, t.bid_close_at, t.sealed_bid, t.originator, t.contact_to, t.contact_cc, t.incoterm_code, t.country, t.city, t.delivery_address, t.latest_delivery_date, t.allow_partial_delivery, t.instructions, t.payment_terms, t.pricing_type, t.price_validity, t.currency, t.bonds_warranties')) v(view, cols) loop
    d := pg_get_viewdef(('public.' || r.view)::regclass);
    n := regexp_replace(d, '\s+FROM\s+((public\.)?\w+\s+t);', ', ' || r.cols || ' FROM \1');
    if n = d then raise exception 'view % could not be extended', r.view; end if;
    execute format('create or replace view public.%I with (security_invoker = true) as %s', r.view, n);
  end loop;
end $$;

-- ───────────── Status change date ─────────────
create or replace function public.proc_status_date() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status is distinct from old.status then new.status_changed_at := now(); end if;
  return new;
end $$;
create trigger zy_status_date before update on public.mr for each row execute function public.proc_status_date();
create trigger zy_status_date before update on public.po for each row execute function public.proc_status_date();
create trigger zy_status_date before update on public.rfq for each row execute function public.proc_status_date();

-- ───────────── Job number of the document ─────────────
create or replace function public.mr_next_seq() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select job_no into new.job_no from projects where id = new.project_id;
  new.job_no := coalesce((select j.job_no from job_numbers j where j.id = new.job_number_id), new.job_no);
  if new.seq is null or tg_op = 'UPDATE' and (new.division, new.mr_type, new.commodity, new.project_id) is distinct from (old.division, old.mr_type, old.commodity, old.project_id) then
    new.seq := next_doc_no(new.org_id, format('mr:%s:%s:%s:%s', new.project_id, new.division, new.mr_type, new.commodity),
                           (select coalesce(max(seq), 0) from mr where project_id = new.project_id and division = new.division
                               and mr_type = new.mr_type and commodity = new.commodity and id <> new.id));
  end if;
  return new;
end $$;

create or replace function public.po_number() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select job_no into new.job_no from projects where id = new.project_id;
  new.job_no := coalesce((select j.job_no from job_numbers j where j.id = new.job_number_id), new.job_no);
  if new.number is null then
    new.seq := next_doc_no(new.org_id, format('po:%s:%s:%s:%s', new.project_id, new.division, new.po_type, new.commodity),
                           (select coalesce(max(seq), 0) from po where project_id = new.project_id and division = new.division
                               and po_type = new.po_type and commodity = new.commodity and blanket_id is null));
    new.number := coalesce(new.job_no,'00000') || '-' || new.division || '-' || new.po_type || '-' || new.commodity || '-' || lpad(new.seq::text, 5, '0');
  end if;
  return new;
end $$;

create or replace function public.proc_job_number_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.job_number_id is not null and exists (select 1 from job_numbers j where j.id = new.job_number_id and j.project_id is not null and j.project_id is distinct from new.project_id) then
    raise exception 'The job number belongs to another project.';
  end if;
  return new;
end $$;
create trigger ab_job_number before insert or update of job_number_id, project_id on public.mr for each row execute function public.proc_job_number_check();
create trigger ab_job_number before insert or update of job_number_id, project_id on public.po for each row execute function public.proc_job_number_check();
create trigger ab_job_number before insert or update of job_number_id, project_id on public.rfq for each row execute function public.proc_job_number_check();

do $$ declare t text; begin
  foreach t in array array['mr','po','rfq'] loop
    execute format('create trigger ab_wall_lookups before insert or update of company_id, job_number_id on public.%I for each row execute function public.core_fill_wall(''org_id'', ''company_id:companies:id'', ''job_number_id:job_numbers:id'')', t);
    execute format('create index %I on public.%I(company_id)', t || '_company', t);
    execute format('create index %I on public.%I(job_number_id)', t || '_job_number', t);
  end loop;
end $$;
create index rfq_originator on public.rfq(originator);
create index rfq_contact_to on public.rfq(contact_to);

-- ───────────── Expediting fields stay editable on an order that is already approved ─────────────
create or replace function public.po_lines_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status text;
  follow_up text[] := array['stock_status','is_closed','initial_supply_days','current_supply_days','initial_eta','current_eta','confirmed_eta'];
begin
  if auth.uid() is null or current_setting('role') <> 'authenticated' or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - follow_up) = (to_jsonb(old) - follow_up) then return new; end if;
  end if;
  select status into v_status from po where id = case when tg_op = 'DELETE' then old.po_id else new.po_id end;
  if v_status in ('waiting', 'approved', 'closed')
     or (tg_op = 'UPDATE' and new.po_id is distinct from old.po_id
         and (select status from po where id = old.po_id) in ('waiting', 'approved', 'closed')) then
    raise exception 'The lines of an order that is in approval / approved cannot be changed; open a revision.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- ───────────── Closing times and sealed bids ─────────────
create or replace function public.rfq_is_sealed(p_rfq uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select sealed_bid and coalesce(bid_close_at, (due_date + 1)::timestamptz) > now() from rfq where id = p_rfq), false);
$$;
revoke all on function public.rfq_is_sealed(uuid) from public, anon;
grant execute on function public.rfq_is_sealed(uuid) to authenticated, service_role;

create or replace function public.rfq_has_quote(p_rfq uuid, p_vendor uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from rfq_quotes q join rfq r on r.id = q.rfq_id where q.rfq_id = p_rfq and q.vendor_id = p_vendor and (auth.uid() is null or r.org_id = current_org()));
$$;
revoke all on function public.rfq_has_quote(uuid, uuid) from public, anon;
grant execute on function public.rfq_has_quote(uuid, uuid) to authenticated, service_role;

create or replace function public.rfq_closing() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old timestamptz; v_new timestamptz;
begin
  if new.bid_close_at is not null and (tg_op = 'INSERT' or new.bid_close_at is distinct from old.bid_close_at) then
    new.due_date := (new.bid_close_at at time zone coalesce(new.time_zone, 'UTC'))::date;
  end if;
  if new.qa_close_at is not null and (tg_op = 'INSERT' or new.qa_close_at is distinct from old.qa_close_at) then
    new.qa_deadline := (new.qa_close_at at time zone coalesce(new.time_zone, 'UTC'))::date;
  end if;
  v_new := coalesce(new.bid_close_at, (new.due_date + 1)::timestamptz);
  if new.sealed_bid and v_new is null then raise exception 'A sealed bid needs a bid closing date.'; end if;
  if tg_op = 'UPDATE' and old.sealed_bid then
    v_old := coalesce(old.bid_close_at, (old.due_date + 1)::timestamptz);
    if v_old > now() and (not new.sealed_bid or v_new < v_old) and exists (select 1 from rfq_quotes where rfq_id = new.id) then
      raise exception 'Quotes are sealed: the seal cannot be removed and the closing cannot be brought forward.';
    end if;
  end if;
  return new;
end $$;
create trigger a_rfq_closing before insert or update on public.rfq for each row execute function public.rfq_closing();

create policy sealed_wall on public.rfq_quotes as restrictive for select to authenticated using (not public.rfq_is_sealed(rfq_id));

create or replace function public.price_rfq_vendors(p_rfq_id uuid, p_vendor_id uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select quote_total from public.rfq_vendors where rfq_id = p_rfq_id and vendor_id = p_vendor_id and public.can_see_price()
    and not public.rfq_is_sealed(p_rfq_id) and (auth.uid() is null or org_id = public.current_org());
$$;

create or replace function public.rfq_sealed_award_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.rfq_is_sealed((select rfq_id from rfq_lines where id = new.rfq_line_id)) then
    raise exception 'Sealed bids cannot be awarded before the bid closing.';
  end if;
  return new;
end $$;
create trigger w5_sealed_award before insert or update on public.rfq_awards for each row execute function public.rfq_sealed_award_guard();

-- ───────────── Blanket agreements ─────────────
create table public.ba (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null default public.current_org() references public.organizations(id),
  seq               int,
  number            text,
  rev               int not null default 0,
  project_id        uuid not null references public.projects(id),
  vendor_id         uuid not null references public.vendors(id),
  title             text not null,
  description       text,
  commodity         text,
  originator        uuid default auth.uid() references auth.users(id) on delete set null,
  incoterm_code     text,
  country           text,
  city              text,
  delivery_location text,
  delivery_address  text,
  start_date        date,
  end_date          date check (end_date is null or start_date is null or end_date >= start_date),
  currency          text not null default 'TRY',
  payment_terms     text,
  remarks           text,
  is_confidential   boolean not null default false,
  status            text not null default 'draft' check (status in ('draft', 'waiting', 'approved', 'declined', 'closed')),
  status_changed_at timestamptz,
  created_by        uuid default auth.uid() references auth.users(id) on delete set null,
  created_at        timestamptz not null default now()
);
create index ba_org on public.ba(org_id);
create index ba_project on public.ba(project_id);
create index ba_vendor on public.ba(vendor_id);
create index ba_originator on public.ba(originator);
create index ba_created_by on public.ba(created_by);

create table public.ba_items (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null default public.current_org() references public.organizations(id),
  ba_id            uuid not null references public.ba(id) on delete cascade,
  item_no          numeric(8,2) not null,
  description      text not null,
  qty              numeric(18,3) check (qty > 0),
  unit             text not null default 'EA',
  unit_price       numeric(18,4) check (unit_price >= 0),
  category_code    text,
  material_type    text,
  stock_code       text,
  third_party_code text,
  brand            text,
  model            text,
  notes            text,
  unique (ba_id, item_no)
);
create index ba_items_org on public.ba_items(org_id);

create table public.ba_projects (
  org_id     uuid not null default public.current_org() references public.organizations(id),
  ba_id      uuid not null references public.ba(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  primary key (ba_id, project_id)
);
create index ba_projects_org on public.ba_projects(org_id);
create index ba_projects_project on public.ba_projects(project_id);

create table public.ba_requests (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  ba_id          uuid not null references public.ba(id) on delete cascade,
  project_id     uuid not null references public.projects(id) on delete cascade,
  applicant_user uuid not null default auth.uid() references auth.users(id) on delete cascade,
  status         text not null default 'waiting' check (status in ('waiting', 'approved', 'declined')),
  reason         text,
  created_at     timestamptz not null default now(),
  decided_by     uuid references auth.users(id) on delete set null,
  decided_at     timestamptz
);
create index ba_requests_org on public.ba_requests(org_id);
create index ba_requests_ba on public.ba_requests(ba_id);
create index ba_requests_project on public.ba_requests(project_id);
create index ba_requests_applicant on public.ba_requests(applicant_user);
create index ba_requests_decided_by on public.ba_requests(decided_by);
create unique index ba_requests_open on public.ba_requests(ba_id, project_id) where status = 'waiting';

create or replace function public.ba_number() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.number is null then
    new.seq := next_doc_no(new.org_id, 'ba:' || new.project_id, (select coalesce(max(seq), 0) from ba where project_id = new.project_id));
    new.number := coalesce((select job_no from projects where id = new.project_id), '00000') || '-BA-' || lpad(new.seq::text, 5, '0');
  end if;
  return new;
end $$;

create or replace function public.ba_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then new.status_changed_at := now(); end if;
  if auth.uid() is null then return new; end if;
  if new.status in ('approved', 'declined') and (tg_op = 'INSERT' or new.status is distinct from old.status)
     and not has_perm(new.org_id, 'procurement.ba.decide', null, new.project_id) then
    raise exception 'You do not have the right to approve or reject a blanket agreement.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.status <> 'draft' and new.status <> 'draft'
     and (to_jsonb(new) - array['status','status_changed_at']) <> (to_jsonb(old) - array['status','status_changed_at']) then
    raise exception 'Only a draft blanket agreement can be edited; open a revision.' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.ba_items_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and pg_trigger_depth() = 1
     and (select status from ba where id = case when tg_op = 'DELETE' then old.ba_id else new.ba_id end) <> 'draft' then
    raise exception 'Only a draft blanket agreement can be edited; open a revision.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace function public.ba_request_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_project uuid;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.status := 'waiting'; new.applicant_user := auth.uid(); new.decided_by := null; new.decided_at := null; end if;
    return new;
  end if;
  if old.status <> 'waiting' then raise exception 'This registration request has already been decided.'; end if;
  if new.status = 'declined' and length(trim(coalesce(new.reason, ''))) = 0 then raise exception 'A reason is required to reject a registration request.'; end if;
  if (new.ba_id, new.project_id, new.applicant_user) is distinct from (old.ba_id, old.project_id, old.applicant_user) then
    raise exception 'A registration request cannot be moved.';
  end if;
  new.decided_by := auth.uid(); new.decided_at := now();
  if new.status = 'approved' then
    insert into ba_projects(org_id, ba_id, project_id) values (new.org_id, new.ba_id, new.project_id) on conflict do nothing;
  end if;
  return new;
end $$;

-- Unit price of agreement items: same column lock as order lines.
create or replace function public.price_ba_items(p_id uuid) returns numeric
language sql stable security definer set search_path = public as
'select unit_price from public.ba_items where id = p_id and public.can_see_price() and (auth.uid() is null or org_id = public.current_org())';
revoke all on function public.price_ba_items(uuid) from public, anon;
grant execute on function public.price_ba_items(uuid) to authenticated, service_role;
revoke select on public.ba_items from anon, authenticated;
grant select (id, org_id, ba_id, item_no, description, qty, unit, category_code, material_type, stock_code, third_party_code, brand, model, notes) on public.ba_items to authenticated;
create view public.ba_items_r with (security_invoker = true) as
select t.id, t.org_id, t.ba_id, t.item_no, t.description, t.qty, t.unit, public.price_ba_items(t.id)::numeric(18,4) as unit_price,
  t.category_code, t.material_type, t.stock_code, t.third_party_code, t.brand, t.model, t.notes
from public.ba_items t;
grant select on public.ba_items_r to authenticated, service_role;

-- ───────────── Forward rates and PO awaiting reserves ─────────────
create table public.forward_rates (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  stock_code    text,
  po_id         uuid references public.po(id) on delete set null,
  rate_date     date not null default current_date,
  from_currency text not null,
  to_currency   text not null,
  rate          numeric(18,8) check (rate > 0),
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_by    uuid references auth.users(id) on delete set null,
  updated_at    timestamptz
);
create index forward_rates_org on public.forward_rates(org_id);
create index forward_rates_po on public.forward_rates(po_id);
create index forward_rates_created_by on public.forward_rates(created_by);
create index forward_rates_updated_by on public.forward_rates(updated_by);
create trigger zz_touch before update on public.forward_rates for each row execute function public.core_touch();

create table public.po_reserves (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  reserve_no    int,
  project_id    uuid references public.projects(id) on delete cascade,
  description   text not null,
  buyer         uuid references auth.users(id) on delete set null,
  vendor_id     uuid references public.vendors(id) on delete set null,
  qty           numeric(18,3) not null check (qty > 0),
  received_qty  numeric(18,3) not null default 0 check (received_qty >= 0),
  withdrawn_qty numeric(18,3) not null default 0 check (withdrawn_qty >= 0),
  unit          text not null default 'EA',
  stock_code    text,
  po_id         uuid references public.po(id) on delete set null,
  attached_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index po_reserves_org on public.po_reserves(org_id);
create index po_reserves_project on public.po_reserves(project_id);
create index po_reserves_buyer on public.po_reserves(buyer);
create index po_reserves_vendor on public.po_reserves(vendor_id);
create index po_reserves_po on public.po_reserves(po_id);

create or replace function public.po_reserve_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.reserve_no := next_doc_no(new.org_id, 'reserve', (select coalesce(max(reserve_no), 0) from po_reserves where org_id = new.org_id));
  end if;
  if new.po_id is not null and (tg_op = 'INSERT' or new.po_id is distinct from old.po_id) then
    if auth.uid() is not null and not has_perm(new.org_id, 'procurement.po_reserves.attach', null, new.project_id) then
      raise exception 'You do not have the right to attach a reserve to an order.' using errcode = '42501';
    end if;
    new.attached_at := now();
  end if;
  return new;
end $$;

-- ───────────── Small additions ─────────────
alter table public.cost_codes add column if not exists blio_1 text;
alter table public.cost_codes add column if not exists blio_2 text;
alter table public.cost_codes add column if not exists blio_3 text;
alter table public.exchange_rates add column if not exists updated_by uuid references auth.users(id) on delete set null;
alter table public.exchange_rates add column if not exists updated_at timestamptz;
create index exchange_rates_updated_by on public.exchange_rates(updated_by);
create trigger zz_touch before insert or update on public.exchange_rates for each row execute function public.core_touch();
alter table public.notifications add column if not exists dismissed_at timestamptz;

-- ───────────── Permissions, organisation wall ─────────────
create temporary table _new(t text primary key, en text, tr text) on commit preserve rows;
insert into _new values
  ('ba', 'Blanket agreement', 'Çerçeve anlaşma'), ('ba_items', 'Blanket agreement item', 'Çerçeve anlaşma kalemi'),
  ('ba_projects', 'Blanket agreement registered project', 'Çerçeve anlaşma kayıtlı projesi'), ('ba_requests', 'Blanket agreement registration request', 'Çerçeve anlaşma kayıt isteği'),
  ('forward_rates', 'Forward rate', 'Vadeli kur'), ('po_reserves', 'PO awaiting reserve', 'Sipariş bekleyen rezerv');
insert into public.permissions(key, module, name_en, name_tr)
  select 'procurement.' || t || '.' || a, 'procurement', en || ': ' || a, tr || ': ' || atr
  from _new cross join (values ('create','oluştur'), ('change','değiştir'), ('delete','sil')) v(a, atr)
on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.ba.decide', 'procurement', 'Blanket agreement: approve / reject', 'Çerçeve anlaşma: onayla / reddet'),
  ('procurement.ba_requests.decide', 'procurement', 'Registration request: approve / reject', 'Kayıt isteği: onayla / reddet'),
  ('procurement.ba.view_confidential', 'procurement', 'See confidential blanket agreements', 'Gizli çerçeve anlaşmaları gör'),
  ('procurement.po_reserves.attach', 'procurement', 'Reserve: attach to an order', 'Rezerv: siparişe bağla'),
  ('procurement.forward_rates.import', 'procurement', 'Forward rates: bulk upload', 'Vadeli kur: toplu yükle')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (
    select 'procurement.' || t || '.' || a as key from _new cross join (values ('create'), ('change'), ('delete')) v(a)
    union all select unnest(array['procurement.ba.decide','procurement.ba_requests.decide','procurement.po_reserves.attach','procurement.forward_rates.import'])) k
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'procurement.ba.view_confidential' from public.access_profiles p where p.is_system and p.code = 'org_admin'
on conflict do nothing;

do $$ declare r record; begin
  for r in select t from _new loop
    execute format('alter table public.%I enable row level security', r.t);
    execute format('revoke all on public.%I from anon', r.t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', r.t);
    execute format('create policy read on public.%I for select to authenticated using (public.is_org_member(org_id))', r.t);
    execute format('create policy add on public.%I for insert to authenticated with check (public.has_perm(org_id, %L))', r.t, 'procurement.' || r.t || '.create');
    execute format('create policy change on public.%I for update to authenticated using (public.has_perm(org_id, %L)) with check (public.has_perm(org_id, %L))', r.t, 'procurement.' || r.t || '.change', 'procurement.' || r.t || '.change');
    execute format('create policy remove on public.%I for delete to authenticated using (public.has_perm(org_id, %L))', r.t, 'procurement.' || r.t || '.delete');
  end loop;
end $$;
drop policy change on public.ba;
create policy change on public.ba for update to authenticated
  using (public.has_perm(org_id, 'procurement.ba.change') or public.has_perm(org_id, 'procurement.ba.decide'))
  with check (public.has_perm(org_id, 'procurement.ba.change') or public.has_perm(org_id, 'procurement.ba.decide'));
drop policy change on public.ba_requests;
create policy change on public.ba_requests for update to authenticated
  using (public.has_perm(org_id, 'procurement.ba_requests.decide')) with check (public.has_perm(org_id, 'procurement.ba_requests.decide'));
drop policy change on public.po_reserves;
create policy change on public.po_reserves for update to authenticated
  using (public.has_perm(org_id, 'procurement.po_reserves.change') or public.has_perm(org_id, 'procurement.po_reserves.attach'))
  with check (public.has_perm(org_id, 'procurement.po_reserves.change') or public.has_perm(org_id, 'procurement.po_reserves.attach'));

create policy confidential_wall on public.ba as restrictive for select to authenticated
  using (not is_confidential or originator = (select auth.uid()) or created_by = (select auth.uid()) or public.has_perm(org_id, 'procurement.ba.view_confidential'));
create policy confidential_wall on public.ba_items as restrictive for select to authenticated using (exists (select 1 from public.ba a where a.id = ba_id));
create policy confidential_wall on public.ba_projects as restrictive for select to authenticated using (exists (select 1 from public.ba a where a.id = ba_id));
create policy confidential_wall on public.ba_requests as restrictive for select to authenticated using (exists (select 1 from public.ba a where a.id = ba_id));

create trigger aa_fill_org before insert or update on public.ba for each row execute function public.core_fill_wall('org_id', 'project_id:projects:id', 'vendor_id:vendors:id');
create trigger aa_fill_org before insert or update on public.ba_items for each row execute function public.core_fill_wall('org_id', 'ba_id:ba:id');
create trigger aa_fill_org before insert or update on public.ba_projects for each row execute function public.core_fill_wall('org_id', 'ba_id:ba:id', 'project_id:projects:id');
create trigger aa_fill_org before insert or update on public.ba_requests for each row execute function public.core_fill_wall('org_id', 'ba_id:ba:id', 'project_id:projects:id');
create trigger aa_fill_org before insert or update on public.forward_rates for each row execute function public.core_fill_wall('org_id', 'po_id:po:id');
create trigger aa_fill_org before insert or update on public.po_reserves for each row execute function public.core_fill_wall('org_id', 'po_id:po:id', 'project_id:projects:id', 'vendor_id:vendors:id');
create trigger ba_number before insert on public.ba for each row execute function public.ba_number();
create trigger zz_status before insert or update on public.ba for each row execute function public.ba_status();
create trigger zz_lock before insert or update or delete on public.ba_items for each row execute function public.ba_items_lock();
create trigger zz_guard before insert or update on public.ba_requests for each row execute function public.ba_request_guard();
create trigger zz_guard before insert or update on public.po_reserves for each row execute function public.po_reserve_guard();
drop table _new;

-- ───────────── Views of the search screens (existing views stay as they are) ─────────────
create view public.v_mr_list with (security_invoker = true) as
select v.*, m.project_id, pr.job_no as project_code, m.remarks, m.blocked, coalesce(m.status_changed_at, m.updated_at) as status_changed_at,
  c.name as company_name, m.category_code
from public.v_mr v join public.mr m on m.id = v.id left join public.projects pr on pr.id = m.project_id left join public.companies c on c.id = m.company_id;

create view public.v_mr_line_list with (security_invoker = true) as
select v.*, m.project_id, l.item_code, l.third_party_code, l.brand, l.model, l.classification_1, l.classification_2,
  coalesce(l.category_code, m.category_code) as category_code, cc.name as category_name,
  coalesce(nullif(trim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')),''), p.email) as originator_name
from public.v_mr_lines v join public.mr_lines_r l on l.id = v.id join public.mr m on m.id = v.mr_id
left join public.category_codes cc on cc.code = coalesce(l.category_code, m.category_code) and cc.org_id = m.org_id
left join public.profiles p on p.id = m.originator;

create view public.v_po_list with (security_invoker = true) as
select v.*, o.project_id, pr.job_no as project_code, o.remarks, o.status_changed_at, o.budget_item, coalesce(o.opening_date, o.created_at::date) as opening_date,
  coalesce(nullif(trim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')),''), p.email) as opened_by,
  o.status = 'closed' as is_closed, c.name as company_name, o.country, o.city
from public.v_po v join public.po o on o.id = v.id left join public.projects pr on pr.id = o.project_id
left join public.profiles p on p.id = coalesce(o.originator, o.created_by) left join public.companies c on c.id = o.company_id;

create view public.v_po_line_list with (security_invoker = true) as
select v.*, o.project_id, o.is_blanket, o.status_changed_at, o.bidding_type, l.stock_code_2, l.notes, l.stock_status, l.material_type,
  round(100 * v.received_qty / nullif(l.qty, 0), 1) as received_pct,
  coalesce(nullif(trim(coalesce(b.first_name,'')||' '||coalesce(b.last_name,'')),''), b.email) as buyer_name,
  coalesce(o.status = 'closed' or l.is_closed, false) as is_closed, coalesce(l.category_code, m.category_code) as category_code, cc.name as category_name,
  l.third_party_code, l.brand, l.model, l.equipment_brand, l.classification_1, l.classification_2, l.mr_ref_2,
  l.initial_supply_days, l.current_supply_days, l.initial_eta, l.current_eta, l.confirmed_eta, l.supplier_part_no
from public.v_po_lines v join public.po_lines_r l on l.id = v.id join public.po o on o.id = v.po_id
left join public.mr_lines ml on ml.id = l.mr_line_id left join public.mr m on m.id = ml.mr_id
left join public.category_codes cc on cc.code = coalesce(l.category_code, m.category_code) and cc.org_id = o.org_id
left join public.profiles b on b.id = l.buyer;

create view public.v_rfq_list with (security_invoker = true) as
select r.id, r.number, r.title, r.status, r.rfq_type, r.category_code, r.due_date, r.qa_deadline, r.budget, r.created_at, r.project_id,
  c.name as company_name, coalesce(r.division, m.division) as division, coalesce(j.job_no, pr.job_no) as job_no, r.sealed_bid, r.status_changed_at,
  to_char(r.bid_close_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as bid_due_utc,
  to_char(r.bid_close_at at time zone coalesce(r.time_zone, 'UTC'), 'YYYY-MM-DD HH24:MI') as bid_due_local, r.time_zone,
  coalesce(nullif(trim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')),''), p.email) as originator_name,
  r.pricing_type, r.delivery_address, r.incoterm_code, r.country, r.city, r.price_validity
from public.rfq_r r left join public.mr m on m.id = r.mr_id left join public.projects pr on pr.id = r.project_id
left join public.job_numbers j on j.id = r.job_number_id left join public.companies c on c.id = r.company_id
left join public.profiles p on p.id = coalesce(r.originator, r.buyer, r.created_by);

create view public.v_rfq_line_list with (security_invoker = true) as
select l.id, l.rfq_id, r.number as rfq_number, r.status as rfq_status, r.project_id, l.item_no, l.description,
  coalesce(l.material_type, ml.material_type) as material_type, coalesce(l.cost_code, ml.cost_code) as cost_code,
  coalesce(l.category_code, ml.category_code, r.category_code) as category_code, cc.name as category_name,
  coalesce(l.stock_code, ml.stock_code) as stock_code, coalesce(l.third_party_code, ml.third_party_code) as third_party_code,
  coalesce(l.brand, ml.brand) as brand, coalesce(l.model, ml.model) as model, l.qty, l.unit,
  coalesce(l.required_date, ml.ros_date) as required_date, r.payment_terms, r.delivery_address, r.incoterm_code, r.country, r.city,
  coalesce(l.drawing_no, ml.drawing_no) as drawing_no, coalesce(l.manufacturer, ml.manufacturer) as manufacturer,
  coalesce(l.system_code, ml.system_code) as system_code, coalesce(l.size_info, ml.size_info) as size_info,
  coalesce(l.supplier_part_no, ml.supplier_part_no) as supplier_part_no
from public.rfq_lines l join public.rfq_r r on r.id = l.rfq_id left join public.mr_lines_r ml on ml.id = l.mr_line_id
left join public.category_codes cc on cc.code = coalesce(l.category_code, ml.category_code, r.category_code) and cc.org_id = l.org_id;

create view public.v_ba with (security_invoker = true) as
select a.id, a.number, a.rev, a.project_id, pr.job_no as project_code, a.title, v.name as vendor_name, a.status, a.status_changed_at,
  coalesce(nullif(trim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')),''), p.email) as originator_name,
  a.start_date, a.end_date, a.country, a.city, a.delivery_location, a.is_confidential, a.remarks,
  (a.status = 'approved' and coalesce(a.start_date <= current_date, true) and coalesce(a.end_date >= current_date, true)) as is_active,
  array_prepend(a.project_id, array(select b.project_id from public.ba_projects b where b.ba_id = a.id)) as project_ids, a.created_at
from public.ba a left join public.projects pr on pr.id = a.project_id left join public.vendors v on v.id = a.vendor_id
left join public.profiles p on p.id = a.originator;

create view public.v_ba_lines with (security_invoker = true) as
select i.id, i.ba_id, b.project_code, b.number as ba_number, i.item_no, i.description, b.vendor_name, i.qty, i.unit, i.unit_price, a.currency,
  b.start_date, b.end_date, i.category_code, i.material_type, b.country, b.city, i.third_party_code, i.brand, i.model, i.notes,
  b.status, b.is_active, b.project_ids
from public.ba_items_r i join public.v_ba b on b.id = i.ba_id join public.ba a on a.id = i.ba_id;

do $$ declare v text; begin
  foreach v in array array['v_mr_list','v_mr_line_list','v_po_list','v_po_line_list','v_rfq_list','v_rfq_line_list','v_ba','v_ba_lines'] loop
    execute format('revoke all on public.%I from anon', v);
    execute format('grant select on public.%I to authenticated, service_role', v);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0109_procurement_fields') on conflict do nothing;

create view public.v_forward_rates with (security_invoker = true) as
select f.id, f.stock_code, f.po_id, o.number as po_number, f.rate_date, f.from_currency, f.to_currency, f.rate,
  coalesce(nullif(trim(coalesce(c.first_name,'')||' '||coalesce(c.last_name,'')),''), c.email) as created_by_name, f.created_at,
  coalesce(nullif(trim(coalesce(u.first_name,'')||' '||coalesce(u.last_name,'')),''), u.email) as updated_by_name, f.updated_at
from public.forward_rates f left join public.po o on o.id = f.po_id
left join public.profiles c on c.id = f.created_by left join public.profiles u on u.id = f.updated_by;
revoke all on public.v_forward_rates from anon;
grant select on public.v_forward_rates to authenticated, service_role;
