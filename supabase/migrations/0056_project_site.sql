-- 0056 · Project and site: work programme, physical progress, NCR disposition, notice periods on change events,
-- risk assessment before a work permit, permit closing, LTIFR / TRIR.
-- İş programı ve ilerleme; NCR kararı ve etkinlik kontrolü; değişiklikte bildirim süresi; izinde risk analizi şartı.

insert into public.permissions(key, module, name_en, name_tr) values
  ('saha.pl_schedules.create','saha','Work programme: create','İş programı: oluştur'),
  ('saha.pl_schedules.change','saha','Work programme: change activities, links and baseline','İş programı: aktivite, bağımlılık ve baz plan değiştir'),
  ('saha.pl_schedules.delete','saha','Work programme: delete','İş programı: sil'),
  ('saha.pl_progress.create','saha','Progress: enter','İlerleme: gir'),
  ('saha.pl_progress.change','saha','Progress: correct or delete','İlerleme: düzelt / sil'),
  ('hse.hse_risk_assessments.create','hse','Risk assessment (JSA): create','Risk analizi (JSA): oluştur'),
  ('hse.hse_risk_assessments.change','hse','Risk assessment (JSA): change','Risk analizi (JSA): değiştir'),
  ('hse.hse_risk_assessments.delete','hse','Risk assessment (JSA): delete draft','Risk analizi (JSA): taslağı sil'),
  ('hse.hse_risk_assessments.decide','hse','Risk assessment (JSA): approve or reject','Risk analizi (JSA): onayla / reddet')
on conflict (key) do nothing;

-- Everyone with the standard profile gets them (as the standard profile function does for new organisations).
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k from public.access_profiles p
  cross join (values ('saha.pl_schedules.create'), ('saha.pl_schedules.change'), ('saha.pl_schedules.delete'),
    ('saha.pl_progress.create'), ('saha.pl_progress.change'), ('hse.hse_risk_assessments.create'), ('hse.hse_risk_assessments.change'),
    ('hse.hse_risk_assessments.delete'), ('hse.hse_risk_assessments.decide')) x(k)
  where p.code = 'standard'
on conflict do nothing;

-- ───────────── Work programme ─────────────
create table public.pl_schedules (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  project_id   uuid not null references public.projects(id) on delete cascade,
  name         text not null check (btrim(name) <> ''),
  data_date    date,
  baseline_no  int not null default 0,
  baseline_at  timestamptz,
  source       text,                                    -- csv | msp | xer | manual
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (project_id, name)
);
create table public.pl_activities (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  schedule_id  uuid not null references public.pl_schedules(id) on delete cascade,
  code         text not null check (btrim(code) <> ''),  -- WBS / WPS code of the activity
  name         text not null check (btrim(name) <> ''),
  wps_code     text,
  start_date   date,
  finish_date  date,
  duration     int check (duration >= 0),                -- calendar days; 0 = milestone
  weight       numeric(12,3) not null default 1 check (weight >= 0),
  responsible  text,
  progress     numeric(5,2) not null default 0 check (progress between 0 and 100),
  bl_start     date,
  bl_finish    date,
  sort         int not null default 0,
  created_at   timestamptz not null default now(),
  unique (schedule_id, code),
  check (finish_date is null or start_date is null or finish_date >= start_date)
);
create table public.pl_links (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  schedule_id  uuid references public.pl_schedules(id) on delete cascade,
  pred_id      uuid not null references public.pl_activities(id) on delete cascade,
  succ_id      uuid not null references public.pl_activities(id) on delete cascade,
  link_type    text not null default 'FS' check (link_type in ('FS','SS','FF')),
  lag_days     int not null default 0,
  unique (pred_id, succ_id),
  check (pred_id <> succ_id)
);
create table public.pl_progress (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  activity_id  uuid not null references public.pl_activities(id) on delete cascade,
  as_of        date not null,
  pct          numeric(5,2) not null check (pct between 0 and 100),  -- cumulative
  note         text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (activity_id, as_of)
);
create index pl_schedules_project on public.pl_schedules(project_id);
create index pl_activities_schedule on public.pl_activities(schedule_id, sort);
create index pl_links_schedule on public.pl_links(schedule_id);
create index pl_links_succ on public.pl_links(succ_id);
create index pl_progress_activity on public.pl_progress(activity_id, as_of);

