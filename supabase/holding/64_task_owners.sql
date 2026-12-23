-- İmece Holding: give the demo tasks to the coded team (docs/organizasyon/EKIP.md). Needs 0119, 0120 and 63_managers.sql.
-- Only rows made by the demo loaders and scheduled jobs that still sit on the installation's first admin are moved; a card a person opens by hand stays theirs.
-- A person is used only for records dated after their start date; older records go to a long-serving colleague.
-- Triggers are skipped (replica mode) so moving owners does not touch statuses, dates or the history. Re-runnable.
begin;
set local session_replication_role = replica;

create or replace function pg_temp.old() returns uuid language sql stable as $$
  select ia.user_id from public.installation_admins ia join public.profiles p on p.id = ia.user_id
   where p.note is distinct from 'Demo ekip üyesi (giriş yapamaz)' order by p.created_at limit 1 $$;
-- p: primary code, f: fallback code when the record is older than the primary person's start date.
create or replace function pg_temp.at(p text, f text, t timestamptz) returns uuid language sql stable as $$
  select user_id from public.hr_employees where org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'
     and position_code = case when (select start_date from public.hr_employees where org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and position_code = p) <= t::date then p else f end $$;
-- One of several codes, always the same for the same key.
create or replace function pg_temp.one(codes text[], k uuid) returns text language sql immutable as $$
  select codes[1 + abs(hashtext(k::text)) % array_length(codes, 1)] $$;
create or replace function pg_temp.pm(job text, t timestamptz) returns uuid language sql stable as $$
  select case when job in ('20003', '20005', '20009') then pg_temp.at('ALT-PM1', 'GMY-PRJ', t) else pg_temp.at('INS-PM1', 'GMY-PRJ', t) end $$;
create or replace function pg_temp.site(job text, k uuid, t timestamptz) returns uuid language sql stable as $$
  select case
    when job in ('20003', '20005', '20009') then pg_temp.at(pg_temp.one(array['ALT-SS1', 'ALT-PM1'], k), 'MT-01', t)
    when job = '20004' then pg_temp.at(pg_temp.one(array['RU-MD', 'INS-SS1'], k), 'MT-02', t)
    when job = '20010' then pg_temp.at(pg_temp.one(array['IQ-MD', 'INS-SS1'], k), 'MT-02', t)
    else pg_temp.at(pg_temp.one(array['INS-SS1', 'INS-PM1'], k), pg_temp.one(array['MT-01', 'MT-02'], k), t) end $$;
-- Who does the work, by subject: documents, mechanical and electrical design, structural engineering, the site itself.
create or replace function pg_temp.doer(space text, job text, title text, k uuid, t timestamptz) returns uuid language sql stable as $$
  select case
    when space like '%-LOG' then pg_temp.at(pg_temp.one(array['LJ-01', 'LJ-02'], k), 'LJ-MD', t)
    when space like '%PRC' then pg_temp.at(pg_temp.one(array['SA-01', 'SA-02', 'SA-03'], k), 'SA-MD', t)
    when title ~* 'pafta|çizim' then pg_temp.at('MT-03', 'MT-01', t)
    when title ~* 'havalandırma|şaft|föy|kablo' then pg_temp.at('MT-02', 'MT-01', t)
    when title ~* 'ankraj|metraj|kuyu' then pg_temp.at('MT-01', 'MT-02', t)
    else pg_temp.site(job, k, t) end $$;
create or replace function pg_temp.opener(space text, job text, k uuid, t timestamptz) returns uuid language sql stable as $$
  select case when space like '%-LOG' then pg_temp.at('LJ-MD', 'LJ-MD', t) when space like '%PRC' then pg_temp.at('SA-MD', 'SA-MD', t)
    else pg_temp.site(job, k, t) end $$;

update public.tm_items i set
  assignee_id = case when i.assignee_id = pg_temp.old() then coalesce(
    case when i.source = 'rfq_followup' then (select nullif(r.buyer, pg_temp.old()) from public.rfq r where r.id::text = split_part(i.source_ref, ':', 1)) end,
    pg_temp.doer(s.key, p.job_no, i.title, i.id, i.created_at)) else i.assignee_id end,
  reporter_id = case when i.reporter_id = pg_temp.old() then pg_temp.opener(s.key, p.job_no, i.id, i.created_at) else i.reporter_id end
from public.tm_spaces s left join public.projects p on p.id = s.project_id
where s.id = i.space_id and s.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'
  and i.source in ('demo', 'holding', 'rfq_followup', 'recurrence') and pg_temp.old() in (i.assignee_id, i.reporter_id);

-- The loaders' standard comments go to the person doing the work.
update public.tm_comments c set author_id = coalesce(i.assignee_id, i.reporter_id)
from public.tm_items i where i.id = c.item_id and c.author_id = pg_temp.old() and i.source in ('demo', 'holding')
  and coalesce(i.assignee_id, i.reporter_id) is not null;

-- Coming copies of recurring tasks, and who leads each space. The site admin keeps full access without leading.
update public.tm_recurrences r set
  assignee_id = case when r.assignee_id = pg_temp.old() then pg_temp.doer(s.key, p.job_no, r.title, r.id, now()) else r.assignee_id end,
  created_by = case when r.created_by = pg_temp.old() then pg_temp.opener(s.key, p.job_no, r.id, now()) else r.created_by end
from public.tm_spaces s left join public.projects p on p.id = s.project_id
where s.id = r.space_id and s.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and pg_temp.old() in (r.assignee_id, r.created_by);
update public.tm_spaces s set lead_id = case when s.key like '%-LOG' then pg_temp.at('LJ-MD', 'LJ-MD', now()) when s.key like '%PRC' then pg_temp.at('SA-MD', 'SA-MD', now())
    else pg_temp.pm((select p.job_no from public.projects p where p.id = s.project_id), now()) end
where s.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and s.lead_id = pg_temp.old();

-- Cards in approval: the sender is the person doing the work, and the open step goes to that person's manager.
update public.tm_items i set sent_by = coalesce(i.assignee_id, i.reporter_id, pg_temp.doer(s.key, null, i.title, i.id, i.created_at))
from public.tm_spaces s where s.id = i.space_id and i.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'
  and i.status in ('APPROVAL_CHIEF', 'APPROVAL_MANAGER') and (i.sent_by is null or i.sent_by = pg_temp.old());
update public.tm_approvals a set approver_id = public.tm_step_person(i, a.step)
from public.tm_items i where i.id = a.item_id and a.decision = 'pending' and (a.approver_id is null or a.approver_id = pg_temp.old());

commit;
