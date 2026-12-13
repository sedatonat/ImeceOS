-- 0034 · An invited account also goes through admin approval.
-- An admin's own invite counts as approval; for a quality-team invite the account stays 'pending',
-- and the organisation and project links are applied once an admin approves. Runs after 0032.

-- Applies an invite to a profile.
create or replace function public.user_invite_link(inv public.user_invites, uid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare p profiles; cur uuid; o dc_orgs; pj uuid;
begin
  select * into p from profiles where id = uid;
  select * into o from dc_orgs where id = inv.org_id;
  if p.status in ('rejected', 'suspended') then
    update user_invites set status = 'SKIPPED', result_note = 'hesap kapalı (' || p.status || ')' where id = inv.id;
    return 'SKIPPED';
  end if;
  -- Admin approval required: if not sent by an admin, no pending account is opened or linked to the organisation/project.
  if p.status = 'pending' and not exists (select 1 from profiles where id = inv.invited_by and role = 'admin' and status = 'active') then
    update user_invites set result_note = 'admin onayı bekliyor' where id = inv.id;
    perform qc_notify(array(select id from profiles where role = 'admin' and status = 'active'), 'invite_accepted',
      'Davetli onay bekliyor', p.email || ' · ' || o.name, '/admin', false, 'inv-wait:' || inv.id);
    return 'WAITING';
  end if;
  update profiles set
    status = 'active',
    decided_by = coalesce(case when p.status = 'pending' then inv.invited_by end, decided_by),
    decided_at = case when p.status = 'pending' then now() else decided_at end,
    first_name = coalesce(nullif(first_name, ''), inv.first_name),
    last_name = coalesce(nullif(last_name, ''), inv.last_name),
    title = coalesce(nullif(title, ''), inv.title),
    company = coalesce(nullif(company, ''), o.name)
  where id = uid;
  select org_id into cur from dc_org_members where user_id = uid;
  if cur is null then
    insert into dc_org_members (org_id, user_id) values (inv.org_id, uid) on conflict do nothing;
  end if;
  foreach pj in array inv.project_ids loop
    insert into dc_project_orgs (project_id, org_id) values (pj, inv.org_id) on conflict do nothing;
  end loop;
  update user_invites set status = 'ACCEPTED', accepted_user = uid, accepted_at = now(),
    result_note = case when cur is not null and cur <> inv.org_id then 'başka firmada kayıtlı: ' || (select name from dc_orgs where id = cur) end
  where id = inv.id;
  insert into audit_log (actor, actor_email, action, target, detail)
  values (inv.invited_by, (select email from profiles where id = inv.invited_by), 'invite_accept', p.email,
          jsonb_build_object('org', o.code, 'invite', inv.id, 'was', p.status));
  perform qc_notify(array[inv.invited_by], 'invite_accepted', 'Davet kabul edildi',
    coalesce(nullif(trim(coalesce(inv.first_name, '') || ' ' || coalesce(inv.last_name, '')), ''), inv.email) || ' · ' || o.name,
    '/app/qaqc/invites', false, 'inv:' || inv.id);
  return 'ACCEPTED';
end $$;

-- Apply the pending invite when an admin approves.
create or replace function public.user_invite_on_approve() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv user_invites;
begin
  select * into inv from user_invites
  where lower(email) = lower(new.email) and status = 'PENDING' and (expires_at > now() or result_note = 'admin onayı bekliyor')
  order by invited_at desc limit 1;
  if inv.id is not null then
    update user_invites set result_note = null where id = inv.id;
    perform user_invite_link(inv, new.id);
  end if;
  return null;
end $$;
drop trigger if exists user_invite_on_approve on public.profiles;
create trigger user_invite_on_approve after update of status on public.profiles
  for each row when (old.status = 'pending' and new.status = 'active') execute function public.user_invite_on_approve();

revoke execute on function public.user_invite_link(public.user_invites, uuid) from public, anon, authenticated;
revoke execute on function public.user_invite_on_approve() from public, anon, authenticated;
