-- Demo data of the 6-week work plan (0122): constraints checked by the responsible unit, promises of last week and this week.
-- Written in the name of the demo team (docs/organizasyon/EKIP.md). Re-runnable: rows a person has entered stay as they are.
with org as (select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid as id), a as (
  select a.id, a.org_id, abs(hashtext(a.code || s.project_id::text)) as h from pl_activities a join pl_schedules s on s.id = a.schedule_id join org on org.id = a.org_id
   where a.progress < 100 and a.start_date <= current_date + 42 and a.finish_date is not null
)
insert into pl_constraints(org_id, activity_id, kind, status, note, updated_by)
select a.org_id, a.id, k.kind, x.status, case when x.status <> 'clear' then k.note end, e.id
  from a cross join (values ('drawing', 'MT-02', 1, 'Son revizyon onay bekliyor'), ('permit', 'ISG-01', 7, 'İş izni başvurusu hazırlanıyor'), ('equipment', 'MAK-01', 31, 'Vinç başka şantiyede, dönüş günü bekleniyor'), ('crew', 'INS-SS1', 101, 'Taşeron ekip sayısı eksik')) k(kind, code, d, note)
  join hr_employees e on e.org_id = a.org_id and e.position_code = k.code
  cross join lateral (select case when (a.h / k.d) % 10 < 7 then 'clear' when (a.h / k.d) % 10 < 9 then 'open' end as status) x
 where x.status is not null   -- one in ten stays "not checked"
on conflict (activity_id, kind) do nothing;

-- Promises: only work with six clear constraints; last week's target sits just below or above what was reached.
insert into pl_commitments(org_id, activity_id, week_start, target_pct, miss_reason, created_by)
select a.org_id, a.id, w.week, least(100, case when w.last then greatest(1, a.progress + case when h % 4 = 0 then 5 else 0 end) else a.progress + 3 + h % 5 end),
       case when w.last and h % 4 = 0 and a.progress <= 95 then (array['crew', 'weather', 'material'])[1 + h % 3] end, e.id
  from (select a.*, abs(hashtext(a.code || a.schedule_id::text)) as h from pl_activities a where a.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and a.progress > 0 and a.progress < 100) a
  join hr_employees e on e.org_id = a.org_id and e.position_code = 'PL-01'
  cross join (values (date_trunc('week', current_date)::date - 7, true), (date_trunc('week', current_date)::date, false)) w(week, last)
 where (select count(*) from pl_constraint_state(a.schedule_id) s where s.activity_id = a.id and s.status = 'clear') = 6
on conflict (activity_id, week_start) do nothing;
