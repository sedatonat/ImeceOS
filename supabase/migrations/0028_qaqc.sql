-- M10 · QA/QC (Quality) · Board Round 47
-- Products used as models:
--   Oracle Aconex Test Plans  → ITP template → project ITP, responsible/reviewer per activity, hold point (only a manager overrides), event log
--   Procore Inspections + Punch List → first-time-right rate (FTR) of inspection items, punch "ball in court", Ready for Review / Not Accepted
--   Autodesk Build Forms + Issues → automatic record from a non-conforming check item, root cause categories
--   Dalux Field → location QR: all inspections / punches / NCRs of that room on one screen; audit plan × location matrix
--   Sitemate / Gulf practice → WIR · MIR · test request, notice period, consultant code A / B / C
--   EPC completions (Hexagon, InEight, GoTechnology) → system / subsystem, ITR-A / ITR-B, punch A / B / C, MC → RFC → RFSU; buildings: provisional / final acceptance
--
--  ITP template (qc_itps.is_template) ──copy───▶ project ITP (qc_itps) ─┬─ activity (qc_itp_activities: H / W / R / S per party)
--                                                                       └─ DCC document (dcc_document_id, consultant approval)
--  Checklist template (qc_checklists) ──▶ inspection request (qc_inspections: WIR / MIR / TEST / SURV) ── result A / B / C
--        non-conforming item ─▶ punch (qc_punch)          critical item / C ─▶ NCR (public.ncr)
--  Test (qc_tests) ── measuring instrument (qc_instruments: calibration lock) ── failed ─▶ NCR
--  Audit (qc_audits) ── finding / CAR (qc_findings)
--  System / subsystem (qc_systems) ── certificate (qc_certificates: MC / RFC / RFSU / PHO / PAC / FAC — conditions in the trigger)
-- Re-runnable.

-- ───────────── Department permission ─────────────
-- Quality department: admin or a member of a team whose department is QC (QC-MERKEZ, QC-<job no>; O-01).
update public.teams set department = 'QC' where code = 'QC-MERKEZ' and department in ('Kalite', 'QC');
insert into public.teams (code, name, scope, department) values ('QC-MERKEZ', 'Kalite (merkez)', 'central', 'QC')
on conflict (code) do nothing;

create or replace function public.qc_is_dept() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from team_members tm join teams t on t.code = tm.team_code
    where tm.user_id = auth.uid() and t.department in ('QC', 'Kalite'));
$$;

-- ───────────── Number counter ─────────────
create table if not exists public.qc_counters (prefix text primary key, n int not null default 0);
create or replace function public.qc_next(p text) returns text
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into qc_counters(prefix, n) values (p, 1) on conflict (prefix) do update set n = qc_counters.n + 1 returning n into v;
  return p || '-' || lpad(v::text, 6, '0');
end $$;

-- ───────────── Settings ─────────────
create table if not exists public.qc_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
insert into public.qc_settings(key, value) values
  ('notice_hours', '{"WIR": 24, "MIR": 24, "TEST": 48, "SURV": 0}'),   -- the consultant is notified at least this many hours ahead (varies by project specification)
  ('cal_warn_days', '30'),
  ('punch_due_days', '{"A": 7, "B": 14, "C": 30}'),
  ('reinspect_limit', '3')                                               -- an NCR is mandatory if the same activity gets this many C results
on conflict (key) do nothing;

-- ───────────── Root cause categories (adapted from Autodesk Build defaults) ─────────────
create table if not exists public.qc_root_causes (
  code text primary key,              -- DES-01
  category text not null,             -- DESIGN | WORKMANSHIP | MATERIAL | METHOD | COORDINATION | EQUIPMENT | ENVIRONMENT | MANAGEMENT
  name text not null,
  is_active boolean not null default true,
  sort int not null default 0
);
insert into public.qc_root_causes(code, category, name, sort) values
  ('DES-01', 'DESIGN', 'Çizim hatası / eksik detay', 10), ('DES-02', 'DESIGN', 'Disiplinler arası çakışma', 11), ('DES-03', 'DESIGN', 'Eski revizyonla uygulama', 12),
  ('WRK-01', 'WORKMANSHIP', 'İşçilik / beceri eksikliği', 20), ('WRK-02', 'WORKMANSHIP', 'Talimata uyulmadı', 21), ('WRK-03', 'WORKMANSHIP', 'Ölçü / tolerans dışı', 22),
  ('MAT-01', 'MATERIAL', 'Onaysız malzeme', 30), ('MAT-02', 'MATERIAL', 'Hasarlı / kusurlu malzeme', 31), ('MAT-03', 'MATERIAL', 'Yanlış depolama / koruma', 32),
  ('MET-01', 'METHOD', 'Yöntem bildirisi yok / uygun değil', 40), ('MET-02', 'METHOD', 'ITP adımı atlandı (hold point)', 41),
  ('COO-01', 'COORDINATION', 'Taşeronlar arası koordinasyon', 50), ('COO-02', 'COORDINATION', 'Bilgi akışı / iletişim', 51),
  ('EQP-01', 'EQUIPMENT', 'Uygun olmayan ekipman / alet', 60), ('EQP-02', 'EQUIPMENT', 'Kalibrasyonsuz ölçüm cihazı', 61),
  ('ENV-01', 'ENVIRONMENT', 'Hava koşulları', 70),
  ('MGT-01', 'MANAGEMENT', 'Planlama / süre baskısı', 80), ('MGT-02', 'MANAGEMENT', 'Denetim / gözetim eksikliği', 81)
on conflict (code) do nothing;

-- ───────────── Checklist templates (ITR / inspection form) ─────────────
-- items: [{ "t": "Concrete cover ≥ 40 mm", "k": "check|number|text|photo", "min": 40, "max": null, "u": "mm", "crit": true }]
create table if not exists public.qc_checklists (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,            -- CIV-RC-01
  name text not null,
  discipline text,                      -- CIV STR ARC MEC PIP ELE INS HVAC GEN
  form_type text not null default 'WIR' check (form_type in ('WIR', 'MIR', 'TEST', 'SURV', 'ITR_A', 'ITR_B', 'PUNCHWALK')),
  items jsonb not null default '[]',
  version int not null default 1,
  is_active boolean not null default true,
  note text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────── ITP (Inspection & Test Plan) ─────────────
create table if not exists public.qc_itps (
  id uuid primary key default gen_random_uuid(),
  is_template boolean not null default false,               -- template library (no project)
  source_id uuid references public.qc_itps(id) on delete set null,
  project_id uuid references public.projects(id) on delete cascade,
  number text not null unique,                              -- ITP-000012 (template: TPL-…)
  title text not null,
  discipline text,
  work_type text,                                           -- reinforced concrete, pipe installation, cable pulling …
  wps_code text,                                            -- work package (P-01) — not the resource procedure
  vendor_id uuid references public.vendors(id) on delete set null,     -- subcontractor doing the work
  rev text not null default '00',
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SUBMITTED', 'APPROVED', 'APPROVED_NOTES', 'REJECTED', 'SUPERSEDED')),
  dcc_document_id uuid references public.dc_documents(id) on delete set null,   -- consultant approval via DCC workflow
  approved_on date,
  manager_id uuid references public.profiles(id) on delete set null,   -- Aconex "Manager": can override a hold point, completes the activity
  approver_id uuid references public.profiles(id) on delete set null,  -- Aconex "Approver": closes the plan
  note text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_template or project_id is not null)
);
create index if not exists qc_itps_project on public.qc_itps(project_id, discipline);

