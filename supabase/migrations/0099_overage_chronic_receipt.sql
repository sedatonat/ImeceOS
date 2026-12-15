-- 0099: owner decisions on three rules.
--   1. Ordering more than the approved requisition: company policy with approval tiers (default ON).
--      Until now (0097) only an approved 'over_mr_qty' deviation allowed it; that still works.
--   2. Chronic nonconformity: count, window and what "same" means are a company setting.
--   3. Goods receipt: whoever created, approved or originated the order can never receive it (override right retired).
-- Messages are English with a PREFIX: ; Turkish in src/locales/tr/wave4-rules.ts.

-- ═════════════ Permissions ═════════════
alter table public.permissions add column if not exists retired boolean not null default false;  -- hidden from screens, grants kept
update public.permissions set retired = true where key = 'warehouse.receipt.own_po';

insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.overage_policy.manage','procurement','Over-quantity rules: change the approval tiers','Miktar aşımı kuralları: onay kademelerini değiştir'),
  ('qaqc.chronic_policy.manage','qaqc','Chronic nonconformity rule: change','Kronik uygunsuzluk kuralı: değiştir')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('procurement.overage_policy.manage'), ('qaqc.chronic_policy.manage')) k(key)
  where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- ═════════════ 3 · Segregation of duties without an override ═════════════
create or replace function public.wh_receipt_sod_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare d record; v_po uuid; v_no text;
begin
  if not w3_app_user() then return new; end if;
  select doc_type, created_by into d from stock_docs where id = new.doc_id;
  if d.doc_type is distinct from 'receipt' then return new; end if;
  select i.po_id, o.number into v_po, v_no from inventory_items i join po o on o.id = i.po_id where i.id = new.inventory_item_id;
  if v_po is null then return new; end if;
  if po_user_involved(v_po, auth.uid()) or po_user_involved(v_po, d.created_by) then
    raise exception 'SOD: you created or approved order %; another person must receive its goods.', v_no;
  end if;
  return new;
end $$;

-- ═════════════ 2 · Chronic nonconformity rule (no row = defaults) ═════════════
create table public.ncr_chronic_policy (
  org_id      uuid primary key default public.current_org() references public.organizations(id),
  min_count   int not null default 3 check (min_count between 2 and 50),
  window_days int not null default 90 check (window_days between 7 and 730),
  same_by     text not null default 'cause_vendor' check (same_by in ('cause_vendor', 'cause', 'vendor')),
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);

-- ═════════════ 1 · Over-quantity policy (no row = switch ON with the default tiers) ═════════════
create or replace function public.po_overage_default_tiers() returns jsonb language sql immutable set search_path = public as $$
  select '[{"upto":5,"approver":"preparer"},{"upto":10,"approver":"manager"},{"upto":null,"approver":"chain"}]'::jsonb;
$$;

create table public.po_overage_policy (
  org_id     uuid primary key default public.current_org() references public.organizations(id),
  enabled    boolean not null default true,
  tiers      jsonb not null default public.po_overage_default_tiers(),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

-- Tiers: rising upper limits; only the last one may be open ended.
create or replace function public.po_overage_policy_check() returns trigger
language plpgsql set search_path = public as $$
declare t jsonb; i int := 0; n int; prev numeric := 0; v numeric;
begin
  if jsonb_typeof(new.tiers) <> 'array' or jsonb_array_length(new.tiers) not between 1 and 6 then
    raise exception 'OVERAGE: enter between one and six tiers.';
  end if;
  n := jsonb_array_length(new.tiers);
  for t in select * from jsonb_array_elements(new.tiers) loop
    i := i + 1;
    if coalesce(t->>'approver', '') not in ('preparer', 'manager', 'chain', 'none') then
      raise exception 'OVERAGE: every tier needs an approver.';
    end if;
    v := (t->>'upto')::numeric;
    if (v is null and i < n) or (v is not null and v <= prev) then
      raise exception 'OVERAGE: tier limits must rise, and only the last one may be empty.';
    end if;
    prev := coalesce(v, prev);
  end loop;
  new.updated_at := now(); new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;
create trigger po_overage_policy_check before insert or update on public.po_overage_policy for each row execute function public.po_overage_policy_check();

create table public.po_overage_requests (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id),
  po_id        uuid not null references public.po(id) on delete cascade,
  level        text not null check (level in ('preparer', 'manager', 'chain')),
  max_pct      numeric not null,
  reason       text not null check (btrim(reason) <> ''),
  lines        jsonb not null,              -- what was approved: quantities and overage per requisition line
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by uuid not null default auth.uid() references auth.users(id),
  created_at   timestamptz not null default now()
);
create index po_overage_requests_po on public.po_overage_requests(po_id);
create index po_overage_requests_org on public.po_overage_requests(org_id, status);

