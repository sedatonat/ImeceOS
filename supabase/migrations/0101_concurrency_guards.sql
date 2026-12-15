-- 0101 · Two people at the same time. Access rules are unchanged; only the order of work is.
--   1. Document numbers built by the screens (count + 1) no longer collide.
--   2. Stock cannot go below zero, returns cannot exceed the issue, over-receipt and
--      over-ordering checks are serialised.
--   3. An approval step is decided once.
--   4. One approval chain per record, progress-payment lines vs. submit, last admin,
--      weekly progress, Q&A alias, equipment request quantity.
-- Every check that reads and then writes first takes a transaction lock through core_lock(),
-- so the second person waits and then sees what the first one saved.

create or replace function public.core_lock(p_key text) returns void
language sql set search_path = public as $$
  select pg_advisory_xact_lock(hashtextextended(p_key, 0));
$$;
revoke execute on function public.core_lock(text) from public, anon, authenticated;

-- ───────────── 1. Document numbers ─────────────
-- Arguments: column, pattern (group 1 = fixed prefix, group 2 = digits), 'org' or 'all' (scope of the unique rule).
create or replace function public.core_doc_number() returns trigger
language plpgsql security definer set search_path = public as $$
declare col text := tg_argv[0]; num text; m text[]; taken boolean; top bigint;
  scope text := case when tg_argv[2] = 'org' then ' and org_id = $2' else '' end;
  v_org uuid;
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  num := to_jsonb(new)->>col;
  m := regexp_match(num, tg_argv[1]);
  if m is null then return new; end if;
  v_org := (to_jsonb(new)->>'org_id')::uuid;
  perform core_lock(format('no:%s:%s:%s', tg_table_name, case when tg_argv[2] = 'org' then v_org::text else '' end, m[1]));
  execute format('select exists (select 1 from public.%I where %I = $1%s)', tg_table_name, col, scope) into taken using num, v_org;
  if not taken then return new; end if;
  execute format('select max(substr(%1$I, length($1) + 1)::bigint) from public.%2$I
                   where left(%1$I, length($1)) = $1 and substr(%1$I, length($1) + 1) ~ ''^\d{1,12}$''%3$s', col, tg_table_name, scope)
    into top using m[1], v_org;
  num := m[1] || lpad((coalesce(top, 0) + 1)::text, greatest(length(m[2]), length((coalesce(top, 0) + 1)::text)), '0');
  new := jsonb_populate_record(new, jsonb_build_object(col, num));
  return new;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('stock_docs', 'number', '^([A-Z]{2,5}-)(\d+)$', 'org'),
    ('uosd', 'number', '^(UOSD-)(\d+)$', 'org'),
    ('cycle_counts', 'number', '^(CNT-)(\d+)$', 'org'),
    ('equipment', 'code', '^(EQ-.+-)(\d+)$', 'org'),
    ('eq_assets', 'code', '^(EQ-.+-)(\d+)$', 'org'),
    ('qc_instruments', 'code', '^(CAL-)(\d+)$', 'org'),
    ('tm_meetings', 'number', '^(MTG-)(\d+)$', 'all'),
    ('consignments', 'number', '^(.+-C)(\d+)$', 'all')
  ) v(t, c, p, s)
  union all
  select t, 'number', '^(.+-\d{4}-)(\d+)$', 'all' from unnest(array['ncr','coord_items','inspection_requests','hse_events','work_permits',
    'authority_notices','meeting_actions','walkdowns','handovers','truck_orders','concrete_orders','waste_tickets','scrap_sales',
    'truck_unloadings','climate_logs','subcon_material_moves','lessons_learned','rentals']) t
  loop
    execute format('create trigger zz_doc_number before insert on public.%I for each row execute function public.core_doc_number(%L, %L, %L)', r.t, r.c, r.p, r.s);
  end loop;