-- Intervention per party: H (hold · no proceeding without approval) W (witness · invited, proceed if absent) R (review · record review) S (surveillance) P (perform · does the work) - (none)
create table if not exists public.qc_itp_activities (
  id uuid primary key default gen_random_uuid(),
  itp_id uuid not null references public.qc_itps(id) on delete cascade,
  seq numeric(6,2) not null,
  phase text not null default 'DURING' check (phase in ('BEFORE', 'DURING', 'AFTER')),
  activity text not null,
  reference text,                         -- specification / standard clause, drawing
  criteria text,                          -- acceptance criterion
  method text,                            -- visual, measurement, test (ASTM C39 …)
  frequency text,                         -- every pour, every 50 m³, 10% of welds …
  checklist_id uuid references public.qc_checklists(id) on delete set null,
  record text,                            -- record to be produced: ITR, test report, certificate
  p_contractor text not null default 'P' check (p_contractor in ('H', 'W', 'R', 'S', 'P', '-')),
  p_qc text not null default 'H' check (p_qc in ('H', 'W', 'R', 'S', 'P', '-')),
  p_consultant text not null default '-' check (p_consultant in ('H', 'W', 'R', 'S', 'P', '-')),
  p_client text not null default '-' check (p_client in ('H', 'W', 'R', 'S', 'P', '-')),
  p_third text not null default '-' check (p_third in ('H', 'W', 'R', 'S', 'P', '-')),
  form_type text not null default 'WIR' check (form_type in ('WIR', 'MIR', 'TEST', 'SURV')),
  created_at timestamptz not null default now()
);
create index if not exists qc_itp_act_itp on public.qc_itp_activities(itp_id, seq);
create or replace function public.qc_is_hold(a public.qc_itp_activities) returns boolean language sql immutable as $$
  select 'H' in (a.p_qc, a.p_consultant, a.p_client, a.p_third);
$$;

-- ───────────── System / subsystem (completions) ─────────────
create table if not exists public.qc_systems (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  parent_id uuid references public.qc_systems(id) on delete cascade,     -- system if empty, subsystem if set
  code text not null,                       -- 10-FG / 10-FG-01 · building: A-BLOK / A-BLOK-K3
  name text not null,
  kind text not null default 'BUILDING' check (kind in ('BUILDING', 'PROCESS', 'UTILITY', 'INFRA')),
  discipline text,
  location_ids uuid[] not null default '{}', -- site_locations it covers (block / floor in building projects)
  status text not null default 'CONSTRUCTION' check (status in ('CONSTRUCTION', 'MC', 'RFC', 'RFSU', 'PHO', 'PAC', 'FAC')),
  note text,
  created_at timestamptz not null default now(),
  unique (project_id, code)
);

-- ───────────── Inspection requests (WIR / MIR / TEST / SURV) ─────────────
create table if not exists public.qc_inspections (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,                  -- WIR-000123 · MIR- · TRQ- · SVL-
  kind text not null default 'WIR' check (kind in ('WIR', 'MIR', 'TEST', 'SURV')),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  discipline text,
  itp_id uuid references public.qc_itps(id) on delete set null,
  activity_id uuid references public.qc_itp_activities(id) on delete set null,
  checklist_id uuid references public.qc_checklists(id) on delete set null,
  location_id uuid references public.site_locations(id) on delete set null,
  location_text text,
  system_id uuid references public.qc_systems(id) on delete set null,
  wps_code text, cost_code text,
  vendor_id uuid references public.vendors(id) on delete set null,          -- doing the work / bringing the material
  po_id uuid references public.po(id) on delete set null,                    -- MIR: which order
  po_line_id uuid references public.po_lines(id) on delete set null,
  qty numeric(18,3), unit text,                                              -- MIR: incoming quantity
  dc_revision_id uuid references public.dc_revisions(id) on delete set null, -- drawing revision applied (C-coded / old revision is blocked)
  description text,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'HOLD_REQUEST', 'SUBMITTED', 'SCHEDULED', 'INSPECTED', 'CLOSED', 'CANCELLED')),
  planned_at timestamptz,                       -- inspection time (notified to the consultant)
  submitted_at timestamptz,
  short_notice boolean not null default false,  -- shorter than the notice period
  attempt int not null default 1,               -- 1 = first inspection; re-inspection after rejection +1
  parent_id uuid references public.qc_inspections(id) on delete set null,
  result text check (result in ('A', 'B', 'C')),  -- A approved · B approved with comments · C rejected (re-inspection)
  result_note text,
  answers jsonb not null default '[]',          -- [{ "i": 0, "v": "ok|nok|na|<number>", "note": "" }]
  items_total int not null default 0, items_failed int not null default 0,
  inspected_at timestamptz,
  inspected_by uuid references public.profiles(id) on delete set null,
  inspector_name text, consultant_name text, client_name text,
  hold_override text,                           -- justification if opened before the previous H point was passed (Quality only)
  hold_override_by uuid references public.profiles(id) on delete set null,
  ncr_id uuid references public.ncr(id) on delete set null,
  requested_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qc_insp_project on public.qc_inspections(project_id, status, planned_at);
create index if not exists qc_insp_act on public.qc_inspections(activity_id, location_id);
create index if not exists qc_insp_loc on public.qc_inspections(location_id);