create table public.po_overage_steps (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id),
  request_id uuid not null references public.po_overage_requests(id) on delete cascade,
  step       int not null,
  kind       text not null check (kind in ('preparer', 'manager', 'role', 'admin')),
  role_name  text,
  decision   text not null default 'waiting' check (decision in ('waiting', 'approved', 'rejected')),
  approver   uuid references auth.users(id),
  decided_at timestamptz,
  remarks    text,
  unique (request_id, step)
);
create index po_overage_steps_org on public.po_overage_steps(org_id);

do $$
declare t text;
begin
  foreach t in array array['ncr_chronic_policy', 'po_overage_policy', 'po_overage_requests', 'po_overage_steps'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy read on public.%I for select to authenticated using (public.is_org_member(org_id))', t);
  end loop;
end $$;
create policy add on public.ncr_chronic_policy for insert to authenticated with check (public.has_perm(org_id, 'qaqc.chronic_policy.manage'));
create policy change on public.ncr_chronic_policy for update to authenticated using (public.has_perm(org_id, 'qaqc.chronic_policy.manage')) with check (public.has_perm(org_id, 'qaqc.chronic_policy.manage'));
create policy add on public.po_overage_policy for insert to authenticated with check (public.has_perm(org_id, 'procurement.overage_policy.manage'));
create policy change on public.po_overage_policy for update to authenticated using (public.has_perm(org_id, 'procurement.overage_policy.manage')) with check (public.has_perm(org_id, 'procurement.overage_policy.manage'));
-- Requests and steps are written only by the functions below.
revoke insert, update, delete, truncate on public.po_overage_requests, public.po_overage_steps from authenticated;

create or replace function public.po_overage_rank(p_level text) returns int language sql immutable set search_path = public as $$
  select case p_level when 'preparer' then 1 when 'manager' then 2 when 'chain' then 3 when 'none' then 4 else 0 end;
$$;

-- Lines of one order that go over the approved requisition. "Already ordered" = other orders that have left draft,
-- plus drafts opened before this one (so the later order carries the overage). Blanket releases are not counted.
create or replace function public.po_overage_lines(p_po uuid)
returns table(mr_line_id uuid, mr_number text, item_no numeric, description text, unit text, approved_qty numeric, previous_qty numeric, this_qty numeric, pct numeric)
language sql stable security definer set search_path = public as $$
  with me as (select id, created_at from po where id = p_po),
  mine as (select l.mr_line_id, sum(l.qty) as qty from po_lines l
            where l.po_id = p_po and not l.deleted and l.blanket_line_id is null and l.mr_line_id is not null group by l.mr_line_id),
  x as (
    select m.mr_line_id, r.number as mr_number, ml.item_no, ml.description, ml.unit, ml.qty as approved_qty, m.qty as this_qty,
           coalesce((select sum(pl.qty) from po_lines pl join po o on o.id = pl.po_id, me
                      where pl.mr_line_id = m.mr_line_id and not pl.deleted and pl.blanket_line_id is null and o.id <> me.id
                        and o.status not in ('cancelled', 'declined')
                        and (o.status <> 'draft' or (o.created_at, o.id) < (me.created_at, me.id))), 0) as previous_qty
      from mine m join mr_lines ml on ml.id = m.mr_line_id join mr r on r.id = ml.mr_id)
  select x.mr_line_id, x.mr_number, x.item_no, x.description, x.unit, x.approved_qty, x.previous_qty, x.this_qty,
         case when x.approved_qty > 0 then round((x.previous_qty + x.this_qty - x.approved_qty) / x.approved_qty * 100, 4) else 999999 end
    from x where x.previous_qty + x.this_qty > x.approved_qty + 1e-9
   order by x.mr_number, x.item_no;
$$;

create or replace function public.po_overage_tier(p_org uuid, p_pct numeric) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select t.value->>'approver'
      from jsonb_array_elements(coalesce((select tiers from po_overage_policy where org_id = p_org), po_overage_default_tiers())) with ordinality t(value, n)
     where t.value->>'upto' is null or p_pct <= (t.value->>'upto')::numeric
     order by t.n limit 1), 'none');
