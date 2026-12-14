-- 0095: control KPIs, PO milestones, container and Incoterms references (Wave 3 · W3-12, 13, 14, 15).
--   W3-12  invoices.received_at / approved_at, po.vendor_ack_at / vendor_ack_ref; KPI dictionary rows DREV, INVAPP, POACK
--          (computed in src/lib/kpi.ts; the "approved PO not acknowledged after 7 days" alert is in src/lib/alerts.ts).
--   W3-13  milestones.kind / baseline_date / forecast_date / owner. baseline_date is the ORIGINAL committed date:
--          set from planned_date on insert, and kept on update unless the caller has procurement.po.rebaseline.
--   W3-14  ref_container_types (ISO 6346 size-type codes), iso6346_valid(), containers.iso_type / no_override_reason.
--          The check digit is enforced by a trigger on insert and on a change of container_no (not a CHECK constraint):
--          a NOT VALID check would still fire on every later update of an old row (dates, at_site), and seeds must load.
--   W3-15  ref_incoterms (Incoterms 2020, 11 terms), po.incoterm_code / incoterm_place / incoterm_version,
--          shipments.incoterm_code. The free-text po.incoterms and shipments.incoterms columns are kept.
-- Additive only. Backfills fill new empty columns only. Guards skip when auth.uid() is null (imports, seeds).

-- ───────── W3-12 · KPI inputs ─────────
alter table public.invoices add column if not exists received_at timestamptz;
alter table public.invoices add column if not exists approved_at timestamptz;
-- Existing invoices: received = when the record was created; approval time is unknown (left empty, ignored by INVAPP).
update public.invoices set received_at = created_at where received_at is null;
alter table public.invoices alter column received_at set default now();

create or replace function public.invoice_approved_at() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.approved_at is null and new.status = 'approved'
     and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    new.approved_at := now();
  end if;
  return new;
end $$;
drop trigger if exists invoice_approved_at on public.invoices;
create trigger invoice_approved_at before insert or update of status on public.invoices
  for each row execute function public.invoice_approved_at();

alter table public.po add column if not exists vendor_ack_at date;
alter table public.po add column if not exists vendor_ack_ref text;

insert into public.kpi_definitions(code, name, family, formula, source, weighting, target_pct, weight) values
 ('DREV','Delivery date revision rate','Supply','PO lines whose committed delivery date (PO delivery date, else line ROS) was moved at least once after approval / PO lines with a delivery date. Also shows the average slip in days. Lower is better.','po_change_log (delivery_date, ros_date), po, po_lines','count',null,0),
 ('INVAPP','Invoice approval time (days)','Supply','Average days from invoice receipt (received_at) to approval (approved_at). Invoices without both dates are ignored. Lower is better.','invoices','count',null,0),
 ('POACK','PO acknowledgement time (days)','Supply','Average days from the first PO approval to the vendor acknowledgement date (vendor_ack_at). Unacknowledged orders are ignored here and listed in the alert centre. Lower is better.','po, po_approvals','count',null,0)
on conflict (code) do nothing;

-- ───────── W3-13 · PO milestones ─────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.po.rebaseline','procurement','PO milestones: change the original committed (baseline) date','Sipariş kilometre taşı: ilk taahhüt tarihini değiştir')
on conflict do nothing;
-- Rebaselining moves the reference date of every delay report, so only company administrators get it by default.
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'procurement.po.rebaseline' from public.access_profiles p where p.is_system and p.code = 'org_admin'
on conflict do nothing;

alter table public.milestones add column if not exists kind text
  check (kind in ('drawing_approval','material_ready','fat','ready_to_ship','shipment_lot','certificate_ready','delivered','other'));
alter table public.milestones add column if not exists baseline_date date;
alter table public.milestones add column if not exists forecast_date date;
alter table public.milestones add column if not exists owner uuid references auth.users(id);
update public.milestones set baseline_date = planned_date where baseline_date is null and planned_date is not null;
create index if not exists milestones_open on public.milestones(doc_type, doc_id) where actual_date is null;

create or replace function public.milestone_baseline() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.baseline_date := coalesce(new.baseline_date, new.planned_date);
    return new;
  end if;
  -- First commitment: an empty baseline takes the planned date.
  if old.baseline_date is null then
    new.baseline_date := coalesce(new.baseline_date, new.planned_date);
    return new;
  end if;
  if new.baseline_date is distinct from old.baseline_date then
    if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
    if not public.has_perm(new.org_id, 'procurement.po.rebaseline') then
      new.baseline_date := old.baseline_date;   -- kept silently: the original committed date stays
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.milestone_baseline() from public, anon, authenticated;
drop trigger if exists milestone_baseline on public.milestones;
create trigger milestone_baseline before insert or update on public.milestones
  for each row execute function public.milestone_baseline();

