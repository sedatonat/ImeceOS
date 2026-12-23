-- 0119 · Task Management: two-step approval chain and permissions enforced in the database (Jira logic).
--  To do / Recurring / In progress → Chief approval → Manager approval → Done → Archived
--  * The sender can take the card back only until the chief sends it on. After that only the approvers decide.
--  * While a card is in approval its content is locked for everybody except the people who decide on it.
--  * Status changes go through tm_move() only; a direct update is refused.
-- Approvers: people with the role in the space; without one, the sender's manager and that manager's manager.

-- ───────────── Who reports to whom ─────────────
alter table public.hr_employees add column if not exists manager_id uuid;
alter table public.hr_employees drop constraint if exists hr_employees_manager_fk;
alter table public.hr_employees add constraint hr_employees_manager_fk foreign key (org_id, manager_id) references public.hr_employees(org_id, id);
alter table public.hr_employees drop constraint if exists hr_employees_manager_self;
alter table public.hr_employees add constraint hr_employees_manager_self check (manager_id is distinct from id);

-- Deputies: 0004 created this table first, so the columns 0009 meant to add never arrived and saving a deputy failed.
alter table public.delegations add column if not exists handover_note text, add column if not exists status text not null default 'active';

-- ───────────── Roles, statuses, workflows ─────────────
-- Catalogue rows are shared by all organisations (org_id empty), so the filler is off while they are added.
alter table public.tm_statuses disable trigger aa_fill_org;
alter table public.tm_transitions disable trigger aa_fill_org;
alter table public.tm_space_members drop constraint if exists tm_space_members_role_check;
alter table public.tm_space_members add constraint tm_space_members_role_check
  check (role in ('admin', 'lead', 'approver', 'pre_approver', 'member', 'contributor', 'viewer', 'external'));

insert into public.tm_statuses (code, name, name_en, category, color, sort) values
  ('RECURRING', 'Tekrarlanan', 'Recurring', 'TODO', 'muted', 15),
  ('APPROVAL_CHIEF', 'Şef onayı', 'Chief approval', 'IN_PROGRESS', 'gold', 42),
  ('APPROVAL_MANAGER', 'Müdür onayı', 'Manager approval', 'IN_PROGRESS', 'gold', 44),
  ('ARCHIVED', 'Arşiv', 'Archived', 'DONE', 'muted', 70)
on conflict (code) do nothing;

alter table public.tm_items add column if not exists sent_by uuid references public.profiles(id) on delete set null;

update public.tm_workflows set version = version + 1,
  statuses = array['TODO','RECURRING','IN_PROGRESS','ON_HOLD','APPROVAL_CHIEF','APPROVAL_MANAGER','DONE','ARCHIVED'],
  note = 'İki kademeli onay: gönderen, şef, müdür. Şef yukarı gönderince gönderen geri çekemez.'
where code = 'STANDARD';
update public.tm_workflows set version = version + 1, statuses = array['TODO','APPROVAL_CHIEF','APPROVAL_MANAGER','DONE','ARCHIVED','CANCELLED'] where code = 'APPROVAL';

delete from public.tm_transitions where id in ('STD-REVIEW','STD-APPROVE','STD-REJECT','STD-DONE','STD-REOPEN','APR-SUBMIT','APR-APPROVE','APR-REJECT');
insert into public.tm_transitions (id, workflow_code, from_status, to_status, name, conditions, validators, post, screen, approval, sort)
select w.p || '-' || v.id, w.code, v.f, v.t, v.name, v.c::jsonb, v.val::jsonb, v.post::jsonb, v.screen,
       case when v.id like 'SEND%' then '[{"label":"Şef onayı","rule":"pre_approver"},{"label":"Müdür onayı","rule":"approver"}]'::jsonb end, v.sort