-- ───────────── Punch / snag ─────────────
-- A: must close before mechanical completion / handover · B: before commissioning / acceptance · C: may close after handover (cosmetic)
create table if not exists public.qc_punch (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,                  -- PCH-000001
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text,
  category text not null default 'B' check (category in ('A', 'B', 'C')),
  discipline text,
  location_id uuid references public.site_locations(id) on delete set null,
  location_text text,
  system_id uuid references public.qc_systems(id) on delete set null,
  plan_id uuid references public.site_plans(id) on delete set null, pin_x numeric(6,5), pin_y numeric(6,5),
  vendor_id uuid references public.vendors(id) on delete set null,          -- company that will fix it
  assignee_id uuid references public.profiles(id) on delete set null,       -- person who will fix it
  manager_id uuid references public.profiles(id) on delete set null,        -- Punch Item Manager
  approver_id uuid references public.profiles(id) on delete set null,       -- Final Approver
  status text not null default 'OPEN' check (status in ('DRAFT', 'OPEN', 'DISPUTED', 'READY', 'NOT_ACCEPTED', 'CLOSED', 'VOID')),
  due_date date,
  root_cause text references public.qc_root_causes(code) on update cascade,
  inspection_id uuid references public.qc_inspections(id) on delete set null,
  ncr_id uuid references public.ncr(id) on delete set null,
  cost_est numeric(18,2), currency text not null default 'TRY', backcharge boolean not null default false,
  response text,                                -- note of the fixing company
  photo_path text, fix_photo_path text,
  ready_at timestamptz, closed_at timestamptz,
  closed_by uuid references public.profiles(id) on delete set null,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qc_punch_project on public.qc_punch(project_id, status, category);
create index if not exists qc_punch_loc on public.qc_punch(location_id);

-- ───────────── Measuring instruments · calibration ─────────────
create table if not exists public.qc_instruments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                    -- CAL-0001
  name text not null,                           -- Level, total station, torque wrench, concrete test press, megger …
  kind text,
  make text, model text, serial_no text,
  project_id uuid references public.projects(id) on delete set null,
  holder text,                                  -- custodian person / team
  interval_months int not null default 12,
  last_cal date, cal_due date,
  cert_no text,
  cal_vendor_id uuid references public.vendors(id) on delete set null,
  status text not null default 'IN_USE' check (status in ('IN_USE', 'STORE', 'AT_CAL', 'LOST', 'SCRAPPED')),
  note text,
  created_at timestamptz not null default now()
);
create or replace view public.qc_instrument_status as
  select i.*, case
    when i.status in ('LOST', 'SCRAPPED') then 'OUT'
    when i.cal_due is null then 'MISSING'
    when i.cal_due < current_date then 'EXPIRED'
    when i.cal_due < current_date + coalesce((select (value #>> '{}')::int from public.qc_settings where key = 'cal_warn_days'), 30) then 'EXPIRING'
    else 'VALID' end as cal_state
  from public.qc_instruments i;

-- ───────────── Tests ─────────────
create table if not exists public.qc_tests (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,                  -- TST-000001
  project_id uuid not null references public.projects(id) on delete cascade,
  test_type text not null,                      -- CUBE7 CUBE28 SLUMP COMPACTION NDT_RT NDT_UT NDT_MT NDT_PT HYDRO PNEU IR_TEST LOOP PULL OTHER
  title text,
  inspection_id uuid references public.qc_inspections(id) on delete set null,
  location_id uuid references public.site_locations(id) on delete set null, location_text text,
  wps_code text,
  sample_ref text,                              -- sample no / pour no / weld no / test pack
  sampled_on date, due_on date, tested_on date,
  lab_vendor_id uuid references public.vendors(id) on delete set null,
  instrument_id uuid references public.qc_instruments(id) on delete set null,
  spec_text text, spec_min numeric, spec_max numeric, unit text,
  result_value numeric,
  result text not null default 'PENDING' check (result in ('PENDING', 'PASS', 'FAIL')),
  report_no text,
  ncr_id uuid references public.ncr(id) on delete set null,
  note text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists qc_tests_project on public.qc_tests(project_id, result, due_on);

-- ───────────── Audits and findings (CAR) ─────────────
create table if not exists public.qc_audits (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,                  -- AUD-000001
  project_id uuid references public.projects(id) on delete set null,   -- head office / company-wide if empty
  kind text not null default 'INTERNAL' check (kind in ('INTERNAL', 'SUBCON', 'SUPPLIER', 'CLIENT', 'CERT')),
  title text not null,
  standard text,                                -- ISO 9001:2015, project quality plan …
  scope text,
  auditee_vendor_id uuid references public.vendors(id) on delete set null,
  planned_on date, done_on date,
  lead_auditor text,
  status text not null default 'PLANNED' check (status in ('PLANNED', 'DONE', 'REPORTED', 'CLOSED', 'CANCELLED')),
  summary text,
  created_at timestamptz not null default now()
);
create table if not exists public.qc_findings (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,                  -- CAR-000001
  audit_id uuid references public.qc_audits(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  grade text not null default 'MINOR' check (grade in ('MAJOR', 'MINOR', 'OBS', 'OFI')),   -- major / minor nonconformity, observation, opportunity for improvement
  requirement text,                             -- clause: ISO 9001 8.5.1 …
  description text not null,
  root_cause text references public.qc_root_causes(code) on update cascade,
  correction text,                              -- correction (immediate)
  corrective_action text,                       -- corrective action (prevents recurrence)
  owner_name text,
  vendor_id uuid references public.vendors(id) on delete set null,
  due_date date,
  status text not null default 'OPEN' check (status in ('OPEN', 'ACTION', 'VERIFY', 'CLOSED')),
  effective boolean,                            -- effectiveness verification
  verified_at date,
  created_at timestamptz not null default now()
);

-- ───────────── Certificates (MC / RFC / RFSU / partial handover / provisional / final acceptance) ─────────────
create table if not exists public.qc_certificates (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,                  -- CRT-000001
  project_id uuid not null references public.projects(id) on delete cascade,
  system_id uuid not null references public.qc_systems(id) on delete cascade,
  kind text not null check (kind in ('MC', 'RFC', 'RFSU', 'PHO', 'PAC', 'FAC')),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SIGNED', 'VOID')),
  exceptions text,                              -- outstanding punches / exceptions
  signed_on date, signed_by_contractor text, signed_by_client text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Root cause code on lessons and NCRs
alter table public.lessons_learned add column if not exists root_cause_code text references public.qc_root_causes(code) on update cascade;
alter table public.ncr add column if not exists root_cause_code text references public.qc_root_causes(code) on update cascade;
alter table public.ncr add column if not exists source text;            -- INSPECTION | TEST | PUNCH | AUDIT | FIELD
alter table public.ncr add column if not exists source_ref text;        -- WIR-000012 …

-- ═════════════ Board 47b · project owner's answers (25.11.2026) ═════════════
-- Q-17 Consultant / client enter with their own user; all requests, notices and approvals are digital (signature = user + time + digest).
-- Q-18 Hold point override is two-step: QC team requests → Quality manager approves.
-- Q-19 Welding codes are WLD-PS / PQR / WPQ (WPS is the work package).
-- Q-20 "Deduct from progress payment" option for punch back-charge.
-- Q-21 Handover unit is chosen per project: block / floor / flat / zone / system.

alter table public.qc_inspections add column if not exists required_parties text[] not null default '{}';   -- H: parties whose approval is mandatory
alter table public.qc_inspections add column if not exists witness_parties text[] not null default '{}';    -- W: invited parties
alter table public.qc_inspections add column if not exists hold_override_approved_by uuid references public.profiles(id) on delete set null;
alter table public.qc_inspections add column if not exists hold_override_approved_at timestamptz;
alter table public.qc_inspections drop constraint if exists qc_inspections_status_check;
alter table public.qc_inspections add constraint qc_inspections_status_check check (status in ('DRAFT', 'HOLD_REQUEST', 'SUBMITTED', 'SCHEDULED', 'INSPECTED', 'CLOSED', 'CANCELLED'));

alter table public.qc_itps add column if not exists approved_by uuid references public.profiles(id) on delete set null;
alter table public.qc_itps add column if not exists approval_note text;

alter table public.qc_certificates add column if not exists contractor_user uuid references public.profiles(id) on delete set null;
alter table public.qc_certificates add column if not exists contractor_signed_at timestamptz;
alter table public.qc_certificates add column if not exists client_user uuid references public.profiles(id) on delete set null;
alter table public.qc_certificates add column if not exists client_signed_at timestamptz;
alter table public.qc_certificates add column if not exists client_party text;
alter table public.qc_certificates drop constraint if exists qc_certificates_status_check;
alter table public.qc_certificates add constraint qc_certificates_status_check check (status in ('DRAFT', 'SUBMITTED', 'SIGNED', 'REJECTED', 'VOID'));

-- Back-charge: from which subcontract's progress payment to deduct
alter table public.qc_punch add column if not exists po_id uuid references public.po(id) on delete set null;
alter table public.qc_punch add column if not exists deduct boolean not null default false;
alter table public.qc_punch add column if not exists deduct_amount numeric(18,2);
alter table public.qc_punch add column if not exists hakedis_id uuid references public.hakedis(id) on delete set null;
alter table public.qc_punch add column if not exists deducted_at timestamptz;

-- Handover unit per project (Q-21)
create table if not exists public.qc_project_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  handover_unit text not null default 'FLOOR' check (handover_unit in ('BLOCK', 'FLOOR', 'UNIT', 'ZONE', 'SYSTEM')),
  cert_track text not null default 'BUILDING' check (cert_track in ('BUILDING', 'PROCESS')),   -- PHO→PAC→FAC or MC→RFC→RFSU
  updated_at timestamptz not null default now()
);

insert into public.qc_settings(key, value) values
  ('default_parties', '{"WIR": ["QC", "CONSULTANT"], "MIR": ["QC", "CONSULTANT"], "TEST": ["QC"], "SURV": ["QC"]}')
on conflict (key) do nothing;

-- ───────────── Party and permission helpers ─────────────
-- User's party: from DCC company membership (D-02). Consultant → CONSULTANT, client → CLIENT, authority / 3rd party → THIRD,
-- subcontractor / supplier / contractor company → CONTRACTOR; in the home company QC if on a Quality team, otherwise CONTRACTOR.
create or replace function public.qc_party(uid uuid default auth.uid()) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case o.kind when 'consultant' then 'CONSULTANT' when 'client' then 'CLIENT' when 'authority' then 'THIRD'
                       when 'home' then null else 'CONTRACTOR' end
    from dc_org_members m join dc_orgs o on o.id = m.org_id where m.user_id = uid limit 1),
    case when exists (select 1 from team_members tm join teams t on t.code = tm.team_code where tm.user_id = uid and t.department in ('QC', 'Kalite'))
           or exists (select 1 from profiles where id = uid and role = 'admin' and status = 'active') then 'QC' else 'CONTRACTOR' end);
$$;
-- Quality manager: admin or the lead of a QC team.
create or replace function public.qc_is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from team_members tm join teams t on t.code = tm.team_code
    where tm.user_id = auth.uid() and tm.role = 'lead' and t.department in ('QC', 'Kalite'));
$$;
-- Users of one party on a project (notification recipients).
create or replace function public.qc_party_users(pj uuid, party text) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct u), '{}') from (
    select m.user_id u from dc_org_members m join dc_orgs o on o.id = m.org_id
    where party in ('CONSULTANT', 'CLIENT', 'THIRD')
      and o.kind = case party when 'CONSULTANT' then 'consultant' when 'CLIENT' then 'client' else 'authority' end
      and (not exists (select 1 from dc_project_orgs po where po.project_id = pj)
           or o.id in (select po.org_id from dc_project_orgs po where po.project_id = pj))
    union
    select tm.user_id from team_members tm join teams t on t.code = tm.team_code
    where party = 'QC' and t.department in ('QC', 'Kalite') and (t.project_id = pj or t.scope = 'central')
    union
    select tm.user_id from team_members tm join teams t on t.code = tm.team_code
    where party = 'QC_MANAGER' and tm.role = 'lead' and t.department in ('QC', 'Kalite') and (t.project_id = pj or t.scope = 'central')
  ) x where u is not null;
