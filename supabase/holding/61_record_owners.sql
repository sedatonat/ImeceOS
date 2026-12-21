-- İmece Holding: give existing records to the coded team (docs/organizasyon/EKIP.md).
-- Run after 60_team.sql and after the team members got their sign-in-less accounts (hr_employees.user_id).
-- Only rows that still sit on the installation's first admin (the person who loaded the demo) are moved.
-- A person is used only for records dated after their start date; older records go to a long-serving colleague.
-- Triggers are skipped (replica mode) so moving owners does not touch statuses, revisions or the audit trail.
begin;
set local session_replication_role = replica;

create temp table own(code text primary key, uid uuid, since date) on commit drop;
insert into own select position_code, user_id, start_date from hr_employees
 where org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and position_code is not null and user_id is not null;

create temp table old(uid uuid) on commit drop;
insert into old select ia.user_id from installation_admins ia join profiles p on p.id = ia.user_id
 where p.note is distinct from 'Demo ekip üyesi (giriş yapamaz)' order by p.created_at limit 1;

-- p: primary code, f: fallback code when the record is older than the primary person's start date.
create function pg_temp.at(p text, f text, t timestamptz) returns uuid language sql stable as $$
  select case when (select since from own where code = p) <= t::date then (select uid from own where code = p) else (select uid from own where code = f) end $$;
-- One of several codes, always the same for the same key.
create function pg_temp.one(codes text[], k uuid) returns text language sql immutable as $$
  select codes[1 + abs(hashtext(k::text)) % array_length(codes, 1)] $$;
-- Who raises a request on a project, and who manages the project.
create function pg_temp.site(job text, k uuid, t timestamptz) returns uuid language sql stable as $$
  select case
    when job in ('20003', '20005', '20009') then pg_temp.at(pg_temp.one(array['ALT-SS1', 'ALT-PM1'], k), 'MT-01', t)
    when job = '20004' then pg_temp.at(pg_temp.one(array['RU-MD', 'INS-SS1'], k), 'MT-02', t)
    when job = '20010' then pg_temp.at(pg_temp.one(array['IQ-MD', 'INS-SS1'], k), 'MT-02', t)
    else pg_temp.at(pg_temp.one(array['INS-SS1', 'INS-PM1'], k), pg_temp.one(array['MT-01', 'MT-02'], k), t) end $$;
create function pg_temp.pm(job text, t timestamptz) returns uuid language sql stable as $$
  select case when job in ('20003', '20005', '20009') then pg_temp.at('ALT-PM1', 'GMY-PRJ', t) else pg_temp.at('INS-PM1', 'GMY-PRJ', t) end $$;
create function pg_temp.buyer(k uuid) returns uuid language sql stable as $$
  select uid from own where code = pg_temp.one(array['SA-01', 'SA-02', 'SA-03'], k) $$;
create function pg_temp.exped(k uuid) returns uuid language sql stable as $$
  select uid from own where code = pg_temp.one(array['LJ-01', 'LJ-02'], k) $$;

-- Material requests: raised on site, approved by cost control, the project manager and the purchasing manager.
update mr set originator = pg_temp.site(p.job_no, mr.id, mr.created_at)
  from projects p where p.id = mr.project_id and mr.originator = (select uid from old);
update mr_approvals a set approver = case a.role_name
    when 'originator' then m.originator
    when 'cost_control' then (select uid from own where code = 'PL-02')
    when 'budget_owner' then pg_temp.pm(p.job_no, m.created_at)
    when 'materials_manager' then (select uid from own where code = 'SA-MD')
    else a.approver end
  from mr m join projects p on p.id = m.project_id where m.id = a.mr_id and a.approver = (select uid from old);
update mr_lines l set buyer = pg_temp.buyer(l.mr_id) where l.buyer = (select uid from old);

-- RFQs and orders: the buyer of the request; approvals up to the general manager.
update rfq r set buyer = case when r.buyer = (select uid from old) then pg_temp.buyer(coalesce(r.mr_id, r.id)) else r.buyer end,
  created_by = case when r.created_by = (select uid from old) then pg_temp.buyer(coalesce(r.mr_id, r.id)) else r.created_by end,
  originator = case when r.originator = (select uid from old) then pg_temp.buyer(coalesce(r.mr_id, r.id)) else r.originator end
  where (select uid from old) in (r.buyer, r.created_by, r.originator);
update po set created_by = case when po.created_by = (select uid from old) then pg_temp.buyer(po.id) else po.created_by end,
  originator = case when po.originator = (select uid from old) then pg_temp.buyer(po.id) else po.originator end
  where (select uid from old) in (po.created_by, po.originator);
update po_lines l set buyer = pg_temp.buyer(l.po_id) where l.buyer = (select uid from old);
update po_approvals a set approver = case a.role_name
    when 'originator' then pg_temp.buyer(o.id)
    when 'procurement_manager' then (select uid from own where code = 'SA-MD')
    when 'cost_control' then (select uid from own where code = 'PL-02')
    when 'project_manager' then pg_temp.pm(p.job_no, o.created_at)
    when 'general_manager' then (select uid from own where code = 'GM-01')
    else a.approver end
  from po o join projects p on p.id = o.project_id where o.id = a.po_id and a.approver = (select uid from old);

-- Expediting and the procurement schedule: logistics follows up, purchasing buys.
update expediting_log set author = pg_temp.exped(po_id) where author = (select uid from old);
update proc_schedule s set buyer = case when s.buyer = (select uid from old) then pg_temp.buyer(coalesce(s.mr_id, s.id)) else s.buyer end,
  expeditor = case when s.expeditor = (select uid from old) then pg_temp.exped(coalesce(s.po_id, s.id)) else s.expeditor end
  where (select uid from old) in (s.buyer, s.expeditor);

-- Warehouse slips: the site store keeper, or project engineering before the store keeper started.
update stock_docs set created_by = pg_temp.at('INS-DP1', 'MT-01', created_at) where created_by = (select uid from old);
update stock_docs set updated_by = created_by where updated_by = (select uid from old);

commit;