end $$;
-- Release orders of a blanket agreement ("<number>-R01").
create trigger zz_doc_number before insert on public.po for each row when (new.blanket_id is not null)
  execute function public.core_doc_number('number', '^(.+-R)(\d+)$', 'org');

-- ───────────── 2. Stock ─────────────
-- Named "ab_" so the lock is taken before every other check on the line (QC hold, expiry, over-receipt).
create or replace function public.wh_stock_line_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type text; v_status text; v_bal numeric; v_out numeric; v_back numeric;
begin
  if auth.uid() is null then return new; end if;
  perform core_lock('stock:' || new.inventory_item_id::text);
  if coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  if tg_op = 'UPDATE' and (new.qty, new.inventory_item_id, new.warehouse_id, new.location_id, new.doc_id, new.ref_move_id)
                        is not distinct from (old.qty, old.inventory_item_id, old.warehouse_id, old.location_id, old.doc_id, old.ref_move_id) then
    return new;
  end if;
  select doc_type, status into v_type, v_status from stock_docs where id = new.doc_id;

  if new.qty < 0 and v_type in ('withdrawal', 'debit', 'transfer', 'vendor_return') and stock_doc_final(v_type, v_status) then
    select coalesce(sum(m.qty), 0) into v_bal from stock_moves m join stock_docs d on d.id = m.doc_id
     where m.inventory_item_id = new.inventory_item_id and m.warehouse_id = new.warehouse_id and m.id <> new.id
       and stock_doc_final(d.doc_type, d.status);
    -- The transfer wizard (born approved) moves out of one location, so that location must hold it too.
    if v_type = 'transfer' and v_status = 'approved' and new.location_id is not null then
      select least(v_bal, coalesce(sum(m.qty), 0)) into v_bal from stock_moves m join stock_docs d on d.id = m.doc_id
       where m.inventory_item_id = new.inventory_item_id and m.warehouse_id = new.warehouse_id and m.id <> new.id
         and m.location_id = new.location_id and stock_doc_final(d.doc_type, d.status);
    end if;
    if v_bal + new.qty < -1e-9 then
      raise exception 'Not enough stock: available %.', greatest(v_bal, 0) using errcode = '23514';
    end if;
  end if;

  if new.qty > 0 and v_type = 'return' and new.ref_move_id is not null then
    select -qty into v_out from stock_moves where id = new.ref_move_id;
    select coalesce(sum(m.qty), 0) into v_back from stock_moves m join stock_docs d on d.id = m.doc_id
     where m.ref_move_id = new.ref_move_id and m.id <> new.id and d.doc_type = 'return' and d.status <> 'declined';
    if v_back + new.qty > v_out + 1e-9 then
      raise exception 'At most % can be returned from this issue.', greatest(v_out - v_back, 0) using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger ab_stock_guard before insert or update on public.stock_moves for each row execute function public.wh_stock_line_guard();

-- ───────────── Ordering against a requisition line ─────────────
create or replace function public.po_line_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.mr_line_id is not null then perform core_lock('mrl:' || new.mr_line_id::text); end if;
  return new;
end $$;
create trigger ab_po_line_lock before insert or update of qty, mr_line_id, deleted on public.po_lines
  for each row execute function public.po_line_lock();

