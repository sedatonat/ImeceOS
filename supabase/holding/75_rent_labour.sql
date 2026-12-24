-- Rental invoices, minimum labour and the social security of subcontractors (0148): one year of invoices, the months of every site in Türkiye.
-- Needs supabase/demo_daily_feed.sql: the same functions carry the flow on from tomorrow. Runs again without harm.
-- Also repairs two things: subcontractor crews were booked on material suppliers, and two rented pumps stood unused in the yard while the rent went on.
-- Three parts, so that each stays short on a small server; every part leaves what it already did alone.
do $$
declare v_org uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; v_today date := least((now() at time zone 'Europe/Istanbul')::date, date '2026-12-24');
begin
  -- ───────────── Who works with it ─────────────
  insert into team_members(team_code, user_id, role, source, org_id)
    select t.code, e.user_id, case e.position_code when 'MAK-GM' then 'lead' else 'member' end, 'manual', v_org from teams t join hr_employees e on e.position_code in ('MAK-GM', 'MAK-01') and e.user_id is not null where t.code = 'EQP-CENTRAL' on conflict do nothing;

  -- ───────────── The site of every person: it stood in the note only ─────────────
  update hr_employees e set project_id = p.id from projects p where e.project_id is null and p.org_id = e.org_id and substring(e.note from '^Proje (\d+)') = p.job_no;

  -- ───────────── The firm of every subcontractor crew ─────────────
  insert into st_crews(org_id, project_id, crew, vendor_id, updated_by, updated_at)
    select v_org, p.id, x.crew, v.id, (select user_id from hr_employees where position_code = 'PL-01'), v_today + time '09:00'
      from (values ('20005', 'Taşeron elektrik', 'Volt Elektrik Taahhüt'), ('20007', 'Taşeron elektrik', 'Main Ausbau'), ('20009', 'Taşeron kaba inşaat', 'Dicle Betonarme'), ('20009', 'Taşeron mekanik', 'Fırat Tesisat'), ('20009', 'Taşeron elektrik', 'Sahil Elektrik'),
        ('20010', 'Taşeron kaba inşaat', 'Temel Beton Taahhüt'), ('20010', 'Taşeron mekanik', 'İklim Mekanik'), ('20010', 'Taşeron elektrik', 'Volt Elektrik Taahhüt'), ('20011', 'Taşeron elektrik', 'Sahil Elektrik')) x(job, crew, firm)
      join projects p on p.job_no = x.job and p.org_id = v_org join vendors v on v.name = x.firm and v.org_id = v_org and v.vendor_type = 'subcontractor' on conflict do nothing;
  create table if not exists demo_feed.crew_firms_before as select t.project_id, t.crew, t.vendor_id, count(*) as days from timesheets t join st_crews c on c.project_id = t.project_id and c.crew = t.crew where t.vendor_id is distinct from c.vendor_id and t.crew like 'Taşeron %' group by 1, 2, 3;
  update timesheets t set vendor_id = c.vendor_id from st_crews c where c.project_id = t.project_id and c.crew = t.crew and t.vendor_id is distinct from c.vendor_id and t.crew like 'Taşeron %' and t.org_id = v_org;
end $$;

-- ───────────── Rented machines ─────────────
do $$
declare v_org uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; v_today date := least((now() at time zone 'Europe/Istanbul')::date, date '2026-12-24'); m date; f record; v_in date; n int;
begin
  if exists (select 1 from eq_rental_bills) then return; end if;
  update eq_rentals r set status = 'OFF_HIRED', off_hire = date '2026-11-12' where r.number = 'ERH-000022' and r.status = 'ON_HIRE' and not exists (select 1 from eq_assignments a where a.asset_id = r.asset_id and a.status = 'ON_SITE');
  update eq_rentals r set status = 'OFF_HIRED', off_hire = date '2026-12-11' where r.number = 'ERH-000014' and r.status = 'ON_HIRE' and not exists (select 1 from eq_assignments a where a.asset_id = r.asset_id and a.status = 'ON_SITE');
  -- The daily flow wrote slips for a few machines only since the middle of December: rented ones get theirs for the days that are missing.
  for f in select d::date as day, p.id from generate_series(date '2026-12-14', v_today, interval '1 day') d, projects p where extract(isodow from d) < 7 and p.org_id = v_org order by 1, 2 loop perform demo_feed.rent_slips(f.day, f.id); end loop;
  for m in select d::date from generate_series(date '2026-01-01', date '2026-11-01', interval '1 month') d loop
    for f in select distinct k.vendor_id, v.name from eq_rentals k join vendors v on v.id = k.vendor_id where k.org_id = v_org loop
      n := 3 + demo_feed.pct(f.vendor_id::text || m) % 5;
      v_in := case when m = date '2026-11-01' and f.name = 'Bozkır Hafriyat' then date '2026-12-18' else demo_feed.office_day((m + interval '1 month')::date, n) end;   -- one invoice of November came late and still waits for a decision
      perform demo_feed.rent_bill(to_char(m, 'YYYY-MM'), f.vendor_id, v_in);
    end loop;
    perform demo_feed.rentals(least((m + interval '2 months')::date - 1, v_today));
  end loop;
  perform demo_feed.rentals(v_today);
end $$;

-- ───────────── Sites in Türkiye at the social security office ─────────────
do $$
declare v_org uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; v_today date := least((now() at time zone 'Europe/Istanbul')::date, date '2026-12-24');
begin
  if exists (select 1 from pr_declarations) then return; end if;
  insert into pr_sites(project_id, org_id, file_no, kind, ratio_code, ratio, area_m2, class, started_on, finished_on, note, updated_by, updated_at)
    select p.id, v_org, 'DEMO-34-' || x.job, x.kind, x.code, r.ratio, x.area, x.class, x.a, x.z, x.note, (select user_id from hr_employees where position_code = 'IK-01'), date '2026-01-12' + time '11:00'
      from (values ('20001', 'building', 'building', 186000, 'III-B', date '2025-03-01', null::date, 'Özel bina: ruhsattaki alan ve yapı sınıfı'), ('20003', 'contract', 'road', null, null, date '2025-06-01', null, 'Sanat yapıları ayrı bildirilecek'),
        ('20006', 'contract', 'building', null, null, date '2024-11-01', null, null), ('20009', 'contract', 'bridge_rc', null, null, date '2023-02-01', date '2025-12-31', 'İş bitti, ilişiksiz yazısı alınacak'), ('20011', 'contract', 'building', null, null, date '2026-11-01', null, null))
        x(job, kind, code, area, class, a, z, note) join projects p on p.job_no = x.job and p.org_id = v_org join pr_labour_ratios r on r.org_id = v_org and r.code = x.code on conflict do nothing;
  perform demo_feed.declarations(v_today, '2023-02');

  -- ───────────── A payment is checked against the declarations as well ─────────────
  insert into payment_doc_rules(org_id, kind, applies_to) values (v_org, 'sgk_month', 'subcontract') on conflict do nothing;
end $$;
select (select count(*) from eq_rental_bills) as bills, (select count(*) from eq_rental_bills where status = 'objected') as objected, (select count(*) from pr_declarations where vendor_id is null) as own_months, (select count(*) from pr_declarations where vendor_id is not null) as firm_months,
  (select count(*) from hr_employees where project_id is not null) as people_with_a_site;