$$;
-- In-app notification (the Notifications page and the e-mail queue read the notifications table).
create or replace function public.qc_notify(uids uuid[], ev text, ttl text, bdy text, lnk text, crit boolean default false, dkey text default null) returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, event, title, body, link, critical, dedupe_key, email_wanted)
  select u, ev, ttl, bdy, lnk, crit, case when dkey is null then null else dkey || ':' || u end, true
  from unnest(uids) u
  where u is not null and u is distinct from auth.uid() and exists (select 1 from profiles p where p.id = u and p.status = 'active')
  on conflict (dedupe_key) do nothing;
$$;

-- ───────────── Digital signatures (inspection) ─────────────
-- Each party gives A / B / C with its own user; if the W (witness) party does not show, Quality records "no-show" (NOSHOW).
-- Result: any party C → C; once all H parties have signed, the worst code. The signature digest (sha256) is for record integrity.
create table if not exists public.qc_signoffs (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.qc_inspections(id) on delete cascade,
  party text not null check (party in ('QC', 'CONSULTANT', 'CLIENT', 'THIRD', 'CONTRACTOR')),
  decision text not null check (decision in ('A', 'B', 'C', 'NOSHOW')),
  comment text,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  signed_at timestamptz not null default now(),
  sig_hash text,
  unique (inspection_id, party)
);
create or replace function public.qc_signoff_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare i qc_inspections;
begin
  select * into i from qc_inspections where id = new.inspection_id;
  if i.status not in ('SUBMITTED', 'SCHEDULED', 'INSPECTED') then raise exception 'SIGN: bu muayene imzaya açık değil (%).', i.status; end if;
  if i.result = 'C' and i.status = 'INSPECTED' then raise exception 'SIGN: muayene reddedildi; yeniden muayene açılmalı.'; end if;
  if new.decision = 'NOSHOW' then
    if not qc_is_dept() then raise exception 'SIGN: "gelmedi" kaydını yalnız Kalite işler.'; end if;
    if not (new.party = any(i.witness_parties)) then raise exception 'SIGN: % bu muayenede tanıklık (W) tarafı değil; bekleme (H) tarafı imzasız geçilemez.', new.party; end if;
  elsif new.party <> qc_party(auth.uid()) and not is_admin() then
    raise exception 'SIGN: % adına imza atılamaz; sizin tarafınız %.', new.party, qc_party(auth.uid());
  end if;
  new.user_id := auth.uid(); new.signed_at := now();
  new.sig_hash := encode(sha256(convert_to(concat_ws('|', new.inspection_id, new.party, new.decision, new.user_id, new.signed_at, i.answers::text, new.comment), 'UTF8')), 'hex');
  return new;
end $$;
drop trigger if exists qc_signoff_before on public.qc_signoffs;
create trigger qc_signoff_before before insert or update on public.qc_signoffs for each row execute function public.qc_signoff_before();

create or replace function public.qc_signoff_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare i qc_inspections; sig record; anyc boolean; missing int; worst text; cons text;
begin
  select * into i from qc_inspections where id = new.inspection_id;
  select bool_or(decision = 'C') into anyc from qc_signoffs where inspection_id = i.id;
  select count(*) into missing from unnest(i.required_parties) p where not exists (select 1 from qc_signoffs s where s.inspection_id = i.id and s.party = p and s.decision in ('A', 'B', 'C'));
  select max(decision) into worst from qc_signoffs where inspection_id = i.id and decision in ('A', 'B', 'C');   -- A < B < C
  select string_agg(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ', ') into cons
    from qc_signoffs s join profiles p on p.id = s.user_id where s.inspection_id = i.id and s.party in ('CONSULTANT', 'CLIENT') and s.decision <> 'NOSHOW';
  if anyc or missing = 0 then
    update qc_inspections set result = case when anyc then 'C' else worst end, status = case when anyc then 'INSPECTED' else 'CLOSED' end,
      inspected_at = now(), consultant_name = coalesce(nullif(cons, ''), consultant_name),
      result_note = concat_ws(' · ', nullif(result_note, ''), (select string_agg(party || ': ' || comment, ' · ') from qc_signoffs where inspection_id = i.id and comment is not null and party <> 'QC'))
    where id = i.id and result is null;
  end if;
  return null;
end $$;
drop trigger if exists qc_signoff_after on public.qc_signoffs;
create trigger qc_signoff_after after insert or update on public.qc_signoffs for each row execute function public.qc_signoff_after();

-- Everyone reads; signing only on behalf of one's own party (the trigger checks).
alter table public.qc_signoffs enable row level security;
drop policy if exists qc_sign_read on public.qc_signoffs;
drop policy if exists qc_sign_ins on public.qc_signoffs;
create policy qc_sign_read on public.qc_signoffs for select to authenticated using (public.is_active());
create policy qc_sign_ins on public.qc_signoffs for insert to authenticated with check (public.is_active());
alter table public.qc_project_settings enable row level security;
drop policy if exists qc_ps_read on public.qc_project_settings;
drop policy if exists qc_ps_dept on public.qc_project_settings;
create policy qc_ps_read on public.qc_project_settings for select to authenticated using (public.is_active());
create policy qc_ps_dept on public.qc_project_settings for all to authenticated using (public.qc_is_dept()) with check (public.qc_is_dept());

