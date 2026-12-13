-- 0039 · Named actions enforced in the database, standard profile, invitees join, work log and overview.
-- Every record action is tied to a named permission; everyone gets the standard profile, an admin removes per person.

create temporary table _act(t text primary key, module text, tr text, en text) on commit preserve rows;
insert into _act values
  ('mr','procurement','Talep (MR)','Request'), ('rfq','procurement','Teklif talebi (RFQ)','Request for quotation'),
  ('po','procurement','Sipariş (PO)','Purchase order'), ('vendors','procurement','Tedarikçi','Vendor'),
  ('shipments','logistics','Sevkiyat','Shipment'),
  ('stock_docs','warehouse','Ambar belgesi','Stock document'), ('inventory_items','warehouse','Envanter kalemi','Inventory item'),
  ('warehouses','warehouse','Ambar','Warehouse'), ('cycle_counts','warehouse','Sayım','Cycle count'),
  ('ncr','qaqc','Uygunsuzluk (NCR)','NCR'), ('inspection_requests','qaqc','Muayene talebi','Inspection request'),
  ('qc_inspections','qaqc','Muayene','Inspection'), ('qc_punch','qaqc','Punch','Punch item'),
  ('qc_certificates','qaqc','Teslim sertifikası','Certificate'), ('qc_itps','qaqc','Kalite planı (ITP)','ITP'),
  ('hse_events','hse','İSG olayı','HSE event'), ('work_permits','hse','Çalışma izni','Work permit'), ('walkdowns','hse','Saha yürüyüşü','Walkdown'),
  ('daily_reports','saha','Günlük rapor','Daily report'), ('timesheets','saha','Puantaj','Timesheet'),
  ('equipment','equipment','Ekipman (eski liste)','Equipment (legacy)'), ('eq_assets','equipment','Makina','Asset'),
  ('eq_requests','equipment','Makina talebi','Equipment request'), ('eq_work_orders','equipment','Bakım iş emri','Work order'),
  ('invoices','maliyet','Fatura','Invoice'), ('hakedis','maliyet','Hakediş','Progress payment'),
  ('fin_budget_changes','maliyet','Bütçe değişikliği','Budget change'), ('fin_direct_costs','maliyet','Doğrudan maliyet','Direct cost'),
  ('dc_documents','dokuman','Doküman','Document'), ('dc_mail','dokuman','Yazışma','Correspondence'), ('dc_reviews','dokuman','İnceleme akışı','Review'),
  ('tm_items','gorev','Görev','Task'), ('projects','anaveri','Proje','Project');

insert into public.permissions(key, module, name_en, name_tr)
  select module || '.' || t || '.' || v.a, module, en || ': ' || v.en2, tr || ': ' || v.tr2
  from _act cross join (values ('create','create','oluştur'), ('change','change','değiştir'), ('delete','delete','sil')) v(a, en2, tr2)
on conflict (key) do update set name_en = excluded.name_en, name_tr = excluded.name_tr;
insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.mr_approvals.decide','procurement','Request: approve or reject','Talep: onayla / reddet'),
  ('procurement.po_approvals.decide','procurement','Order: approve or reject','Sipariş: onayla / reddet'),
  ('warehouse.stock_doc_approvals.decide','warehouse','Stock document: approve or reject','Ambar belgesi: onayla / reddet'),
  ('core.work.view','core','See open work overview','İş takibini gör')
on conflict (key) do nothing;

-- Only what a person does directly is checked; follow-on writes made by the database itself are not.
create or replace function public.core_check_action() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); v_key text; v_org uuid;
begin
  if auth.uid() is not null and pg_trigger_depth() = 1 then
    v_key := tg_argv[0] || '.' || tg_table_name || '.' || coalesce(tg_argv[1], case tg_op when 'INSERT' then 'create' when 'UPDATE' then 'change' else 'delete' end);
    v_org := coalesce((r->>'tenant_id')::uuid, (r->>'org_id')::uuid, current_org());
    if not has_perm(v_org, v_key, null, (r->>'project_id')::uuid) then
      raise exception 'Yetkiniz yok: % (%)', (select name_tr from permissions where key = v_key), v_key using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
do $$ declare a record; begin
  for a in select * from _act loop
    execute format('create trigger ac_perm before insert or update or delete on public.%I for each row execute function public.core_check_action(%L)', a.t, a.module);
  end loop;
end $$;
create trigger ac_perm before update of decision on public.mr_approvals for each row when (old.decision is distinct from new.decision) execute function public.core_check_action('procurement', 'decide');
create trigger ac_perm before update of decision on public.po_approvals for each row when (old.decision is distinct from new.decision) execute function public.core_check_action('procurement', 'decide');
create trigger ac_perm before update of decision on public.stock_doc_approvals for each row when (old.decision is distinct from new.decision) execute function public.core_check_action('warehouse', 'decide');

