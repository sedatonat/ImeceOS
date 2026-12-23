-- Approval tracking for the sender: every record sent for approval, the step it stands at, who can decide and for how long it has waited.
insert into public.permissions(key, module, name_en, name_tr) values
  ('rapor.approvals.view', 'rapor', 'Approval tracking: see what everyone sent', 'Onay takibi: herkesin gönderdiğini gör')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'rapor.approvals.view' from public.access_profiles p where p.is_system and p.code = 'org_admin'
on conflict do nothing;

create or replace function public.approval_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), ''), email) from profiles where id = p_user
$$;

-- Who may decide: holders of the role and their deputies, or everybody with the permission. Never the sender.
create or replace function public.approval_people(p_org uuid, p_role text, p_perm text, p_not uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  with holders as (select user_id from user_roles where org_id = p_org and role_name = p_role),
  u as (
    select user_id from holders
    union select d.to_user from delegations d where d.org_id = p_org and d.from_user in (select user_id from holders) and (d.role_name is null or d.role_name = p_role)
      and current_date between d.start_date and d.end_date
    union select m.user_id from org_members m where p_perm is not null and m.org_id = p_org and m.status = 'active' and (_decide(m.user_id, p_org, p_perm, null, null)).allowed)
  select coalesce(array_agg(u.user_id), '{}') from u join org_members m on m.user_id = u.user_id and m.org_id = p_org and m.status = 'active' where u.user_id is distinct from p_not
$$;

-- p_all = false: what the signed-in person sent (waiting, and decided in the last 30 days). p_all = true: everything waiting in the company, for those
-- with the permission; leaves only for those who decide on leaves, task cards only for their sender.
create or replace function public.approval_tracker(p_all boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); org uuid := current_org(); res jsonb; v_leave boolean;
begin
  if me is null or org is null or not is_org_member(org) or core_is_external() then return '[]'; end if;
  if p_all and not has_perm(org, 'rapor.approvals.view') then raise exception 'You are not authorized for this action.' using errcode = '42501'; end if;
  v_leave := p_all and has_perm(org, 'hr.leaves.decide');
  with steps as (
    select 'mr' as kind, mr_id as doc, step, role_name, approver, decision, decided_at, remarks from mr_approvals where org_id = org
    union all select 'po', po_id, step, role_name, approver, decision, decided_at, remarks from po_approvals where org_id = org
    union all select 'receipt', doc_id, step, role_name, approver, decision, decided_at, remarks from stock_doc_approvals where org_id = org),
  docs as (
    select 'mr' as kind, id, number, title, originator as sender, status, created_at, status_changed_at, '/app/requisitions/' || id as link from mr
      where org_id = org and (p_all or originator = me) and (status = 'waiting' or (not p_all and status in ('approved', 'declined')))
    union all select 'po', id, number, title, coalesce(originator, created_by), status, created_at, status_changed_at, '/app/orders/' || id from po
      where org_id = org and (p_all or originator = me or created_by = me) and (status = 'waiting' or (not p_all and status in ('approved', 'declined')))
    union all select 'receipt', id, number, null, created_by, status, created_at, updated_at, '/app/warehouse/' || id from stock_docs
      where org_id = org and doc_type = 'receipt' and (p_all or created_by = me) and (status = 'waiting' or (not p_all and status in ('approved', 'declined')))),
  staged as (
    select d.*, cur.step, cur.role_name, cur.decision as cur_decision, last.approver as decided_by, last.decided_at, last.remarks,
      (select count(*) from steps s where s.kind = d.kind and s.doc = d.id) as steps,
      (select count(*) from steps s where s.kind = d.kind and s.doc = d.id and s.decision = 'approved') as done
    from docs d
      left join lateral (select * from steps s where s.kind = d.kind and s.doc = d.id and s.decision in ('waiting', 'suspended') order by s.step limit 1) cur on d.status = 'waiting'
      left join lateral (select * from steps s where s.kind = d.kind and s.doc = d.id and s.decided_at is not null order by s.decided_at desc limit 1) last on true
    where d.status = 'waiting' or last.decided_at > now() - interval '30 days'),
  roles as (select r.role_name, approval_people(org, r.role_name, null, null) as people from (select distinct role_name from staged where role_name is not null) r),
  perms as (select 'leave' as kind, approval_people(org, null, 'hr.leaves.decide', null) as people union all select 'expense', approval_people(org, null, 'maliyet.expenses.decide', null)),
  rows as (
    select s.kind, s.id, s.number, s.title, s.sender, case when s.status = 'waiting' then case when s.cur_decision = 'suspended' then 'suspended' else 'waiting' end else s.status end as state,
      s.role_name as role, s.done + 1 as step, s.steps, greatest(s.created_at, coalesce(s.decided_at, s.created_at), case when s.done = 0 then coalesce(s.status_changed_at, s.created_at) else s.created_at end) as since,
      case when s.kind = 'po' then array_remove(r.people, s.sender) else r.people end as people, s.decided_by, s.decided_at, s.remarks as remark, s.link
    from staged s left join roles r on r.role_name = s.role_name
    union all
    select 'leave', l.id, trim(e.first_name || ' ' || e.last_name), l.kind || '|' || l.start_date || '|' || l.end_date, e.user_id, case l.status when 'pending' then 'waiting' when 'rejected' then 'declined' else l.status end,
      null, 1, 1, l.created_at, array_remove(p.people, e.user_id), l.decided_by, l.decided_at, l.decision_note, case when p_all then '/app/hr?durum=pending' else '/app/hr' end
    from hr_leaves l join hr_employees e on e.id = l.employee_id join perms p on p.kind = 'leave'
    where l.org_id = org and case when p_all then v_leave and l.status = 'pending' else e.user_id = me and (l.status = 'pending' or (l.status in ('approved', 'rejected') and l.decided_at > now() - interval '30 days')) end
    union all
    select 'expense', x.id, null, x.description, x.requested_by, case x.status when 'pending' then 'waiting' when 'rejected' then 'declined' else 'approved' end, null, 1, 1, x.created_at,
      array_remove(p.people, x.requested_by), x.decided_by, x.decided_at, null, '/app/cost/expenses'
    from exp_claims x join perms p on p.kind = 'expense'
    where x.org_id = org and (p_all or x.requested_by = me) and (x.status = 'pending' or (not p_all and x.decided_at > now() - interval '30 days'))
    union all
    select 'task', i.id, i.key, i.title, i.sent_by, 'waiting', null, a.step, null, a.created_at, array_remove(array[a.approver_id, a.delegated_from], null), null, null, null, '/app/tasks/i/' || i.key
    from tm_approvals a join tm_items i on i.id = a.item_id where not p_all and i.org_id = org and i.sent_by = me and a.decision = 'pending')
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'number', number, 'title', title, 'sender', approval_name(sender), 'mine', sender is not distinct from me, 'state', state, 'role', role, 'step', step, 'steps', steps,
      'since', since, 'people', (select coalesce(jsonb_agg(n order by n), '[]') from (select approval_name(u) as n from unnest(people) u limit 4) z), 'count', coalesce(cardinality(people), 0),
      'by', approval_name(decided_by), 'at', decided_at, 'remark', remark, 'link', link,
      'reminded', (select max(n.created_at) from notifications n where n.dedupe_key like 'approval-remind:' || kind || ':' || rows.id || ':%')) order by since), '[]')
    into res from rows;
  return res;
