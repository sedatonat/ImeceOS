-- Fabrication and erection, scaffolds, changed drawings (0163): the girders of the river bridge, the steel and the pipe spools of the power plant, precast girders of the motorway, the scaffolds of ten sites
-- and the paper copies that are exchanged when a drawing changes. Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md).
-- Run after supabase/demo_daily_feed.sql: the working days since the middle of September are played with its functions, which carry everything on from tomorrow. Running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id in (pg_temp.w('MT-02'), pg_temp.w('KL-02'), pg_temp.w('LJ-01'), pg_temp.w('INS-SS1'), pg_temp.w('ALT-SS1'), pg_temp.w('MAK-01'), pg_temp.w('PL-01'))
 where a.org_id = pg_temp.o() and a.code = 'fabrication_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

do $$
declare d date; v_today date := core_today(); r record; n int := 0;
begin
  if exists (select 1 from fb_lots where org_id = pg_temp.o()) then return; end if;
  for d in select g::date from generate_series(date '2026-09-14', v_today, '1 day') g where extract(isodow from g) < 7 and not demo_feed.holiday(g::date) order by 1 loop
    perform demo_feed.shop(d);
    if d >= '2026-09-21' then perform demo_feed.scaffolds(d); end if;
    if d >= '2026-11-16' then perform demo_feed.revise(d); end if;
    -- Two days ago the drawing of the girders that are in the shop now changed again; nobody has looked at it yet
    if d = v_today - 2 then perform demo_feed.new_revision(d, (select x.id from dc_documents x where x.title = 'Ana kiriş imalat resmi, 3. ve 4. açıklık' and x.org_id = pg_temp.o())); end if;
  end loop;

  -- Lines of the last weeks that carried no drawing number get one; a few of them name a drawing that changed after the order was placed
  update mr_lines l set drawing_no = demo_feed.drawing_for(q.project_id, l.id::text) from mr q join demo_feed.log g on g.row_id = q.id and g.table_name = 'mr' where l.mr_id = q.id and l.drawing_no is null and demo_feed.pct(l.id::text || 'drawing') < 60;
  update po_lines l set drawing_no = m.drawing_no from mr_lines m join mr q on q.id = m.mr_id join demo_feed.log g on g.row_id = q.id and g.table_name = 'mr' where l.mr_line_id = m.id and l.drawing_no is null and m.drawing_no is not null;
  for r in select x.id, x.project_id, x.number, v.created_at from dc_documents x join dc_revisions v on v.id = x.current_rev_id where x.org_id = pg_temp.o() and x.doc_type = 'DWG' and v.rev <> '00' and v.created_at >= v_today - 24 and en_rev_stage(v.purpose, v.doc_status, v.review_code, v.review_status, v.placeholder) = 3 order by v.created_at desc loop
    update po_lines l set drawing_no = r.number where l.id = (select k.id from po_lines k join po o on o.id = k.po_id where o.project_id = r.project_id and o.status in ('waiting', 'approved') and o.created_at < r.created_at and not coalesce(k.deleted, false) and (k.drawing_no is null or exists (select 1 from demo_feed.log g where g.row_id = o.id))
       and not exists (select 1 from dc_documents y join dc_revisions w on w.id = y.current_rev_id where y.number = k.drawing_no and y.project_id = r.project_id and w.created_at >= v_today - 24) order by o.created_at desc, k.item_no limit 1);
    if found then n := n + 1; end if;
    exit when n >= 5;
  end loop;
end $$;

commit;
