-- 0032 · Board 47c (25.11.2026, project owner's answers)
-- Q-22 External users (consultant, client, subcontractor, supplier, authority) are invited one by one or in bulk.
--      The invitation is pre-approval: when the invitee registers by e-mail (Google / Apple / e-mail) the account opens without waiting for approval,
--      and is linked to the company in the invitation (DCC company → QA/QC party) and to the projects.
-- Q-23 Wet-signed form: the Quality team chooses per project which records require it (WIR / MIR / TEST / SURV /
--      certificate); it can also be switched on/off on a single record. If required, the record does not close after the digital result until the scanned form is uploaded.
-- Re-runnable. Built on top of 0028_qaqc.sql.

-- ═════════════ Q-22 · Invitation ═════════════
create table if not exists public.user_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  first_name text,
  last_name text,
  title text,
  org_id uuid not null references public.dc_orgs(id) on delete cascade,
  project_ids uuid[] not null default '{}',
  note text,                                            -- invitation note (also goes into the e-mail)
  batch_id uuid,                                        -- rows of the same bulk invitation
  status text not null default 'PENDING' check (status in ('PENDING', 'ACCEPTED', 'CANCELLED', 'SKIPPED')),
  result_note text,                                     -- e.g. "registered at another company", "account closed"
  invited_by uuid default auth.uid() references public.profiles(id) on delete set null,
  invited_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  mailed_at timestamptz,
  accepted_user uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz
);
create unique index if not exists user_invites_pending_uq on public.user_invites (lower(email)) where status = 'PENDING';
create index if not exists user_invites_batch on public.user_invites (batch_id);

-- Who can invite: admin and Quality team. Only admin invites into the home company (internal user).
create or replace function public.user_invite_can() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.qc_is_dept();
$$;