$$;

-- Highest tier among the lines; null = nothing over.
create or replace function public.po_overage_level(p_po uuid) returns text
language sql stable security definer set search_path = public as $$
  select v.level from (select po_overage_tier(o.org_id, l.pct) as level from po o, po_overage_lines(o.id) l where o.id = p_po) v
   order by po_overage_rank(v.level) desc limit 1;
$$;

-- The order's approval chain at its current amount (same rule as the app: matrix steps up to the gross total in TRY).
create or replace function public.po_overage_chain(p_po uuid) returns table(role_name text, ord int)
language sql stable security definer set search_path = public as $$
  with o as (select id, org_id, currency from po where id = p_po),
  amt as (
    select coalesce((select sum(l.qty * l.unit_price * (1 + l.vat_pct / 100)) from po_lines l where l.po_id = o.id and not l.deleted), 0)
           * case when coalesce(o.currency, 'TRY') = 'TRY' then 1
                  else coalesce((select r.rate_try from exchange_rates r where r.currency = o.currency order by r.rate_date desc limit 1), 1) end as v, o.org_id
      from o)
  select m.role_name, min(m.step)::int from approval_matrix m, amt
   where m.doc_type = 'po' and m.is_active and (m.org_id = amt.org_id or m.org_id is null) and amt.v >= coalesce(m.min_amount, 0)
   group by m.role_name order by 2;
$$;