from (values ('STANDARD', 'STD'), ('APPROVAL', 'APR')) w(code, p)
cross join (values
  ('STOP',     'IN_PROGRESS',      'TODO',             'Durdur',              '["can_act"]',  '[]', '[]', null, 12),
  ('RECUR',    'TODO',             'RECURRING',        'Tekrarlanana al',     '["can_act"]',  '[]', '[]', null, 14),
  ('UNRECUR',  'RECURRING',        'TODO',             'Yapılacağa al',       '["can_act"]',  '[]', '[]', null, 15),
  ('RSTART',   'RECURRING',        'IN_PROGRESS',      'Başlat',              '["can_act"]',  '[]', '["set_start"]', null, 16),
  ('SEND1',    'TODO',             'APPROVAL_CHIEF',   'Onaya gönder',        '["can_act"]',  '["subtasks_done","checklist_done"]', '["start_approvals"]', null, 40),
  ('SEND2',    'RECURRING',        'APPROVAL_CHIEF',   'Onaya gönder',        '["can_act"]',  '["subtasks_done","checklist_done"]', '["start_approvals"]', null, 41),
  ('SEND3',    'IN_PROGRESS',      'APPROVAL_CHIEF',   'Onaya gönder',        '["can_act"]',  '["subtasks_done","checklist_done"]', '["start_approvals"]', null, 42),
  ('PULL',     'APPROVAL_CHIEF',   'TODO',             'Geri çek',            '["sender"]',   '[]', '["void_approvals"]', null, 50),
  ('FORWARD',  'APPROVAL_CHIEF',   'APPROVAL_MANAGER', 'Müdüre gönder',       '["chief"]',    '[]', '["approve_step"]', null, 52),
  ('REJECT1',  'APPROVAL_CHIEF',   'TODO',             'Reddet',              '["chief"]',    '["comment_required"]', '["reject_step"]', 'reject', 54),
  ('APPROVE',  'APPROVAL_MANAGER', 'DONE',             'Onayla',              '["manager"]',  '[]', '["approve_step","resolution_done"]', null, 60),
  ('BACK',     'APPROVAL_MANAGER', 'APPROVAL_CHIEF',   'Şefe geri gönder',    '["manager"]',  '["comment_required"]', '["back_step"]', 'reject', 62),
  ('REJECT2',  'APPROVAL_MANAGER', 'TODO',             'Reddet',              '["manager"]',  '["comment_required"]', '["reject_step"]', 'reject', 64),
  ('REVOKE',   'DONE',             'APPROVAL_MANAGER', 'Onayı geri al',       '["approver"]', '["comment_required"]', '["clear_resolution","revoke_step"]', 'reject', 70),
  ('REOPEN',   'DONE',             'TODO',             'Yeniden aç',          '["approver"]', '["comment_required"]', '["clear_resolution"]', 'reject', 72),
  ('ARCHIVE',  'DONE',             'ARCHIVED',         'Arşivle',             '["approver"]', '[]', '["archive"]', null, 80),
  ('RESTORE',  'ARCHIVED',         'DONE',             'Arşivden çıkar',      '["approver"]', '[]', '["unarchive"]', null, 82)
) v(id, f, t, name, c, val, post, screen, sort)
where w.code = 'STANDARD' or v.id not in ('STOP','RECUR','UNRECUR','RSTART','SEND2','SEND3');
update public.tm_transitions set conditions = '["can_act"]' where conditions = '["assignee_or_lead"]' or id in ('REQ-START', 'REQ-BACK');
alter table public.tm_statuses enable trigger aa_fill_org;
alter table public.tm_transitions enable trigger aa_fill_org;