-- ───────────── Risk assessment (JSA) ─────────────
create table public.hse_risk_assessments (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  project_id   uuid not null references public.projects(id),
  number       text,
  title        text not null check (btrim(title) <> ''),
  activity     text,
  location     text,
  status       text not null default 'draft' check (status in ('draft','approved','rejected','superseded')),
  valid_until  date,
  prepared_by  uuid not null default auth.uid(),
  approved_by  uuid,
  approved_at  timestamptz,
  decision_note text,
  created_at   timestamptz not null default now()
);
create table public.hse_risk_items (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null default public.current_org() references public.organizations(id),
  assessment_id      uuid not null references public.hse_risk_assessments(id) on delete cascade,
  hazard             text not null check (btrim(hazard) <> ''),
  consequence        text,
  likelihood         int not null check (likelihood between 1 and 5),
  severity           int not null check (severity between 1 and 5),
  risk_score         int generated always as (likelihood * severity) stored,
  controls           text not null check (btrim(controls) <> ''),
  residual_likelihood int check (residual_likelihood between 1 and 5),
  residual_severity  int check (residual_severity between 1 and 5),
  residual_score     int generated always as (coalesce(residual_likelihood, likelihood) * coalesce(residual_severity, severity)) stored,
  sort               int not null default 0
);
create index hse_risk_assessments_project on public.hse_risk_assessments(project_id);
create index hse_risk_items_assessment on public.hse_risk_items(assessment_id);

