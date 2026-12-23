-- 0122: 6-week look-ahead. Six constraints per activity (material, drawing, permit, equipment, crew, previous work) and weekly commitments.
-- Material and previous work are worked out from the records (requisition lines of the same WPS code; predecessor links); a person can overrule them.
-- A constraint nobody has looked at is 'unchecked', never "clear". Only an activity with all six clear can be promised for a week.
insert into public.permissions(key, module, name_en, name_tr) values
  ('saha.pl_constraints.change', 'saha', 'Look-ahead: open and clear constraints', 'İş planı: kısıt aç ve kaldır'),
  ('saha.pl_commitments.change', 'saha', 'Look-ahead: promise work for a week', 'İş planı: haftalık söz ver')
on conflict (key) do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.profile_id, k from public.profile_permissions p cross join (values ('saha.pl_constraints.change'), ('saha.pl_commitments.change')) x(k)
   where p.permission = 'saha.pl_progress.create'
on conflict do nothing;

create table public.pl_constraints (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  activity_id  uuid not null references public.pl_activities(id) on delete cascade,
  kind         text not null check (kind in ('material', 'drawing', 'permit', 'equipment', 'crew', 'previous')),
  status       text not null check (status in ('clear', 'open', 'blocked')),
  note         text,
  updated_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now(),
  unique (activity_id, kind)
);
create table public.pl_commitments (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  activity_id  uuid not null references public.pl_activities(id) on delete cascade,
  week_start   date not null check (extract(isodow from week_start) = 1),
  target_pct   numeric(5,2) not null check (target_pct > 0 and target_pct <= 100),   -- cumulative progress promised by Sunday
  miss_reason  text check (miss_reason in ('material', 'drawing', 'permit', 'equipment', 'crew', 'previous', 'weather', 'other')),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (activity_id, week_start)
);
create index pl_commitments_week on public.pl_commitments(org_id, week_start);

do $$ declare t text; begin
  foreach t in array array['pl_constraints', 'pl_commitments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create index %I on public.%I(org_id)', t || '_org', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy ext_wall on public.%I as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()))', t);
    execute format('create trigger aa_fill_org before insert or update on public.%I for each row execute function public.core_fill_wall(''org_id'', ''activity_id:pl_activities:id'')', t);
    execute format('create policy read on public.%I for select to authenticated using (true)', t);
    execute format('create policy write on public.%I for all to authenticated using (public.has_perm(org_id, %L)) with check (public.has_perm(org_id, %L))', t, 'saha.' || t || '.change', 'saha.' || t || '.change');
  end loop;
end $$;

create or replace function public.pl_constraint_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_by := coalesce(auth.uid(), new.updated_by); new.updated_at := now(); new.note := nullif(btrim(new.note), '');
  return new;
end $$;
create trigger pl_constraint_touch before insert or update on public.pl_constraints for each row execute function public.pl_constraint_touch();

