-- 0128: records made on the phone without a connection. The phone gives every record its own id and may send it more than once
-- (the answer can get lost on the way); the same id is written once and always answers with the same result.
-- Everything runs with the caller's own rights: row security, permissions and the stock guards still decide.
create table public.field_submissions (
  id          uuid primary key,                                        -- given by the phone
  org_id      uuid not null default public.current_org() references public.organizations(id),
  user_id     uuid not null default auth.uid(),
  kind        text not null check (kind in ('daily', 'ncr', 'receipt')),
  record_id   uuid,
  result      jsonb not null default '{}',
  captured_at timestamptz not null,                                    -- when it was saved on the phone
  created_at  timestamptz not null default now()
);
create index field_submissions_org on public.field_submissions(org_id, created_at desc);
alter table public.field_submissions enable row level security;
revoke all on public.field_submissions from anon;
revoke update, delete on public.field_submissions from authenticated;
create policy org_wall on public.field_submissions as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy ext_wall on public.field_submissions as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()));
create policy own_read on public.field_submissions for select to authenticated using (user_id = (select auth.uid()));
create policy own_add on public.field_submissions for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_active()));

-- What the phone keeps to work without a connection: only what this person may record, only what they may see.
create or replace function public.field_start() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_org uuid := current_org(); v_today date := (now() at time zone 'Europe/Istanbul')::date; d boolean; c boolean; n boolean; r boolean;
begin
  if core_is_external() then return jsonb_build_object('me', auth.uid(), 'can', '{}'::jsonb); end if;
  d := has_perm(v_org, 'saha.daily_reports.create'); c := has_perm(v_org, 'saha.timesheets.create');
  n := has_perm(v_org, 'qaqc.ncr.create'); r := has_perm(v_org, 'warehouse.stock_docs.create');
  return jsonb_build_object(
    'me', auth.uid(),
    'can', jsonb_build_object('daily', d, 'crews', c, 'ncr', n, 'receipt', r),
    'projects', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', job_no, 'name', name) order by job_no), '[]') from projects where is_active and (d or n)),
    -- crews of the last 14 days with their latest head count, as a starting point
    'crews', (select coalesce(jsonb_agg(jsonb_build_object('p', project_id, 'crew', crew, 'trade', trade, 'n', headcount) order by crew), '[]') from (
        select distinct on (project_id, crew) project_id, crew, trade, headcount from timesheets
         where d and c and work_date between v_today - 14 and v_today order by project_id, crew, work_date desc) t),
    'places', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'p', l.project_id, 'code', l.code, 'name', l.name, 'qr', l.qr_token) order by l.code), '[]')
        from site_locations l join projects p on p.id = l.project_id and p.is_active where n),
    'warehouses', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name) order by w.name), '[]') from warehouses w where r
        and (not exists (select 1 from warehouse_users u where u.warehouse_id = w.id) or is_org_admin(v_org) or exists (select 1 from warehouse_users u where u.warehouse_id = w.id and u.user_id = auth.uid()))),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'no', i.inv_no, 'name', i.description, 'unit', i.unit, 'open', i.qty - coalesce(m.q, 0), 'po', o.number,
          'codes', array_remove(array[i.item_code, i.stock_code, i.tag_no, i.supplier_part_no, i.third_party_code], null)) order by i.inv_no desc), '[]')
        from inventory_items i join po o on o.id = i.po_id
        left join (select s.inventory_item_id, sum(s.qty) q from stock_moves s join stock_docs k on k.id = s.doc_id where r and k.doc_type = 'receipt' and k.status <> 'declined' group by 1) m on m.inventory_item_id = i.id
       where r and i.qty > coalesce(m.q, 0)));
end $$;

create or replace function public.field_submit(p_id uuid, p_kind text, p_data jsonb, p_captured timestamptz) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v_org uuid := current_org(); v_prev field_submissions; v_day date := least((p_captured at time zone 'Europe/Istanbul')::date, (now() at time zone 'Europe/Istanbul')::date);
  v_id uuid; v_no text; v_link text; v_name text; v_note text := ''; v_project uuid := (p_data->>'project')::uuid; v_text text := nullif(btrim(p_data->>'text'), '');
  v_place text; v_loc site_locations; v_rep daily_reports; v_item record; v_open numeric; v_count numeric; v_expected numeric; v_take numeric; v_wh uuid; v_uosd uuid; v_type text := case p_kind when 'daily' then 'daily_report' when 'receipt' then 'stock_doc' else p_kind end; c record; n_skip int := 0;
