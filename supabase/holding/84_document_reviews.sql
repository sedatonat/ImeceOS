-- The sample document reviews had steps and tasks but no row per document, so the workflow pages were empty and no review could be answered.
-- One row for each step and document, read from what is already recorded: the step, the reviewer's task and the outcome of the document.
-- The consultant does not use the system; its answers were entered by document control (MT-03). Only adds rows, can be run again. Projects 10001 and 10002 are left alone.
insert into public.dc_wf_doc_steps (review_id, step_id, revision_id, status, outcome, assignees, date_in, date_due, original_due, completed_at, completed_by, org_id)
select r.id, s.id, d.revision_id,
       case s.status when 'done' then 'completed' when 'active' then 'in_progress' when 'skipped' then 'skipped' else 'not_started' end,
       case when s.status = 'done' then coalesce(t.decision, d.outcome, r.outcome) end,
       coalesce(t.people, '{}'), s.started_at, d2.due, d2.due, s.completed_at,
       case when s.status = 'done' then coalesce(t.people[1], (select e.user_id from public.hr_employees e where e.org_id = r.org_id and e.position_code = 'MT-03' limit 1)) end, r.org_id
  from public.dc_reviews r
  join public.projects p on p.id = r.project_id and coalesce(p.job_no, '') not in ('10001', '10002')
  join public.dc_review_docs d on d.review_id = r.id
  join public.dc_review_steps s on s.review_id = r.id
  left join lateral (select array_agg(distinct k.user_id) as people, max(k.decision) as decision from public.dc_review_tasks k where k.step_id = s.id and k.status in ('pending', 'done')) t on true
  cross join lateral (select case when s.status <> 'pending' then s.due_date end as due) d2   -- a step gets its date when it opens
 where r.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'
on conflict (step_id, revision_id) do nothing;

-- The teams had no members either: a review template that begins with the quality team found nobody, and a nonconformity given to a team reached no one.
-- The first person of each list leads the team.
insert into public.team_members (team_code, user_id, role, org_id)
select t.code, e.user_id, case when m.n = 1 then 'lead' else 'member' end, e.org_id
  from public.teams t
  cross join lateral (select case
      when t.code ~ '^AH-(20003|20005)-QC$' then array['KL-02', 'KL-01'] when t.code ~ '^AH-\d+-QC$' then array['KL-01', 'KL-02']
      when t.code ~ '^AH-\d+-SA$' then array['SA-01', 'SA-02', 'SA-03']
      when t.code ~ '^AH-(20003|20005)-SAHA$' then array['ALT-PM1', 'ALT-SS1'] when t.code = 'AH-20004-SAHA' then array['RU-MD', 'INS-SS1'] when t.code ~ '^AH-\d+-SAHA$' then array['INS-PM1', 'INS-SS1']
      when t.code = 'AH-BT' then array['BT-MD', 'BT-01', 'BT-02'] when t.code = 'AH-IK' then array['IK-MD', 'IK-01', 'IK-02'] when t.code = 'AH-LOJ' then array['LJ-MD', 'LJ-01', 'LJ-02']
      when t.code = 'AH-MALI' then array['MI-MD', 'MI-01', 'MI-02', 'MI-03'] when t.code = 'AH-PLAN' then array['PL-MD', 'PL-01', 'PL-02']
      when t.code = 'QC-MERKEZ' then array['KL-MD', 'KL-01', 'KL-02'] when t.code = 'SAHA-MERKEZ' then array['INS-GM', 'ALT-GM', 'INS-PM1', 'ALT-PM1']
      when t.code = 'SATINALMA-MERKEZ' then array['SA-MD', 'SA-01', 'SA-02', 'SA-03'] when t.code = 'TASARIM-MERKEZ' then array['MT-MD', 'MT-01', 'MT-02', 'MT-03'] end as codes) c
  cross join unnest(c.codes) with ordinality as m(code, n)
  join public.hr_employees e on e.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and e.position_code = m.code and e.user_id is not null
 where coalesce(t.org_id, e.org_id) = e.org_id and not exists (select 1 from public.team_members x where x.team_code = t.code)
on conflict (team_code, user_id) do nothing;
