-- SOPS008XA · Batch P1–P2: master data, numbering, approval matrix, delegation, deep RFQ, PO package item, grid views

-- ───── Master data ─────
create table if not exists public.divisions (code text primary key, name text not null);
create table if not exists public.commodity_codes (code text primary key, name text not null, family text, is_active boolean not null default true);
create table if not exists public.category_codes (code text primary key, name text not null, owner text, is_active boolean not null default true);
create table if not exists public.units (code text primary key, name text not null, name_en text);
create table if not exists public.unit_conversions (from_unit text references public.units(code), to_unit text references public.units(code), factor numeric(18,6) not null, primary key (from_unit, to_unit));
create table if not exists public.material_groups (code text primary key, name text not null, category_code text references public.category_codes(code));
create table if not exists public.stock_codes (
  code text primary key, description text not null, group_code text references public.material_groups(code),
  unit text references public.units(code), attributes jsonb not null default '{}'::jsonb,
  status text not null default 'approved',   -- draft | approved | closed
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
alter table public.vendors add column if not exists category_codes text[] not null default '{}';
alter table public.vendors add column if not exists city text;
alter table public.vendors add column if not exists contact_name text;
alter table public.vendors add column if not exists payment_terms text;
alter table public.vendors add column if not exists bank_iban text;
alter table public.vendors add column if not exists approved_until date;
alter table public.vendors add column if not exists notes text;

-- ───── Roles, approval matrix (DoA), delegation ─────
create table if not exists public.user_roles (
  user_id uuid references auth.users(id) on delete cascade, role_name text not null,
  project_id uuid references public.projects(id) on delete cascade,
  primary key (user_id, role_name)
);
create table if not exists public.approval_matrix (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null,            -- mr | po | sc | receipt
  step int not null, role_name text not null,
  min_amount numeric(18,2) not null default 0,  -- step applies when above this amount (TRY)
  is_active boolean not null default true
);
create table if not exists public.delegations (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  role_name text, start_date date not null default current_date, end_date date not null,
  reason text, created_at timestamptz not null default now()
);

-- ───── MR: number is Job-Div-MR-Com-Seq ─────
alter table public.mr add column if not exists job_no text;
alter table public.mr add column if not exists category_code text;
alter table public.mr add column if not exists urgency text not null default 'normal';   -- normal | urgent | critical
alter table public.mr add column if not exists urgency_reason text;
alter table public.mr add column if not exists blocked boolean not null default false;
alter table public.mr add column if not exists block_note text;
alter table public.mr add column if not exists issued_once boolean not null default false;
update public.mr m set job_no = p.job_no from public.projects p where p.id = m.project_id and m.job_no is null;
create or replace function public.mr_next_seq() returns trigger language plpgsql as $$
begin
  select job_no into new.job_no from projects where id = new.project_id;
  if new.seq is null or tg_op = 'UPDATE' and (new.division, new.mr_type, new.commodity, new.project_id) is distinct from (old.division, old.mr_type, old.commodity, old.project_id) then
    select coalesce(max(seq),0)+1 into new.seq from mr
     where project_id = new.project_id and division = new.division and mr_type = new.mr_type and commodity = new.commodity and id <> new.id;
  end if;
  return new;
end $$;
drop trigger if exists mr_seq on public.mr;
create trigger mr_seq before insert or update of project_id, division, mr_type, commodity on public.mr for each row execute function public.mr_next_seq();
alter table public.mr drop column if exists number cascade;
alter table public.mr add column number text generated always as (coalesce(job_no,'00000') || '-' || division || '-' || mr_type || '-' || commodity || '-' || lpad(seq::text, 5, '0')) stored;

alter table public.mr_lines add column if not exists stock_code text;
alter table public.mr_lines add column if not exists rfq_qty numeric(18,3);

-- ───── PO: Job-Div-Type-Com-Seq ─────
alter table public.po add column if not exists job_no text;
alter table public.po add column if not exists po_type text not null default 'PO';    -- PO | SO | SC
alter table public.po add column if not exists seq int;
alter table public.po add column if not exists originator uuid default auth.uid() references auth.users(id);
alter table public.po add column if not exists budget_item text;
alter table public.po add column if not exists rfq_id uuid references public.rfq(id);
alter table public.po add column if not exists bidding_type text;        -- competitive | e_auction | sole_source | client_nominated | framework
alter table public.po add column if not exists sole_reason text;
alter table public.po add column if not exists delivery_place text;
alter table public.po add column if not exists delivery_date date;
alter table public.po add column if not exists retention_pct numeric(5,2) not null default 0;
alter table public.po add column if not exists advance_pct numeric(5,2) not null default 0;
alter table public.po add column if not exists closed_reason text;
alter table public.po alter column number drop default;
alter table public.po alter column number drop not null;
create or replace function public.po_number() returns trigger language plpgsql as $$
begin
  select job_no into new.job_no from projects where id = new.project_id;
  if new.number is null then
    select coalesce(max(seq),0)+1 into new.seq from po
     where project_id = new.project_id and division = new.division and po_type = new.po_type and commodity = new.commodity and blanket_id is null;
    new.number := coalesce(new.job_no,'00000') || '-' || new.division || '-' || new.po_type || '-' || new.commodity || '-' || lpad(new.seq::text, 5, '0');
  end if;
  return new;
end $$;
drop trigger if exists po_number on public.po;
create trigger po_number before insert on public.po for each row execute function public.po_number();
update public.po p set job_no = j.job_no from public.projects j where j.id = p.project_id and p.job_no is null;

alter table public.po_lines add column if not exists buyer uuid references auth.users(id);
alter table public.po_lines add column if not exists stock_code text;
alter table public.po_lines add column if not exists material_type text default 'permanent';
alter table public.po_lines add column if not exists system_code text;
alter table public.po_lines add column if not exists size_info text;
alter table public.po_lines add column if not exists material_info text;
alter table public.po_lines add column if not exists blanket_line_id uuid references public.po_lines(id);

create table if not exists public.po_approvals (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.po(id) on delete cascade,
  step int not null, role_name text not null, approver uuid references auth.users(id),
  decision text not null default 'waiting', decided_at timestamptz, remarks text
);

-- PO package item (logical item for shipment; automatic for every PO line)
create table if not exists public.po_pack_items (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.po(id) on delete cascade,
  po_line_id uuid not null references public.po_lines(id) on delete cascade,
  item_no numeric(8,2) not null, description text not null,
  qty numeric(18,3) not null, unit text not null default 'EA',
  weight_coef numeric(12,6) not null default 1,
  net_weight numeric(14,3), gross_weight numeric(14,3), notes text,
  created_at timestamptz not null default now()
);
create or replace function public.po_line_to_pack() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into po_pack_items(po_id, po_line_id, item_no, description, qty, unit) values (new.po_id, new.id, new.item_no, new.description, new.qty, new.unit);
  return new;
end $$;
drop trigger if exists po_line_pack on public.po_lines;
create trigger po_line_pack after insert on public.po_lines for each row execute function public.po_line_to_pack();
insert into public.po_pack_items(po_id, po_line_id, item_no, description, qty, unit)
select l.po_id, l.id, l.item_no, l.description, l.qty, l.unit from public.po_lines l where not exists (select 1 from public.po_pack_items k where k.po_line_id = l.id);
alter table public.pack_items add column if not exists po_pack_item_id uuid references public.po_pack_items(id);

-- ───── Deep RFQ ─────
alter table public.rfq add column if not exists project_id uuid references public.projects(id);
alter table public.rfq add column if not exists rfq_type text not null default 'competitive';  -- competitive | e_auction | sole_source | competitive_rfq
alter table public.rfq add column if not exists buyer uuid references auth.users(id);
alter table public.rfq add column if not exists qa_deadline date;
alter table public.rfq add column if not exists cancel_reason text;
alter table public.rfq add column if not exists cancel_code text;
alter table public.rfq add column if not exists category_code text;
alter table public.rfq add column if not exists eval_criteria text;
alter table public.rfq add column if not exists budget numeric(18,2);
alter table public.rfq_vendors add column if not exists invited_at timestamptz default now();
alter table public.rfq_vendors add column if not exists passive_at timestamptz;
alter table public.rfq_vendors add column if not exists tech_result text;      -- pending | accepted | conditional | rejected
alter table public.rfq_vendors add column if not exists tech_notes text;
alter table public.rfq_vendors add column if not exists payment_terms text;
alter table public.rfq_vendors add column if not exists validity_date date;
alter table public.rfq_vendors add column if not exists delivery_terms text;
create table if not exists public.rfq_lines (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.rfq(id) on delete cascade,
  mr_line_id uuid references public.mr_lines(id),
  item_no numeric(8,2) not null, description text not null, qty numeric(18,3) not null, unit text not null default 'EA'
);
create table if not exists public.rfq_quotes (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.rfq(id) on delete cascade,
  rfq_line_id uuid not null references public.rfq_lines(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id),
  unit_price numeric(18,4), currency text not null default 'TRY', lead_days int, compliant boolean not null default true, remarks text,
  round int not null default 1, created_at timestamptz not null default now(),
  unique (rfq_line_id, vendor_id, round)
);
create table if not exists public.rfq_awards (
  rfq_line_id uuid references public.rfq_lines(id) on delete cascade, vendor_id uuid references public.vendors(id),
  qty numeric(18,3) not null, primary key (rfq_line_id, vendor_id)
);
create table if not exists public.rfq_messages (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.rfq(id) on delete cascade,
  vendor_id uuid references public.vendors(id),
  kind text not null default 'question',  -- question | answer | note | call | email
  body text not null, author uuid default auth.uid() references auth.users(id), created_at timestamptz not null default now()
);

-- ───── Procurement schedule (11 stages) and VDR ─────
create table if not exists public.proc_schedule (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  package_code text not null, title text not null, wps_code text, mr_id uuid references public.mr(id), po_id uuid references public.po(id),
  buyer uuid references auth.users(id), criticality text not null default 'normal',  -- normal | long_lead | critical
  created_at timestamptz not null default now(), unique (project_id, package_code)
);
create table if not exists public.proc_schedule_stages (
  schedule_id uuid references public.proc_schedule(id) on delete cascade, stage int not null,
  baseline date, forecast date, actual date, notes text, primary key (schedule_id, stage)
);
create table if not exists public.vdr_items (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.po(id) on delete cascade,
  code text not null, title text not null, due_date date, submitted_date date, rev text,
  review_code text,  -- A approved · B approved with comments · C rejected/resubmit · D information
  status text not null default 'expected', notes text
);
create table if not exists public.expediting_log (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.po(id) on delete cascade,
  kind text not null default 'note', body text not null, next_action_date date, risk text,
  author uuid default auth.uid() references auth.users(id), created_at timestamptz not null default now()
);

-- RLS
do $$ declare t text; begin
  foreach t in array array['po_approvals','divisions','commodity_codes','category_codes','units','unit_conversions','material_groups','stock_codes','user_roles','approval_matrix','delegations','po_pack_items','rfq_lines','rfq_quotes','rfq_awards','rfq_messages','proc_schedule','proc_schedule_stages','vdr_items','expediting_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "aktif okur" on public.%I', t);
    execute format('drop policy if exists "aktif yazar" on public.%I', t);
    execute format('drop policy if exists "aktif günceller" on public.%I', t);
    execute format('drop policy if exists "aktif siler" on public.%I', t);
    execute format('create policy "aktif okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "aktif yazar" on public.%I for insert with check (public.is_active())', t);
    execute format('create policy "aktif günceller" on public.%I for update using (public.is_active()) with check (public.is_active())', t);
    execute format('create policy "aktif siler" on public.%I for delete using (public.is_active())', t);
  end loop; end $$;

-- ───── Grid views ─────
create or replace view public.v_mr with (security_invoker = true) as
select m.id, m.number, m.job_no, m.title, m.status, m.rev, m.division, m.commodity, m.mr_type, m.budget_item, m.wps_code, m.ros_date, m.urgency,
  m.created_at, m.updated_at, m.originator, coalesce(nullif(trim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')),''), p.email) as originator_name,
  (select count(*) from public.mr_lines l where l.mr_id = m.id and not l.deleted) as line_count,
  (select coalesce(sum(l.qty*coalesce(l.est_unit_price,0)),0) from public.mr_lines l where l.mr_id = m.id and not l.deleted) as est_total
from public.mr m left join public.profiles p on p.id = m.originator;

create or replace view public.v_mr_lines with (security_invoker = true) as
select l.id, l.mr_id, m.number as mr_number, m.status as mr_status, m.job_no, l.item_no, l.rev, l.description, l.material_type, l.stock_code, l.cost_code, l.wps_code,
  l.qty, l.unit, l.est_unit_price, l.currency, l.ros_date, l.tag_no, l.drawing_no, l.deleted,
  coalesce((select sum(pl.qty) from public.po_lines pl where pl.mr_line_id = l.id and not pl.deleted),0) as ordered_qty,
  coalesce((select sum(r.qty) from public.rfq_lines r where r.mr_line_id = l.id),0) as rfq_qty,
  coalesce(nullif(trim(coalesce(b.first_name,'')||' '||coalesce(b.last_name,'')),''), b.email) as buyer_name
from public.mr_lines l join public.mr m on m.id = l.mr_id left join public.profiles b on b.id = l.buyer;

create or replace view public.v_po with (security_invoker = true) as
select o.id, o.number, o.job_no, o.po_type, o.title, o.status, o.rev, o.currency, o.is_blanket, o.blanket_id, o.bidding_type, o.created_at,
  v.name as vendor_name, o.vendor_id,
  (select coalesce(sum(l.qty*l.unit_price),0) from public.po_lines l where l.po_id = o.id and not l.deleted) as net_total,
  (select coalesce(sum(l.qty*l.unit_price*(1+l.vat_pct/100)),0) from public.po_lines l where l.po_id = o.id and not l.deleted) as gross_total,
  (select coalesce(sum(p.amount),0) from public.po_payment_plan p where p.po_id = o.id) as plan_total
from public.po o left join public.vendors v on v.id = o.vendor_id;

create or replace view public.v_po_lines with (security_invoker = true) as
select l.id, l.po_id, o.number as po_number, o.status as po_status, o.job_no, v.name as vendor_name, l.item_no, l.description, l.qty, l.unit, l.unit_price, o.currency,
  l.vat_pct, l.qty*l.unit_price as amount, l.cost_code, l.wps_code, l.ros_date, l.tag_no, l.stock_code, l.deleted, m.number as mr_number,
  coalesce((select sum(s.received) from public.inventory_summary s where s.po_line_id = l.id),0) as received_qty
from public.po_lines l join public.po o on o.id = l.po_id left join public.vendors v on v.id = o.vendor_id
left join public.mr_lines ml on ml.id = l.mr_line_id left join public.mr m on m.id = ml.mr_id;

-- ───── Initial master data ─────
insert into public.divisions values ('100','İnşaat'),('200','Genel / satın alma'),('310','Taşeron paketleri'),('320','Mekanik'),('330','Elektrik') on conflict do nothing;
insert into public.units values ('EA','Adet','Each'),('M','Metre','Metre'),('M2','Metrekare','Square metre'),('M3','Metreküp','Cubic metre'),('KG','Kilogram','Kilogram'),('TON','Ton','Tonne'),('LT','Litre','Litre'),('SET','Takım','Set'),('LOT','Götürü','Lump sum'),('HR','Saat','Hour'),('DAY','Gün','Day'),('MON','Ay','Month'),('PKT','Paket','Pack'),('RL','Rulo','Roll') on conflict do nothing;
insert into public.unit_conversions values ('TON','KG',1000),('KG','TON',0.001),('M3','LT',1000) on conflict do nothing;
insert into public.category_codes values ('CN01','Hazır beton ve çimento','Kaba işler'),('RB01','İnşaat demiri','Kaba işler'),('FW01','Kalıp ve iskele','Kaba işler'),('EL01','Elektrik malzemesi','Elektrik'),('ME01','Mekanik tesisat','Mekanik'),('PP01','KKD (kişisel koruyucu)','İSG'),('HT01','El aletleri','Ambar'),('SV01','Hizmet','Satın alma'),('SC01','Taşeron işleri','Sözleşme') on conflict do nothing;
insert into public.commodity_codes values ('GEN','Genel',null,true),('CIV1','İnşaat malzemesi','C',true),('E100','Elektrik dağıtım','E',true),('M100','Mekanik borulama','M',true),('U100','Makine-ekipman','U',true),('T100','Geçici tesis','T',true),('S100','Hizmet','S',true) on conflict do nothing;
insert into public.material_groups values ('CON','Beton','CN01'),('CEM','Çimento','CN01'),('REB','Nervürlü demir','RB01'),('PLY','Plywood','FW01'),('CAB','Kablo','EL01'),('PIP','Boru','ME01'),('PPE','KKD','PP01'),('TOL','Elektrikli alet','HT01') on conflict do nothing;
insert into public.stock_codes(code, description, group_code, unit, attributes) values
 ('CON.C30-37','Hazır beton C30/37','CON','M3','{"sınıf":"C30/37"}'),('CEM.CEM1-425','Çimento CEM I 42.5 R','CEM','TON','{"tip":"CEM I","dayanım":"42.5R"}'),
 ('REB.B500C-12','Nervürlü demir B500C Ø12','REB','TON','{"çap":"12","sınıf":"B500C"}'),('REB.B500C-16','Nervürlü demir B500C Ø16','REB','TON','{"çap":"16","sınıf":"B500C"}'),
 ('PLY.18-FILM','Film kaplı plywood 18 mm','PLY','M2','{"kalınlık":"18"}'),('CAB.NYY-3X2.5','Kablo NYY 3x2,5 mm²','CAB','M','{"kesit":"3x2.5"}'),
 ('PIP.PPR-25','PPR boru Ø25','PIP','M','{"çap":"25"}'),('PPE.HELMET','Baret','PPE','EA','{}'),('TOL.DRILL-SDS','Kırıcı delici SDS+','TOL','EA','{}') on conflict do nothing;
insert into public.approval_matrix(doc_type, step, role_name, min_amount) select * from (values
 ('mr',1,'cost_control',0),('mr',2,'budget_owner',0),('mr',3,'materials_manager',0),('mr',4,'project_manager',250000),
 ('po',1,'procurement_manager',0),('po',2,'cost_control',0),('po',3,'project_manager',100000),('po',4,'general_manager',2500000)) v(a,b,c,d)
where not exists (select 1 from public.approval_matrix);
