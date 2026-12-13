-- The administrator sees everything (viewing only; write and approval rules still apply).
create or replace function public._decide(p_user uuid, p_org uuid, p_key text, p_unit uuid, p_project uuid,
  out allowed boolean, out reason text, out detail text)
language plpgsql stable security definer set search_path = public as $$
declare
  m org_members%rowtype;
  v_module text;
  v_unit uuid := p_unit;
  v_chain uuid[] := '{}';
begin
  allowed := false;
  if not exists (select 1 from profiles where id = p_user and status = 'active') then reason := 'account_inactive'; return; end if;
  select om.* into m from org_members om join organizations o on o.id = om.org_id
    where om.org_id = p_org and om.user_id = p_user and om.status = 'active' and o.status = 'active';
  if not found then reason := 'not_member'; return; end if;
  select module into v_module from permissions where key = p_key;
  if v_module is null then reason := 'unknown_permission'; return; end if;
  -- Nothing is hidden from the administrator: they hold every permission ending in '.view' (despite personal denials and disabled modules).
  -- Write, approve and calculate permissions are not affected.
  if p_key like '%.view' and (
       exists (select 1 from profiles where id = p_user and role = 'admin')
       or exists (select 1 from member_profiles mp join access_profiles p on p.id = mp.profile_id and p.is_system and p.code = 'org_admin'
                  where mp.member_id = m.id and mp.unit_id is null and mp.project_id is null)) then
    allowed := true; reason := 'admin_view'; return;
  end if;

  if not exists (select 1 from modules where code = v_module and is_core)
     and not exists (select 1 from org_modules where org_id = p_org and module = v_module and enabled) then
    reason := 'module_off'; return;
  end if;

  if p_project is not null then
    if not exists (select 1 from projects where id = p_project and org_id = p_org) then reason := 'invalid_scope'; return; end if;
    if v_unit is null then select unit_id into v_unit from projects where id = p_project; end if;
  end if;
  if v_unit is not null then
    if not exists (select 1 from org_units where id = v_unit and org_id = p_org) then reason := 'invalid_scope'; return; end if;
    with recursive up as (
      select id, parent_id from org_units where id = v_unit
      union select u.id, u.parent_id from org_units u join up on u.id = up.parent_id)
    select array_agg(id) into v_chain from up;
  end if;

  select o.reason into detail from member_overrides o
    where o.member_id = m.id and o.permission = p_key and o.effect = 'deny'
      and (o.expires_on is null or o.expires_on >= current_date)
      and ((o.unit_id is null and o.project_id is null) or o.project_id = p_project or o.unit_id = any(v_chain))
      and not (v_module = 'core' and exists (
        select 1 from member_profiles mp join access_profiles p on p.id = mp.profile_id and p.is_system and p.code = 'org_admin'
        where mp.member_id = m.id and mp.unit_id is null and mp.project_id is null))
    limit 1;
  if found then reason := 'denied_to_person'; return; end if;

  select o.reason into detail from member_overrides o
    where o.member_id = m.id and o.permission = p_key and o.effect = 'grant'
      and (o.expires_on is null or o.expires_on >= current_date)
      and ((o.unit_id is null and o.project_id is null) or o.project_id = p_project or o.unit_id = any(v_chain))
    limit 1;
  if found then allowed := true; reason := 'granted_to_person'; return; end if;

  select p.name into detail from member_profiles mp
    join access_profiles p on p.id = mp.profile_id
    join profile_permissions pp on pp.profile_id = p.id and pp.permission = p_key
    where mp.member_id = m.id
      and ((mp.unit_id is null and mp.project_id is null) or mp.project_id = p_project or mp.unit_id = any(v_chain))
    limit 1;
  if found then allowed := true; reason := 'from_profile'; return; end if;

  reason := 'no_rule';
end $$;
insert into ops.schema_versions(version) values ('0067_admin_sees_all') on conflict do nothing;
