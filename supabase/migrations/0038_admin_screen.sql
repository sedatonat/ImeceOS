-- 0038 · What the organisation screen needs: one module list, adding people and organisations by e-mail.
-- Kuruluş ekranı: tek modül listesi, e-postayla kişi ve kuruluş ekleme.

insert into public.modules(code, name_en, name_tr, is_core) values
  ('logistics','Logistics','Lojistik',false), ('gorev','Task management','Görev yönetimi',false), ('hse','HSE','İSG ve çevre',false),
  ('qaqc','QA / QC','Kalite',false), ('saha','Site','Saha',false), ('equipment','Equipment','Makina ekipman',false),
  ('maliyet','Cost and finance','Maliyet ve finans',false), ('dokuman','Document control','Doküman yönetimi',false),
  ('rapor','Reports and KPI','Raporlar ve KPI',false), ('anaveri','Master data','Ana veri',false)
on conflict (code) do nothing;

insert into public.org_modules(org_id, module)
  select o.id, m.code from public.organizations o cross join public.modules m where not m.is_core
on conflict do nothing;

create or replace function public.add_member_by_email(p_org uuid, p_email text, p_kind text default 'member', p_unit uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_id uuid;
begin
  if not has_perm(p_org, 'core.users.manage') then raise exception 'not allowed' using errcode = '42501'; end if;
  select id into v_user from profiles where lower(email) = lower(btrim(p_email)) and status = 'active';
  if v_user is null then raise exception 'no approved account with this e-mail'; end if;
  insert into org_members(org_id, user_id, kind, unit_id) values (p_org, v_user, p_kind, p_unit) returning id into v_id;
  return v_id;
end $$;

create or replace function public.create_organization_for(p_name text, p_email text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_org uuid;
begin
  if not is_installation_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select id into v_user from profiles where lower(email) = lower(btrim(p_email)) and status = 'active';
  if v_user is null then raise exception 'no approved account with this e-mail'; end if;
  v_org := core_new_org(btrim(p_name), v_user);
  insert into org_modules(org_id, module) select v_org, code from modules where not is_core on conflict do nothing;
  return v_org;
end $$;

revoke all on function public.add_member_by_email(uuid, text, text, uuid), public.create_organization_for(text, text) from public, anon;
grant execute on function public.add_member_by_email(uuid, text, text, uuid), public.create_organization_for(text, text) to authenticated;