-- ───────────── Rights ─────────────
/* Role in a space. Without membership a person has no role: they act only on cards they opened or were given. */
create or replace function public.tm_role(p_space uuid, p_uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_uid = auth.uid() and is_admin() then 'admin'
    else coalesce(
      (select m.role from tm_space_members m where m.space_id = p_space and m.user_id = p_uid and m.role = 'admin'),
      (select 'lead' from tm_spaces s where s.id = p_space and s.lead_id = p_uid),
      (select m.role from tm_space_members m where m.space_id = p_space and m.user_id = p_uid),
      (select case t.role when 'lead' then 'lead' else 'member' end from tm_spaces s join team_members t on t.team_code = s.team_code and t.org_id = s.org_id
        where s.id = p_space and t.user_id = p_uid limit 1))
  end;
$$;
create or replace function public.tm_manager_of(p_org uuid, p_uid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from hr_employees e join hr_employees m on m.id = e.manager_id
    join profiles p on p.id = coalesce(m.user_id, m.id)
  where e.org_id = p_org and coalesce(e.user_id, e.id) = p_uid limit 1;
$$;
create or replace function public.tm_mine(i public.tm_items) returns boolean
language sql stable security definer set search_path = public as $$
  select i.assignee_id = auth.uid() or i.reporter_id = auth.uid()
      or exists (select 1 from tm_item_assignees a where a.item_id = i.id and a.user_id = auth.uid());
$$;
/* May the signed-in person decide on the card at this step (1 chief, 2 manager)? Nobody decides on what they sent, except the site admin. */
create or replace function public.tm_can_decide(i public.tm_items, p_step int) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or (i.sent_by is distinct from auth.uid() and (
    coalesce(tm_role(i.space_id, auth.uid()), '') = any(case p_step when 1 then array['admin','approver','pre_approver'] else array['admin','approver'] end)
    or exists (select 1 from tm_approvals a where a.item_id = i.id and a.decision = 'pending' and a.step = p_step and a.approver_id = auth.uid())));
$$;
/* May the signed-in person change the content of the card? */
create or replace function public.tm_can_edit(i public.tm_items) returns boolean
language sql stable security definer set search_path = public as $$
  select i.org_id = current_org() and tm_can_see(i) and case
    when is_admin() then true
    when i.status = 'APPROVAL_CHIEF' then tm_can_decide(i, 1)
    when i.status = 'APPROVAL_MANAGER' then tm_can_decide(i, 2)
    when i.resolved_at is not null then coalesce(tm_role(i.space_id, auth.uid()), '') in ('admin', 'lead', 'approver')
    when tm_role(i.space_id, auth.uid()) = 'viewer' then false
    else i.reporter_id = auth.uid() or coalesce(tm_role(i.space_id, auth.uid()), '') in ('admin', 'lead', 'approver', 'pre_approver', 'member')
  end;
$$;
create or replace function public.tm_can_edit_id(p_item uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select tm_can_edit(i) from tm_items i where i.id = p_item), false);
$$;
/* Checklist and records: also the people doing the work, until the card goes to approval. */
create or replace function public.tm_can_work_id(p_item uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select tm_can_edit(i) or (i.org_id = current_org() and tm_mine(i) and i.resolved_at is null and i.status not in ('APPROVAL_CHIEF', 'APPROVAL_MANAGER')
    and tm_role(i.space_id, auth.uid()) is distinct from 'viewer') from tm_items i where i.id = p_item), false);
$$;
create or replace function public.tm_can_run_space(p_space uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tm_spaces s where s.id = p_space and s.org_id = current_org()
    and (s.created_by = auth.uid() or coalesce(tm_role(s.id, auth.uid()), '') in ('admin', 'lead')));
$$;