end $$;

-- The sender reminds the people who can decide: once a day for each record. Returns how many people were told.
create or replace function public.approval_remind(p_kind text, p_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); org uuid := current_org(); r jsonb; who uuid[]; n int; d text := to_char(now() at time zone 'Europe/Istanbul', 'YYYY-MM-DD'); v_role text; v_sender uuid;
begin
  select x into r from jsonb_array_elements(approval_tracker(false)) x where x->>'kind' = p_kind and x->>'id' = p_id::text and x->>'state' = 'waiting';
  if r is null then
    if has_perm(org, 'rapor.approvals.view') then select x into r from jsonb_array_elements(approval_tracker(true)) x where x->>'kind' = p_kind and x->>'id' = p_id::text and x->>'state' = 'waiting'; end if;
    if r is null then raise exception 'This record is no longer waiting for approval.' using errcode = 'P0001'; end if;
  end if;
  v_role := r->>'role';
  v_sender := case p_kind when 'po' then (select coalesce(originator, created_by) from po where id = p_id) when 'leave' then (select e.user_id from hr_leaves l join hr_employees e on e.id = l.employee_id where l.id = p_id)
                when 'expense' then (select requested_by from exp_claims where id = p_id) end;
  who := case p_kind when 'leave' then approval_people(org, null, 'hr.leaves.decide', v_sender) when 'expense' then approval_people(org, null, 'maliyet.expenses.decide', v_sender)
           when 'task' then (select array_remove(array[approver_id, delegated_from], null) from tm_approvals where item_id = p_id and decision = 'pending' order by step limit 1)
           else approval_people(org, v_role, null, v_sender) end;
  if coalesce(cardinality(who), 0) = 0 then raise exception 'Nobody can decide on this record yet. An administrator has to give the role to someone.' using errcode = 'P0001'; end if;
  insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by)
    select org, u, 'approval', 'Waiting for your approval: ' || coalesce(r->>'number', r->>'title', ''), approval_name(me), r->>'link', 'approval-remind:' || p_kind || ':' || p_id || ':' || u || ':' || d, me
    from unnest(who) u where u <> me
    on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.approval_name(uuid), public.approval_people(uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function public.approval_tracker(boolean), public.approval_remind(text, uuid) from public, anon;
grant execute on function public.approval_tracker(boolean), public.approval_remind(text, uuid) to authenticated, service_role;

insert into ops.schema_versions(version) values ('0131_approval_tracker') on conflict do nothing;
