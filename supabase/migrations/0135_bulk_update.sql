-- Bulk update from a spreadsheet: the differences are kept as a draft, applied in steps, and can be taken back.
-- Everything runs with the rights of the person who does it: row walls, action permissions and record locks stay in force.
insert into public.permissions(key, module, name_en, name_tr) values
  ('core.bulk_update.run', 'core', 'Update many records from Excel, and undo it', 'Excel''den toplu güncelleme yap ve geri al')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'core.bulk_update.run' from public.access_profiles p where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- The only tables and columns that can be changed this way. Bank details, statuses, approvals and amounts under approval are left out on purpose.
create or replace function public.bulk_target(p_target text) returns jsonb
language sql immutable set search_path = public as $$
  select case p_target
    when 'vendors' then '{"table":"vendors","key":"id","perm":"procurement.vendors.change","cols":["legal_name","contact_name","email","phone","website","address","city","country","payment_terms","notes"]}'
    when 'employees' then '{"table":"hr_employees","key":"id","perm":"hr.employees.change","cols":["title","manager_id","email","phone","position_code","annual_leave_days","note"]}'
    when 'equipment' then '{"table":"eq_assets","key":"id","perm":"equipment.eq_assets.change","cols":["name","make","model","year","serial_no","plate","capacity","yard","location","rate_hour","rate_standby_hour","rate_day","rate_month","note"]}'
    when 'stock_codes' then '{"table":"stock_codes","key":"code","perm":"anaveri.stock_codes.change","cols":["description","unit","min_stock_qty","size_info","color","supplier_part_no"]}'
    when 'order_dates' then '{"table":"po_lines","key":"id","perm":"procurement.po.change","cols":["current_eta","confirmed_eta","current_supply_days"]}'
    when 'activities' then '{"table":"pl_activities","key":"id","perm":"saha.pl_schedules.change","cols":["start_date","finish_date","progress","responsible"]}'
  end::jsonb;
$$;
create or replace function public.bulk_allowed(p_org uuid, p_target text) returns boolean
language sql stable set search_path = public as $$
  select coalesce(has_perm(p_org, 'core.bulk_update.run') and has_perm(p_org, bulk_target(p_target)->>'perm'), false);
$$;

create table public.bulk_updates (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  target         text not null check (public.bulk_target(target) is not null),
  file_name      text check (length(file_name) <= 200),
  status         text not null default 'draft' check (status in ('draft', 'applying', 'applied', 'undoing', 'undone')),
  with_conflicts boolean not null default false,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  applied_at     timestamptz,
  undone_by      uuid references auth.users(id) on delete set null,
  undone_at      timestamptz,
  unique (org_id, id)
);
create index bulk_updates_org on public.bulk_updates(org_id, created_at desc);
create index bulk_updates_created_by on public.bulk_updates(created_by);
create index bulk_updates_undone_by on public.bulk_updates(undone_by);
create table public.bulk_update_rows (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null default public.current_org() references public.organizations(id),
  update_id uuid not null,
  n         int not null,
  record_id text not null,
  label     text not null check (length(label) <= 300),
  before    jsonb not null,
  after     jsonb not null,
  conflict  boolean not null default false,        -- somebody changed the record after the file was downloaded
  state     text not null default 'pending' check (state in ('pending', 'done', 'skipped', 'failed', 'undone', 'kept')),
  message   text,
  unique (update_id, record_id),
  foreign key (org_id, update_id) references public.bulk_updates(org_id, id) on delete cascade
);
create index bulk_update_rows_parent on public.bulk_update_rows(org_id, update_id, n);

do $$ declare t text; begin
  foreach t in array array['bulk_updates', 'bulk_update_rows'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke update on public.%I from authenticated', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy ext_wall on public.%I as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()))', t);
  end loop; end $$;
-- What was changed can never be rewritten, only its state moves on.
grant update (status, with_conflicts, applied_at, undone_by, undone_at) on public.bulk_updates to authenticated;
grant update (state, message) on public.bulk_update_rows to authenticated;
create policy read on public.bulk_updates for select to authenticated using (public.bulk_allowed(org_id, target));
create policy add on public.bulk_updates for insert to authenticated with check (public.bulk_allowed(org_id, target) and created_by = (select auth.uid()) and status = 'draft');
create policy change on public.bulk_updates for update to authenticated using (public.bulk_allowed(org_id, target)) with check (public.bulk_allowed(org_id, target));
create policy remove on public.bulk_updates for delete to authenticated using (status = 'draft' and created_by = (select auth.uid()));
create policy read on public.bulk_update_rows for select to authenticated using (exists (select 1 from public.bulk_updates b where b.id = update_id));
create policy add on public.bulk_update_rows for insert to authenticated with check (exists (select 1 from public.bulk_updates b where b.id = update_id and b.status = 'draft' and b.created_by = (select auth.uid())));
create policy change on public.bulk_update_rows for update to authenticated using (exists (select 1 from public.bulk_updates b where b.id = update_id)) with check (true);