-- Consultant / client give the ITP decision with their own user (only a SUBMITTED ITP, only decision statuses).
drop policy if exists qc_itp_review on public.qc_itps;
create policy qc_itp_review on public.qc_itps for update to authenticated
  using (public.is_active() and not is_template and status = 'SUBMITTED' and public.qc_party() in ('CONSULTANT', 'CLIENT'))
  with check (status in ('APPROVED', 'APPROVED_NOTES', 'REJECTED'));
-- Client / consultant signature on the certificate
drop policy if exists qc_cert_client on public.qc_certificates;
create policy qc_cert_client on public.qc_certificates for update to authenticated
  using (public.is_active() and status = 'SUBMITTED' and public.qc_party() in ('CONSULTANT', 'CLIENT'))
  with check (status in ('SIGNED', 'REJECTED'));

-- ═════════════ Rules (triggers) ═════════════

-- K1 · When an inspection request is submitted:
--   a) If an H (hold) activity with a lower sequence number in the same ITP has not passed with A/B at the same location (or without location, project-wide),
--      it cannot be submitted. Override is two-step (Q-04): someone on the QC team opens a HOLD_REQUEST with a reason → the Quality manager (QC team lead / admin) approves.
--   b) It cannot be submitted if the applied drawing revision is superseded / cancelled or its review code is C (D-07).
--   c) If shorter than the notice period, short_notice is flagged.
--   d) Approving parties (required_parties: H) and invitees (witness_parties: W) are written from the ITP activity, otherwise from settings.
create or replace function public.qc_inspection_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare a qc_itp_activities; blocker text; r record; hrs int; dp jsonb;
begin
  new.updated_at := now();
  if tg_op = 'INSERT' or new.activity_id is distinct from old.activity_id or new.required_parties = '{}' then
    if new.activity_id is not null then
      select * into a from qc_itp_activities where id = new.activity_id;
      new.required_parties := array_remove(array[case when a.p_qc = 'H' then 'QC' end, case when a.p_consultant = 'H' then 'CONSULTANT' end,
                                                  case when a.p_client = 'H' then 'CLIENT' end, case when a.p_third = 'H' then 'THIRD' end], null);
      new.witness_parties := array_remove(array[case when a.p_qc = 'W' then 'QC' end, case when a.p_consultant = 'W' then 'CONSULTANT' end,
                                                 case when a.p_client = 'W' then 'CLIENT' end, case when a.p_third = 'W' then 'THIRD' end], null);
    end if;
    if coalesce(array_length(new.required_parties, 1), 0) = 0 then
      select value into dp from qc_settings where key = 'default_parties';
      new.required_parties := coalesce(array(select jsonb_array_elements_text(dp -> new.kind)), '{QC}');
      if coalesce(array_length(new.required_parties, 1), 0) = 0 then new.required_parties := '{QC}'; end if;
    end if;
    if not ('QC' = any(new.required_parties)) then new.required_parties := array_prepend('QC', new.required_parties); end if;  -- Quality signs every inspection
  end if;
  if new.status in ('SUBMITTED', 'HOLD_REQUEST') and (tg_op = 'INSERT' or old.status in ('DRAFT', 'HOLD_REQUEST')) then
    new.submitted_at := coalesce(new.submitted_at, now());
    if new.activity_id is not null then
      select * into a from qc_itp_activities where id = new.activity_id;
      select string_agg(x.seq::text || ' ' || x.activity, ', ' order by x.seq) into blocker
      from qc_itp_activities x
      where x.itp_id = a.itp_id and x.seq < a.seq and qc_is_hold(x)
        and not exists (select 1 from qc_inspections i where i.activity_id = x.id and i.result in ('A', 'B')
                          and (i.location_id is null or new.location_id is null or i.location_id = new.location_id));
    end if;
    if blocker is not null and new.status = 'HOLD_REQUEST' then
      if new.hold_override is null or length(trim(new.hold_override)) < 5 then raise exception 'HOLD: aşım talebi için gerekçe yazın.'; end if;
      if not qc_is_dept() then raise exception 'HOLD: bekleme noktası aşımını yalnız Kalite ekibi talep edebilir.'; end if;
      new.hold_override_by := coalesce(new.hold_override_by, auth.uid());
    elsif blocker is not null then  -- SUBMITTED
      if tg_op = 'UPDATE' and old.status = 'HOLD_REQUEST' and qc_is_manager() then
        if new.hold_override_by = auth.uid() and not is_admin() then raise exception 'HOLD: aşımı talep eden kişi kendi talebini onaylayamaz.'; end if;
        new.hold_override_approved_by := auth.uid(); new.hold_override_approved_at := now();
      else
        raise exception 'HOLD: önceki bekleme noktası geçilmeden muayene istenemez (%). Kalite ekibi gerekçeyle aşım talep eder, Kalite müdürü onaylar.', blocker;
      end if;
    elsif new.status = 'HOLD_REQUEST' then
      new.status := 'SUBMITTED';   -- no blocker means no override request is needed
    end if;
    if new.dc_revision_id is not null then
      select state, review_code, rev into r from dc_revisions where id = new.dc_revision_id;
      if r.state in ('superseded', 'void') then raise exception 'REV: çizim revizyonu % güncel değil (yerine geçti / iptal). Güncel revizyonu seçin.', r.rev; end if;
      if r.review_code = 'C' then raise exception 'REV: çizim revizyonu % inceleme kodu C — sahada uygulanmaz (D-07).', r.rev; end if;
    end if;
    select coalesce((value ->> new.kind)::int, 24) into hrs from qc_settings where key = 'notice_hours';
    new.short_notice := new.planned_at is not null and new.submitted_at > new.planned_at - make_interval(hours => coalesce(hrs, 24));
  end if;
  if new.result is not null and (tg_op = 'INSERT' or old.result is distinct from new.result) then
    new.inspected_at := coalesce(new.inspected_at, now());
    new.inspected_by := coalesce(new.inspected_by, auth.uid());
    if new.status in ('DRAFT', 'SUBMITTED', 'SCHEDULED') then new.status := 'INSPECTED'; end if;
  end if;
  return new;
end $$;
drop trigger if exists qc_inspection_guard on public.qc_inspections;
create trigger qc_inspection_guard before insert or update on public.qc_inspections for each row execute function public.qc_inspection_guard();

-- K2 · Test: no test can be entered with an out-of-calibration instrument; the result is computed from value + limit.
create or replace function public.qc_test_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare due date; st text; nm text;
begin
  if new.instrument_id is not null and new.result_value is not null and (tg_op = 'INSERT' or old.result_value is distinct from new.result_value or old.instrument_id is distinct from new.instrument_id) then
    select cal_due, status, code into due, st, nm from qc_instruments where id = new.instrument_id;
    if due is null or due < coalesce(new.tested_on, current_date) or st in ('LOST', 'SCRAPPED', 'AT_CAL') then
      raise exception 'CAL: % cihazının kalibrasyonu geçerli değil (%). Test kaydı alınamaz.', nm, coalesce(due::text, 'kalibrasyon yok');
    end if;
  end if;
  if new.result_value is not null then
    new.result := case when (new.spec_min is not null and new.result_value < new.spec_min) or (new.spec_max is not null and new.result_value > new.spec_max) then 'FAIL' else 'PASS' end;
    new.tested_on := coalesce(new.tested_on, current_date);
  end if;
  return new;
end $$;
drop trigger if exists qc_test_guard on public.qc_tests;
create trigger qc_test_guard before insert or update on public.qc_tests for each row execute function public.qc_test_guard();