begin
  if auth.uid() is null or v_org is null or not is_active() or core_is_external() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('field:' || p_id::text, 0));
  select * into v_prev from field_submissions where id = p_id;
  if found then return v_prev.result; end if;
  select coalesce(nullif(btrim(concat_ws(' ', first_name, last_name)), ''), email) into v_name from profiles where id = auth.uid();

  if p_kind = 'daily' then
    if not has_perm(v_org, 'saha.daily_reports.create', null, v_project) then raise exception 'You are not authorised' using errcode = '42501'; end if;
    v_day := coalesce(least((p_data->>'date')::date, v_day), v_day);
    select * into v_rep from daily_reports where project_id = v_project and report_date = v_day;
    if v_rep.id is null then
      insert into daily_reports(project_id, report_date, weather, temp_min, temp_max, work_stopped_hours, work_done)
        values (v_project, v_day, nullif(p_data->>'weather', ''), (p_data->>'min')::numeric, (p_data->>'max')::numeric, coalesce((p_data->>'stopped')::numeric, 0), v_text) returning id into v_id;
    elsif coalesce((p_data->>'append')::boolean, false) then
      if v_rep.status <> 'draft' then raise exception 'PHONE: the report of this day has already been sent. Open it at the desk to change it.'; end if;
      update daily_reports set work_done = concat_ws(E'\n', nullif(work_done, ''), v_text), weather = coalesce(weather, nullif(p_data->>'weather', '')) where id = v_rep.id returning id into v_id;
      if v_id is null then raise exception 'You are not authorised' using errcode = '42501'; end if;
    else
      raise exception 'PHONE: this site already has a report for this day.' using errcode = 'PH001';
    end if;
    -- A crew that already has a timesheet on that day keeps it.
    for c in select btrim(x.crew) crew, nullif(x.trade, '') trade, x.n from jsonb_to_recordset(coalesce(p_data->'crews', '[]')) as x(crew text, trade text, n int) where x.n > 0 loop
      if exists (select 1 from timesheets where project_id = v_project and work_date = v_day and crew = c.crew) then n_skip := n_skip + 1; continue; end if;
      insert into timesheets(project_id, work_date, crew, trade, headcount, hours) values (v_project, v_day, c.crew, c.trade, c.n, coalesce((p_data->>'hours')::numeric, 8));
    end loop;
    v_link := '/app/site/daily/' || v_id; v_note := case when n_skip > 0 then 'crews_kept' else '' end;

  elsif p_kind = 'ncr' then
    if v_text is null then raise exception 'PHONE: write what is wrong.'; end if;
    v_place := nullif(btrim(p_data->>'place'), '');
    if p_data->>'location' is not null then
      select * into v_loc from site_locations where id = (p_data->>'location')::uuid;
      if v_loc.id is null then raise exception 'PHONE: this location no longer exists. Choose another one.'; end if;
      v_project := v_loc.project_id; v_place := v_loc.code || ' · ' || v_loc.name;
    end if;
    if v_project is null or v_place is null then raise exception 'PHONE: choose the location.'; end if;
    insert into ncr(project_id, location_id, location, number, status, severity, title, description, raised_by)
      values (v_project, v_loc.id, v_place, 'NCR-' || to_char(now() at time zone 'Europe/Istanbul', 'YYYY') || '-0001', 'draft',
        case when p_data->>'severity' in ('major', 'critical') then p_data->>'severity' else 'minor' end, left(split_part(v_text, E'\n', 1), 120), v_text, v_name) returning id, number into v_id, v_no;
    insert into ncr_entries(ncr_id, kind, body) values (v_id, 'text', v_text);
    v_link := '/app/site/ncr/' || v_id;

  elsif p_kind = 'receipt' then
    v_wh := (p_data->>'warehouse')::uuid; v_count := (p_data->>'count')::numeric; v_expected := (p_data->>'expected')::numeric;
    if not has_perm(v_org, 'warehouse.stock_docs.create') then raise exception 'You are not authorised' using errcode = '42501'; end if;
    if v_count is null or v_count < 0 or coalesce(v_expected, 0) < 0 or (v_count = 0 and coalesce(v_expected, 0) = 0) then raise exception 'PHONE: enter the quantity that arrived.'; end if;
    if v_wh is null then raise exception 'PHONE: choose the warehouse.'; end if;
    if exists (select 1 from warehouse_users where warehouse_id = v_wh) and not is_org_admin(v_org)
       and not exists (select 1 from warehouse_users where warehouse_id = v_wh and user_id = auth.uid()) then raise exception 'PHONE: you are not authorised for this warehouse.' using errcode = 'PH002'; end if;
    perform pg_advisory_xact_lock(hashtextextended('field-item:' || (p_data->>'item'), 0)); -- the stock guard on the line has its own lock
    select id, qty, project_id, vendor_id into v_item from inventory_items where id = (p_data->>'item')::uuid;
    if v_item.id is null then raise exception 'PHONE: this material was not found.'; end if;
    select v_item.qty - coalesce(sum(m.qty), 0) into v_open from stock_moves m join stock_docs d on d.id = m.doc_id where m.inventory_item_id = v_item.id and d.doc_type = 'receipt' and d.status <> 'declined';
    -- Someone received the same item after the phone last saw the order: the excess would be a false one.
    if v_count > v_open and v_open < coalesce((p_data->>'open')::numeric, v_open) then raise exception 'PHONE: % of this item is still open on the order; someone else received some meanwhile. Check the quantity.', trim_scale(v_open); end if;
    v_take := least(v_count, greatest(v_open, 0));
    if v_take > 0 then
      insert into stock_docs(doc_type, number, doc_date, date_reason, warehouse_id, project_id, vendor_id, delivery_note_no, truck_no, received_by)
        values ('receipt', 'GR-00001', v_day, case when v_day < (now() at time zone 'Europe/Istanbul')::date then 'Recorded on the phone without a connection' end, v_wh, v_item.project_id, v_item.vendor_id,
          nullif(btrim(p_data->>'note'), ''), nullif(btrim(p_data->>'truck'), ''), v_name) returning id, number into v_id, v_no;
      insert into stock_moves(doc_id, inventory_item_id, warehouse_id, qty) values (v_id, v_item.id, v_wh, v_take);
    end if;
    if v_count > v_take or v_expected > v_count then
      insert into uosd(number, receipt_id, opened_by, opening_date, notes) values ('UOSD-00001', v_id, v_name, v_day, nullif(btrim(p_data->>'note'), '')) returning id into v_uosd;
      if v_count > v_take then insert into uosd_items(uosd_id, inventory_item_id, uosd_type, qty) values (v_uosd, v_item.id, 'over', v_count - v_take); end if;
      if v_expected > v_count then insert into uosd_items(uosd_id, inventory_item_id, uosd_type, qty) values (v_uosd, v_item.id, 'short', v_expected - v_count); end if;
      v_note := case when v_count > v_take then 'over' else 'short' end;
      v_type := case when v_id is null then 'uosd' else 'stock_doc' end;
    end if;
    v_link := case when v_id is null then '/app/warehouse/uosd/' || v_uosd else '/app/warehouse/' || v_id end;
    v_id := coalesce(v_id, v_uosd); -- nothing was left on the order: the photo goes on the excess record
  else
    raise exception 'Unknown record type' using errcode = '22023';
  end if;

  insert into field_submissions(id, kind, record_id, captured_at, result) values (p_id, p_kind, v_id, p_captured,
    jsonb_build_object('record', v_id, 'type', v_type, 'number', v_no, 'link', v_link, 'note', v_note, 'org', v_org)) returning result into v_prev.result;
  return v_prev.result;
