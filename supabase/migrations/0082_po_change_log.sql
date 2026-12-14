-- 0082: PO revision / change tracking.
-- po.rev and po_revisions (snapshot per revision) already exist; this adds:
--   · po.revision_reason: why the current revision was opened (entered by the user when opening it)
--   · po_change_log: field-level log (field, old, new, who, when, reason) of changes to a PO that has been
--     approved at least once (rev > 0 or status waiting / approved / closed); filled ONLY by triggers
--   · a safety snapshot: when rev goes up and no po_revisions row exists for the old rev, the old state is stored,
--     so the ORIGINAL committed delivery date used by v_vendor_perf_lines (0078) is never lost.

alter table public.po add column if not exists revision_reason text;

create table public.po_change_log (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id),
  po_id       uuid not null references public.po(id) on delete cascade,
  rev         int not null,
  line_id     uuid,                     -- null = header field
  item_no     numeric(8,2),
  field       text not null,
  old_value   text,
  new_value   text,
  reason      text,
  changed_by  uuid default auth.uid(),
  changed_at  timestamptz not null default now()
);
create index po_change_log_po on public.po_change_log(po_id, changed_at desc);
create index po_change_log_org on public.po_change_log(org_id);

alter table public.po_change_log enable row level security;
revoke all on public.po_change_log from anon;
revoke insert, update, delete, truncate on public.po_change_log from authenticated;
create policy org_wall on public.po_change_log as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
-- Read only when the order itself is visible; nobody writes directly (triggers below).
create policy read on public.po_change_log for select to authenticated
  using (public.is_org_member(org_id) and exists (select 1 from public.po o where o.id = po_id));

-- Header changes
create or replace function public.po_change_track() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text; o text; n text;
  f text[] := array['title','vendor_id','currency','incoterms','delivery_place','delivery_date','retention_pct','advance_pct',
                    'budget_item','bidding_type','sole_reason','remarks','status','rev','is_blanket','project_id'];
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
drop trigger if exists po_change_track on public.po;
create trigger po_change_track after update on public.po for each row execute function public.po_change_track();

-- Line changes while the order is in a revision (rev > 0)
create or replace function public.po_line_change_track() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text; o text; n text; p record;
  f text[] := array['description','qty','unit','unit_price','vat_pct','ros_date','cost_code','deleted'];
  jo jsonb; jn jsonb := to_jsonb(new);
begin
  select id, org_id, rev, revision_reason into p from po where id = new.po_id;
  if p.id is null or coalesce(p.rev, 0) = 0 then return new; end if;
  if tg_op = 'INSERT' then
    insert into po_change_log(org_id, po_id, rev, line_id, item_no, field, old_value, new_value, reason)
    values (p.org_id, p.id, p.rev, new.id, new.item_no, 'line_added', null,
            concat_ws(' · ', new.description, new.qty::text || ' ' || coalesce(new.unit, ''), new.unit_price::text), p.revision_reason);
    return new;
  end if;
  jo := to_jsonb(old);
  foreach k in array f loop
    o := jo ->> k; n := jn ->> k;
    if o is distinct from n then
      insert into po_change_log(org_id, po_id, rev, line_id, item_no, field, old_value, new_value, reason)
      values (p.org_id, p.id, p.rev, new.id, new.item_no, k, o, n, p.revision_reason);
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.po_line_change_track() from public, anon, authenticated;
drop trigger if exists po_line_change_track on public.po_lines;
create trigger po_line_change_track after insert or update on public.po_lines for each row execute function public.po_line_change_track();

insert into ops.schema_versions(version) values ('0082_po_change_log') on conflict do nothing;