-- Applies an invitation to a profile: opens a pending account and links it to the company and projects.
create or replace function public.user_invite_link(inv public.user_invites, uid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare p profiles; cur uuid; o dc_orgs; pj uuid;
begin
  select * into p from profiles where id = uid;
  select * into o from dc_orgs where id = inv.org_id;
  if p.status in ('rejected', 'suspended') then
    update user_invites set status = 'SKIPPED', result_note = 'hesap kapalı (' || p.status || ')' where id = inv.id;
    return 'SKIPPED';
  end if;
  update profiles set
    status = 'active',
    decided_by = coalesce(case when p.status = 'pending' then inv.invited_by end, decided_by),
    decided_at = case when p.status = 'pending' then now() else decided_at end,
    first_name = coalesce(nullif(first_name, ''), inv.first_name),
    last_name = coalesce(nullif(last_name, ''), inv.last_name),
    title = coalesce(nullif(title, ''), inv.title),
    company = coalesce(nullif(company, ''), o.name)
  where id = uid;
  select org_id into cur from dc_org_members where user_id = uid;
  if cur is null then
    insert into dc_org_members (org_id, user_id) values (inv.org_id, uid) on conflict do nothing;
  end if;
  foreach pj in array inv.project_ids loop
    insert into dc_project_orgs (project_id, org_id) values (pj, inv.org_id) on conflict do nothing;
  end loop;
  update user_invites set status = 'ACCEPTED', accepted_user = uid, accepted_at = now(),
    result_note = case when cur is not null and cur <> inv.org_id then 'başka firmada kayıtlı: ' || (select name from dc_orgs where id = cur) end
  where id = inv.id;
  insert into audit_log (actor, actor_email, action, target, detail)
  values (inv.invited_by, (select email from profiles where id = inv.invited_by), 'invite_accept', p.email,
          jsonb_build_object('org', o.code, 'invite', inv.id, 'was', p.status));
  perform qc_notify(array[inv.invited_by], 'invite_accepted', 'Davet kabul edildi',
    coalesce(nullif(trim(coalesce(inv.first_name, '') || ' ' || coalesce(inv.last_name, '')), ''), inv.email) || ' · ' || o.name,
    '/app/qaqc/invites', false, 'inv:' || inv.id);
  return 'ACCEPTED';
end $$;

-- When an invitation is added: rules + apply immediately if the e-mail is already registered.
create or replace function public.user_invite_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare o dc_orgs;
begin
  if tg_op = 'INSERT' then
    new.email := lower(trim(new.email));
    if new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVITE: geçersiz e-posta: %', new.email; end if;
    if not user_invite_can() then raise exception 'INVITE: davet yalnız admin ve Kalite ekibi tarafından gönderilir.'; end if;
    select * into o from dc_orgs where id = new.org_id;
    if o.is_home and not is_admin() then raise exception 'INVITE: ana firmaya kullanıcıyı yalnız admin davet eder.'; end if;
    if not o.is_active then raise exception 'INVITE: firma pasif: %', o.name; end if;
    new.invited_by := coalesce(auth.uid(), new.invited_by);
  elsif tg_op = 'UPDATE' then
    if new.status = 'CANCELLED' and old.status <> 'PENDING' then raise exception 'INVITE: yalnız bekleyen davet iptal edilir.'; end if;
    new.email := old.email; new.invited_by := old.invited_by; new.invited_at := old.invited_at;
  end if;
  return new;
end $$;
drop trigger if exists user_invite_guard on public.user_invites;
create trigger user_invite_guard before insert or update on public.user_invites for each row execute function public.user_invite_guard();

create or replace function public.user_invite_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select id into uid from profiles where lower(email) = new.email limit 1;
  if uid is not null then perform user_invite_link(new, uid); end if;
  return null;
end $$;
drop trigger if exists user_invite_after on public.user_invites;
create trigger user_invite_after after insert on public.user_invites for each row execute function public.user_invite_after();

-- New sign-up: apply a valid pending invitation if there is one (the profiles row is created by handle_new_user).
create or replace function public.user_invite_on_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv user_invites;
begin
  select * into inv from user_invites where lower(email) = lower(new.email) and status = 'PENDING' and expires_at > now()
  order by invited_at desc limit 1;
  if inv.id is not null then perform user_invite_link(inv, new.id); end if;
  return null;
end $$;
drop trigger if exists user_invite_on_profile on public.profiles;
create trigger user_invite_on_profile after insert on public.profiles for each row execute function public.user_invite_on_profile();

-- Single-row invitation (bulk invitation calls this row by row): returns the result, raises no error.
create or replace function public.user_invite_add(p_email text, p_first text, p_last text, p_title text, p_org uuid,
  p_projects uuid[] default '{}', p_note text default null, p_batch uuid default null)
returns table (invite_id uuid, email text, outcome text, note text)
language plpgsql security invoker set search_path = public as $$
declare e text := lower(trim(p_email)); r user_invites; ex user_invites; act text;
begin
  if not user_invite_can() then raise exception 'INVITE: davet yalnız admin ve Kalite ekibi tarafından gönderilir.'; end if;
  if e is null or e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return query select null::uuid, e, 'INVALID'::text, 'geçersiz e-posta'::text; return;
  end if;
  select * into ex from user_invites u where lower(u.email) = e and u.status = 'PENDING';
  if ex.id is not null then
    update user_invites u set org_id = p_org, project_ids = (select array(select distinct x from unnest(u.project_ids || coalesce(p_projects, '{}')) x)),
      first_name = coalesce(p_first, u.first_name), last_name = coalesce(p_last, u.last_name), title = coalesce(p_title, u.title),
      expires_at = now() + interval '30 days', batch_id = coalesce(p_batch, u.batch_id)
    where u.id = ex.id;
    return query select ex.id, e, 'RENEWED'::text, 'bekleyen davet yenilendi'::text; return;
  end if;
  select case when status::text = 'active' then 'ACTIVE' else status::text end into act from profiles where lower(profiles.email) = e;
  insert into user_invites (email, first_name, last_name, title, org_id, project_ids, note, batch_id)
  values (e, p_first, p_last, p_title, p_org, coalesce(p_projects, '{}'), p_note, p_batch) returning * into r;
  select * into r from user_invites where id = r.id;
  return query select r.id, e,
    case when r.status = 'ACCEPTED' and act = 'ACTIVE' then 'LINKED' when r.status = 'ACCEPTED' then 'ACTIVATED' else r.status end,
    coalesce(r.result_note, case when r.status = 'ACCEPTED' and act = 'ACTIVE' then 'mevcut kullanıcı firmaya bağlandı'
                                 when r.status = 'ACCEPTED' then 'onay bekleyen hesap açıldı' end);
end $$;

-- Creating a company from the invitation screen (DCC company; the home company cannot be created).
create or replace function public.user_invite_org(p_name text, p_kind text, p_code text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare c text; id uuid; i int := 0;
begin
  if not user_invite_can() then raise exception 'INVITE: yetki yok.'; end if;
  if p_kind not in ('client', 'consultant', 'contractor', 'subcontractor', 'vendor', 'authority', 'other') then raise exception 'INVITE: geçersiz firma türü.'; end if;
  select o.id into id from dc_orgs o where lower(o.name) = lower(trim(p_name)) limit 1;
  if id is not null then return id; end if;
  c := upper(coalesce(nullif(trim(p_code), ''), left(regexp_replace(translate(trim(p_name), 'çğıöşüÇĞİÖŞÜ', 'cgiosuCGIOSU'), '[^A-Za-z0-9]', '', 'g'), 4)));
  if c = '' then c := 'ORG'; end if;
  while exists (select 1 from dc_orgs where code = c || case when i = 0 then '' else i::text end) loop i := i + 1; end loop;
  insert into dc_orgs (code, name, kind) values (c || case when i = 0 then '' else i::text end, trim(p_name), p_kind) returning dc_orgs.id into id;
  return id;
end $$;

alter table public.user_invites enable row level security;
drop policy if exists user_invites_read on public.user_invites;
create policy user_invites_read on public.user_invites for select using (public.user_invite_can());
drop policy if exists user_invites_ins on public.user_invites;
create policy user_invites_ins on public.user_invites for insert with check (public.user_invite_can());
drop policy if exists user_invites_upd on public.user_invites;
create policy user_invites_upd on public.user_invites for update using (public.user_invite_can()) with check (public.user_invite_can());

-- ═════════════ Q-23 · Wet-signed form ═════════════
alter table public.qc_project_settings add column if not exists wet_sign_kinds text[] not null default '{}';   -- WIR · MIR · TEST · SURV · CERT
alter table public.qc_inspections add column if not exists wet_sign_required boolean;        -- empty = project setting
alter table public.qc_inspections add column if not exists wet_attachment_id uuid references public.attachments(id) on delete set null;
alter table public.qc_inspections add column if not exists wet_signed_at timestamptz;
alter table public.qc_inspections add column if not exists wet_signed_by uuid references public.profiles(id) on delete set null;
alter table public.qc_inspections drop constraint if exists qc_inspections_status_check;
alter table public.qc_inspections add constraint qc_inspections_status_check
  check (status in ('DRAFT', 'HOLD_REQUEST', 'SUBMITTED', 'SCHEDULED', 'INSPECTED', 'AWAIT_WET', 'CLOSED', 'CANCELLED'));
alter table public.qc_certificates add column if not exists wet_sign_required boolean;
alter table public.qc_certificates add column if not exists wet_attachment_id uuid references public.attachments(id) on delete set null;
alter table public.qc_certificates add column if not exists wet_signed_at timestamptz;
alter table public.qc_certificates add column if not exists wet_signed_by uuid references public.profiles(id) on delete set null;

create or replace function public.qc_wet_needed(pj uuid, k text, own boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(own, (select k = any(s.wet_sign_kinds) from qc_project_settings s where s.project_id = pj), false);
$$;

-- Inspection: if required, "awaiting wet signature" instead of "closed"; closes once the form is uploaded. Only Quality changes the setting.
create or replace function public.qc_inspection_wet() returns trigger
language plpgsql security definer set search_path = public as $$
declare need boolean;
begin
  if tg_op = 'UPDATE' and not qc_is_dept() then
    if new.wet_sign_required is distinct from old.wet_sign_required then raise exception 'WET: ıslak imza zorunluluğunu Kalite ekibi belirler.'; end if;
    if (new.wet_signed_at is distinct from old.wet_signed_at or new.wet_attachment_id is distinct from old.wet_attachment_id)
       and coalesce(current_setting('qc.wet_ok', true), '') <> '1' then
      raise exception 'WET: ıslak imzalı form yükleme ekranından eklenir.';
    end if;
  end if;
  need := qc_wet_needed(new.project_id, new.kind, new.wet_sign_required);
  -- Only at closing time, or when Quality later turns the requirement on for this record; a setting change does not reopen old closed records.
  if new.status = 'CLOSED' and need and new.wet_signed_at is null and new.result in ('A', 'B')
     and (tg_op = 'INSERT' or old.status is distinct from 'CLOSED' or (new.wet_sign_required and old.wet_sign_required is distinct from true)) then
    new.status := 'AWAIT_WET';
  end if;
  if new.status = 'AWAIT_WET' and (not need or new.wet_signed_at is not null) then new.status := 'CLOSED'; end if;
  return new;
end $$;
drop trigger if exists qc_inspection_wet on public.qc_inspections;
create trigger qc_inspection_wet before insert or update on public.qc_inspections for each row execute function public.qc_inspection_wet();

-- Certificate: if required, the acceptance signature (SIGNED) cannot be given before the scanned certificate is uploaded.
create or replace function public.qc_certificate_wet() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and not qc_is_dept() then
    new.wet_sign_required := old.wet_sign_required;
    if (new.wet_signed_at is distinct from old.wet_signed_at or new.wet_attachment_id is distinct from old.wet_attachment_id)
       and coalesce(current_setting('qc.wet_ok', true), '') <> '1' then
      new.wet_signed_at := old.wet_signed_at; new.wet_attachment_id := old.wet_attachment_id; new.wet_signed_by := old.wet_signed_by;
    end if;
  end if;
  if new.status = 'SIGNED' and (tg_op = 'INSERT' or old.status is distinct from 'SIGNED')
     and qc_wet_needed(new.project_id, 'CERT', new.wet_sign_required) and new.wet_signed_at is null then
    raise exception 'WET: bu projede teslim tutanağı ıslak imzalı olmalı; önce taranmış tutanağı yükleyin.';
  end if;
  return new;
end $$;
drop trigger if exists qc_certificate_wet on public.qc_certificates;
create trigger qc_certificate_wet before insert or update on public.qc_certificates for each row execute function public.qc_certificate_wet();

-- Links the scanned form to the record. Uploader: Quality team or a consultant / client / 3rd party user.
create or replace function public.qc_wet_attach(p_kind text, p_id uuid, p_attachment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a attachments;
begin
  if not (qc_is_dept() or qc_party() in ('CONSULTANT', 'CLIENT', 'THIRD')) then raise exception 'WET: formu Kalite ya da müşavir / işveren yükler.'; end if;
  select * into a from attachments where id = p_attachment;
  if a.id is null or a.doc_id <> p_id then raise exception 'WET: ek bu kayda ait değil.'; end if;
  update attachments set category = 'wet_signed' where id = a.id;
  perform set_config('qc.wet_ok', '1', true);
  if p_kind = 'INSP' then
    update qc_inspections set wet_attachment_id = a.id, wet_signed_at = now(), wet_signed_by = auth.uid() where id = p_id;
  elsif p_kind = 'CERT' then
    update qc_certificates set wet_attachment_id = a.id, wet_signed_at = now(), wet_signed_by = auth.uid() where id = p_id;
  else raise exception 'WET: tür INSP ya da CERT.'; end if;
  perform set_config('qc.wet_ok', '', true);
end $$;

-- Handover blocker: inspections missing the wet-signed form also count.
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
  select count(*) into n from qc_inspections i where (i.system_id = any(ids) or i.location_id = any(locs)) and i.status = 'AWAIT_WET';
  if n > 0 then out := out || format('%s muayenenin ıslak imzalı formu eksik', n); end if;
  select count(*) into n from ncr where status not in ('closed', 'void') and severity in ('major', 'critical')
    and location_id = any(locs);
  if n > 0 then out := out || format('%s açık majör/kritik NCR', n); end if;
  if k in ('RFC') and not exists (select 1 from qc_certificates where system_id = sys and kind = 'MC' and status = 'SIGNED') then out := out || 'MC sertifikası imzalı değil'::text; end if;
  if k in ('RFSU') and not exists (select 1 from qc_certificates where system_id = sys and kind = 'RFC' and status = 'SIGNED') then out := out || 'RFC sertifikası imzalı değil'::text; end if;
  if k in ('FAC') and not exists (select 1 from qc_certificates where system_id = sys and kind = 'PAC' and status = 'SIGNED') then out := out || 'Geçici kabul (PAC) imzalı değil'::text; end if;
  return out;
end $$;

-- ───────────── Permissions ─────────────
do $$ declare f text; begin
  foreach f in array array['user_invite_guard()', 'user_invite_after()', 'user_invite_on_profile()', 'qc_inspection_wet()', 'qc_certificate_wet()',
                           'user_invite_link(public.user_invites, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['user_invite_can()', 'user_invite_add(text, text, text, text, uuid, uuid[], text, uuid)', 'user_invite_org(text, text, text)',
                           'qc_wet_needed(uuid, text, boolean)', 'qc_wet_attach(text, uuid, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
grant select, insert, update on public.user_invites to authenticated;
