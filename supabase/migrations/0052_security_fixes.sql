-- 0052: Block 1 · Security (security review board findings).
--   1. Approval chain length comes from approval_matrix on the server; a preparer can no longer drop the
--      waiting steps and approve with the lone "originator" step. Deleting a step needs the decide right
--      while the record is in approval; leaving "approved" (back to waiting / draft) resets the steps.
--   2. stock_docs (goods receipt) has the same status guard.
--   3. Lines of an order in approval, approved or closed are locked (revision = back to draft, rev + 1).
--   4. Counters are per organisation: eq_next / qc_next and MR / PO numbers use doc_counters (row lock).
--   5. Leave records: the approver changes only status and decision note; an employee may cancel their own
--      pending leave.
--  10. Push subscription: a known endpoint cannot be moved to another account without its keys.
--  11. audit_log: no update / delete; direct inserts are stamped by the server (actor, e-mail, time, org);
--      audit_write() is the security definer path.
-- Imports, seeds and the system itself (no signed-in user) are not checked, as in 0047 / 0048.

-- ───────────── 1 · Approval chain from the matrix ─────────────
create or replace function public.core_rate_try(p_org uuid, p_currency text) returns numeric
language sql stable security definer set search_path = public as $$
  select case when p_currency is null or p_currency = 'TRY' then 1::numeric else
    coalesce((select r.rate_try from exchange_rates r
               where r.currency = p_currency and (r.org_id is null or r.org_id = p_org)
               order by r.rate_date desc limit 1), 1::numeric) end;
$$;

