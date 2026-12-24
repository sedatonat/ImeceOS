-- Contracts and claims: the time limits of each contract, one file per claim with its evidence, instructions given by word of mouth,
-- papers that expire, and disputes. Claims stand on the change events that already exist; nothing is entered twice.

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('contracts', 'Contracts and claims', 'Sözleşme ve hak talepleri', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'contracts' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('contracts.claims.change', 'contracts', 'Claims: dates, evidence and letters', 'Hak talebi: tarih, kanıt ve yazı'),
  ('contracts.instructions.create', 'contracts', 'Verbal instructions: record', 'Sözlü talimat: kaydet'),
  ('contracts.instructions.change', 'contracts', 'Verbal instructions: confirm and close', 'Sözlü talimat: teyit et ve kapat'),
  ('contracts.terms.manage', 'contracts', 'Contract terms and time limits', 'Sözleşme koşulları ve süreler'),
  ('contracts.papers.manage', 'contracts', 'Papers with an expiry date', 'Süreli belgeler'),
  ('contracts.cases.view', 'contracts', 'Disputes and lawsuits: view', 'Uyuşmazlık ve davalar: gör'),
  ('contracts.cases.manage', 'contracts', 'Disputes and lawsuits: manage', 'Uyuşmazlık ve davalar: yönet')
on conflict do nothing;

-- A module's own department profile, plus its everyday permissions for the standard profile.
create or replace function public.core_module_profile(p_org uuid, p_module text, p_code text, p_name text, p_standard text[]) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, p.id, k.key from access_profiles p join permissions k on k.module = p_module
     where p.org_id = p_org and ((p.is_system and p.code = 'org_admin') or (p.code = 'standard' and k.key = any(p_standard)))
  on conflict do nothing;
  insert into access_profiles(org_id, code, name) values (p_org, p_code, p_name) on conflict (org_id, code) do nothing returning id into v;
  if v is not null then
    insert into profile_permissions(org_id, profile_id, permission) select p_org, v, key from permissions where module = p_module on conflict do nothing;
  end if;
end $$;
-- Every later module adds its line here; organisations opened afterwards get the same profiles.
create or replace function public.core_module_profiles(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform core_module_profile(p_org, 'contracts', 'contracts_staff', 'Sözleşme ve hukuk', array['contracts.claims.change', 'contracts.instructions.create', 'contracts.instructions.change']);
end $$;
create or replace function public.core_new_org_modules() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform core_module_profiles(new.id); return null; end $$;
revoke all on function public.core_module_profile(uuid, text, text, text, text[]), public.core_module_profiles(uuid), public.core_new_org_modules() from public, anon, authenticated;
-- Deferred: the administrator and standard profiles are created after the organisation row.
create constraint trigger organizations_module_profiles after insert on public.organizations deferrable initially deferred for each row execute function public.core_new_org_modules();
select public.core_module_profiles(id) from public.organizations;

-- ───────────── Terms of a client contract ─────────────
create table public.ct_terms (
  contract_id        uuid primary key references public.fin_prime_contracts(id) on delete cascade,
  org_id             uuid not null default public.current_org() references public.organizations(id),
  project_id         uuid not null references public.projects(id) on delete cascade,      -- taken from the contract
  form               text not null default 'fidic2017' check (form in ('fidic2017', 'fidic1999', 'public', 'private')),
  notice_days        int not null default 28 check (notice_days between 1 and 365),       -- from becoming aware to the notice
  claim_days         int check (claim_days between 1 and 730),                            -- from becoming aware to the detailed claim; empty = no separate limit
  answer_days        int check (answer_days between 1 and 365),                           -- the other side's time to answer a claim
  confirm_days       int not null default 2 check (confirm_days between 0 and 60),        -- to put a verbal instruction in writing
  silence_days       int check (silence_days between 1 and 60),                           -- after our letter, how long they may stay silent
  silence_means      text check (silence_means in ('accepted', 'withdrawn')),
  delay_rate_pct     numeric(7,4) check (delay_rate_pct between 0 and 5),                 -- per day, share of the contract amount
  delay_cap_pct      numeric(5,2) check (delay_cap_pct between 0 and 100),
  quantity_limit_pct numeric(5,2) check (quantity_limit_pct between 0 and 100),           -- a change beyond this opens the price or needs a new contract
  defects_months     int check (defects_months between 0 and 240),
  law                text check (length(law) <= 120),
  forum              text check (length(forum) <= 200),
  key_points         text check (length(key_points) <= 4000),
  updated_by         uuid references auth.users(id) on delete set null,
  updated_at         timestamptz,
  check ((silence_days is null) = (silence_means is null))
);
create index ct_terms_org on public.ct_terms(org_id);
create index ct_terms_project on public.ct_terms(project_id);
create index ct_terms_updated_by on public.ct_terms(updated_by);

create or replace function public.ct_terms_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select project_id into new.project_id from fin_prime_contracts where id = new.contract_id;
  return new;
end $$;
create trigger aa_a_project before insert or update on public.ct_terms for each row execute function public.ct_terms_project();
create trigger aa_fill_org before insert or update on public.ct_terms for each row execute function public.core_fill_wall('org_id', 'contract_id:fin_prime_contracts:id');
create trigger zz_touch before insert or update on public.ct_terms for each row execute function public.core_touch();

-- A new change event starts with the notice period of its contract.
create or replace function public.ct_event_days() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.notice_days = 28 then
    select coalesce((select t.notice_days from ct_terms t where t.project_id = new.project_id order by t.contract_id limit 1), 28) into new.notice_days;
  end if;
  return new;
end $$;
create trigger ab_contract_days before insert on public.fin_change_events for each row execute function public.ct_event_days();

-- ───────────── The file of a claim ─────────────
create table public.ct_claims (
  event_id       uuid primary key references public.fin_change_events(id) on delete cascade,
  org_id         uuid not null default public.current_org() references public.organizations(id),
  clause         text check (length(clause) <= 120),
  facts          text check (length(facts) <= 8000),
  owner_id       uuid references auth.users(id) on delete set null,
  started_on     date,                                  -- first day of the effect; empty = the day we became aware
  continuing     boolean not null default false,        -- the effect goes on: monthly updates and a final claim
  effects_end_on date,
  submitted_on   date,                                  -- detailed claim
  last_update_on date,
  final_on       date,
  answered_on    date,
  answer         text check (length(answer) <= 2000),
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_by     uuid references auth.users(id) on delete set null,
  updated_at     timestamptz,
  check (effects_end_on is null or started_on is null or effects_end_on >= started_on)
);
create index ct_claims_org on public.ct_claims(org_id);
create index ct_claims_owner on public.ct_claims(owner_id);
create index ct_claims_created_by on public.ct_claims(created_by);
create index ct_claims_updated_by on public.ct_claims(updated_by);
create trigger aa_fill_org before insert or update on public.ct_claims for each row execute function public.core_fill_wall('org_id', 'event_id:fin_change_events:id');
create trigger zz_touch before insert or update on public.ct_claims for each row execute function public.core_touch();

-- Records kept at the time of the event. A row points to a record of ImeceOS or names a paper kept elsewhere.
create table public.ct_evidence (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  event_id    uuid not null references public.fin_change_events(id) on delete cascade,
  kind        text not null check (kind in ('daily_report', 'machine', 'letter', 'instruction', 'photo', 'minutes', 'programme', 'cost', 'other')),
  ref_id      uuid,
  label       text not null check (btrim(label) <> '' and length(label) <= 300),
  happened_on date,
  note        text check (length(note) <= 1000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index ct_evidence_once on public.ct_evidence(event_id, kind, ref_id) where ref_id is not null;
create index ct_evidence_org on public.ct_evidence(org_id);
create index ct_evidence_event on public.ct_evidence(event_id, happened_on);
create index ct_evidence_created_by on public.ct_evidence(created_by);
create trigger aa_fill_org before insert or update on public.ct_evidence for each row execute function public.core_fill_wall('org_id', 'event_id:fin_change_events:id');

-- ───────────── Instructions given by word of mouth ─────────────
create table public.ct_instructions (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  project_id    uuid not null references public.projects(id) on delete cascade,
  number        text not null default 'VI-' || to_char((now() at time zone 'Europe/Istanbul'), 'YYYY') || '-0001',
  given_on      date not null default (now() at time zone 'Europe/Istanbul')::date,
  given_by      text not null check (btrim(given_by) <> '' and length(given_by) <= 160),
  given_role    text not null default 'consultant' check (given_role in ('client', 'consultant', 'other')),
  received_by   uuid default auth.uid() references auth.users(id) on delete set null,
  place         text check (length(place) <= 200),
  instruction   text not null check (btrim(instruction) <> '' and length(instruction) <= 4000),
  affects_cost  boolean not null default false,
  affects_time  boolean not null default false,
  confirm_due   date not null,                          -- by when it has to be in writing, from the terms of the contract
  confirmed_on  date,                                   -- our letter
  silence_due   date,                                   -- when their silence takes effect
  answered_on   date,
  answer_note   text check (length(answer_note) <= 1000),
  event_id      uuid references public.fin_change_events(id) on delete set null,
  status        text not null default 'open' check (status in ('open', 'sent', 'accepted', 'rejected', 'cancelled')),
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_by    uuid references auth.users(id) on delete set null,
  updated_at    timestamptz,
  unique (org_id, number),
  check (confirmed_on is null or confirmed_on >= given_on),
  check (status <> 'sent' or confirmed_on is not null)
);
create index ct_instructions_project on public.ct_instructions(project_id, given_on desc);
create index ct_instructions_event on public.ct_instructions(event_id);
create index ct_instructions_received_by on public.ct_instructions(received_by);
create index ct_instructions_created_by on public.ct_instructions(created_by);
create index ct_instructions_updated_by on public.ct_instructions(updated_by);

create or replace function public.ct_instruction_days() returns trigger
language plpgsql security definer set search_path = public as $$
declare t ct_terms;
begin
  if new.given_on > (now() at time zone 'Europe/Istanbul')::date then raise exception 'An instruction cannot be dated in the future'; end if;
  select * into t from ct_terms x where x.project_id = new.project_id order by x.contract_id limit 1;
  if tg_op = 'INSERT' or new.given_on is distinct from old.given_on or new.project_id is distinct from old.project_id then
    new.confirm_due := new.given_on + coalesce(t.confirm_days, 2);
  end if;
  if new.confirmed_on is null then new.silence_due := null;
  elsif tg_op = 'INSERT' or new.confirmed_on is distinct from old.confirmed_on then new.silence_due := new.confirmed_on + t.silence_days; end if;
  if new.event_id is not null and not exists (select 1 from fin_change_events e where e.id = new.event_id and e.project_id = new.project_id) then
    raise exception 'The change event belongs to another project';
  end if;
  return new;
end $$;
create trigger aa_fill_org before insert or update on public.ct_instructions for each row execute function public.core_fill_wall('org_id', 'project_id:projects:id', 'event_id:fin_change_events:id');
create trigger ab_days before insert or update on public.ct_instructions for each row execute function public.ct_instruction_days();
create trigger zz_doc_number before insert on public.ct_instructions for each row execute function public.core_doc_number('number', '^(VI-\d{4}-)(\d+)$', 'org');
create trigger zz_touch before insert or update on public.ct_instructions for each row execute function public.core_touch();
create trigger zz_log_status after insert or update on public.ct_instructions for each row execute function public.core_log_status();

-- ───────────── Letters of a claim or an instruction ─────────────
create table public.ct_letters (
  mail_id        uuid primary key references public.dc_mail(id) on delete cascade,
  org_id         uuid not null default public.current_org() references public.organizations(id),
  event_id       uuid references public.fin_change_events(id) on delete cascade,
  instruction_id uuid references public.ct_instructions(id) on delete cascade,
  purpose        text not null check (purpose in ('notice', 'detail', 'update', 'final', 'confirm')),
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (num_nonnulls(event_id, instruction_id) = 1),
  check ((purpose = 'confirm') = (instruction_id is not null))
);
create index ct_letters_org on public.ct_letters(org_id);
create index ct_letters_event on public.ct_letters(event_id);
create index ct_letters_instruction on public.ct_letters(instruction_id);
create index ct_letters_created_by on public.ct_letters(created_by);
create trigger aa_fill_org before insert or update on public.ct_letters for each row execute function public.core_fill_wall('org_id', 'mail_id:dc_mail:id', 'event_id:fin_change_events:id', 'instruction_id:ct_instructions:id');

-- A letter that has been sent stops the clock it was written for. A draft changes nothing.
create or replace function public.ct_letter_clock() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record; d date;
begin
  select status, project_id, sent_at into m from dc_mail where id = new.mail_id;
  if m.project_id is distinct from coalesce((select project_id from fin_change_events where id = new.event_id), (select project_id from ct_instructions where id = new.instruction_id)) then
    raise exception 'The letter belongs to another project';
  end if;
  if m.status <> 'sent' then return null; end if;
  d := (coalesce(m.sent_at, now()) at time zone 'Europe/Istanbul')::date;
  if new.purpose = 'confirm' then
    update ct_instructions set confirmed_on = greatest(d, given_on), status = case when status = 'open' then 'sent' else status end where id = new.instruction_id and confirmed_on is null;
    return null;
  end if;
  update fin_change_events set notice_date = greatest(d, aware_date) where id = new.event_id and notice_date is null;
  update fin_change_events set claim_status = case when new.purpose = 'notice' then 'notified' else 'submitted' end
    where id = new.event_id and (claim_status = 'none' or (claim_status = 'notified' and new.purpose in ('detail', 'final')));
  if new.purpose <> 'notice' then
    insert into ct_claims(org_id, event_id, submitted_on) values (new.org_id, new.event_id, case when new.purpose = 'detail' then d end) on conflict (event_id) do nothing;
    update ct_claims set submitted_on = case when new.purpose = 'detail' then coalesce(submitted_on, d) else submitted_on end,
      last_update_on = case when new.purpose = 'update' then greatest(last_update_on, d) else last_update_on end,
      final_on = case when new.purpose = 'final' then coalesce(final_on, d) else final_on end where event_id = new.event_id;
  end if;
  return null;
end $$;
create trigger zz_clock after insert on public.ct_letters for each row execute function public.ct_letter_clock();

-- Document control writes a new letter when a draft is saved again or sent, and removes the draft: its place in the file goes with it.
create or replace function public.ct_letter_moved(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l ct_letters;
begin
  select * into l from ct_letters where mail_id = p_from and org_id = current_org();
  if l.mail_id is null then return; end if;
  if not exists (select 1 from dc_mail m where m.id = p_from and m.status = 'draft') or not exists (select 1 from dc_mail m where m.id = p_to and m.org_id = l.org_id and auth.uid() in (m.created_by, m.from_user)) then
    raise exception 'Record not found';
  end if;
  insert into ct_letters(mail_id, org_id, event_id, instruction_id, purpose) values (p_to, l.org_id, l.event_id, l.instruction_id, l.purpose) on conflict do nothing;
end $$;

-- ───────────── Papers with an expiry date ─────────────
create table public.ct_papers (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  kind         text not null check (kind in ('insurance', 'permit', 'licence', 'power_of_attorney', 'registration', 'lease', 'other')),
  title        text not null check (btrim(title) <> '' and length(title) <= 200),
  project_id   uuid references public.projects(id) on delete set null,          -- empty = the whole company
  unit_id      uuid references public.org_units(id) on delete set null,
  issuer       text check (length(issuer) <= 160),
  ref_no       text check (length(ref_no) <= 80),
  person       text check (length(person) <= 160),                              -- who it authorises or insures
  issued_on    date,
  expires_on   date,
  remind_days  int not null default 45 check (remind_days between 0 and 365),
  amount       numeric(18,2) check (amount > 0),
  currency     text,
  consequence  text check (length(consequence) <= 300),                         -- what stops when it lapses
  owner_id     uuid references auth.users(id) on delete set null,
  status       text not null default 'active' check (status in ('active', 'renewed', 'cancelled')),
  renewed_from uuid references public.ct_papers(id) on delete set null,
  note         text check (length(note) <= 1000),
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz,
  check (expires_on is null or issued_on is null or expires_on >= issued_on),
  check ((amount is null) or (currency is not null))
);
create index ct_papers_org on public.ct_papers(org_id, status, expires_on);
create index ct_papers_project on public.ct_papers(project_id);
create index ct_papers_unit on public.ct_papers(unit_id);
create index ct_papers_owner on public.ct_papers(owner_id);
create unique index ct_papers_renewed_from on public.ct_papers(renewed_from) where renewed_from is not null;
create index ct_papers_created_by on public.ct_papers(created_by);
create index ct_papers_updated_by on public.ct_papers(updated_by);
create trigger aa_fill_org before insert or update on public.ct_papers for each row execute function public.core_fill_wall('org_id', 'project_id:projects:id', 'unit_id:org_units:id', 'renewed_from:ct_papers:id');
create trigger zz_touch before insert or update on public.ct_papers for each row execute function public.core_touch();
create trigger zz_log_status after insert or update on public.ct_papers for each row execute function public.core_log_status();

-- The new paper takes over everything but the number and the dates; the old one stays as history.
create or replace function public.ct_paper_renew(p_id uuid, p_ref text, p_issued date, p_expires date, p_amount numeric) returns uuid
language plpgsql security invoker set search_path = public as $$
declare o ct_papers; v uuid;
begin
  select * into o from ct_papers where id = p_id and status = 'active' for update;
  if o.id is null then raise exception 'Record not found'; end if;
  if p_expires is null or (o.expires_on is not null and p_expires <= o.expires_on) then raise exception 'The new end date must be later than the old one'; end if;
  insert into ct_papers(kind, title, project_id, unit_id, issuer, ref_no, person, issued_on, expires_on, remind_days, amount, currency, consequence, owner_id, renewed_from)
    values (o.kind, o.title, o.project_id, o.unit_id, o.issuer, coalesce(nullif(btrim(p_ref), ''), o.ref_no), o.person, p_issued, p_expires, o.remind_days, coalesce(p_amount, o.amount), o.currency, o.consequence, o.owner_id, o.id) returning id into v;
  update ct_papers set status = 'renewed' where id = o.id;
  return v;
end $$;

-- ───────────── Disputes and lawsuits: only for people with the permission ─────────────
create table public.ct_cases (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  number      text not null default 'DV-' || to_char((now() at time zone 'Europe/Istanbul'), 'YYYY') || '-001',
  kind        text not null check (kind in ('lawsuit', 'enforcement', 'arbitration', 'board', 'mediation', 'labour', 'tax')),
  our_side    text not null default 'respondent' check (our_side in ('claimant', 'respondent')),
  other_party text not null check (btrim(other_party) <> '' and length(other_party) <= 200),
  subject     text not null check (btrim(subject) <> '' and length(subject) <= 500),
  forum       text check (length(forum) <= 200),
  file_no     text check (length(file_no) <= 80),
  project_id  uuid references public.projects(id) on delete set null,
  event_id    uuid references public.fin_change_events(id) on delete set null,
  opened_on   date not null default (now() at time zone 'Europe/Istanbul')::date,
  amount      numeric(18,2) check (amount >= 0),
  currency    text not null default 'TRY',
  risk        text not null default 'medium' check (risk in ('low', 'medium', 'high')),
  provision   numeric(18,2) check (provision >= 0),       -- set aside in the books
  lawyer      text check (length(lawyer) <= 160),
  owner_id    uuid references auth.users(id) on delete set null,
  next_on     date,
  next_what   text check (length(next_what) <= 300),
  status      text not null default 'open' check (status in ('open', 'won', 'lost', 'settled', 'closed')),
  result      text check (length(result) <= 1000),
  closed_on   date,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (org_id, number),
  check ((status = 'open') = (closed_on is null)),
  check (closed_on is null or closed_on >= opened_on)
);
create index ct_cases_project on public.ct_cases(project_id);
create index ct_cases_event on public.ct_cases(event_id);
create index ct_cases_owner on public.ct_cases(owner_id);
create index ct_cases_created_by on public.ct_cases(created_by);
create index ct_cases_updated_by on public.ct_cases(updated_by);
create trigger aa_fill_org before insert or update on public.ct_cases for each row execute function public.core_fill_wall('org_id', 'project_id:projects:id', 'event_id:fin_change_events:id');
create trigger zz_doc_number before insert on public.ct_cases for each row execute function public.core_doc_number('number', '^(DV-\d{4}-)(\d+)$', 'org');
create trigger zz_touch before insert or update on public.ct_cases for each row execute function public.core_touch();
create trigger zz_log_status after insert or update on public.ct_cases for each row execute function public.core_log_status();

create table public.ct_case_steps (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  case_id     uuid not null references public.ct_cases(id) on delete cascade,
  kind        text not null default 'note' check (kind in ('hearing', 'filing', 'expert', 'decision', 'payment', 'note')),
  happened_on date not null,
  body        text not null check (btrim(body) <> '' and length(body) <= 4000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index ct_case_steps_org on public.ct_case_steps(org_id);
create index ct_case_steps_case on public.ct_case_steps(case_id, happened_on desc);
create index ct_case_steps_created_by on public.ct_case_steps(created_by);
create trigger aa_fill_org before insert or update on public.ct_case_steps for each row execute function public.core_fill_wall('org_id', 'case_id:ct_cases:id');

-- ───────────── Row rules ─────────────
do $$ declare t text; p text; begin
  foreach t in array array['ct_terms', 'ct_claims', 'ct_evidence', 'ct_instructions', 'ct_letters', 'ct_papers', 'ct_cases', 'ct_case_steps'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy ext_wall on public.%I as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()))', t);
    p := case when t in ('ct_cases', 'ct_case_steps') then 'contracts.cases.view' end;
    execute format('create policy read on public.%I for select to authenticated using (%s)', t,
      case when p is null then '(select public.is_active())' else format('(select public.has_perm(public.current_org(), %L))', p) end);
    p := case t when 'ct_terms' then 'contracts.terms.manage' when 'ct_papers' then 'contracts.papers.manage' when 'ct_cases' then 'contracts.cases.manage' when 'ct_case_steps' then 'contracts.cases.manage'
           when 'ct_claims' then 'contracts.claims.change' when 'ct_evidence' then 'contracts.claims.change' end;
    if p is not null then
      execute format('create policy add on public.%I for insert to authenticated with check ((select public.has_perm(public.current_org(), %L)))', t, p);
      execute format('create policy change on public.%I for update to authenticated using ((select public.has_perm(public.current_org(), %L))) with check ((select public.has_perm(public.current_org(), %L)))', t, p, p);
      execute format('create policy remove on public.%I for delete to authenticated using ((select public.has_perm(public.current_org(), %L)))', t, p);
    end if;
  end loop; end $$;
-- A recorded instruction is never deleted: a wrong one is cancelled. Whoever wrote it may correct it until it is in writing.
create policy add on public.ct_instructions for insert to authenticated with check (created_by = (select auth.uid()) and (select public.has_perm(public.current_org(), 'contracts.instructions.create')));
create policy change on public.ct_instructions for update to authenticated
  using ((select public.has_perm(public.current_org(), 'contracts.instructions.change')) or (created_by = (select auth.uid()) and status = 'open'))
  with check ((select public.has_perm(public.current_org(), 'contracts.instructions.change')) or (created_by = (select auth.uid()) and status in ('open', 'cancelled')));
create policy add on public.ct_letters for insert to authenticated with check ((select public.has_perm(public.current_org(), 'contracts.claims.change')) or (select public.has_perm(public.current_org(), 'contracts.instructions.change')));
create policy remove on public.ct_letters for delete to authenticated using ((select public.has_perm(public.current_org(), 'contracts.claims.change')) or (select public.has_perm(public.current_org(), 'contracts.instructions.change')));
-- Files of a dispute follow the rule of the dispute.
create policy ct_case_wall on public.attachments as restrictive for all to public
  using (doc_type <> 'ct_case' or exists (select 1 from public.ct_cases c where c.id = attachments.doc_id))
  with check (doc_type <> 'ct_case' or exists (select 1 from public.ct_cases c where c.id = attachments.doc_id));

-- Files of these records: adding and deleting needs the permission of the record itself. Later modules add their types here.
create or replace function public.core_file_perm(p_type text) returns text language sql immutable set search_path = public as $$
  select case p_type when 'ct_claim' then 'contracts.claims.change' when 'ct_instruction' then 'contracts.instructions.create' when 'ct_paper' then 'contracts.papers.manage' when 'ct_case' then 'contracts.cases.manage' end
$$;
create policy file_perm_add on public.attachments as restrictive for insert to public
  with check (public.core_file_perm(doc_type) is null or public.has_perm(public.current_org(), public.core_file_perm(doc_type)));
create policy file_perm_remove on public.attachments as restrictive for delete to public
  using (public.core_file_perm(doc_type) is null or public.has_perm(public.current_org(), public.core_file_perm(doc_type)));

-- ───────────── What comes next ─────────────
create view public.v_ct_claims with (security_invoker = true) as
select e.id, e.org_id, e.project_id, e.number, e.title, e.description, e.origin, e.origin_ref, e.scope, e.status, e.created_by, e.created_at,
  e.aware_date, e.notice_days, e.notice_due, e.notice_date, e.eot_days, e.eot_granted_days, e.claim_status,
  c.clause, c.facts, c.owner_id, c.started_on, coalesce(c.continuing, false) as continuing, c.effects_end_on, c.submitted_on, c.last_update_on, c.final_on, c.answered_on, c.answer,
  t.contract_id, coalesce(t.form, 'fidic2017') as form, case when t.contract_id is null then 84 else t.claim_days end as claim_days, case when t.contract_id is null then 42 else t.answer_days end as answer_days,
  k.step, case k.step
    when 'notice' then e.notice_due
    when 'detail' then e.aware_date + case when t.contract_id is null then 84 else t.claim_days end
    when 'update' then (coalesce(c.last_update_on, c.submitted_on, e.notice_date) + interval '1 month')::date
    when 'final' then c.effects_end_on + 28
    when 'answer' then coalesce(c.final_on, c.submitted_on) + case when t.contract_id is null then 42 else t.answer_days end
  end as due,
  (select count(*) from public.ct_evidence v where v.event_id = e.id)::int as evidence
from public.fin_change_events e
left join public.ct_claims c on c.event_id = e.id
left join lateral (select x.* from public.ct_terms x where x.project_id = e.project_id order by x.contract_id limit 1) t on true
cross join lateral (select case
    when e.status <> 'open' or e.claim_status in ('agreed', 'rejected', 'disputed') then null
    when e.notice_date is null then 'notice'
    when c.submitted_on is null and e.claim_status in ('none', 'notified') then 'detail'
    when c.continuing and c.effects_end_on is null then 'update'
    when c.continuing and c.final_on is null then 'final'
    when c.answered_on is null then 'answer' end as step) k
where e.status <> 'void' and (e.aware_date is not null or e.claim_status <> 'none');
revoke all on public.v_ct_claims from anon;
grant select on public.v_ct_claims to authenticated, service_role;

-- Every date that costs a right, money or a permission when it is missed. Each part keeps the rules of its own table.
create or replace function public.ct_deadlines() returns table(org_id uuid, kind text, id uuid, project_id uuid, number text, title text, step text, due date, owner_id uuid, note text)
language sql stable security invoker set search_path = public as $$
  select v.org_id, 'claim', v.id, v.project_id, v.number, v.title, v.step, v.due, coalesce(v.owner_id, v.created_by), null from v_ct_claims v where v.step is not null and v.due is not null
  union all select i.org_id, 'instruction', i.id, i.project_id, i.number, left(i.instruction, 200), case when i.status = 'open' then 'confirm' else 'silence' end, case when i.status = 'open' then i.confirm_due else i.silence_due end, i.received_by, i.given_by
    from ct_instructions i where i.status = 'open' or (i.status = 'sent' and i.silence_due is not null)
  union all select p.org_id, 'paper', p.id, p.project_id, p.ref_no, p.title, p.kind, p.expires_on, coalesce(p.owner_id, p.created_by), p.consequence from ct_papers p where p.status = 'active' and p.expires_on is not null
  union all select b.org_id, 'bond', b.id, b.project_id, b.bond_no, coalesce(v.name, b.issuer_bank), b.bond_type || '_' || b.direction, b.expiry_date, b.owner, b.issuer_bank from fin_bonds b left join vendors v on v.id = b.vendor_id where b.status = 'active' and b.expiry_date is not null
  union all select c.org_id, 'contract', c.id, c.project_id, c.number, c.title, 'completion', c.end_date + coalesce((select sum(e.eot_granted_days) from fin_change_events e where e.project_id = c.project_id and e.status <> 'void'), 0)::int, null, c.client_name
    from fin_prime_contracts c where c.status = 'active' and c.end_date is not null
  union all select d.org_id, 'case', d.id, d.project_id, d.number, d.other_party, d.kind, d.next_on, d.owner_id, d.next_what from ct_cases d where d.status = 'open' and d.next_on is not null
  union all select n.org_id, 'official', n.id, n.project_id, n.number, n.title, 'reply', n.due_date, null, n.issuer from authority_notices n where n.status not in ('closed', 'void') and n.due_date is not null
$$;

-- The end of the work in the programme of each project (its first schedule).
create or replace function public.ct_forecast() returns table(project_id uuid, finish date)
language sql stable security invoker set search_path = public as $$
  select x.project_id, (select max(a.finish_date) from pl_activities a where a.schedule_id = x.id) from (select distinct on (s.project_id) s.project_id, s.id from pl_schedules s order by s.project_id, s.created_at) x
$$;

-- What the site recorded day by day while the event went on: the raw material of a claim.
create or replace function public.ct_claim_days(p_event uuid, p_from date, p_to date) returns table(day date, report_id uuid, weather text, stopped numeric, delays text, work text, people numeric, standby numeric, letters int)
language sql stable security invoker set search_path = public as $$
  with e as (select project_id from fin_change_events where id = p_event),
    d as (select x::date as day from generate_series(p_from, least(p_to, p_from + 400), interval '1 day') x)
  select d.day, r.id, r.weather, r.work_stopped_hours, r.delays, r.work_done, t.people, u.standby, coalesce(m.n, 0)::int
  from d cross join e
    left join daily_reports r on r.project_id = e.project_id and r.report_date = d.day
    left join (select work_date, sum(headcount) as people from timesheets where project_id = (select project_id from e) and work_date between p_from and p_to group by 1) t on t.work_date = d.day
    left join (select work_date, sum(standby_hours) as standby from eq_usage where project_id = (select project_id from e) and work_date between p_from and p_to group by 1) u on u.work_date = d.day
    left join (select (sent_at at time zone 'Europe/Istanbul')::date as day, count(*) as n from dc_mail where project_id = (select project_id from e) and status = 'sent' and sent_at >= p_from - 1 and sent_at < p_to + 2 group by 1) m on m.day = d.day
  order by d.day
$$;

-- Reminder to the person in charge: a month, two weeks, a week, three days, one day before, on the day, then weekly while it is overdue (8 weeks).
create or replace function public.ct_remind() returns int
language plpgsql security definer set search_path = public as $$
declare r record; today date := (now() at time zone 'Europe/Istanbul')::date; n int := 0; k int; left_days int;
begin
  for r in select d.* from ct_deadlines() d
      join org_modules o on o.org_id = d.org_id and o.module = 'contracts' and o.enabled
      join org_members m on m.org_id = d.org_id and m.user_id = d.owner_id and m.status = 'active'
     where d.kind in ('claim', 'instruction', 'paper', 'case') and d.due between today - 56 and today + 30 loop
    left_days := r.due - today;
    continue when not (left_days in (30, 14, 7, 3, 1, 0) or (left_days < 0 and left_days % 7 = 0));
    insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by) values (r.owner_id, case when left_days < 0 then 'overdue' else 'due' end,
      case when left_days < 0 then 'Time limit passed: ' || coalesce(r.number, r.title) else 'Time limit in ' || left_days || ' days: ' || coalesce(r.number, r.title) end,
      left(r.title, 200) || ' · ' || to_char(r.due, 'DD.MM.YYYY'),
      case r.kind when 'claim' then '/app/contracts/claims/' || r.id when 'instruction' then '/app/contracts/instructions?id=' || r.id when 'paper' then '/app/contracts/papers?id=' || r.id else '/app/contracts/cases?id=' || r.id end,
      left_days between 0 and 1 and r.kind = 'claim', 'ct:' || r.kind || ':' || r.id || ':' || r.step || ':' || r.due || ':' || left_days || ':' || r.owner_id, null)
    on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ct-remind';
    perform cron.schedule('ct-remind', '20 5 * * *', 'select public.ct_remind()');
  end if;
end $$;

-- ───────────── On the phone ─────────────
-- Record types added after 0128 live in these two functions; later modules replace them with one more line each.
alter table public.field_submissions drop constraint field_submissions_kind_check, add constraint field_submissions_kind_check check (kind ~ '^[a-z_]{2,20}$');
create or replace function public.field_extra_can(p_org uuid) returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('instruction', has_perm(p_org, 'contracts.instructions.create'))
$$;
create or replace function public.field_extra(p_kind text, p_data jsonb, p_day date, p_name text) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_no text; v_project uuid := (p_data->>'project')::uuid; v_text text := nullif(btrim(p_data->>'text'), '');
begin
  if p_kind = 'instruction' then
    if v_project is null or v_text is null or nullif(btrim(p_data->>'who'), '') is null then raise exception 'PHONE: write who gave the instruction and what was asked.'; end if;
    insert into ct_instructions(project_id, given_on, given_by, given_role, place, instruction, affects_cost, affects_time)
      values (v_project, p_day, btrim(p_data->>'who'), case when p_data->>'side' in ('client', 'other') then p_data->>'side' else 'consultant' end, nullif(btrim(p_data->>'place'), ''), v_text,
        coalesce((p_data->>'cost')::boolean, false), coalesce((p_data->>'time')::boolean, false)) returning id, number into v_id, v_no;
    return jsonb_build_object('record', v_id, 'type', 'ct_instruction', 'number', v_no, 'link', '/app/contracts/instructions?id=' || v_id);
  end if;
  raise exception 'Unknown record type' using errcode = '22023';
end $$;
do $do$ declare r record; d text; begin
  for r in select * from (values
    ('field_start', $q$'receipt', r),$q$, $q$'receipt', r) || field_extra_can(v_org),$q$),
    ('field_start', $q$where is_active and (d or n)),$q$, $q$where is_active and (d or n or exists (select 1 from jsonb_each_text(field_extra_can(v_org)) x where x.value = 'true'))),$q$),
    ('field_submit', $q$raise exception 'Unknown record type' using errcode = '22023';$q$, $q$v_prev.result := field_extra(p_kind, p_data, v_day, v_name);
    v_id := (v_prev.result->>'record')::uuid; v_type := v_prev.result->>'type'; v_no := v_prev.result->>'number'; v_link := v_prev.result->>'link';$q$),
    ('field_photo', $q$s.result->>'type' not in ('ncr', 'stock_doc', 'uosd')$q$, $q$s.result->>'type' = 'daily_report'$q$)) v(fn, old, new) loop
    d := pg_get_functiondef(('public.' || r.fn)::regproc);
    if position(r.old in d) = 0 then raise exception 'patch: % does not contain %', r.fn, r.old; end if;
    execute replace(d, r.old, r.new);
  end loop;
end $do$;
revoke all on function public.field_extra_can(uuid), public.field_extra(text, jsonb, date, text) from public, anon;
grant execute on function public.field_extra_can(uuid), public.field_extra(text, jsonb, date, text) to authenticated;

revoke all on function public.ct_terms_project(), public.ct_event_days(), public.ct_instruction_days(), public.ct_letter_clock(), public.ct_remind() from public, anon, authenticated;
revoke all on function public.ct_letter_moved(uuid, uuid), public.ct_paper_renew(uuid, text, date, date, numeric), public.ct_deadlines(), public.ct_forecast(), public.ct_claim_days(uuid, date, date), public.core_file_perm(text) from public, anon;
grant execute on function public.ct_letter_moved(uuid, uuid), public.ct_paper_renew(uuid, text, date, date, numeric), public.ct_deadlines(), public.ct_forecast(), public.ct_claim_days(uuid, date, date), public.core_file_perm(text) to authenticated, service_role;

insert into ops.schema_versions(version) values ('0140_contracts_claims') on conflict do nothing;