end $$;

-- A photo of a sent record. The file is in storage under the record; the same file is listed once.
create or replace function public.field_photo(p_id uuid, p_path text, p_size bigint) returns void
language plpgsql security invoker set search_path = public as $$
declare s field_submissions; v_type text; v_att uuid; v_dir text;
begin
  perform pg_advisory_xact_lock(hashtextextended('field:' || p_id::text, 0));
  select * into s from field_submissions where id = p_id and user_id = auth.uid();
  if s.id is null or s.record_id is null or s.result->>'type' not in ('ncr', 'stock_doc', 'uosd') then raise exception 'PHONE: the record of this photo was not found.'; end if;
  v_type := s.result->>'type';
  v_dir := s.org_id || '/' || v_type || '/' || s.record_id || '/';
  if left(p_path, length(v_dir)) <> v_dir or p_path like '%..%' then raise exception 'Invalid file path' using errcode = '22023'; end if;
  if exists (select 1 from attachments where storage_path = p_path) then return; end if;
  insert into attachments(doc_type, doc_id, category, file_name, storage_path, size_bytes, uploaded_by)
    values (v_type, s.record_id, case v_type when 'ncr' then 'evidence' when 'stock_doc' then 'delivery_photo' else 'general' end, substr(p_path, length(v_dir) + 1), p_path, p_size, auth.uid()) returning id into v_att;
  if s.kind = 'ncr' then insert into ncr_entries(ncr_id, kind, attachment_id, meta) values (s.record_id, 'photo', v_att, '{"mime":"image/jpeg","category":"evidence"}'); end if;
end $$;

revoke all on function public.field_start(), public.field_submit(uuid, text, jsonb, timestamptz), public.field_photo(uuid, text, bigint) from public, anon;
grant execute on function public.field_start(), public.field_submit(uuid, text, jsonb, timestamptz), public.field_photo(uuid, text, bigint) to authenticated;

insert into ops.schema_versions(version) values ('0128_phone_records') on conflict do nothing;