/* Why a transition is not open to the signed-in person; null = open. */
create or replace function public.tm_blocked(i public.tm_items, t public.tm_transitions) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_role text := tm_role(i.space_id, auth.uid()); c text;
begin
  if v_role = 'viewer' then return 'viewer'; end if;
  for c in select jsonb_array_elements_text(t.conditions) loop
    if c = 'can_act' and not (tm_mine(i) or coalesce(v_role, '') in ('admin', 'lead', 'approver', 'pre_approver', 'member')) then return 'can_act'; end if;
    if c = 'lead' and coalesce(v_role, '') not in ('admin', 'lead') then return 'lead'; end if;
    if c = 'sender' and i.sent_by is distinct from auth.uid() and not is_admin() then return 'sender'; end if;
    if c = 'chief' and not tm_can_decide(i, 1) then return 'chief'; end if;
    if c = 'manager' and not tm_can_decide(i, 2) then return 'manager'; end if;
    if c = 'approver' and coalesce(v_role, '') not in ('admin', 'approver')
       and not exists (select 1 from tm_approvals a where a.item_id = i.id and a.step = 2 and a.decision = 'approved' and a.approver_id = auth.uid()) then return 'approver'; end if;
  end loop;
  -- a card in approval leaves it only by a decision
  if t.from_status is null and i.status in ('APPROVAL_CHIEF', 'APPROVAL_MANAGER') then return 'in_approval'; end if;
  if v_role = 'contributor' and not tm_mine(i) then return 'can_act'; end if;
  return null;
end $$;

create or replace function public.tm_moves(p_item uuid) returns table (transition_id text, blocked text)
language sql stable security definer set search_path = public as $$
  select t.id, tm_blocked(i, t)
  from tm_items i join tm_work_types y on y.code = i.type_code join tm_transitions t on t.workflow_code = y.workflow_code
  where i.id = p_item and i.org_id = current_org() and tm_can_see(i)
    and (t.from_status = i.status or (t.from_status is null and t.to_status <> i.status and i.resolved_at is null))
  order by t.sort;
$$;

/* The people a card goes to at a step: role holders first, otherwise the management line of the sender. Deputies replace people on leave. */
create or replace function public.tm_step_people(i public.tm_items, p_step int) returns uuid[]
language plpgsql stable security definer set search_path = public as $$
declare v uuid[]; v_boss uuid := tm_manager_of(i.org_id, i.sent_by);
begin
  select array_agg(m.user_id order by m.user_id) into v from tm_space_members m
    where m.space_id = i.space_id and m.role = case p_step when 1 then 'pre_approver' else 'approver' end and m.user_id is distinct from i.sent_by;
  if v is null then
    if p_step = 1 then v := array_remove(array[v_boss], null);
    else
      v := array_remove(array[tm_manager_of(i.org_id, coalesce((select a.approver_id from tm_approvals a where a.item_id = i.id and a.step = 1 and a.decision <> 'void' order by a.created_at desc limit 1), v_boss))], null);
    end if;
  end if;
  if coalesce(cardinality(v), 0) = 0 and p_step = 1 then
    select array_remove(array[s.lead_id], i.sent_by) into v from tm_spaces s where s.id = i.space_id and s.lead_id is not null;
  end if;
  if coalesce(cardinality(v), 0) = 0 then
    select array_agg(m.user_id order by m.user_id) into v from tm_space_members m where m.space_id = i.space_id and m.role = 'admin' and m.user_id is distinct from i.sent_by;
  end if;
  return array_remove(coalesce(v, '{}'), i.sent_by);
end $$;

create or replace function public.tm_open_step(i public.tm_items, p_step int) returns uuid[]
language plpgsql security definer set search_path = public as $$
declare v uuid[] := tm_step_people(i, p_step); v_first uuid := v[1]; v_dep uuid; d date := (now() at time zone 'Europe/Istanbul')::date;
begin
  select g.to_user into v_dep from delegations g where g.from_user = v_first and g.status = 'active' and g.start_date <= d and g.end_date >= d
    and g.to_user is distinct from i.sent_by limit 1;
  insert into tm_approvals (org_id, item_id, step, label, approver_id, delegated_from)
  values (i.org_id, i.id, p_step, case p_step when 1 then 'Şef onayı' else 'Müdür onayı' end, coalesce(v_dep, v_first), case when v_dep is not null then v_first end);
  return case when v_dep is not null then array_append(v, v_dep) else v end;
end $$;

