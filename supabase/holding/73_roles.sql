-- Who approves what. The positions were there, the authority was not: nobody but the installation owner held an approval role.
-- The roles and the department profiles go to the people whose position carries the job (docs/organizasyon/EKIP.md). Runs again without harm.
begin;
create or replace function pg_temp.o() returns uuid language sql stable as $$ select id from organizations order by created_at limit 1 $$;
create temp table _p on commit drop as
  select e.position_code as pos, e.user_id, m.id as member_id from hr_employees e join org_members m on m.user_id = e.user_id and m.org_id = e.org_id where e.org_id = pg_temp.o() and e.position_code is not null;

-- Cost control approves requisitions and orders: that is the job of a chief, not of a specialist.
update hr_employees set title = 'Maliyet Kontrol Şefi' where org_id = pg_temp.o() and position_code = 'PL-02' and title = 'Maliyet Kontrol Uzmanı';
update profiles set title = 'Maliyet Kontrol Şefi' where id = (select user_id from _p where pos = 'PL-02') and title = 'Maliyet Kontrol Uzmanı';

insert into user_roles(org_id, user_id, role_name)
select pg_temp.o(), p.user_id, r.role from (values
  ('cost_control', 'PL-02'), ('budget_owner', 'INS-PM1'), ('budget_owner', 'ALT-PM1'), ('project_manager', 'INS-PM1'), ('project_manager', 'ALT-PM1'), ('materials_manager', 'SA-MD'), ('procurement_manager', 'SA-MD'),
  ('general_manager', 'GM-01'), ('buyer', 'SA-01'), ('buyer', 'SA-02'), ('buyer', 'SA-03'), ('warehouse_manager', 'INS-DP1'), ('qc_manager', 'KL-MD'), ('hse_manager', 'ISG-MD'), ('finance', 'MI-MD'), ('logistics', 'LJ-MD'),
  ('design_quality', 'MT-MD'), ('construction_manager', 'INS-SS1'), ('construction_manager', 'ALT-SS1'), ('material_code_check', 'MT-01')) r(role, pos)
join _p p on p.pos = r.pos join access_roles a on a.code = r.role and coalesce(a.org_id, pg_temp.o()) = pg_temp.o()
where not exists (select 1 from user_roles u where u.user_id = p.user_id and u.role_name = r.role);

insert into member_profiles(org_id, member_id, profile_id)
select pg_temp.o(), p.member_id, a.id from (values
  ('hr_staff', 'IK-MD'), ('hr_staff', 'IK-01'), ('hr_staff', 'IK-02'), ('payroll_staff', 'IK-MD'), ('payroll_staff', 'IK-01'), ('accountant', 'MI-MD'), ('accountant', 'MI-01'), ('accountant', 'MI-02'),
  ('finance_approver', 'GMY-MAL'), ('finance_approver', 'MI-MD'), ('it_staff', 'BT-MD'), ('it_staff', 'BT-01'), ('it_staff', 'BT-02')) x(code, pos)
join _p p on p.pos = x.pos join access_profiles a on a.code = x.code and a.org_id = pg_temp.o()
where not exists (select 1 from member_profiles m where m.member_id = p.member_id and m.profile_id = a.id);

-- Steps approved by the daily flow without a name: the holder of the role signed them.
update mr_approvals a set approver = demo_feed.holder(a.role_name, m.project_id, m.id::text) from mr m where m.id = a.mr_id and a.org_id = pg_temp.o() and a.approver is null and a.decision in ('approved', 'declined') and a.role_name <> 'originator';
update po_approvals a set approver = demo_feed.holder(a.role_name, o.project_id, o.id::text) from po o where o.id = a.po_id and a.org_id = pg_temp.o() and a.approver is null and a.decision in ('approved', 'declined') and a.role_name <> 'originator';
-- Records that the daily flow had opened in the name of the installation owner go to the people whose work they are.
do $$
declare c record; v_own uuid := demo_feed.owner(); n bigint; v_all bigint := 0;
begin
  if v_own is null then return; end if;
  for c in select k.table_name, k.column_name from information_schema.columns k join information_schema.tables t on t.table_schema = k.table_schema and t.table_name = k.table_name and t.table_type = 'BASE TABLE'
            where k.table_schema = 'public' and k.data_type = 'uuid' and k.table_name in (select distinct table_name from demo_feed.log) loop
    begin
      execute format('update public.%1$I t set %2$I = demo_feed.someone(%1$L, g.project_id, t.id::text || %2$L) from demo_feed.log g where g.row_id = t.id and g.table_name = %1$L and t.%2$I = $1', c.table_name, c.column_name) using v_own;
      get diagnostics n = row_count; v_all := v_all + n;
    exception when others then raise notice '% %: %', c.table_name, c.column_name, sqlerrm; end;
  end loop;
  raise notice 'records given to the team: %', v_all;
end $$;
select (select count(*) from user_roles where org_id = pg_temp.o()) as roles, (select count(*) from member_profiles where org_id = pg_temp.o()) as profiles,
  (select count(*) from mr_approvals where decision = 'approved' and approver is null and role_name <> 'originator') as nameless,
  (select count(distinct role_name) from approval_matrix a where is_active and not exists (select 1 from user_roles u where u.role_name = a.role_name)) as roles_without_holder;
commit;
