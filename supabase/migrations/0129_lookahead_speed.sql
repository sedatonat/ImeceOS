-- 0129: the 6-week work plan opened slowly: the names of the people were looked up again for every activity. Now once.
create or replace function public.pl_lookahead(p_schedule uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  with st as materialized (select * from pl_constraint_state(p_schedule)), who as materialized (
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

insert into ops.schema_versions(version) values ('0129_lookahead_speed') on conflict do nothing;
