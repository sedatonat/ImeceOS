-- 0084: shipment exception log and delay cause attribution for late PO deliveries.
--   lg_shipment_exceptions  per shipment and/or PO: type, cause, owner, action, due date, open/closed, optional cost impact.
--   po_delay_causes         one cause per late PO line (vendor, our side, logistics, customs, force majeure, design change).
--   v_vendor_otd_adj        on-time delivery EXCLUDING late lines whose cause is not the vendor. Additive: the original
--                           OTD / OTIF of v_vendor_perf (0078, against the original committed date) is unchanged.

insert into public.permissions(key, module, name_en, name_tr) values
  ('logistics.shipment_exceptions.change','logistics','Shipment exceptions: add and change','Sevkiyat sapmaları: ekle ve değiştir'),
  ('procurement.po_delay_causes.change','procurement','Delivery delay cause: set','Teslim gecikme nedeni: belirle')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('logistics.shipment_exceptions.change'), ('procurement.po_delay_causes.change')) k(key)
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

-- ───────────── Shipment exception log ─────────────
create table public.lg_shipment_exceptions (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  shipment_id  uuid references public.shipments(id) on delete cascade,
  po_id        uuid references public.po(id) on delete set null,
  project_id   uuid references public.projects(id),
  exc_type     text not null check (exc_type in ('delay','damage','short_over','wrong_item','customs_hold','documentation','other')),
  title        text not null check (btrim(title) <> ''),
  cause        text,
  owner        uuid references auth.users(id),
  action       text,
  due_date     date,
  status       text not null default 'open' check (status in ('open','closed')),
  closed_at    date,
  cost_impact  numeric(18,2) check (cost_impact is null or cost_impact >= 0),
  currency     text,
  created_by   uuid not null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (shipment_id is not null or po_id is not null)
);
create index lg_shipment_exceptions_org on public.lg_shipment_exceptions(org_id);
create index lg_shipment_exceptions_ship on public.lg_shipment_exceptions(shipment_id);
create index lg_shipment_exceptions_po on public.lg_shipment_exceptions(po_id);
create index lg_shipment_exceptions_open on public.lg_shipment_exceptions(due_date) where status = 'open';

alter table public.lg_shipment_exceptions enable row level security;
revoke all on public.lg_shipment_exceptions from anon;
create policy org_wall on public.lg_shipment_exceptions as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.lg_shipment_exceptions for select to authenticated using (public.is_org_member(org_id));
create policy add on public.lg_shipment_exceptions for insert to authenticated
  with check (created_by = auth.uid() and public.has_perm(org_id, 'logistics.shipment_exceptions.change')
    and (shipment_id is null or exists (select 1 from public.shipments s where s.id = shipment_id))
    and (po_id is null or exists (select 1 from public.po o where o.id = po_id)));
create policy change on public.lg_shipment_exceptions for update to authenticated
  using (public.has_perm(org_id, 'logistics.shipment_exceptions.change'))
  with check (public.has_perm(org_id, 'logistics.shipment_exceptions.change')
    and (shipment_id is null or exists (select 1 from public.shipments s where s.id = shipment_id))
    and (po_id is null or exists (select 1 from public.po o where o.id = po_id)));

-- Project and PO follow the shipment; closing date is stamped; creator is fixed.
create or replace function public.lg_exception_touch() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if new.shipment_id is not null then
    select project_id, po_id into s from shipments where id = new.shipment_id;
    new.project_id := s.project_id; new.po_id := coalesce(new.po_id, s.po_id);
  elsif new.po_id is not null then
    new.project_id := (select project_id from po where id = new.po_id);
  end if;
  if new.status = 'closed' and (tg_op = 'INSERT' or old.status is distinct from 'closed') then new.closed_at := coalesce(new.closed_at, current_date); end if;
  if new.status = 'open' then new.closed_at := null; end if;
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.created_at := old.created_at; new.updated_at := now(); end if;
  return new;
end $$;
create trigger lg_exception_touch before insert or update on public.lg_shipment_exceptions for each row execute function public.lg_exception_touch();

-- ───────────── Delay cause per late PO line ─────────────
create table public.po_delay_causes (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  po_line_id  uuid not null unique references public.po_lines(id) on delete cascade,
  po_id       uuid not null references public.po(id) on delete cascade,
  cause       text not null check (cause in ('vendor','our_side','logistics','customs','force_majeure','design_change')),
  note        text,
  set_by      uuid default auth.uid() references auth.users(id),
  set_at      timestamptz not null default now()
);
create index po_delay_causes_org on public.po_delay_causes(org_id);
create index po_delay_causes_po on public.po_delay_causes(po_id);

alter table public.po_delay_causes enable row level security;
revoke all on public.po_delay_causes from anon;
create policy org_wall on public.po_delay_causes as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.po_delay_causes for select to authenticated using (public.is_org_member(org_id));
create policy add on public.po_delay_causes for insert to authenticated
  with check (public.has_perm(org_id, 'procurement.po_delay_causes.change')
    and exists (select 1 from public.po_lines l where l.id = po_line_id));
create policy change on public.po_delay_causes for update to authenticated
  using (public.has_perm(org_id, 'procurement.po_delay_causes.change'))
  with check (public.has_perm(org_id, 'procurement.po_delay_causes.change'));
create policy remove on public.po_delay_causes for delete to authenticated
  using (public.has_perm(org_id, 'procurement.po_delay_causes.change'));

create or replace function public.po_delay_cause_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.po_id := (select po_id from po_lines where id = new.po_line_id);
  new.set_by := auth.uid(); new.set_at := now();
  return new;
end $$;
create trigger po_delay_cause_touch before insert or update on public.po_delay_causes for each row execute function public.po_delay_cause_touch();

-- ───────────── OTD excluding non-vendor causes ─────────────
-- Late line = delivered, has a committed date, not on time. "Excused" = late with a cause other than the vendor.
-- otd_ex_pct = on time / (dated deliveries − excused late lines).
create or replace view public.v_vendor_otd_adj with (security_invoker = true) as
select l.vendor_id,
  count(*) filter (where l.delivered and l.committed_date is not null) as dated_deliveries,
  count(*) filter (where l.on_time) as on_time,
  count(*) filter (where l.delivered and l.committed_date is not null and not l.on_time) as late,
  count(*) filter (where l.delivered and l.committed_date is not null and not l.on_time and c.cause is null) as late_no_cause,
  count(*) filter (where l.delivered and l.committed_date is not null and not l.on_time and c.cause is not null and c.cause <> 'vendor') as excused,
  round(100.0 * count(*) filter (where l.on_time)
    / nullif(count(*) filter (where l.delivered and l.committed_date is not null)
             - count(*) filter (where l.delivered and l.committed_date is not null and not l.on_time and c.cause is not null and c.cause <> 'vendor'), 0), 1) as otd_ex_pct
from public.v_vendor_perf_lines l
left join public.po_delay_causes c on c.po_line_id = l.po_line_id
group by l.vendor_id;

revoke all on public.v_vendor_otd_adj from anon;
grant select on public.v_vendor_otd_adj to authenticated, service_role;

insert into ops.schema_versions(version) values ('0084_lg_exceptions_delay_causes') on conflict do nothing;