-- "Preparer's manager": there is no line-manager field, so it is the lead (or a current deputy) of a team the preparer is in.
create or replace function public.po_overage_managers(p_po uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct lead.user_id
    from po o
    join team_members me on me.user_id = coalesce(o.originator, o.created_by)
    join teams t on t.code = me.team_code and t.org_id = o.org_id and t.is_active
    join team_members lead on lead.team_code = t.code
     and (lead.role = 'lead' or (lead.role = 'deputy' and (lead.deputy_until is null or lead.deputy_until >= current_date)))
    join org_members om on om.org_id = o.org_id and om.user_id = lead.user_id and om.status = 'active'
   where o.id = p_po and lead.user_id <> me.user_id and lead.user_id is distinct from o.created_by;
$$;

-- May this user decide this step? Caller must be in the order's organisation (checked by the callers).
create or replace function public.po_overage_may(p_step uuid, p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare s po_overage_steps; o po; v_admin boolean; v_own boolean;
begin
  select * into s from po_overage_steps where id = p_step;
  select p.* into o from po p join po_overage_requests r on r.po_id = p.id where r.id = s.request_id;
  if o.id is null or o.org_id is distinct from current_org() or not is_org_member(o.org_id) then return false; end if;
  v_admin := is_org_admin(o.org_id);      -- organisation administrator, not the legacy account role
  v_own := p_user = o.created_by or p_user = o.originator;
  if s.kind = 'manager' then
    if exists (select 1 from po_overage_managers(o.id)) then return p_user in (select po_overage_managers(o.id)); end if;
    return v_admin;                                  -- nobody is the preparer's manager: an administrator
  end if;
  if s.kind = 'admin' then return v_admin; end if;
  if s.kind = 'role' then
    return (not v_own or v_admin) and can_decide_role(p_user, s.role_name)
       and has_perm(o.org_id, 'procurement.po_approvals.decide', null, o.project_id);
  end if;
  return false;
end $$;

-- Is there an approval that still covers what the order holds now? Rising quantities or overage make it void.
create or replace function public.po_overage_covered(p_po uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_level text := po_overage_level(p_po);
begin
  if v_level is null then return true; end if;
  if exists (select 1 from proc_deviations d where d.po_id = p_po and d.status = 'approved' and d.deviation_type = 'over_mr_qty') then return true; end if;
  if v_level = 'none' then return false; end if;
  return exists (
    select 1 from po_overage_requests r
     where r.po_id = p_po and r.status = 'approved' and po_overage_rank(r.level) >= po_overage_rank(v_level)
       and not exists (
         select 1 from po_overage_lines(p_po) l
          where not exists (select 1 from jsonb_array_elements(r.lines) a
                             where (a->>'mr_line_id')::uuid = l.mr_line_id
                               and l.this_qty <= (a->>'this_qty')::numeric + 1e-9 and l.pct <= (a->>'pct')::numeric + 1e-6))
       and (v_level <> 'chain' or not exists (
         select 1 from po_overage_chain(p_po) c
          where not exists (select 1 from po_overage_steps s where s.request_id = r.id and s.role_name = c.role_name and s.decision = 'approved'))));
end $$;

create or replace function public.is_org_admin_user(p_org uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_members m join member_profiles mp on mp.member_id = m.id and mp.unit_id is null and mp.project_id is null
                  join access_profiles a on a.id = mp.profile_id and a.is_system and a.code = 'org_admin'
                  where m.org_id = p_org and m.user_id = p_user and m.status = 'active');
$$;

create or replace function public.po_overage_notify(p_users uuid[], p_po uuid, p_title text, p_body text) returns void
language sql security definer set search_path = public as $$
  insert into notifications(org_id, user_id, event, title, body, link)
  select o.org_id, u, 'approval', p_title, p_body, '/app/orders/' || o.id
    from po o, (select distinct unnest(p_users) as u) x
   where o.id = p_po and u is not null and u is distinct from auth.uid()
     and exists (select 1 from org_members m where m.org_id = o.org_id and m.user_id = u and m.status = 'active');
$$;

create or replace function public.po_overage_notify_step(p_step uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s po_overage_steps; r po_overage_requests; v_no text; v_users uuid[];
begin
  select * into s from po_overage_steps where id = p_step;
  select * into r from po_overage_requests where id = s.request_id;
  select number into v_no from po where id = r.po_id;
  if s.kind <> 'role' then
    select array_agg(m.user_id) into v_users from org_members m
     where m.org_id = r.org_id and m.status = 'active' and po_overage_may(s.id, m.user_id);
  end if;
  if s.kind = 'role' then
    select array_agg(u) into v_users from (
      select user_id as u from user_roles where org_id = r.org_id and role_name = s.role_name
      union select to_user from delegations d where current_date between d.start_date and d.end_date and (d.role_name is null or d.role_name = s.role_name)
              and d.from_user in (select user_id from user_roles where org_id = r.org_id and role_name = s.role_name)) x;
    if v_users is null then
      select array_agg(m.user_id) into v_users from org_members m where m.org_id = r.org_id and m.status = 'active' and is_org_admin_user(r.org_id, m.user_id);
    end if;
  end if;
  perform po_overage_notify(v_users, r.po_id, 'Quantity overage: approval requested for order ' || v_no || '.', r.reason);
end $$;

-- The preparer gives the reason. Lowest tier: that is the approval. Higher tiers: a request with its approval steps.
create or replace function public.po_overage_request(p_po uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare o po; v_level text; v_id uuid; v_step uuid; v_lines jsonb; v_max numeric;
begin
  select * into o from po where id = p_po for update;
  if o.id is null or auth.uid() is null or o.org_id is distinct from current_org() or not is_org_member(o.org_id) then
    raise exception 'OVERAGE: order not found.';
  end if;
  if not (auth.uid() = o.created_by or auth.uid() is not distinct from o.originator or is_org_admin(o.org_id))
     or not has_perm(o.org_id, 'procurement.po.change', null, o.project_id) then
    raise exception 'OVERAGE: only the order preparer can ask for an overage approval.';
  end if;
  if o.status not in ('draft', 'declined') then raise exception 'OVERAGE: the order must be in draft.'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'OVERAGE: write the reason for the overage.'; end if;
  v_level := po_overage_level(p_po);
  if v_level is null then raise exception 'OVERAGE: the order does not exceed the approved requisition.'; end if;
  if not coalesce((select enabled from po_overage_policy where org_id = o.org_id), true) then
    raise exception 'OVERAGE: overage approval is switched off.';
  end if;
  if v_level = 'none' then raise exception 'OVERAGE: this overage is not allowed by the company rules.'; end if;
  select jsonb_agg(to_jsonb(l)), max(l.pct) into v_lines, v_max from po_overage_lines(p_po) l;
  update po_overage_requests set status = 'cancelled' where po_id = p_po and status in ('pending', 'approved');
  insert into po_overage_requests(org_id, po_id, level, max_pct, reason, lines, status)
  values (o.org_id, p_po, v_level, v_max, btrim(p_reason), v_lines, case when v_level = 'preparer' then 'approved' else 'pending' end)
  returning id into v_id;
  if v_level = 'preparer' then
    insert into po_overage_steps(org_id, request_id, step, kind, decision, approver, decided_at)
    values (o.org_id, v_id, 1, 'preparer', 'approved', auth.uid(), now());
  elsif v_level = 'manager' then
    insert into po_overage_steps(org_id, request_id, step, kind) values (o.org_id, v_id, 1, 'manager');
  else
    insert into po_overage_steps(org_id, request_id, step, kind, role_name)
    select o.org_id, v_id, row_number() over (order by c.ord), 'role', c.role_name from po_overage_chain(p_po) c;
    if not found then insert into po_overage_steps(org_id, request_id, step, kind) values (o.org_id, v_id, 1, 'admin'); end if;
  end if;
  select id into v_step from po_overage_steps where request_id = v_id and decision = 'waiting' order by step limit 1;
  if v_step is not null then perform po_overage_notify_step(v_step); end if;
  return v_id;
end $$;

create or replace function public.po_overage_decide(p_step uuid, p_approve boolean, p_remarks text default null) returns text
language plpgsql security definer set search_path = public as $$
declare s po_overage_steps; r po_overage_requests; v_next uuid; v_status text;
begin
  select * into s from po_overage_steps where id = p_step;
  select * into r from po_overage_requests where id = s.request_id for update;
  if r.id is null or auth.uid() is null or r.org_id is distinct from current_org() then raise exception 'OVERAGE: request not found.'; end if;
  select * into s from po_overage_steps where id = p_step;
  if r.status <> 'pending' or s.decision <> 'waiting'
     or exists (select 1 from po_overage_steps x where x.request_id = r.id and x.step < s.step and x.decision <> 'approved') then
    raise exception 'OVERAGE: this step is not waiting for a decision.';
  end if;
  if not po_overage_may(p_step, auth.uid()) then raise exception 'OVERAGE: you cannot decide this step.'; end if;
  if (select status from po where id = r.po_id) not in ('draft', 'declined') then raise exception 'OVERAGE: the order must be in draft.'; end if;
  if not p_approve and btrim(coalesce(p_remarks, '')) = '' then raise exception 'OVERAGE: a reason is required to reject.'; end if;
  if p_approve and exists (
       select 1 from po_overage_lines(r.po_id) l
        where not exists (select 1 from jsonb_array_elements(r.lines) a where (a->>'mr_line_id')::uuid = l.mr_line_id
                            and l.this_qty <= (a->>'this_qty')::numeric + 1e-9 and l.pct <= (a->>'pct')::numeric + 1e-6)) then
    raise exception 'OVERAGE: quantities have risen since the request; ask for approval again.';
  end if;
  update po_overage_steps set decision = case when p_approve then 'approved' else 'rejected' end,
         approver = auth.uid(), decided_at = now(), remarks = nullif(btrim(coalesce(p_remarks, '')), '') where id = p_step;
  select id into v_next from po_overage_steps where request_id = r.id and decision = 'waiting' order by step limit 1;
  v_status := case when not p_approve then 'rejected' when v_next is null then 'approved' else 'pending' end;
  update po_overage_requests set status = v_status where id = r.id;
  if v_status = 'pending' then perform po_overage_notify_step(v_next);
  else perform po_overage_notify(array[r.requested_by], r.po_id,
         'Quantity overage ' || v_status || ' for order ' || (select number from po where id = r.po_id) || '.', coalesce(p_remarks, r.reason));
  end if;
  return v_status;
end $$;

-- Everything the order screen needs.
create or replace function public.po_overage_info(p_po uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o po; r po_overage_requests; v_level text;
begin
  select * into o from po where id = p_po;
  if o.id is null or auth.uid() is null or o.org_id is distinct from current_org() or not is_org_member(o.org_id) then return null; end if;
  v_level := po_overage_level(p_po);
  select * into r from po_overage_requests where po_id = p_po and status <> 'cancelled' order by created_at desc limit 1;
  return jsonb_build_object(
    'enabled', coalesce((select enabled from po_overage_policy where org_id = o.org_id), true),
    'level', v_level,
    'covered', po_overage_covered(p_po),
    'deviation', exists (select 1 from proc_deviations d where d.po_id = p_po and d.status = 'approved' and d.deviation_type = 'over_mr_qty'),
    'preparer', auth.uid() = o.created_by or auth.uid() is not distinct from o.originator or is_org_admin(o.org_id),
    'lines', coalesce((select jsonb_agg(to_jsonb(l)) from po_overage_lines(p_po) l), '[]'::jsonb),
    'request', case when r.id is null then null else to_jsonb(r) - 'lines' end,
    'steps', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('mine', r.status = 'pending' and s.decision = 'waiting' and po_overage_may(s.id, auth.uid())) order by s.step)
                         from po_overage_steps s where s.request_id = r.id), '[]'::jsonb));
end $$;

-- Requests waiting for the signed-in user (approvals inbox).
create or replace function public.po_overage_pending()
returns table(step_id uuid, po_id uuid, number text, title text, kind text, role_name text, max_pct numeric, since timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, o.id, o.number, o.title, s.kind, s.role_name, r.max_pct, r.created_at
    from po_overage_requests r
    join po o on o.id = r.po_id and o.status in ('draft', 'declined')
    join lateral (select * from po_overage_steps x where x.request_id = r.id and x.decision = 'waiting' order by x.step limit 1) s on true
   where auth.uid() is not null and r.org_id = current_org() and r.status = 'pending' and po_overage_may(s.id, auth.uid())
   order by r.created_at;
$$;

revoke all on function public.po_overage_lines(uuid), public.po_overage_tier(uuid, numeric), public.po_overage_level(uuid), public.po_overage_chain(uuid),
  public.po_overage_managers(uuid), public.po_overage_may(uuid, uuid), public.po_overage_covered(uuid), public.po_overage_notify(uuid[], uuid, text, text),
  public.po_overage_notify_step(uuid), public.is_org_admin_user(uuid, uuid) from public, anon, authenticated;
revoke all on function public.po_overage_request(uuid, text), public.po_overage_decide(uuid, boolean, text), public.po_overage_info(uuid), public.po_overage_pending() from public, anon;
grant execute on function public.po_overage_request(uuid, text), public.po_overage_decide(uuid, boolean, text), public.po_overage_info(uuid), public.po_overage_pending() to authenticated, service_role;

-- With the switch on, an over-quantity line may be saved in draft; the order is stopped at approval instead.
create or replace function public.po_line_scope_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_qty numeric; v_mr text; v_item numeric; v_other numeric;
begin
  if not w3_app_user() or new.mr_line_id is null or coalesce(new.deleted, false) or new.blanket_line_id is not null then return new; end if;
  if coalesce((select p.enabled from po_overage_policy p join po o on o.org_id = p.org_id where o.id = new.po_id), true) then return new; end if;
  select l.qty, m.number, l.item_no into v_qty, v_mr, v_item from mr_lines l join mr m on m.id = l.mr_id where l.id = new.mr_line_id;
  if v_qty is null then return new; end if;
  select coalesce(sum(pl.qty), 0) into v_other
    from po_lines pl join po o on o.id = pl.po_id
   where pl.mr_line_id = new.mr_line_id and not pl.deleted and pl.blanket_line_id is null and pl.id <> new.id
     and o.status not in ('cancelled', 'declined');
  if v_other + new.qty > v_qty + 1e-9 then
    if exists (select 1 from proc_deviations d where d.po_id = new.po_id and d.status = 'approved' and d.deviation_type = 'over_mr_qty') then
      return new;
    end if;
    raise exception 'SCOPE: ordered quantity exceeds the approved requisition (% item %): approved %, already ordered %, this line %.',
      v_mr, trim(trailing '.' from trim(trailing '0' from v_item::text)), v_qty, v_other, new.qty;
  end if;
  return new;
end $$;

create or replace function public.po_overage_gate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if w3_app_user() and not po_overage_covered(new.id) then
    raise exception 'OVERAGE: the order exceeds the approved requisition; the overage must be approved first.';
  end if;
  return new;
end $$;
create trigger w4_po_overage_gate before update of status on public.po
  for each row when (old.status is distinct from new.status and new.status in ('waiting', 'approved') and old.status in ('draft', 'declined', 'waiting'))
  execute function public.po_overage_gate();

insert into ops.schema_versions(version) values ('0099_overage_chronic_receipt') on conflict do nothing;
notify pgrst, 'reload schema';