-- K3 · Certificate signature: cannot become SIGNED until the conditions are met.
--   MC  : no open A punch in the subsystem, no open (C result / submitted without result) inspection, no open major/critical NCR
--   RFC : MC signed + no open A/B punch        RFSU : RFC signed + no open A/B punch
--   PHO / PAC (provisional acceptance): no open A/B punch, no open NCR     FAC (final acceptance): PAC signed + no open punch at all
create or replace function public.qc_system_blockers(sys uuid, k text) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare s qc_systems; ids uuid[]; locs uuid[]; out text[] := '{}'; n int;
begin
  select * into s from qc_systems where id = sys;
  select array_agg(id) into ids from qc_systems where id = sys or parent_id = sys;
  with recursive t(id) as (
    select l from qc_systems x, unnest(x.location_ids) l where x.id = any(ids)
    union select c.id from site_locations c join t on c.parent_id = t.id)
  select coalesce(array_agg(distinct id), '{}') into locs from t;   -- including sub-locations (floor → flat → room)
  select count(*) into n from qc_punch p where p.status not in ('CLOSED', 'VOID')
    and (p.system_id = any(ids) or p.location_id = any(locs))
    and p.category = any(case when k = 'MC' then array['A'] when k = 'FAC' then array['A', 'B', 'C'] else array['A', 'B'] end);
  if n > 0 then out := out || format('%s açık punch (%s)', n, case when k = 'MC' then 'A' when k = 'FAC' then 'A/B/C' else 'A/B' end); end if;
  select count(*) into n from qc_inspections i where (i.system_id = any(ids) or i.location_id = any(locs))
    and i.status not in ('CANCELLED', 'DRAFT') and (i.result is null or i.result = 'C')
    and not exists (select 1 from qc_inspections c where c.parent_id = i.id and c.result in ('A', 'B'));
  if n > 0 then out := out || format('%s sonuçlanmamış / reddedilmiş muayene', n); end if;
  select count(*) into n from ncr where status not in ('closed', 'void') and severity in ('major', 'critical')
    and location_id = any(locs);
  if n > 0 then out := out || format('%s açık majör/kritik NCR', n); end if;
  if k in ('RFC') and not exists (select 1 from qc_certificates where system_id = sys and kind = 'MC' and status = 'SIGNED') then out := out || 'MC sertifikası imzalı değil'::text; end if;
  if k in ('RFSU') and not exists (select 1 from qc_certificates where system_id = sys and kind = 'RFC' and status = 'SIGNED') then out := out || 'RFC sertifikası imzalı değil'::text; end if;
  if k in ('FAC') and not exists (select 1 from qc_certificates where system_id = sys and kind = 'PAC' and status = 'SIGNED') then out := out || 'Geçici kabul (PAC) imzalı değil'::text; end if;
  return out;
end $$;

create or replace function public.qc_certificate_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare b text[]; pj uuid; nm text;
begin
  if tg_op = 'UPDATE' and not qc_is_dept() then   -- client / consultant only give their decision, cannot change the content
    new.number := old.number; new.project_id := old.project_id; new.system_id := old.system_id; new.kind := old.kind; new.exceptions := old.exceptions;
    new.contractor_user := old.contractor_user; new.contractor_signed_at := old.contractor_signed_at; new.signed_by_contractor := old.signed_by_contractor;
  end if;
  if new.status in ('SUBMITTED', 'SIGNED') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    b := qc_system_blockers(new.system_id, new.kind);
    if array_length(b, 1) > 0 then raise exception 'CERT: % imzalanamaz — %', new.kind, array_to_string(b, ' · '); end if;
  end if;
  -- 1st signature: contractor (Quality) → SUBMITTED; notification goes to client / consultant
  if new.status = 'SUBMITTED' and (tg_op = 'INSERT' or old.status is distinct from 'SUBMITTED') then
    if not qc_is_dept() then raise exception 'CERT: yüklenici imzasını Kalite ekibi atar.'; end if;
    new.contractor_user := auth.uid(); new.contractor_signed_at := now();
  end if;
  -- 2nd signature: client / consultant with their own user → SIGNED (admin can fulfil both)
  if new.status = 'SIGNED' and (tg_op = 'INSERT' or old.status is distinct from 'SIGNED') then
    if not (qc_party() in ('CONSULTANT', 'CLIENT') or is_admin()) then raise exception 'CERT: kabul imzasını işveren ya da müşavir kendi kullanıcısıyla atar.'; end if;
    if tg_op = 'UPDATE' and old.status <> 'SUBMITTED' and not is_admin() then raise exception 'CERT: önce yüklenici imzalamalı.'; end if;
    new.client_user := auth.uid(); new.client_signed_at := now(); new.client_party := qc_party();
    new.contractor_user := coalesce(new.contractor_user, auth.uid()); new.contractor_signed_at := coalesce(new.contractor_signed_at, now());
    new.signed_on := coalesce(new.signed_on, current_date);
    update qc_systems set status = new.kind where id = new.system_id;
  end if;
  return new;
end $$;
drop trigger if exists qc_certificate_guard on public.qc_certificates;
create trigger qc_certificate_guard before insert or update on public.qc_certificates for each row execute function public.qc_certificate_guard();

-- K4 · Punch: time on moving to READY, closer on CLOSED; only approver / manager / Quality closes.
create or replace function public.qc_punch_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'READY' then new.ready_at := now(); end if;
    if new.status = 'CLOSED' then
      if not (qc_is_dept() or auth.uid() in (new.approver_id, new.manager_id, new.created_by)) then
        raise exception 'PUNCH: kapatma yetkisi yalnız onaylayıcı, punch yöneticisi, açan kişi ya da Kalitede.';
      end if;
      new.closed_at := now(); new.closed_by := auth.uid();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists qc_punch_guard on public.qc_punch;
create trigger qc_punch_guard before insert or update on public.qc_punch for each row execute function public.qc_punch_guard();

-- Calibration: last date + interval → next date
create or replace function public.qc_instrument_due() returns trigger language plpgsql set search_path = public as $$
begin
  if new.last_cal is not null and (tg_op = 'INSERT' or old.last_cal is distinct from new.last_cal) and (tg_op = 'INSERT' and new.cal_due is null or tg_op = 'UPDATE') then
    new.cal_due := (new.last_cal + make_interval(months => new.interval_months))::date;
  end if;
  return new;
end $$;
drop trigger if exists qc_instrument_due on public.qc_instruments;
create trigger qc_instrument_due before insert or update on public.qc_instruments for each row execute function public.qc_instrument_due();


-- ITP decision: a non-Quality user (consultant / client) changes only status + note; the decider and date are recorded.
create or replace function public.qc_itp_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare keep qc_itps;
begin
  new.updated_at := now();
  if new.status in ('APPROVED', 'APPROVED_NOTES', 'REJECTED') and old.status = 'SUBMITTED' then
    new.approved_by := auth.uid(); new.approved_on := current_date;
  end if;
  if not qc_is_dept() and old.status = 'SUBMITTED' then
    keep := old; keep.status := new.status; keep.approved_by := new.approved_by; keep.approved_on := new.approved_on;
    keep.approval_note := new.approval_note; keep.updated_at := new.updated_at;
    return keep;
  end if;
  return new;
end $$;
drop trigger if exists qc_itp_guard on public.qc_itps;
create trigger qc_itp_guard before update on public.qc_itps for each row execute function public.qc_itp_guard();