/* The only way to change the status of a card. Returns the new status and who has to be told. */
create or replace function public.tm_move(p_item uuid, p_transition text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i tm_items; t tm_transitions; v_note text := nullif(btrim(p_note), ''); v_why text; n int; v_post jsonb; v_notify uuid[] := '{}';
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  select * into i from tm_items where id = p_item and org_id = current_org() for update;
  if i.id is null or not tm_can_see(i) then raise exception 'Task not found.'; end if;
  select x.* into t from tm_transitions x join tm_work_types y on y.workflow_code = x.workflow_code
    where x.id = p_transition and y.code = i.type_code and (x.from_status = i.status or (x.from_status is null and x.to_status <> i.status and i.resolved_at is null));
  if t.id is null then raise exception 'The card has moved on; this step is no longer open.'; end if;
  v_why := tm_blocked(i, t);
  if v_why is not null then raise exception 'You are not allowed to take this step.' using errcode = '42501', detail = v_why; end if;

  if t.validators ? 'comment_required' and v_note is null then raise exception 'A reason / note is required for this transition.'; end if;
  if t.validators ? 'subtasks_done' and exists (select 1 from tm_items c where c.parent_id = i.id and c.resolved_at is null) then
    raise exception 'Some subtasks are not finished yet.'; end if;
  if t.validators ? 'checklist_done' and exists (select 1 from tm_checklist c where c.item_id = i.id and not c.done) then
    raise exception 'Some checklist items are still open.'; end if;
  if t.validators ? 'wps_cc' and (select count(distinct r.record_type) from tm_record_links r where r.item_id = i.id and r.record_type in ('WPS', 'CC')) < 2 then
    raise exception 'A WPS and a cost code must be linked.'; end if;

  v_post := t.post;
  if v_post ? 'approve_step' or v_post ? 'reject_step' or v_post ? 'back_step' then
    n := case i.status when 'APPROVAL_CHIEF' then 1 else 2 end;
    update tm_approvals set decision = case when v_post ? 'approve_step' then 'approved' else 'rejected' end, reason = v_note, decided_at = now(),
      delegated_from = case when approver_id is distinct from auth.uid() then coalesce(delegated_from, approver_id) else delegated_from end, approver_id = auth.uid()
      where item_id = i.id and step = n and decision = 'pending';
    if not found then
      insert into tm_approvals (org_id, item_id, step, label, approver_id, decision, reason, decided_at)
      values (i.org_id, i.id, n, case n when 1 then 'Şef onayı' else 'Müdür onayı' end, auth.uid(), case when v_post ? 'approve_step' then 'approved' else 'rejected' end, v_note, now());
    end if;
  end if;
  if v_post ? 'start_approvals' or v_post ? 'void_approvals' then
    update tm_approvals set decision = 'void' where item_id = i.id and decision = 'pending';
  end if;
  if v_post ? 'start_approvals' then i.sent_by := auth.uid(); v_notify := tm_open_step(i, 1); end if;
  if t.to_status = 'APPROVAL_MANAGER' then v_notify := tm_open_step(i, 2); end if;
  if v_post ? 'back_step' then v_notify := tm_open_step(i, 1); end if;

  update tm_items set status = t.to_status, sent_by = i.sent_by,
    start_date = case when v_post ? 'set_start' then coalesce(start_date, v_today) else start_date end,
    assignee_id = case when v_post ? 'assign_me' then coalesce(assignee_id, auth.uid()) else assignee_id end,
    resolution = case when v_post ? 'resolution_done' then 'done' when v_post ? 'resolution_cancelled' then 'cancelled' when v_post ? 'resolution_skipped' then 'skipped'
                      when v_post ? 'clear_resolution' then null else resolution end,
    resolved_at = case when v_post ?| array['resolution_done', 'resolution_cancelled', 'resolution_skipped'] then now() when v_post ? 'clear_resolution' then null else resolved_at end,
    archived_at = case when v_post ? 'archive' then now() when v_post ? 'unarchive' then null else archived_at end
  where id = i.id;
  return jsonb_build_object('from', i.status, 'to', t.to_status, 'sent_by', i.sent_by, 'notify', to_jsonb(v_notify));
end $$;

-- ───────────── Guards ─────────────
/* Runs with the caller's own rights: inside tm_move() and scheduled jobs current_user is the owner, so only direct edits are checked. */
create or replace function public.tm_guard_item() returns trigger language plpgsql set search_path = public as $$
declare o jsonb; n jsonb;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    if new.status not in ('TODO', 'BACKLOG', 'RECURRING') or new.resolved_at is not null or new.archived_at is not null or new.sent_by is not null then
      raise exception 'A new card starts at the beginning of its workflow.'; end if;
    if new.reporter_id is distinct from auth.uid() and new.recurrence_id is null and coalesce(tm_role(new.space_id, auth.uid()), '') not in ('admin', 'lead') then
      raise exception 'A card is opened in your own name.' using errcode = '42501'; end if;
    return new;
  end if;
  if (new.status, new.resolution, new.resolved_at, new.archived_at, new.sent_by) is distinct from (old.status, old.resolution, old.resolved_at, old.archived_at, old.sent_by) then
    raise exception 'The status changes only through the workflow buttons.'; end if;
  o := to_jsonb(old) - array['rank', 'updated_at']; n := to_jsonb(new) - array['rank', 'updated_at'];
  if o = n then return new; end if;
  if not tm_can_edit(old) then
    if old.status in ('APPROVAL_CHIEF', 'APPROVAL_MANAGER') then raise exception 'The card is in approval; its content is locked.'; end if;
    raise exception 'You are not allowed to change this card.' using errcode = '42501';
  end if;
  if (new.space_id, new.reporter_id) is distinct from (old.space_id, old.reporter_id) and coalesce(tm_role(old.space_id, auth.uid()), '') not in ('admin', 'lead') then
    raise exception 'Only the space lead or administrator can do this.' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists ab_guard on public.tm_items;
create trigger ab_guard before insert or update on public.tm_items for each row execute function public.tm_guard_item();

-- Approval steps: read only for people; tm_move() writes them.
drop policy if exists tm_write on public.tm_approvals;
-- Spaces and members: only the people who run the space.
drop policy if exists tm_write on public.tm_spaces;
create policy tm_ins on public.tm_spaces for insert to authenticated with check ((select public.is_active()) and not public.tm_is_external() and created_by = auth.uid());
create policy tm_upd on public.tm_spaces for update to authenticated using (public.tm_can_run_space(id)) with check ((select public.is_active()));
create policy tm_del on public.tm_spaces for delete to authenticated using ((select public.is_admin()));
drop policy if exists tm_write on public.tm_space_members;
create policy tm_write on public.tm_space_members for all to authenticated using (public.tm_can_run_space(space_id)) with check (public.tm_can_run_space(space_id));
-- Parts of a card
do $$ declare t text; begin
  foreach t in array array['tm_checklist', 'tm_record_links'] loop
    execute format('drop policy if exists tm_write on public.%I', t);
    execute format('create policy tm_write on public.%I for all to authenticated using (public.tm_can_work_id(item_id)) with check (public.tm_can_work_id(item_id))', t);
  end loop;
end $$;
drop policy if exists tm_write on public.tm_item_assignees;
create policy tm_write on public.tm_item_assignees for all to authenticated using (public.tm_can_edit_id(item_id)) with check (public.tm_can_edit_id(item_id));
drop policy if exists tm_write on public.tm_links;
create policy tm_write on public.tm_links for all to authenticated using (public.tm_can_work_id(from_id) or public.tm_can_work_id(to_id)) with check (public.tm_can_work_id(from_id) or public.tm_can_work_id(to_id));
-- Comments: everybody who sees the card writes under their own name; only the author changes or removes one.
drop policy if exists tm_write on public.tm_comments;
create policy tm_ins on public.tm_comments for insert to authenticated with check (public.tm_item_visible(item_id) and author_id = auth.uid());
create policy tm_upd on public.tm_comments for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy tm_del on public.tm_comments for delete to authenticated using (author_id = auth.uid() or (select public.is_admin()));

revoke all on function public.tm_role(uuid, uuid), public.tm_manager_of(uuid, uuid), public.tm_mine(public.tm_items), public.tm_can_decide(public.tm_items, int),
  public.tm_can_edit(public.tm_items), public.tm_can_edit_id(uuid), public.tm_can_work_id(uuid), public.tm_can_run_space(uuid), public.tm_blocked(public.tm_items, public.tm_transitions),
  public.tm_moves(uuid), public.tm_step_people(public.tm_items, int), public.tm_open_step(public.tm_items, int), public.tm_move(uuid, text, text) from public, anon;
grant execute on function public.tm_role(uuid, uuid), public.tm_can_edit(public.tm_items), public.tm_can_edit_id(uuid), public.tm_can_work_id(uuid), public.tm_can_run_space(uuid),
  public.tm_moves(uuid), public.tm_move(uuid, text, text) to authenticated;
revoke execute on function public.tm_open_step(public.tm_items, int), public.tm_step_people(public.tm_items, int), public.tm_blocked(public.tm_items, public.tm_transitions), public.tm_manager_of(uuid, uuid) from authenticated;

-- ───────────── Existing cards and boards ─────────────
update public.tm_items set status = 'APPROVAL_CHIEF', sent_by = coalesce(assignee_id, reporter_id) where status = 'IN_REVIEW';
update public.tm_approvals set decision = 'void' where decision = 'pending';
do $$ declare i public.tm_items; begin
  for i in select * from public.tm_items where status = 'APPROVAL_CHIEF' loop perform public.tm_open_step(i, 1); end loop;
end $$;
-- The approval column becomes two columns; Done and Archived stay last.
update public.tm_boards b set columns = (
  select jsonb_agg(c.v order by c.o, c.k) from (
    select e.o, 0 k, e.v from jsonb_array_elements(b.columns) with ordinality e(v, o) where not (e.v->'statuses' ? 'IN_REVIEW')
    union all
    select e.o, s.k, jsonb_build_object('name', s.name, 'statuses', jsonb_build_array(s.code), 'min', null, 'max', null)
      from jsonb_array_elements(b.columns) with ordinality e(v, o) cross join (values (1, 'Şef onayı', 'APPROVAL_CHIEF'), (2, 'Müdür onayı', 'APPROVAL_MANAGER')) s(k, name, code)
      where e.v->'statuses' ? 'IN_REVIEW'
    union all
    select e.o, 1, jsonb_build_object('name', 'Tekrarlanan', 'statuses', '["RECURRING"]'::jsonb, 'min', null, 'max', null)
      from jsonb_array_elements(b.columns) with ordinality e(v, o) where e.v->'statuses' ? 'TODO'
  ) c)
where b.columns @> '[{"statuses":["IN_REVIEW"]}]';
create or replace function public.tm_default_columns(p_space uuid) returns jsonb language sql stable as $$
  with wf as (
    select distinct coalesce(t.workflow_code, 'STANDARD') as code
    from public.tm_items i left join public.tm_work_types t on t.code = i.type_code where i.space_id = p_space
    union select 'STANDARD'
  ), st as (
    select distinct s.code, s.name, s.sort from wf join public.tm_workflows w on w.code = wf.code
    cross join lateral unnest(w.statuses) as u(code) join public.tm_statuses s on s.code = u.code
    where s.code not in ('CANCELLED', 'BACKLOG', 'ARCHIVED')
  )
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'statuses', jsonb_build_array(code), 'min', null, 'max', null) order by sort), '[]'::jsonb) from st
$$;

insert into ops.schema_versions(version) values ('0119_task_approval_chain') on conflict do nothing;