-- Roles the matrix requires for a record (same rule as src/lib/approval.ts buildChain, amount in TRY).
create or replace function public.approval_required_roles(p_table text, p_id uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid; v_cur text; v_amt numeric; v_type text;
begin
  if p_table = 'po' then
    select o.org_id, o.currency into v_org, v_cur from po o where o.id = p_id;
    select coalesce(sum(l.qty * l.unit_price * (1 + coalesce(l.vat_pct, 0) / 100)), 0) into v_amt
      from po_lines l where l.po_id = p_id and not coalesce(l.deleted, false);
    v_amt := v_amt * core_rate_try(v_org, v_cur);
    v_type := 'po';
  elsif p_table = 'mr' then
    select m.org_id into v_org from mr m where m.id = p_id;
    select coalesce(sum(l.qty * coalesce(l.est_unit_price, 0) * core_rate_try(v_org, l.currency)), 0) into v_amt
      from mr_lines l where l.mr_id = p_id and not coalesce(l.deleted, false);
    v_type := 'mr';
  else
    select d.org_id into v_org from stock_docs d where d.id = p_id;
    v_type := 'receipt';          -- the receipt chain has no amount threshold (ambar/actions.ts issueReceipt)
  end if;
  return coalesce(array(select a.role_name from approval_matrix a
                         where a.doc_type = v_type and a.is_active and (a.org_id is null or a.org_id = v_org)
                           and (v_amt is null or v_amt >= a.min_amount)
                         order by a.step), '{}'::text[]);
end $$;
revoke all on function public.approval_required_roles(text, uuid) from public, anon;
grant execute on function public.approval_required_roles(text, uuid) to authenticated, service_role;
revoke all on function public.core_rate_try(uuid, text) from public, anon;
grant execute on function public.core_rate_try(uuid, text) to authenticated, service_role;

create or replace function public.proc_appr_table(p_table text) returns text
language sql immutable as $$ select case p_table when 'stock_docs' then 'stock_doc_approvals' else p_table || '_approvals' end $$;
create or replace function public.proc_appr_col(p_table text) returns text
language sql immutable as $$ select case p_table when 'po' then 'po_id' when 'mr' then 'mr_id' else 'doc_id' end $$;

-- Replaces 0047: a record becomes "approved" only when the preparer's step and every role the matrix
-- requires are approved and nothing is waiting, declined or suspended.
create or replace function public.proc_guard_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int; bad int; orig int; req text[]; missing text;
  appr text := proc_appr_table(tg_table_name); col text := proc_appr_col(tg_table_name);
begin
  if auth.uid() is null or current_setting('role') <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    -- Born approved: only a warehouse transfer / issue (no approval chain) may be.
    if new.status = 'approved' and (tg_table_name <> 'stock_docs' or to_jsonb(new)->>'doc_type' = 'receipt') then
      raise exception 'Kayıt "onaylı" olarak açılamaz; onay adımlarından geçmeli.' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_table_name = 'stock_docs' and (to_jsonb(new)->>'doc_type') is distinct from 'receipt' then return new; end if;
  if new.status = 'approved' and old.status is distinct from 'approved' then
    execute format('select count(*), count(*) filter (where decision <> ''approved''),
                           count(*) filter (where step = 0 and role_name = ''originator'' and decision = ''approved'')
                      from public.%I where %I = $1', appr, col)
      into n, bad, orig using new.id;
    req := approval_required_roles(tg_table_name, new.id);
    execute format('select string_agg(r, '', '') from unnest($2::text[]) r
                     where not exists (select 1 from public.%I a where a.%I = $1 and a.step > 0
                                         and a.role_name = r and a.decision = ''approved'')', appr, col)
      into missing using new.id, req;
    if n = 0 or bad > 0 or orig = 0 or missing is not null
       or not (old.status = 'waiting' or (old.status = 'draft' and cardinality(req) = 0)) then
      raise exception 'Onay adımları tamamlanmadan durum "onaylı" yapılamaz%.',
        case when missing is not null then ' (eksik: ' || missing || ')' else '' end using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['po','mr','stock_docs'] loop
    execute format('drop trigger if exists zz_status_guard on public.%I', t);
    execute format('create trigger zz_status_guard before insert or update of status on public.%I for each row execute function public.proc_guard_status()', t);
  end loop;
end $$;

-- Leaving "approved" (or going back to draft) resets the chain: old approvals do not carry over to a changed record.
create or replace function public.proc_reset_steps() returns trigger
language plpgsql security definer set search_path = public as $$
declare appr text := proc_appr_table(tg_table_name); col text := proc_appr_col(tg_table_name);
begin
  if new.status = 'draft' and old.status is distinct from 'draft' then
    execute format('delete from public.%I where %I = $1', appr, col) using new.id;
  elsif old.status = 'approved' and new.status = 'waiting' then
    execute format('update public.%I set decision = ''waiting'', approver = null, decided_at = null
                     where %I = $1 and step > 0 and decision <> ''waiting''', appr, col) using new.id;
  end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['po','mr','stock_docs'] loop
    execute format('drop trigger if exists zz_reset_steps on public.%I', t);
    execute format('create trigger zz_reset_steps after update of status on public.%I for each row when (old.status is distinct from new.status) execute function public.proc_reset_steps()', t);
  end loop;
end $$;

-- Deleting an approval step while the record is in approval / approved needs the decide right.
create or replace function public.approval_guard_delete() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  parent text := case tg_table_name when 'po_approvals' then 'po' when 'mr_approvals' then 'mr' else 'stock_docs' end;
  modname text := case tg_table_name when 'stock_doc_approvals' then 'warehouse' else 'procurement' end;
  v_status text; v_project uuid;
begin
  if auth.uid() is null or current_setting('role') <> 'authenticated' or pg_trigger_depth() > 1 then return old; end if;
  execute format('select p.status, (to_jsonb(p)->>''project_id'')::uuid from public.%I p where p.id = $1', parent)
    into v_status, v_project using (to_jsonb(old)->>proc_appr_col(parent))::uuid;
  if v_status is null or v_status in ('draft', 'declined') then return old; end if;
  if not has_perm(old.org_id, modname || '.' || tg_table_name || '.decide', null, v_project) then
    raise exception 'Yetkiniz yok: onaydaki kaydın onay adımı yalnız onay yetkisiyle silinir.' using errcode = '42501';
  end if;
  return old;
end $$;
do $$ declare t text; begin
  foreach t in array array['po_approvals','mr_approvals','stock_doc_approvals'] loop
    execute format('drop trigger if exists zz_step_delete on public.%I', t);
    execute format('create trigger zz_step_delete before delete on public.%I for each row execute function public.approval_guard_delete()', t);
  end loop;
end $$;

-- ───────────── 3 · Lines of an order in approval / approved / closed are locked ─────────────
-- Revision: the order goes back to draft (rev + 1, siparisler setPoStatus / belge snapshotPoRevision); then lines change.
create or replace function public.po_lines_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  if auth.uid() is null or current_setting('role') <> 'authenticated' or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  select status into v_status from po where id = case when tg_op = 'DELETE' then old.po_id else new.po_id end;
  if v_status in ('waiting', 'approved', 'closed')
     or (tg_op = 'UPDATE' and new.po_id is distinct from old.po_id
         and (select status from po where id = old.po_id) in ('waiting', 'approved', 'closed')) then
    raise exception 'Onaydaki / onaylı siparişin kalemleri değiştirilemez; revizyon açın.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists zz_line_lock on public.po_lines;
create trigger zz_line_lock before insert or update or delete on public.po_lines for each row execute function public.po_lines_lock();

-- ───────────── 4 · Counters per organisation ─────────────
create table if not exists public.doc_counters (
  org_id uuid not null,                 -- 00000000-… for records written without an organisation (system)
  key    text not null,
  last   bigint not null default 0,
  primary key (org_id, key)
);
alter table public.doc_counters enable row level security;
revoke insert, update, delete, truncate on public.doc_counters from anon, authenticated;
-- Only the functions below write; nobody reads directly (no permissive rule). The wall marks it as organisation data.
create policy org_wall on public.doc_counters as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));

-- Next number for (organisation, key). insert … on conflict takes a row lock, so two parallel calls never
-- get the same number. p_floor: numbers already used before this counter existed.
create or replace function public.next_doc_no(p_org uuid, p_key text, p_floor bigint default 0) returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  insert into doc_counters(org_id, key, last)
  values (coalesce(p_org, '00000000-0000-0000-0000-000000000000'::uuid), p_key, greatest(coalesce(p_floor, 0), 0) + 1)
  on conflict (org_id, key) do update set last = greatest(doc_counters.last, coalesce(p_floor, 0)) + 1
  returning last into v;
  return v;
end $$;
revoke all on function public.next_doc_no(uuid, text, bigint) from public, anon, authenticated;

-- Equipment and quality numbers: per organisation. The old shared counter is the floor, so numbers
-- already given never come again.
create or replace function public.eq_next(p text) returns text
language plpgsql security definer set search_path = public as $$
begin
  return p || '-' || lpad(next_doc_no(current_org(), 'eq:' || p, (select n from eq_counters where prefix = p))::text, 6, '0');
end $$;
create or replace function public.qc_next(p text) returns text
language plpgsql security definer set search_path = public as $$
begin
  return p || '-' || lpad(next_doc_no(current_org(), 'qc:' || p, (select n from qc_counters where prefix = p))::text, 6, '0');
end $$;
revoke execute on function public.eq_next(text) from public, anon;
revoke execute on function public.qc_next(text) from public, anon;
grant execute on function public.eq_next(text) to authenticated, service_role;
grant execute on function public.qc_next(text) to authenticated, service_role;

-- The same number may now appear in two organisations: unique per organisation.
do $$ declare t text; begin
  foreach t in array array['eq_rentals','eq_requests','eq_assignments','eq_inspections','eq_work_orders',
                           'qc_itps','qc_inspections','qc_punch','qc_tests','qc_audits','qc_findings','qc_certificates'] loop
    if exists (select 1 from pg_constraint where conname = t || '_number_key' and conrelid = ('public.' || t)::regclass) then
      execute format('alter table public.%I drop constraint %I', t, t || '_number_key');
    end if;
    execute format('alter table public.%I add constraint %I unique (org_id, number)', t, t || '_org_number_key');
  end loop;
end $$;

-- MR number: counter per (organisation, project, division, type, commodity) instead of max(seq) + 1.
create or replace function public.mr_next_seq() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select job_no into new.job_no from projects where id = new.project_id;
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
  if new.number is null then
    new.seq := next_doc_no(new.org_id, format('po:%s:%s:%s:%s', new.project_id, new.division, new.po_type, new.commodity),
                           (select coalesce(max(seq), 0) from po where project_id = new.project_id and division = new.division
                               and po_type = new.po_type and commodity = new.commodity and blanket_id is null));
    new.number := coalesce(new.job_no,'00000') || '-' || new.division || '-' || new.po_type || '-' || new.commodity || '-' || lpad(new.seq::text, 5, '0');
  end if;
  return new;
end $$;

-- ───────────── 5 · Leave record: field lock, own cancel ─────────────
alter table public.hr_leaves add column if not exists decision_note text;

create or replace function public.hr_leave_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_setting('role') <> 'authenticated' then return new; end if;
  if (new.org_id, new.employee_id, new.kind, new.start_date, new.end_date, new.days, new.note, new.created_at)
     is distinct from (old.org_id, old.employee_id, old.kind, old.start_date, old.end_date, old.days, old.note, old.created_at) then
    raise exception 'İzin kaydında kişi, tür, tarih, gün ve not değiştirilemez; yalnız durum ve onay notu.' using errcode = '42501';
  end if;
  if hr_is_self(old.employee_id) then
    if not (old.status = 'pending' and new.status = 'cancelled')
       or new.decided_by is distinct from old.decided_by or new.decision_note is distinct from old.decision_note then
      raise exception 'Kendi izninizi yalnız onay beklerken iptal edebilirsiniz.' using errcode = '42501';
    end if;
  elsif new.status is distinct from old.status then
    -- the decider is always the signed-in person
    if new.decided_by is not null and new.decided_by is distinct from auth.uid() then
      raise exception 'Kararı veren kişi kendisi olarak kaydedilir.' using errcode = '42501';
    end if;
    new.decided_by := auth.uid();
    new.decided_at := coalesce(new.decided_at, now());
  elsif new.decided_by is distinct from old.decided_by then
    raise exception 'Kararı veren kişi değiştirilemez.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists zz_leave_lock on public.hr_leaves;
create trigger zz_leave_lock before update on public.hr_leaves for each row execute function public.hr_leave_lock();

-- The employee's own cancel goes through this function (the "decide" rule keeps excluding one's own leave).
-- The button comes with Block 7: supabase.rpc('hr_cancel_leave', { p_id }).
create or replace function public.hr_cancel_leave(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_emp uuid; v_status text;
begin
  select employee_id, status into v_emp, v_status from hr_leaves where id = p_id and org_id = current_org();
  if v_emp is null or not hr_is_self(v_emp) then raise exception 'İzin kaydı bulunamadı.' using errcode = '42501'; end if;
  if v_status <> 'pending' then raise exception 'Yalnız onay bekleyen izin iptal edilir.' using errcode = '42501'; end if;
  update hr_leaves set status = 'cancelled', decided_at = now() where id = p_id;
  return true;
end $$;
revoke all on function public.hr_cancel_leave(uuid) from public, anon;
grant execute on function public.hr_cancel_leave(uuid) to authenticated;

-- ───────────── 10 · Push subscription takeover ─────────────
-- The same browser signing in with another account re-sends the same keys; someone who only knows the
-- endpoint does not have them. Holds for the service role too (bildirimler/actions.ts, api/push/yenile).
create or replace function public.push_sub_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from old.user_id
     and (new.p256dh is distinct from old.p256dh or new.auth is distinct from old.auth) then
    raise exception 'Bu bildirim aboneliği başka bir hesaba ait.' using errcode = '42501';
  end if;
  if new.endpoint is distinct from old.endpoint then
    raise exception 'Abonelik adresi değiştirilemez; yeni kayıt açın.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists zz_push_guard on public.push_subscriptions;
create trigger zz_push_guard before update on public.push_subscriptions for each row execute function public.push_sub_guard();

-- ───────────── 11 · audit_log ─────────────
revoke update, delete, truncate on public.audit_log from anon, authenticated;
revoke insert on public.audit_log from anon;

-- The security definer path for writing an audit entry.
create or replace function public.audit_write(p_action text, p_target text default null, p_detail jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_active() then raise exception 'Oturum yok' using errcode = '42501'; end if;
  insert into audit_log(actor, actor_email, action, target, detail, org_id)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), left(p_action, 200), left(p_target, 500), p_detail, current_org());
end $$;
revoke all on function public.audit_write(text, text, jsonb) from public, anon;
grant execute on function public.audit_write(text, text, jsonb) to authenticated;

-- A direct insert by an app user (src/lib/audit.ts) cannot forge who, when or where: the server stamps it.
-- Invoker trigger on purpose: current_user is the app role only for a direct insert, not inside a
-- security definer function (those write their own, trusted values).
create or replace function public.core_my_email() returns text
language sql stable security definer set search_path = public as $$
  select email from auth.users where id = auth.uid();
$$;
revoke all on function public.core_my_email() from public, anon;
grant execute on function public.core_my_email() to authenticated;
create or replace function public.audit_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.actor := auth.uid();
    new.actor_email := public.core_my_email();
    new.at := now();
    new.org_id := public.current_org();
  end if;
  return new;
end $$;
drop trigger if exists zz_audit_stamp on public.audit_log;
create trigger zz_audit_stamp before insert on public.audit_log for each row execute function public.audit_stamp();