-- ═════════════ Notifications (Q-17: all requests and approvals are digital) ═════════════
create or replace function public.qc_inspection_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid[] := '{}'; p text; lnk text := '/app/qaqc/inspections/' || new.number; pj text;
begin
  select job_no into pj from projects where id = new.project_id;
  if new.status in ('SUBMITTED', 'SCHEDULED') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    foreach p in array (new.required_parties || new.witness_parties) loop u := u || qc_party_users(new.project_id, p); end loop;
    perform qc_notify(u, 'qc_request', format('%s %s · %s', new.number, case when new.status = 'SCHEDULED' then 'planlandı' else 'muayene talebi' end, new.title),
      format('%s · %s · H: %s%s', pj, to_char(new.planned_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI'), array_to_string(new.required_parties, ', '),
             case when array_length(new.witness_parties, 1) > 0 then ' · W: ' || array_to_string(new.witness_parties, ', ') else '' end),
      lnk, false, new.number || ':' || new.status);
  end if;
  if new.status = 'HOLD_REQUEST' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    perform qc_notify(qc_party_users(new.project_id, 'QC_MANAGER'), 'qc_hold', format('Bekleme noktası aşım onayı · %s', new.number),
      coalesce(new.hold_override, ''), lnk, true, new.number || ':hold');
  end if;
  if new.result is not null and (tg_op = 'INSERT' or old.result is distinct from new.result) then
    perform qc_notify(array[new.requested_by] || qc_party_users(new.project_id, 'QC'), 'qc_result', format('%s sonuç %s · %s', new.number, new.result, new.title),
      coalesce(new.result_note, ''), lnk, new.result = 'C', new.number || ':result');
  end if;
  return null;
end $$;
drop trigger if exists qc_inspection_notify on public.qc_inspections;
create trigger qc_inspection_notify after insert or update on public.qc_inspections for each row execute function public.qc_inspection_notify();

create or replace function public.qc_punch_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid[]; lnk text := '/app/qaqc/punch?id=' || new.number;
begin
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return null; end if;
  u := case
    when new.status in ('OPEN', 'NOT_ACCEPTED') then array[new.assignee_id] || coalesce((select array_agg(m.user_id) from dc_org_members m join dc_orgs o on o.id = m.org_id where o.vendor_id = new.vendor_id), '{}')
    when new.status = 'READY' then array[new.approver_id, new.manager_id]
    when new.status = 'DISPUTED' then array[new.manager_id]
    when new.status in ('CLOSED', 'VOID') then array[new.created_by, new.assignee_id]
    else '{}'::uuid[] end;
  perform qc_notify(u, 'qc_punch', format('%s · %s · %s', new.number,
    case new.status when 'OPEN' then 'düzeltme bekleniyor' when 'NOT_ACCEPTED' then 'kabul edilmedi' when 'READY' then 'kontrolünüzü bekliyor' when 'DISPUTED' then 'itiraz' when 'CLOSED' then 'kapandı' else new.status end, new.title),
    'Kategori ' || new.category || coalesce(' · termin ' || new.due_date, ''), lnk, new.category = 'A', new.number || ':' || new.status || ':' || extract(epoch from now())::bigint);
  return null;
end $$;
drop trigger if exists qc_punch_notify on public.qc_punch;
create trigger qc_punch_notify after insert or update on public.qc_punch for each row execute function public.qc_punch_notify();

create or replace function public.qc_itp_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_template or (tg_op = 'UPDATE' and old.status is not distinct from new.status) then return null; end if;
  if new.status = 'SUBMITTED' then
    perform qc_notify(qc_party_users(new.project_id, 'CONSULTANT') || qc_party_users(new.project_id, 'CLIENT'), 'qc_itp', format('%s rev %s onayınızda · %s', new.number, new.rev, new.title), null, '/app/qaqc/itp/' || new.id, false, new.number || ':' || new.rev || ':sub');
  elsif new.status in ('APPROVED', 'APPROVED_NOTES', 'REJECTED') then
    perform qc_notify(array[new.manager_id, new.created_by] || qc_party_users(new.project_id, 'QC'), 'qc_itp', format('%s rev %s · %s', new.number, new.rev,
      case new.status when 'APPROVED' then 'onaylandı (A)' when 'APPROVED_NOTES' then 'notlu onay (B)' else 'reddedildi (C)' end), new.approval_note, '/app/qaqc/itp/' || new.id, new.status = 'REJECTED', new.number || ':' || new.rev || ':' || new.status);
  end if;
  return null;
end $$;
drop trigger if exists qc_itp_notify on public.qc_itps;
create trigger qc_itp_notify after insert or update on public.qc_itps for each row execute function public.qc_itp_notify();

create or replace function public.qc_cert_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare s qc_systems;
begin
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return null; end if;
  select * into s from qc_systems where id = new.system_id;
  if new.status = 'SUBMITTED' then
    perform qc_notify(qc_party_users(new.project_id, 'CLIENT') || qc_party_users(new.project_id, 'CONSULTANT'), 'qc_cert', format('%s · %s imzanızı bekliyor', s.code, new.kind), new.exceptions, '/app/qaqc/completions?id=' || s.id, false, new.number || ':sub');
  elsif new.status in ('SIGNED', 'REJECTED') then
    perform qc_notify(array[new.contractor_user] || qc_party_users(new.project_id, 'QC'), 'qc_cert', format('%s · %s %s', s.code, new.kind, case when new.status = 'SIGNED' then 'imzalandı' else 'reddedildi' end), null, '/app/qaqc/completions?id=' || s.id, false, new.number || ':' || new.status);
  end if;
  return null;
end $$;
drop trigger if exists qc_cert_notify on public.qc_certificates;
create trigger qc_cert_notify after insert or update on public.qc_certificates for each row execute function public.qc_cert_notify();

-- ═════════════ Deduction from progress payment (Q-20) ═════════════
-- The amount of a punch flagged back-charge is added to "other deductions" of the chosen subcontractor progress payment; the punch no is written in the note. Deducted once.
create or replace function public.qc_punch_deduct(p_number text, p_hakedis uuid) returns text
language plpgsql security definer set search_path = public as $$
declare p qc_punch; h hakedis; amt numeric;
begin
  if not qc_is_dept() then raise exception 'DED: hakediş kesintisini Kalite ekibi işler.'; end if;
  select * into p from qc_punch where number = p_number for update;
  if not p.backcharge or not p.deduct then raise exception 'DED: punch back-charge ve "hakedişten düş" işaretli değil.'; end if;
  if p.hakedis_id is not null then raise exception 'DED: bu punch zaten hakedişten düşüldü.'; end if;
  amt := coalesce(p.deduct_amount, p.cost_est);
  if amt is null or amt <= 0 then raise exception 'DED: kesinti tutarı yok.'; end if;
  select * into h from hakedis where id = p_hakedis for update;
  if h.id is null then raise exception 'DED: hakediş bulunamadı.'; end if;
  if h.status not in ('draft', 'waiting') then raise exception 'DED: hakediş % durumunda; yalnız taslak / onay bekleyen hakedişe kesinti eklenir.', h.status; end if;
  if p.po_id is not null and h.po_id <> p.po_id then raise exception 'DED: hakediş punch''ın bağlı olduğu sözleşmeye ait değil.'; end if;
  update hakedis set other_deductions = other_deductions + amt,
    deduction_note = concat_ws('; ', nullif(deduction_note, ''), format('%s back-charge %s', p.number, amt)) where id = h.id;
  update qc_punch set hakedis_id = h.id, deducted_at = now(), deduct_amount = amt, po_id = coalesce(po_id, h.po_id) where id = p.id;
  return format('%s → hakediş %s: %s kesinti', p.number, h.period_no, amt);
end $$;
create or replace function public.qc_punch_undeduct(p_number text) returns text
language plpgsql security definer set search_path = public as $$
declare p qc_punch; h hakedis;
begin
  if not qc_is_dept() then raise exception 'DED: yalnız Kalite ekibi.'; end if;
  select * into p from qc_punch where number = p_number for update;
  select * into h from hakedis where id = p.hakedis_id for update;
  if h.id is null then raise exception 'DED: düşülmüş kesinti yok.'; end if;
  if h.status not in ('draft', 'waiting') then raise exception 'DED: hakediş onaylandı; kesinti geri alınamaz, sonraki hakedişte düzeltin.'; end if;
  update hakedis set other_deductions = greatest(0, other_deductions - p.deduct_amount),
    deduction_note = nullif(regexp_replace(coalesce(deduction_note, ''), '(; )?' || p.number || ' back-charge [0-9.]+', ''), '') where id = h.id;
  update qc_punch set hakedis_id = null, deducted_at = null where id = p.id;
  return p.number || ' kesintisi geri alındı';
end $$;

-- ═════════════ Handover unit (Q-21) ═════════════
-- Opens a subsystem for each node of the chosen location type (block → system; floor / flat / zone → subsystem of its block).
create or replace function public.qc_generate_units(pj uuid, unit text) returns int
language plpgsql security definer set search_path = public as $$
declare k text := case unit when 'BLOCK' then 'block' when 'FLOOR' then 'floor' when 'UNIT' then 'unit' when 'ZONE' then 'zone' end;
  l record; blk site_locations; parent uuid; n int := 0;
begin
  if not qc_is_dept() then raise exception 'UNIT: teslim birimlerini Kalite ekibi oluşturur.'; end if;
  if k is null then raise exception 'UNIT: sistem türü teslimde birimler elle tanımlanır.'; end if;
  insert into qc_project_settings(project_id, handover_unit) values (pj, unit) on conflict (project_id) do update set handover_unit = excluded.handover_unit, updated_at = now();
  for l in select * from site_locations where project_id = pj and kind = k order by code loop
    parent := null;
    if k <> 'block' then
      with recursive up as (select * from site_locations where id = l.parent_id union all select s.* from site_locations s join up on s.id = up.parent_id)
      select * into blk from up where kind = 'block' limit 1;
      if blk.id is not null then
        select id into parent from qc_systems where project_id = pj and code = blk.code;
        if parent is null then insert into qc_systems(project_id, code, name, kind, location_ids) values (pj, blk.code, blk.name, 'BUILDING', array[blk.id]) returning id into parent; end if;
      end if;
    end if;
    if not exists (select 1 from qc_systems where project_id = pj and code = l.code) then
      insert into qc_systems(project_id, parent_id, code, name, kind, location_ids) values (pj, parent, l.code, l.name, 'BUILDING', array[l.id]);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ═════════════ Views ═════════════
-- ITP activity × location latest status (matrix and "next hold point")
create or replace view public.qc_activity_status as
  select distinct on (i.activity_id, i.location_id)
    i.activity_id, i.location_id, i.id as inspection_id, i.number, i.status, i.result, i.attempt, i.planned_at, i.inspected_at
  from public.qc_inspections i
  where i.activity_id is not null and i.status <> 'CANCELLED'
  order by i.activity_id, i.location_id, i.attempt desc, i.created_at desc;

-- ═════════════ Security (RLS) ═════════════
-- Read: all active users. Site records (inspection, punch, test): active users write.
-- Template, ITP approval, instrument, audit, certificate, settings: Quality (QC teams) + admin only.
do $$ declare t text; begin
  foreach t in array array['qc_counters','qc_settings','qc_root_causes','qc_checklists','qc_itps','qc_itp_activities','qc_systems','qc_inspections','qc_punch','qc_instruments','qc_tests','qc_audits','qc_findings','qc_certificates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists qc_read on public.%I', t);
    execute format('drop policy if exists qc_dept on public.%I', t);
    execute format('drop policy if exists qc_field_ins on public.%I', t);
    execute format('drop policy if exists qc_field_upd on public.%I', t);
    execute format('create policy qc_read on public.%I for select to authenticated using (public.is_active())', t);
    execute format('create policy qc_dept on public.%I for all to authenticated using (public.qc_is_dept()) with check (public.qc_is_dept())', t);
  end loop;
  foreach t in array array['qc_inspections','qc_punch','qc_tests','qc_findings'] loop
    execute format('create policy qc_field_ins on public.%I for insert to authenticated with check (public.is_active())', t);
    execute format('create policy qc_field_upd on public.%I for update to authenticated using (public.is_active()) with check (public.is_active())', t);
  end loop;
end $$;
-- The project team can open a project ITP as draft; only Quality changes an approved (APPROVED) ITP.
drop policy if exists qc_itp_draft on public.qc_itps;
create policy qc_itp_draft on public.qc_itps for all to authenticated
  using (public.is_active() and not is_template and status in ('DRAFT', 'REJECTED'))
  with check (public.is_active() and not is_template and status in ('DRAFT', 'SUBMITTED', 'REJECTED'));
drop policy if exists qc_act_draft on public.qc_itp_activities;
create policy qc_act_draft on public.qc_itp_activities for all to authenticated
  using (public.is_active() and exists (select 1 from public.qc_itps p where p.id = itp_id and not p.is_template and p.status in ('DRAFT', 'REJECTED')))
  with check (public.is_active() and exists (select 1 from public.qc_itps p where p.id = itp_id and not p.is_template and p.status in ('DRAFT', 'REJECTED')));

grant select on public.qc_instrument_status, public.qc_activity_status to authenticated;
revoke execute on function public.qc_next(text) from public, anon;
grant execute on function public.qc_next(text) to authenticated;
revoke execute on function public.qc_system_blockers(uuid, text) from public, anon;
grant execute on function public.qc_system_blockers(uuid, text) to authenticated;
revoke execute on function public.qc_punch_deduct(text, uuid), public.qc_punch_undeduct(text), public.qc_generate_units(uuid, text), public.qc_party(uuid), public.qc_is_manager(), public.qc_notify(uuid[], text, text, text, text, boolean, text), public.qc_party_users(uuid, text) from public, anon;
grant execute on function public.qc_punch_deduct(text, uuid), public.qc_punch_undeduct(text), public.qc_generate_units(uuid, text), public.qc_party(uuid), public.qc_is_manager() to authenticated;
do $$ declare f text; begin
  foreach f in array array['qc_inspection_guard()','qc_test_guard()','qc_certificate_guard()','qc_punch_guard()','qc_instrument_due()','qc_signoff_before()','qc_signoff_after()','qc_itp_guard()','qc_inspection_notify()','qc_punch_notify()','qc_itp_notify()','qc_cert_notify()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- ═════════════ Transfer the old IR log ═════════════
-- site/ir (inspection_requests) → qc_inspections (WIR). Result mapping: accepted→A, accepted_comments→B, rejected→C.
insert into public.qc_inspections (number, kind, project_id, title, discipline, location_text, wps_code, status, planned_at, result, result_note, inspector_name, created_at)
select 'WIR-' || regexp_replace(ir.number, '^\D+', ''), 'WIR', ir.project_id, ir.activity, ir.discipline, ir.location, ir.wps_code,
  case when ir.result = 'pending' then 'SUBMITTED' else 'CLOSED' end,
  coalesce(ir.inspection_date, ir.requested_date)::timestamptz + interval '9 hours',
  case ir.result when 'accepted' then 'A' when 'accepted_comments' then 'B' when 'rejected' then 'C' end,
  nullif(concat_ws(' · ', nullif(ir.itp_ref, ''), ir.notes), ''), ir.inspector, ir.created_at
from public.inspection_requests ir
where ir.project_id is not null
  and not exists (select 1 from public.qc_inspections q where q.number = 'WIR-' || regexp_replace(ir.number, '^\D+', ''));