-- The six states of every activity of a schedule. `auto` = worked out from the records, nobody overruled it.
create or replace function public.pl_constraint_state(p_schedule uuid)
returns table(activity_id uuid, kind text, status text, auto boolean, n int, note text, updated_by uuid, updated_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with a as materialized (
    select a.id, a.wps_code, a.start_date, a.finish_date, s.project_id from pl_activities a join pl_schedules s on s.id = a.schedule_id where a.schedule_id = p_schedule and a.progress < 100
  ), ln as materialized (
    select l.wps_code, v.ros_date, count(*)::int as n from v_mr_line_status v join mr_lines l on l.id = v.mr_line_id join mr m on m.id = l.mr_id
     where m.project_id = (select project_id from pl_schedules where id = p_schedule) and l.wps_code is not null
       and v.stage in ('mr_approval', 'mr_approved', 'rfq', 'awarded', 'po_approval', 'ordered', 'shipped', 'qc_hold') group by 1, 2
  ), mat as (   -- lines of the same WPS code needed while the activity runs, up to six weeks ahead, and not in the warehouse yet
    select a.id, coalesce(sum(ln.n) filter (where ln.ros_date < current_date), 0)::int as late, coalesce(sum(ln.n), 0)::int as n
      from a left join ln on ln.wps_code = a.wps_code and ln.ros_date >= a.start_date - 14 and ln.ros_date <= least(a.finish_date, current_date + 42) group by a.id
  ), prev as (  -- FS waits for the finish; SS waits for the start; FF does not hold the start
    select a.id, count(p.id) filter (where (k.link_type = 'FS' and p.progress < 100) or (k.link_type = 'SS' and p.progress = 0))::int as n
      from a left join pl_links k on k.succ_id = a.id left join pl_activities p on p.id = k.pred_id group by a.id
  )
  select a.id, k.kind,
         coalesce(c.status, case k.kind when 'material' then case when a.wps_code is null then 'unchecked' when mat.late > 0 then 'blocked' when mat.n > 0 then 'open' else 'clear' end
                                        when 'previous' then case when prev.n > 0 then 'open' else 'clear' end else 'unchecked' end),
         c.id is null and k.kind in ('material', 'previous'),
         case k.kind when 'material' then mat.n when 'previous' then prev.n end, c.note, c.updated_by, c.updated_at
    from a cross join (values ('material'), ('drawing'), ('permit'), ('equipment'), ('crew'), ('previous')) k(kind)
    join mat on mat.id = a.id join prev on prev.id = a.id
    left join pl_constraints c on c.activity_id = a.id and c.kind = k.kind
$$;

create or replace function public.pl_commitment_guard() returns trigger
language plpgsql set search_path = public as $$
declare v_monday date := date_trunc('week', current_date)::date; a record;
begin
  if tg_op = 'DELETE' then
    if auth.uid() is not null and pg_trigger_depth() = 1 and old.week_start < v_monday then raise exception 'PLAN: a finished week cannot be changed.'; end if;
    return old;
  end if;
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    new.activity_id := old.activity_id; new.week_start := old.week_start; new.created_by := old.created_by; new.created_at := old.created_at;
    if new.target_pct is not distinct from old.target_pct then return new; end if;   -- only the reason changes
  else
    new.created_by := auth.uid();
  end if;
  if new.week_start < v_monday then raise exception 'PLAN: a finished week cannot be changed.'; end if;
  if new.week_start > v_monday + 35 then raise exception 'PLAN: only the next six weeks can be promised.'; end if;
  select schedule_id, progress into a from pl_activities where id = new.activity_id;
  if new.target_pct <= a.progress then raise exception 'PLAN: the promise must be above the progress of today.'; end if;
  if exists (select 1 from pl_constraint_state(a.schedule_id) s where s.activity_id = new.activity_id and s.status <> 'clear') then
    raise exception 'PLAN: clear all constraints before promising this work.';
  end if;
  return new;
end $$;
create trigger pl_commitment_guard before insert or update or delete on public.pl_commitments for each row execute function public.pl_commitment_guard();

-- Everything the page shows: unfinished activities that run in the next six weeks, their constraints, and the promises of the last 12 weeks.
create or replace function public.pl_lookahead(p_schedule uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  with st as materialized (select * from pl_constraint_state(p_schedule)), who as (
    select id, nullif(trim(concat_ws(' ', first_name, last_name)), '') as name from profiles where id in (select updated_by from st)
  )
  select jsonb_build_object(
    'activities', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'code', a.code, 'name', a.name, 'start', a.start_date, 'finish', a.finish_date, 'progress', a.progress, 'responsible', a.responsible, 'wps', a.wps_code,
        'c', (select jsonb_object_agg(s.kind, jsonb_strip_nulls(jsonb_build_object('s', s.status, 'auto', s.auto, 'n', s.n, 'note', s.note, 'at', s.updated_at, 'by', w.name))) from st s left join who w on w.id = s.updated_by where s.activity_id = a.id))
        order by a.finish_date, a.code)
      from pl_activities a where a.schedule_id = p_schedule and a.progress < 100 and a.start_date <= current_date + 42 and a.finish_date is not null), '[]'),
    'commitments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'activity', c.activity_id, 'code', a.code, 'name', a.name, 'week', c.week_start, 'target', c.target_pct, 'reason', c.miss_reason,
        'reached', (select max(p.pct) from pl_progress p where p.activity_id = c.activity_id and p.as_of <= c.week_start + 6)) order by c.week_start, a.code)
      from pl_commitments c join pl_activities a on a.id = c.activity_id where a.schedule_id = p_schedule and c.week_start >= date_trunc('week', current_date)::date - 84), '[]'))
$$;

revoke all on function public.pl_constraint_state(uuid), public.pl_lookahead(uuid), public.pl_constraint_touch(), public.pl_commitment_guard() from public, anon;
grant execute on function public.pl_constraint_state(uuid), public.pl_lookahead(uuid) to authenticated;

insert into ops.schema_versions(version) values ('0122_lookahead') on conflict do nothing;