-- ───────────── 3. Approvals ─────────────
-- Argument: the column that points to the record being approved.
create or replace function public.approval_step_once() returns trigger
language plpgsql security definer set search_path = public as $$
declare parent uuid := (to_jsonb(new)->>tg_argv[0])::uuid; bad boolean;
begin
  -- depth > 1: the database itself resets the chain when a record is reopened.
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' or pg_trigger_depth() > 1 then return new; end if;
  if new.decision is not distinct from old.decision and new.approver is not distinct from old.approver
     and new.decided_at is not distinct from old.decided_at then return new; end if;
  perform core_lock('appr:' || parent::text);
  if old.decision in ('approved', 'declined') and new.decision <> 'waiting' then
    raise exception 'This approval step has already been decided. Reload the page.';
  end if;
  if new.decision = 'waiting' and old.decision <> 'waiting' then
    execute format('select exists (select 1 from public.%I where %I = $1 and step > $2 and decision <> ''waiting'')', tg_table_name, tg_argv[0])
      into bad using parent, old.step;
    if bad then raise exception 'The next approver has already acted; this approval cannot be withdrawn.'; end if;
  elsif new.decision = 'approved' then
    execute format('select exists (select 1 from public.%I where %I = $1 and step < $2 and decision = ''waiting'')', tg_table_name, tg_argv[0])
      into bad using parent, old.step;
    if bad then raise exception 'An earlier approval step is still waiting. Reload the page.'; end if;
  end if;
  return new;
end $$;
create trigger ab_step_once before update on public.mr_approvals for each row execute function public.approval_step_once('mr_id');
create trigger ab_step_once before update on public.po_approvals for each row execute function public.approval_step_once('po_id');
create trigger ab_step_once before update on public.stock_doc_approvals for each row execute function public.approval_step_once('doc_id');

-- ───────────── 4. One approval chain per record (sent twice → the second chain is refused) ─────────────
create unique index if not exists mr_approvals_step on public.mr_approvals(mr_id, step);
create unique index if not exists po_approvals_step on public.po_approvals(po_id, step);
create unique index if not exists stock_doc_approvals_step on public.stock_doc_approvals(doc_id, step);

-- Lines of a progress payment / invoice: wait for a submit or approval that is in flight, then check.
create or replace function public.fin_guard_lines() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); s text;
begin
  if auth.uid() is not null and current_setting('role', true) = 'authenticated' then
    execute format('select status from public.%I where id = $1 for share', tg_argv[0]) into s using (r->>tg_argv[1])::uuid;
    -- An invoice is open until approved; a progress payment only while it is a draft.
    if s in ('approved','paid') or (tg_argv[0] = 'hakedis' and s <> 'draft') then
      raise exception 'The lines of a record submitted for approval cannot be changed';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Two admins removing each other at the same moment must not leave the organisation without one.
create or replace function public.core_admin_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform core_lock('admins:' || old.org_id::text);
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger ab_admin_lock before update or delete on public.member_profiles for each row execute function public.core_admin_lock();
create trigger ab_admin_lock before update or delete on public.org_members for each row execute function public.core_admin_lock();

create or replace function public.pl_progress_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform core_lock('progress:' || new.activity_id::text);
  return new;
end $$;
create trigger ab_progress_lock before insert or update on public.pl_progress for each row execute function public.pl_progress_lock();

create or replace function public.rfq_msg_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'answer' then perform core_lock('qa:' || new.rfq_id::text); end if;
  return new;
end $$;
create trigger ab_msg_lock before insert on public.rfq_messages for each row execute function public.rfq_msg_lock();

create or replace function public.eq_request_qty_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_qty numeric; n int;
begin
  if new.request_id is null or new.status = 'CANCELLED' or auth.uid() is null
     or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  perform core_lock('eqr:' || new.request_id::text);
  select qty into v_qty from eq_requests where id = new.request_id;
  select count(*) into n from eq_assignments where request_id = new.request_id and status <> 'CANCELLED';
  if n >= v_qty then raise exception 'The requested quantity has already been assigned.'; end if;
  return new;
end $$;
create trigger ab_request_qty before insert on public.eq_assignments for each row execute function public.eq_request_qty_guard();

revoke execute on function public.core_doc_number(), public.wh_stock_line_guard(), public.po_line_lock(), public.approval_step_once(),
  public.core_admin_lock(), public.pl_progress_lock(), public.rfq_msg_lock(), public.eq_request_qty_guard()
  from public, anon, authenticated;

insert into ops.schema_versions(version) values ('0101_concurrency_guards') on conflict do nothing;