-- Keeps the differences. p_rows: [{"id", "label", "after": {column: value}, "conflict"}]. The old values are read here, not taken from the caller.
create or replace function public.bulk_draft(p_target text, p_file text, p_rows jsonb) returns uuid
language plpgsql set search_path = public as $$
declare t jsonb := bulk_target(p_target); cols text; r record; v_id uuid; cur jsonb; aft jsonb; bef jsonb; i int := 0;
begin
  if t is null or not bulk_allowed(current_org(), p_target) then raise exception 'not authorized' using errcode = '42501'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'At most 2000 records can be changed at once'; end if;
  -- Only the listed columns are read: the price of an order line, for example, is closed to direct reading.
  select string_agg(format('%L, x.%I', c, c), ', ') into cols from jsonb_array_elements_text(t->'cols') c;
  delete from bulk_updates where created_by = auth.uid() and status = 'draft';
  insert into bulk_updates(target, file_name) values (p_target, left(p_file, 200)) returning id into v_id;
  for r in select e->>'id' rid, e->>'label' label, e->'after' a, coalesce((e->>'conflict')::boolean, false) c from jsonb_array_elements(p_rows) with ordinality x(e, o) order by o loop
    if exists (select 1 from jsonb_object_keys(r.a) k where not t->'cols' ? k) then raise exception 'not authorized' using errcode = '42501'; end if;
    execute format('select jsonb_build_object(%3$s), to_jsonb(jsonb_populate_record(null::public.%1$I, $2)) from public.%1$I x where x.%2$I::text = $1', t->>'table', t->>'key', cols) into cur, aft using r.rid, r.a;
    if cur is null then raise exception 'Record not found: %', r.label; end if;
    select jsonb_object_agg(k, cur->k), jsonb_object_agg(k, aft->k) into bef, aft from jsonb_object_keys(r.a) k where cur->k is distinct from aft->k;
    continue when aft is null;
    i := i + 1;
    insert into bulk_update_rows(update_id, n, record_id, label, before, after, conflict) values (v_id, i, r.rid, left(coalesce(r.label, r.rid), 300), bef, aft, r.c);
  end loop;
  if i = 0 then delete from bulk_updates where id = v_id; return null; end if;
  return v_id;
end $$;

-- Applies (or takes back) the next p_limit records and returns how many are left. A record that somebody changed in between is left alone.
create or replace function public.bulk_step(p_id uuid, p_undo boolean default false, p_with_conflicts boolean default false, p_limit int default 200) returns int
language plpgsql set search_path = public as $$
declare b bulk_updates%rowtype; t jsonb; r record; cur jsonb; was jsonb; want jsonb; hit int; sets text; cols text; v_from text := case when p_undo then 'done' else 'pending' end; v_left int;
begin
  select * into b from bulk_updates where id = p_id for update;
  if not found then raise exception 'not authorized' using errcode = '42501'; end if;
  if b.status not in (case when p_undo then 'applied' else 'draft' end, case when p_undo then 'undoing' else 'applying' end) then raise exception 'This bulk update is already finished'; end if;
  t := bulk_target(b.target);
  select string_agg(format('%L, x.%I', c, c), ', ') into cols from jsonb_array_elements_text(t->'cols') c;
  if b.status = 'draft' then
    if b.created_by is distinct from auth.uid() then raise exception 'not authorized' using errcode = '42501'; end if;
    update bulk_updates set status = 'applying', with_conflicts = p_with_conflicts, applied_at = now() where id = p_id;
    if not p_with_conflicts then update bulk_update_rows set state = 'skipped' where update_id = p_id and conflict; end if;
  elsif b.status = 'applied' then
    update bulk_updates set status = 'undoing', undone_by = auth.uid(), undone_at = now() where id = p_id;
  end if;
  for r in select * from bulk_update_rows where update_id = p_id and state = v_from order by n limit greatest(1, least(p_limit, 500)) loop
    was := case when p_undo then r.after else r.before end; want := case when p_undo then r.before else r.after end;
    begin
      execute format('select jsonb_build_object(%s) from public.%I x where x.%I::text = $1', cols, t->>'table', t->>'key') into cur using r.record_id;
      if cur is null or exists (select 1 from jsonb_each(was) w where cur->w.key is distinct from w.value) then
        update bulk_update_rows set state = case when p_undo then 'kept' else 'skipped' end where id = r.id;
        continue;
      end if;
      select string_agg(format('%1$I = (jsonb_populate_record(null::public.%2$I, $2)).%1$I', k, t->>'table'), ', ') into sets from jsonb_object_keys(want) k where t->'cols' ? k;
      execute format('update public.%I x set %s where x.%I::text = $1', t->>'table', sets, t->>'key') using r.record_id, want;
      get diagnostics hit = row_count;
      if hit <> 1 then raise exception 'not authorized' using errcode = '42501'; end if;
      update bulk_update_rows set state = case when p_undo then 'undone' else 'done' end, message = null where id = r.id;
    exception when others then
      update bulk_update_rows set state = case when p_undo then 'kept' else 'failed' end, message = left(sqlerrm, 500) where id = r.id;
    end;
  end loop;
  select count(*) into v_left from bulk_update_rows where update_id = p_id and state = v_from;
  if v_left = 0 then
    update bulk_updates set status = case when p_undo then 'undone' else 'applied' end where id = p_id;
    perform audit_write(case when p_undo then 'bulk_undo' else 'bulk_update' end, 'bulk_updates:' || p_id, jsonb_build_object('target', b.target, 'file', b.file_name,
      'records', (select count(*) from bulk_update_rows where update_id = p_id and state = case when p_undo then 'undone' else 'done' end)));
  end if;
  return v_left;
end $$;
revoke all on function public.bulk_allowed(uuid, text), public.bulk_draft(text, text, jsonb), public.bulk_step(uuid, boolean, boolean, int) from public, anon;
grant execute on function public.bulk_allowed(uuid, text), public.bulk_draft(text, text, jsonb), public.bulk_step(uuid, boolean, boolean, int) to authenticated, service_role;

insert into ops.schema_versions(version) values ('0135_bulk_update') on conflict do nothing;
