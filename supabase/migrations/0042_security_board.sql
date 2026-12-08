-- 0042 · Review board fixes: external accounts, account takeover, quality team, approval steps, record lines.
-- Güvenlik: dış kullanıcı, hesap ele geçirme, kalite ekibi, onay adımı ve kalem satırları.

-- ───────────── People from outside firms see only document and quality records ─────────────
create or replace function public.core_user_is_external(p_org uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dc_org_members m join dc_orgs o on o.id = m.org_id
                 where m.user_id = p_user and o.org_id = p_org and not o.is_home)
     and not exists (select 1 from org_members m join member_profiles mp on mp.member_id = m.id
                     join access_profiles p on p.id = mp.profile_id and p.is_system and p.code = 'org_admin'
                     where m.org_id = p_org and m.user_id = p_user);
$$;
create or replace function public.core_is_external() returns boolean
language sql stable security definer set search_path = public as $$
  select core_user_is_external(current_org(), auth.uid());
$$;
revoke all on function public.core_user_is_external(uuid, uuid) from public, anon, authenticated;
grant execute on function public.core_is_external() to anon, authenticated;

-- Closed by default: every table not listed here (and any table added by this migration's date) is hidden from them.
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
      and c.relname !~ '^(dc_|qc_|ncr|org_|notification|push_)'
      and c.relname not in ('inspection_requests', 'profiles', 'organizations', 'modules', 'permissions', 'access_profiles',
        'profile_permissions', 'member_profiles', 'member_overrides', 'user_active_org', 'installation_admins',
        'projects', 'site_locations', 'site_plans', 'teams', 'team_members', 'user_invites', 'attachments')
  loop
    execute format('create policy ext_wall on public.%I as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()))', t);
  end loop;
  -- They may read these, never change who belongs where.
  foreach t in array array['dc_orgs', 'dc_org_members', 'dc_project_orgs', 'dc_dist_rules', 'dc_wf_templates', 'projects', 'teams', 'team_members'] loop
    execute format('create policy ext_ins on public.%I as restrictive for insert to public with check (not (select public.core_is_external()))', t);
    execute format('create policy ext_upd on public.%I as restrictive for update to public using (not (select public.core_is_external()))', t);
    execute format('create policy ext_del on public.%I as restrictive for delete to public using (not (select public.core_is_external()))', t);
  end loop;
  -- Only an administrator decides who is in a team (the quality team can invite people).
  foreach t in array array['teams', 'team_members'] loop
    execute format('create policy adm_ins on public.%I as restrictive for insert to public with check (public.is_admin() or public.is_org_admin(public.current_org()))', t);
    execute format('create policy adm_upd on public.%I as restrictive for update to public using (public.is_admin() or public.is_org_admin(public.current_org()))', t);
    execute format('create policy adm_del on public.%I as restrictive for delete to public using (public.is_admin() or public.is_org_admin(public.current_org()))', t);
  end loop;
end $$;

-- External members get a small profile instead of "Standard".
create or replace function public.core_external_profile(p_org uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from access_profiles where org_id = p_org and code = 'external';
  if v is null then
    insert into access_profiles(org_id, code, name) values (p_org, 'external', 'Dış kullanıcı') returning id into v;
    insert into profile_permissions(org_id, profile_id, permission)
      select p_org, v, key from permissions
      where key ~ '^dokuman\..*\.(create|change)$'
         or key in ('qaqc.ncr.change', 'qaqc.qc_punch.change', 'qaqc.qc_inspections.change', 'qaqc.qc_certificates.change',
                    'qaqc.inspection_requests.create', 'qaqc.inspection_requests.change');
  end if;
  return v;
end $$;
revoke all on function public.core_external_profile(uuid) from public, anon, authenticated;

create or replace function public.core_make_external(p_org uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  select id into m from org_members where org_id = p_org and user_id = p_user and kind = 'member';
  if m is null or not core_user_is_external(p_org, p_user) then return; end if;
  delete from member_profiles where member_id = m and profile_id in (select id from access_profiles where org_id = p_org and code = 'standard');
  insert into member_profiles(org_id, member_id, profile_id) values (p_org, m, core_external_profile(p_org)) on conflict do nothing;
end $$;
revoke all on function public.core_make_external(uuid, uuid) from public, anon, authenticated;

create or replace function public.core_give_standard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'member' then
    if core_user_is_external(new.org_id, new.user_id) then
      perform core_make_external(new.org_id, new.user_id);
    else
      insert into member_profiles(org_id, member_id, profile_id) values (new.org_id, new.id, core_standard_profile(new.org_id)) on conflict do nothing;
    end if;
  end if;
  return null;
end $$;

create or replace function public.core_external_linked() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform core_make_external((select org_id from dc_orgs where id = new.org_id), new.user_id);
  return null;
end $$;
create trigger dc_org_members_external after insert or update on public.dc_org_members for each row execute function public.core_external_linked();

do $$ declare r record; begin
  for r in select o.org_id, m.user_id from dc_org_members m join dc_orgs o on o.id = m.org_id where not o.is_home loop
    perform core_make_external(r.org_id, r.user_id);
  end loop;
end $$;

-- ───────────── One organisation's admin cannot close or change a shared account ─────────────
create or replace function public.core_account_is_local(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from installation_admins where user_id = p_user)
     and not exists (select 1 from org_members where user_id = p_user and org_id is distinct from current_org());
$$;
grant execute on function public.core_account_is_local(uuid) to anon, authenticated;
create policy local_upd on public.profiles as restrictive for update to public
  using (id = auth.uid() or public.is_installation_admin() or public.core_account_is_local(id));
create policy local_del on public.profiles as restrictive for delete to public
  using (public.is_installation_admin() or public.core_account_is_local(id));

-- ───────────── Lines and approval steps follow the permission of their record ─────────────
-- Arguments: module, parent table, parent column, 'approval' for approval steps.
create or replace function public.core_check_child() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_org uuid := coalesce((r->>'tenant_id')::uuid, (r->>'org_id')::uuid, current_org());
  v_base text := tg_argv[0] || '.' || tg_argv[1];
  v_project uuid;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  execute format('select (to_jsonb(p)->>''project_id'')::uuid from public.%I p where p.id = $1', tg_argv[1])
    into v_project using (r->>tg_argv[2])::uuid;
  if not (has_perm(v_org, v_base || '.change', null, v_project)
          or has_perm(v_org, v_base || case when tg_op = 'DELETE' then '.delete' else '.create' end, null, v_project)) then
    raise exception 'Yetkiniz yok: % (%)', (select name_tr from permissions where key = v_base || '.change'), v_base || '.change' using errcode = '42501';
  end if;
  -- A step can be born decided only as the preparer's own first step.
  if tg_op = 'INSERT' and tg_argv[3] = 'approval' and r->>'decision' <> 'waiting'
     and not ((r->>'step')::int = 0 and (r->>'approver')::uuid = auth.uid())
     and not has_perm(v_org, tg_argv[0] || '.' || tg_table_name || '.decide', null, v_project) then
    raise exception 'Yetkiniz yok: onay adımı' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger ac_child before insert or update or delete on public.po_lines for each row execute function public.core_check_child('procurement', 'po', 'po_id', 'line');
create trigger ac_child before insert or update or delete on public.po_payment_plan for each row execute function public.core_check_child('procurement', 'po', 'po_id', 'line');
create trigger ac_child before insert or update or delete on public.mr_lines for each row execute function public.core_check_child('procurement', 'mr', 'mr_id', 'line');
create trigger ac_child before insert or update or delete on public.stock_moves for each row execute function public.core_check_child('warehouse', 'stock_docs', 'doc_id', 'line');
create trigger ac_child before insert or update or delete on public.dc_revisions for each row execute function public.core_check_child('dokuman', 'dc_documents', 'document_id', 'line');
create trigger ac_child before insert or delete on public.mr_approvals for each row execute function public.core_check_child('procurement', 'mr', 'mr_id', 'approval');
create trigger ac_child before insert or delete on public.po_approvals for each row execute function public.core_check_child('procurement', 'po', 'po_id', 'approval');
create trigger ac_child before insert or delete on public.stock_doc_approvals for each row execute function public.core_check_child('warehouse', 'stock_docs', 'doc_id', 'approval');

-- The permission exists in the list but nothing enforces it yet: say so, so no one relies on it.
update public.permissions set name_tr = 'Birim fiyatı gör (henüz uygulanmıyor)', name_en = 'See unit price (not enforced yet)'
  where key = 'procurement.po_line.unit_price.view';