-- ───────── W3-14 · ISO 6346 ─────────
create table if not exists public.ref_container_types (
  iso_code     text primary key check (iso_code ~ '^[0-9A-Z]{4}$'),
  length_ft    numeric(4,1) not null,
  height_mm    int not null,
  is_high_cube boolean not null default false,
  group_code   text not null,
  teu          numeric(4,2) not null,
  label_en     text not null,
  label_tr     text not null
);
alter table public.ref_container_types enable row level security;
revoke all on public.ref_container_types from anon;
revoke insert, update, delete, truncate on public.ref_container_types from authenticated;
-- Shared reference (same rows for every organisation, no org_id, no writes): the wall lets every row through.
drop policy if exists org_wall on public.ref_container_types;
create policy org_wall on public.ref_container_types as restrictive for select to public using (true);
drop policy if exists read on public.ref_container_types;
create policy read on public.ref_container_types for select to authenticated using (true);

insert into public.ref_container_types(iso_code, length_ft, height_mm, is_high_cube, group_code, teu, label_en, label_tr) values
  ('22G1', 20, 2591, false, 'G', 1,    '20'' general purpose',        '20'' standart (kuru yük)'),
  ('22R1', 20, 2591, false, 'R', 1,    '20'' reefer',                 '20'' frigorifik'),
  ('22U1', 20, 2591, false, 'U', 1,    '20'' open top',               '20'' üstü açık'),
  ('22P1', 20, 2591, false, 'P', 1,    '20'' flat rack',              '20'' flat rack'),
  ('22T6', 20, 2591, false, 'T', 1,    '20'' tank',                   '20'' tank'),
  ('42G1', 40, 2591, false, 'G', 2,    '40'' general purpose',        '40'' standart (kuru yük)'),
  ('45G1', 40, 2896, true,  'G', 2,    '40'' high cube',              '40'' yüksek küp (HC)'),
  ('45R1', 40, 2896, true,  'R', 2,    '40'' high cube reefer',       '40'' yüksek küp frigorifik'),
  ('42U1', 40, 2591, false, 'U', 2,    '40'' open top',               '40'' üstü açık'),
  ('42P1', 40, 2591, false, 'P', 2,    '40'' flat rack',              '40'' flat rack'),
  ('L5G1', 45, 2896, true,  'G', 2.25, '45'' high cube',              '45'' yüksek küp (HC)')
on conflict (iso_code) do nothing;

-- Owner code (3 letters) + category (U, J, Z, R) + 6-digit serial + check digit.
-- Letter values start at A = 10 and skip multiples of 11; weights are 2^position; check = sum mod 11 mod 10.
create or replace function public.iso6346_valid(no text) returns boolean
language plpgsql immutable set search_path = public as $$
declare s text := upper(regexp_replace(coalesce(no, ''), '\s', '', 'g')); t int := 0; v int; ch text;
begin
  if s !~ '^[A-Z]{3}[UJZR][0-9]{7}$' then return false; end if;
  for i in 1..10 loop
    ch := substr(s, i, 1);
    if ch ~ '[0-9]' then v := ch::int;
    else v := (ascii(ch) - 65) + 10; v := v + ((v - 1) / 10); end if;
    t := t + v * (1 << (i - 1));
  end loop;
  return (t % 11) % 10 = substr(s, 11, 1)::int;
end $$;

alter table public.containers add column if not exists iso_type text references public.ref_container_types(iso_code);
alter table public.containers add column if not exists no_override_reason text;
update public.containers set iso_type = case container_type
    when '20DC' then '22G1' when '40DC' then '42G1' when '40HC' then '45G1' when '20OT' then '22U1'
    when '40OT' then '42U1' when '40FR' then '42P1' when '20RF' then '22R1' end
  where iso_type is null;

create or replace function public.container_no_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  if tg_op = 'UPDATE' and new.container_no is not distinct from old.container_no
     and new.no_override_reason is not distinct from old.no_override_reason then return new; end if;
  if not public.iso6346_valid(new.container_no) and nullif(btrim(coalesce(new.no_override_reason, '')), '') is null then
    raise exception 'CONTAINER: Container number % fails the ISO 6346 check digit. Enter an override reason to save it anyway.', new.container_no
      using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists container_no_guard on public.containers;
create trigger container_no_guard before insert or update on public.containers
  for each row execute function public.container_no_guard();

-- ───────── W3-15 · Incoterms ─────────
create table if not exists public.ref_incoterms (
  code                 text primary key check (code ~ '^[A-Z]{3}$'),
  version              text not null default '2020',
  any_mode             boolean not null,      -- false = sea and inland waterway only
  seller_main_carriage boolean not null,      -- seller contracts and pays the main carriage
  seller_insurance     boolean not null,      -- seller covers the main carriage risk (CIP/CIF by contract, D terms by bearing the risk)
  seller_export_clear  boolean not null,
  seller_import_clear  boolean not null,
  seller_unloads       boolean not null,      -- seller unloads at the named place
  risk_point_en        text not null,
  risk_point_tr        text not null
);
alter table public.ref_incoterms enable row level security;
revoke all on public.ref_incoterms from anon;
revoke insert, update, delete, truncate on public.ref_incoterms from authenticated;
-- Shared reference (same rows for every organisation, no org_id, no writes): the wall lets every row through.
drop policy if exists org_wall on public.ref_incoterms;
create policy org_wall on public.ref_incoterms as restrictive for select to public using (true);
drop policy if exists read on public.ref_incoterms;
create policy read on public.ref_incoterms for select to authenticated using (true);