-- ───────────── Standard profile: everything above; remove per person where needed ─────────────
create or replace function public.core_standard_profile(p_org uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from access_profiles where org_id = p_org and code = 'standard';
  if v is null then
    insert into access_profiles(org_id, code, name) values (p_org, 'standard', 'Standart') returning id into v;
    insert into profile_permissions(org_id, profile_id, permission)
      select p_org, v, key from permissions where module <> 'core' and (key ~ '\.(create|change|delete|decide)$');
  end if;
  return v;
end $$;
revoke all on function public.core_standard_profile(uuid) from public, anon, authenticated;

create or replace function public.core_give_standard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'member' then
    insert into member_profiles(org_id, member_id, profile_id) values (new.org_id, new.id, core_standard_profile(new.org_id)) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger org_members_standard after insert on public.org_members for each row execute function public.core_give_standard();

insert into public.member_profiles(org_id, member_id, profile_id)
  select m.org_id, m.id, public.core_standard_profile(m.org_id) from public.org_members m where m.kind = 'member'
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select org_id, id, 'core.work.view' from public.access_profiles where is_system and code = 'org_admin'
on conflict do nothing;

-- All rules for one person in one call (the screen asks "what can they do, and why?").
create or replace function public.explain_all(p_org uuid, p_user uuid)
returns table(key text, module text, name_tr text, allowed boolean, reason text, detail text)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_user is distinct from auth.uid() and not has_perm(p_org, 'core.access.view') then raise exception 'not allowed' using errcode = '42501'; end if;
  return query select p.key, p.module, p.name_tr, d.allowed, d.reason, d.detail
    from permissions p cross join lateral _decide(p_user, p_org, p.key, null, null) d order by p.module, p.key;
end $$;

-- ───────────── Invited people join the inviting organisation ─────────────
create or replace function public.core_invite_joins() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'ACCEPTED' and new.accepted_user is not null then
    insert into org_members(org_id, user_id) values (new.tenant_id, new.accepted_user) on conflict (org_id, user_id) do nothing;
  end if;
  return null;
end $$;
create trigger user_invites_join after insert or update of status on public.user_invites for each row execute function public.core_invite_joins();

-- ───────────── Work log: every status change of a record (follows work, not people) ─────────────
create or replace function public.core_log_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(new); v_org uuid := coalesce((r->>'tenant_id')::uuid, (r->>'org_id')::uuid);
begin
  if v_org is not null and (tg_op = 'INSERT' or to_jsonb(old)->>'status' is distinct from r->>'status') then
    insert into work_events(org_id, actor, record_type, record_id, event, detail)
    values (v_org, auth.uid(), tg_table_name, r->>'id', 'status', jsonb_build_object('status', r->>'status', 'number', coalesce(r->>'number', r->>'key', r->>'scn', r->>'invoice_no')));
  end if;
  return null;
end $$;
create index work_events_record on public.work_events(record_type, record_id, at desc);
do $$ declare a record; begin
  for a in select * from _act where exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = _act.t and c.column_name = 'status')
      and t not in ('vendors', 'eq_assets', 'equipment', 'dc_documents') loop
    execute format('create trigger zz_log_status after insert or update on public.%I for each row execute function public.core_log_status()', a.t);
  end loop;
end $$;

-- Open work per record type and status, with the longest waiting time. Row rules of the caller apply.
create or replace function public.work_overview()
returns table(record_type text, module text, label text, status text, n bigint, oldest_days int)
language plpgsql stable set search_path = public as $$
declare a record;
begin
  if not has_perm(current_org(), 'core.work.view') then raise exception 'not allowed' using errcode = '42501'; end if;
  for a in select * from (values
      ('mr','procurement','Talep (MR)'), ('rfq','procurement','Teklif talebi'), ('po','procurement','Sipariş'), ('shipments','logistics','Sevkiyat'),
      ('stock_docs','warehouse','Ambar belgesi'), ('cycle_counts','warehouse','Sayım'), ('ncr','qaqc','NCR'), ('qc_inspections','qaqc','Muayene'),
      ('qc_punch','qaqc','Punch'), ('qc_certificates','qaqc','Sertifika'), ('qc_itps','qaqc','ITP'), ('hse_events','hse','İSG olayı'),
      ('work_permits','hse','Çalışma izni'), ('walkdowns','hse','Saha yürüyüşü'), ('eq_requests','equipment','Makina talebi'),
      ('eq_work_orders','equipment','İş emri'), ('invoices','maliyet','Fatura'), ('hakedis','maliyet','Hakediş'),
      ('fin_budget_changes','maliyet','Bütçe değişikliği'), ('dc_mail','dokuman','Yazışma'), ('dc_reviews','dokuman','İnceleme'), ('tm_items','gorev','Görev')) v(t, m, l) loop
    return query execute format($q$
      select %L::text, %L::text, %L::text, r.status::text, count(*),
        max(current_date - coalesce(e.at, (to_jsonb(r)->>'created_at')::timestamptz, now())::date)::int
      from public.%I r
      left join lateral (select at from public.work_events w where w.record_type = %L and w.record_id = r.id::text order by at desc limit 1) e on true
      where r.org_id = (select public.current_org())
        and lower(r.status::text) !~ '^(closed|done|completed|cancelled|void|rejected|paid|delivered|signed|resolved|approved|approved_notes|superseded|sent|terminated|fulfilled|received|posted|arrived)$'
      group by r.status
    $q$, a.t, a.m, a.l, a.t, a.t);
  end loop;
end $$;

drop table _act;
grant execute on function public.explain_all(uuid, uuid), public.work_overview() to authenticated;