-- ───────────── Wall: organisation, external users, references ─────────────
do $$ declare w record; begin
  for w in select * from (values
      ('pl_schedules', array['project_id:projects:id']),
      ('pl_activities', array['schedule_id:pl_schedules:id']),
      ('pl_links', array['pred_id:pl_activities:id', 'succ_id:pl_activities:id']),
      ('pl_progress', array['activity_id:pl_activities:id']),
      ('hse_risk_assessments', array['project_id:projects:id']),
      ('hse_risk_items', array['assessment_id:hse_risk_assessments:id'])) v(t, refs) loop
    execute format('alter table public.%I enable row level security', w.t);
    execute format('revoke all on public.%I from anon', w.t);
    execute format('create index %I on public.%I(org_id)', w.t || '_org', w.t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', w.t);
    execute format('create policy ext_wall on public.%I as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()))', w.t);
    execute format('create trigger aa_fill_org before insert or update on public.%I for each row execute function public.core_fill_wall(%s)', w.t,
      (select string_agg(quote_literal(x), ',') from unnest(array['org_id'] || w.refs) x));
    execute format('create policy read on public.%I for select to authenticated using (true)', w.t);
  end loop;
end $$;

create policy add on public.pl_schedules for insert to authenticated with check (public.has_perm(org_id, 'saha.pl_schedules.create'));
create policy change on public.pl_schedules for update to authenticated using (public.has_perm(org_id, 'saha.pl_schedules.change')) with check (public.has_perm(org_id, 'saha.pl_schedules.change'));
create policy remove on public.pl_schedules for delete to authenticated using (public.has_perm(org_id, 'saha.pl_schedules.delete'));
do $$ declare t text; begin
  foreach t in array array['pl_activities', 'pl_links'] loop
    execute format('create policy write on public.%I for all to authenticated using (public.has_perm(org_id, ''saha.pl_schedules.change'')) with check (public.has_perm(org_id, ''saha.pl_schedules.change''))', t);
  end loop;
end $$;
create policy add on public.pl_progress for insert to authenticated with check (public.has_perm(org_id, 'saha.pl_progress.create'));
create policy change on public.pl_progress for update to authenticated using (public.has_perm(org_id, 'saha.pl_progress.change')) with check (public.has_perm(org_id, 'saha.pl_progress.change'));
create policy remove on public.pl_progress for delete to authenticated using (public.has_perm(org_id, 'saha.pl_progress.change'));

create policy add on public.hse_risk_assessments for insert to authenticated
  with check (prepared_by = auth.uid() and status = 'draft' and public.has_perm(org_id, 'hse.hse_risk_assessments.create'));
create policy change on public.hse_risk_assessments for update to authenticated
  using (public.has_perm(org_id, 'hse.hse_risk_assessments.change')) with check (public.has_perm(org_id, 'hse.hse_risk_assessments.change'));
create policy remove on public.hse_risk_assessments for delete to authenticated
  using (status = 'draft' and public.has_perm(org_id, 'hse.hse_risk_assessments.delete'));
create policy write on public.hse_risk_items for all to authenticated
  using (public.has_perm(org_id, 'hse.hse_risk_assessments.change')) with check (public.has_perm(org_id, 'hse.hse_risk_assessments.change'));

-- ───────────── Programme rules ─────────────
-- Dates and duration fill each other (calendar days, finish inclusive); the baseline moves only through pl_set_baseline.
create or replace function public.pl_activity_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.start_date is not null and new.finish_date is not null then
    if new.duration is null or tg_op = 'INSERT' or new.start_date is distinct from old.start_date or new.finish_date is distinct from old.finish_date then
      new.duration := case when new.duration = 0 and new.finish_date = new.start_date then 0 else new.finish_date - new.start_date + 1 end;
    end if;
  elsif new.start_date is not null and new.duration is not null then
    new.finish_date := new.start_date + greatest(new.duration - 1, 0);
  end if;
  if auth.uid() is not null and coalesce(current_setting('pl.baseline', true), '') <> 'on'
     and (new.bl_start is distinct from old.bl_start or new.bl_finish is distinct from old.bl_finish) then
    raise exception 'Baz plan yalnız "Baz plan al" ile değişir.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger pl_activity_check before insert or update on public.pl_activities for each row execute function public.pl_activity_guard();

-- A link joins two activities of the same programme and never closes a loop.
create or replace function public.pl_link_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare s1 uuid; s2 uuid; c1 text; c2 text;
begin
  select schedule_id, code into s1, c1 from pl_activities where id = new.pred_id;
  select schedule_id, code into s2, c2 from pl_activities where id = new.succ_id;
  if s1 is distinct from s2 then raise exception 'Bağımlılık yalnız aynı programdaki aktiviteler arasında kurulur.'; end if;
  new.schedule_id := s1;
  perform 1 from pl_schedules where id = s1 for update;   -- two links added at once cannot close a loop together
  if exists (
    with recursive down(id) as (
      select new.succ_id
      union
      select l.succ_id from pl_links l join down d on l.pred_id = d.id where l.id <> new.id)
    select 1 from down where id = new.pred_id) then
    raise exception 'Bağımlılık döngüsü: % → % zinciri kendine geri dönüyor.', c1, c2;
  end if;
  return new;
end $$;
create trigger pl_link_check before insert or update on public.pl_links for each row execute function public.pl_link_guard();

-- Cumulative progress never goes backwards; the activity shows the latest figure.
create or replace function public.pl_progress_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pct < coalesce((select max(pct) from pl_progress where activity_id = new.activity_id and as_of < new.as_of and id <> new.id), 0)
     or new.pct > coalesce((select min(pct) from pl_progress where activity_id = new.activity_id and as_of > new.as_of and id <> new.id), 100) then
    raise exception 'Kümülatif ilerleme önceki haftadan az, sonraki haftadan çok olamaz.';
  end if;
  return new;
end $$;
create trigger pl_progress_check before insert or update on public.pl_progress for each row execute function public.pl_progress_guard();

create or replace function public.pl_progress_roll() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid := coalesce(new.activity_id, old.activity_id);
begin
  update pl_activities set progress = coalesce((select pct from pl_progress where activity_id = a order by as_of desc limit 1), 0) where id = a;
  return null;
end $$;
create trigger pl_progress_rollup after insert or update or delete on public.pl_progress for each row execute function public.pl_progress_roll();

-- Baseline: copy of today's dates. Needs the "change programme" right (row rules of the caller apply).
create or replace function public.pl_set_baseline(p_schedule uuid) returns int
language plpgsql set search_path = public as $$
declare n int;
begin
  update pl_schedules set baseline_no = baseline_no + 1, baseline_at = now() where id = p_schedule returning baseline_no into n;
  if n is null then raise exception 'Program bulunamadı ya da değiştirme yetkiniz yok.' using errcode = '42501'; end if;
  perform set_config('pl.baseline', 'on', true);
  update pl_activities set bl_start = start_date, bl_finish = finish_date where schedule_id = p_schedule;
  perform set_config('pl.baseline', '', true);
  return n;
end $$;
revoke all on function public.pl_set_baseline(uuid) from public, anon;
grant execute on function public.pl_set_baseline(uuid) to authenticated;

-- ───────────── NCR: disposition, containment, effectiveness check ─────────────
alter table public.ncr
  add column if not exists disposition text check (disposition in ('use_as_is','rework','repair','scrap','return_to_vendor')),
  add column if not exists disposition_note text,
  add column if not exists disposition_by uuid,
  add column if not exists disposition_at timestamptz,
  add column if not exists containment text,
  add column if not exists effectiveness_due date,
  add column if not exists effectiveness_checked_at date,
  add column if not exists effectiveness_result text check (effectiveness_result in ('effective','not_effective')),
  add column if not exists effectiveness_note text,
  add column if not exists effectiveness_by uuid;

create or replace function public.qc_ncr_disposition_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare closing boolean := new.status = 'closed' and old.status is distinct from 'closed';   -- OLD is null on insert
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'closed' and new.disposition is distinct from old.disposition then
    raise exception 'Kapalı NCR''ın kararı değiştirilemez.' using errcode = '42501';
  end if;
  if new.disposition is distinct from old.disposition or new.disposition_note is distinct from old.disposition_note then
    new.disposition_by := auth.uid(); new.disposition_at := now();
  end if;
  if closing then
    if new.disposition is null then raise exception 'Karar verilmeden NCR kapatılamaz (olduğu gibi kullan / düzelt / onar / hurda / tedarikçiye iade).'; end if;
    if new.disposition in ('use_as_is', 'repair') and btrim(coalesce(new.disposition_note, '')) = '' then
      raise exception 'Olduğu gibi kullan ya da onar kararı için mühendislik gerekçesi yazılmalı.';
    end if;
    new.effectiveness_due := coalesce(new.effectiveness_due, current_date + 30);
  end if;
  if new.effectiveness_result is distinct from old.effectiveness_result then
    if new.status <> 'closed' then raise exception 'Etkinlik kontrolü NCR kapandıktan sonra yapılır.'; end if;
    if new.effectiveness_result = 'not_effective' and btrim(coalesce(new.effectiveness_note, '')) = '' then
      raise exception 'Etkili değilse ne yapılacağı not olarak yazılmalı.';
    end if;
    new.effectiveness_by := auth.uid();
    new.effectiveness_checked_at := coalesce(new.effectiveness_checked_at, current_date);
  end if;
  return new;
end $$;
create trigger zz_ncr_disposition before insert or update on public.ncr for each row execute function public.qc_ncr_disposition_guard();

-- ───────────── Change events: notice period (FIDIC 20.2.1: 28 days), extension of time, claim ─────────────
alter table public.fin_change_events
  add column if not exists aware_date date,
  add column if not exists notice_days int not null default 28 check (notice_days between 1 and 365),
  add column if not exists notice_date date,
  add column if not exists eot_days int check (eot_days >= 0),
  add column if not exists eot_granted_days int check (eot_granted_days >= 0),
  add column if not exists claim_status text not null default 'none'
    check (claim_status in ('none','notified','submitted','under_review','agreed','rejected','disputed'));
alter table public.fin_change_events add column if not exists notice_due date generated always as (aware_date + notice_days) stored;
alter table public.fin_change_events drop constraint if exists fin_change_events_notice_order;
alter table public.fin_change_events add constraint fin_change_events_notice_order check (notice_date is null or aware_date is null or notice_date >= aware_date);
alter table public.fin_change_events drop constraint if exists fin_change_events_claim_needs_notice;
alter table public.fin_change_events add constraint fin_change_events_claim_needs_notice check (claim_status = 'none' or notice_date is not null);
create index if not exists fin_change_events_notice on public.fin_change_events(notice_due) where notice_date is null;

-- ───────────── Work permit: approved risk assessment, closing, overlap warning ─────────────
alter table public.work_permits
  add column if not exists risk_assessment_id uuid references public.hse_risk_assessments(id),
  add column if not exists closed_by uuid,
  add column if not exists closed_at timestamptz,
  add column if not exists close_note text;
alter table public.work_permits alter column status set default 'draft';
create index if not exists work_permits_risk on public.work_permits(risk_assessment_id);

create or replace function public.hse_permit_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare ra record; o text := old.status;   -- OLD is null on insert
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  if o in ('closed', 'cancelled') then raise exception 'Kapatılmış ya da iptal edilmiş izin değiştirilemez.' using errcode = '42501'; end if;
  if new.status = 'open' and o is distinct from 'open' then
    select status, org_id, project_id, valid_until into ra from hse_risk_assessments where id = new.risk_assessment_id;
    if not found or ra.status <> 'approved' then
      raise exception 'Çalışma izni açmak için onaylı risk analizi (JSA) gerekli.';
    end if;
    if ra.org_id <> new.org_id or (new.project_id is not null and ra.project_id <> new.project_id) then
      raise exception 'Risk analizi bu projeye ait değil.';
    end if;
    if ra.valid_until is not null and ra.valid_until < current_date then raise exception 'Risk analizinin geçerlilik süresi dolmuş.'; end if;
    if new.valid_from is null or new.valid_to is null or new.valid_to <= new.valid_from then
      raise exception 'İzin için başlangıç ve bitiş saati gerekli (bitiş başlangıçtan sonra).';
    end if;
  end if;
  if new.status = 'closed' and o is distinct from 'closed' then
    if o not in ('open', 'suspended') then raise exception 'Yalnız açık ya da askıdaki izin kapatılır.'; end if;
    new.closed_by := auth.uid();
    new.closed_at := coalesce(new.closed_at, now());
  elsif new.status <> 'closed' then
    new.closed_by := null; new.closed_at := null;
  end if;
  return new;
end $$;
create trigger zz_permit_guard before insert or update on public.work_permits for each row execute function public.hse_permit_guard();

-- Two live permits at the same place and time, at least one of them hot work or confined space.
create or replace view public.v_ptw_conflicts with (security_invoker = true) as
select a.id, a.number, a.permit_type, a.location, b.id as other_id, b.number as other_number, b.permit_type as other_type,
       greatest(a.valid_from, b.valid_from) as overlap_from, least(a.valid_to, b.valid_to) as overlap_to, a.project_id
from public.work_permits a
join public.work_permits b on b.id <> a.id and b.org_id = a.org_id and b.project_id is not distinct from a.project_id
  and lower(btrim(b.location)) = lower(btrim(a.location))
  and a.valid_from < b.valid_to and b.valid_from < a.valid_to
where a.status in ('draft', 'open', 'suspended') and b.status in ('draft', 'open', 'suspended')
  and (a.permit_type in ('hot', 'confined') or b.permit_type in ('hot', 'confined'));
grant select on public.v_ptw_conflicts to authenticated;

-- Risk assessment: someone else approves; an approved assessment does not change.
create or replace function public.hse_ra_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; bad int; high int;
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  if old.status in ('approved', 'rejected', 'superseded') then
    if old.status = 'rejected' and new.status = 'draft' then   -- a rejected assessment goes back for revision
      new.approved_by := null; new.approved_at := null; return new;
    end if;
    if not (old.status = 'approved' and new.status = 'superseded'
            and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status')) then
      raise exception 'Onaylanmış / sonuçlanmış risk analizi değiştirilemez; yenisini hazırlayın.' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.status in ('approved', 'rejected') then
    if not has_perm(new.org_id, 'hse.hse_risk_assessments.decide') then
      raise exception 'Yetkiniz yok: Risk analizi (JSA): onayla / reddet' using errcode = '42501';
    end if;
    if new.prepared_by = auth.uid() then raise exception 'Görevler ayrılığı: risk analizini hazırlayan onaylayamaz.' using errcode = '42501'; end if;
    if new.status = 'approved' then
      select count(*), count(*) filter (where btrim(controls) = ''), count(*) filter (where residual_score >= 15)
        into n, bad, high from hse_risk_items where assessment_id = new.id;
      if n = 0 then raise exception 'Onay için en az bir tehlike satırı gerekli.'; end if;
      if bad > 0 then raise exception 'Her tehlikenin önlemi yazılmalı.'; end if;
      if high > 0 then raise exception 'Önlem sonrası risk puanı 15 ve üstü olan satır var: önlemi artırın.'; end if;
    end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  elsif new.status = 'superseded' then
    raise exception 'Yalnız onaylı risk analizi geçersiz kılınır.';
  else
    new.approved_by := null; new.approved_at := null;
  end if;
  return new;
end $$;
create trigger zz_ra_guard before update on public.hse_risk_assessments for each row execute function public.hse_ra_guard();

create or replace function public.hse_ra_item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare a1 uuid; a2 uuid;
begin
  if tg_op <> 'INSERT' then a1 := old.assessment_id; end if;
  if tg_op <> 'DELETE' then a2 := new.assessment_id; end if;
  if auth.uid() is not null and exists (select 1 from hse_risk_assessments where id in (a1, a2) and status <> 'draft') then
    raise exception 'Onaylanmış / sonuçlanmış risk analizinin satırları değiştirilemez.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger zz_ra_item_lock before insert or update or delete on public.hse_risk_items for each row execute function public.hse_ra_item_guard();

-- ───────────── LTIFR / TRIR from incident records and timesheet man-hours ─────────────
-- LTIFR = lost-time injuries × 1 000 000 / man-hours; TRIR = (LTI + medical treatment) × 200 000 / man-hours.
create or replace function public.hse_rates(p_project uuid default null, p_from date default null, p_to date default null)
returns table(man_hours numeric, lti bigint, recordable bigint, lost_days bigint, ltifr numeric, trir numeric)
language sql stable set search_path = public as $$
  with h as (
    select coalesce(sum(t.headcount * (t.hours + t.overtime_hours)), 0)::numeric as mh from timesheets t
    where (p_project is null or t.project_id = p_project) and (p_from is null or t.work_date >= p_from) and (p_to is null or t.work_date <= p_to)),
  e as (
    select count(*) filter (where x.event_type = 'lti') as lti, count(*) filter (where x.event_type in ('lti', 'medical')) as rec,
           coalesce(sum(x.lost_days), 0)::bigint as lost from hse_events x
    where (p_project is null or x.project_id = p_project) and (p_from is null or x.event_date >= p_from) and (p_to is null or x.event_date <= p_to))
  select h.mh, e.lti, e.rec, e.lost,
         case when h.mh > 0 then round(e.lti * 1000000 / h.mh, 2) end,
         case when h.mh > 0 then round(e.rec * 200000 / h.mh, 2) end
  from h, e;
$$;
revoke all on function public.hse_rates(uuid, date, date) from public, anon;
grant execute on function public.hse_rates(uuid, date, date) to authenticated, service_role;