insert into public.ref_incoterms(code, any_mode, seller_main_carriage, seller_insurance, seller_export_clear, seller_import_clear, seller_unloads, risk_point_en, risk_point_tr) values
  ('EXW', true,  false, false, false, false, false, 'At the seller''s premises, when the goods are placed at the buyer''s disposal', 'Satıcının tesisinde, mal alıcının emrine hazır edildiğinde'),
  ('FCA', true,  false, false, true,  false, false, 'When the goods are handed to the buyer''s carrier at the named place', 'Mal, belirtilen yerde alıcının taşıyıcısına teslim edildiğinde'),
  ('CPT', true,  true,  false, true,  false, false, 'When the goods are handed to the first carrier', 'Mal ilk taşıyıcıya teslim edildiğinde'),
  ('CIP', true,  true,  true,  true,  false, false, 'When the goods are handed to the first carrier', 'Mal ilk taşıyıcıya teslim edildiğinde'),
  ('DAP', true,  true,  true,  true,  false, false, 'On arrival at the named place, ready for unloading', 'Belirtilen yere varışta, boşaltmaya hazır durumda'),
  ('DPU', true,  true,  true,  true,  false, true,  'When unloaded at the named place', 'Belirtilen yerde boşaltıldığında'),
  ('DDP', true,  true,  true,  true,  true,  false, 'On arrival at the named place, import cleared, ready for unloading', 'Belirtilen yere varışta, ithalatı yapılmış ve boşaltmaya hazır'),
  ('FAS', false, false, false, true,  false, false, 'When the goods are placed alongside the ship at the port of shipment', 'Mal yükleme limanında geminin yanına konduğunda'),
  ('FOB', false, false, false, true,  false, false, 'When the goods are on board the vessel at the port of shipment', 'Mal yükleme limanında gemiye yüklendiğinde'),
  ('CFR', false, true,  false, true,  false, false, 'When the goods are on board the vessel at the port of shipment', 'Mal yükleme limanında gemiye yüklendiğinde'),
  ('CIF', false, true,  true,  true,  false, false, 'When the goods are on board the vessel at the port of shipment', 'Mal yükleme limanında gemiye yüklendiğinde')
on conflict (code) do nothing;

alter table public.po add column if not exists incoterm_code text references public.ref_incoterms(code);
alter table public.po add column if not exists incoterm_place text;
alter table public.po add column if not exists incoterm_version text default '2020';
update public.po set incoterm_code = upper(substring(incoterms from '^\s*([A-Za-z]{3})'))
  where incoterm_code is null
    and upper(substring(incoterms from '^\s*([A-Za-z]{3})')) in (select code from public.ref_incoterms);
alter table public.shipments add column if not exists incoterm_code text references public.ref_incoterms(code);
update public.shipments s set incoterm_code = coalesce(
    (select o.incoterm_code from public.po o where o.id = s.po_id),
    (select r.code from public.ref_incoterms r where r.code = upper(substring(s.incoterms from '^\s*([A-Za-z]{3})'))))
  where s.incoterm_code is null;

-- 0082 header change log: same function, field list extended with the new PO columns.
create or replace function public.po_change_track() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text; o text; n text;
  f text[] := array['title','vendor_id','currency','incoterms','delivery_place','delivery_date','retention_pct','advance_pct',
                    'budget_item','bidding_type','sole_reason','remarks','status','rev','is_blanket','project_id',
                    'incoterm_code','incoterm_place','incoterm_version','vendor_ack_at','vendor_ack_ref'];
  jo jsonb := to_jsonb(old); jn jsonb := to_jsonb(new);
begin
  -- Safety snapshot of the old revision (keeps the original committed date for OTIF).
  if new.rev > old.rev and not exists (select 1 from po_revisions r where r.po_id = old.id and r.rev = old.rev) then
    insert into po_revisions(po_id, rev, snapshot, org_id)
    values (old.id, old.rev, jsonb_build_object(
      'po', jo,
      'lines', coalesce((select jsonb_agg(to_jsonb(l) order by l.item_no) from po_lines l where l.po_id = old.id), '[]'::jsonb),
      'plan', coalesce((select jsonb_agg(to_jsonb(p)) from po_payment_plan p where p.po_id = old.id), '[]'::jsonb)), old.org_id);
  end if;
  if not (new.rev > 0 or old.status in ('waiting', 'approved', 'closed')) then return new; end if;
  foreach k in array f loop
    o := jo ->> k; n := jn ->> k;
    if o is distinct from n then
      insert into po_change_log(org_id, po_id, rev, field, old_value, new_value, reason)
      values (new.org_id, new.id, new.rev, k, o, n, new.revision_reason);
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.po_change_track() from public, anon, authenticated;

insert into ops.schema_versions(version) values ('0095_kpi_milestones_logistics') on conflict do nothing;
