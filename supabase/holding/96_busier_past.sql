-- İmece Holding: the last six months as busy as a firm of 3,650 people. Until 2026-12-26 the daily play opened about three
-- requisitions a day for nine sites and one inspection finding every second day. From then on it opens two to six a day per site
-- (demo_daily_feed.sql). This file plays the same purchase chain backwards over the past: day after day from 2026-06-26, every
-- working site gets one to four more requisitions, which go through approval, price requests, quotes, order, shipment, receipt,
-- invoice and payment exactly as in the daily play, dated on the day they happen; and about one quality finding in three days.
-- Chains still open when the past is done simply go on in the daily play.
--
-- Runs in portions (the database stops a call after a few seconds): a cron job does one day a minute and ends itself.
--     select demo_feed.back_start('2026-06-26', '2026-12-25');      progress: select * from demo_feed.back_state;
--     stop at any time:  select cron.unschedule('demo-busier-past');
-- It also stops by itself when the database grows past 7 GB (Pro plan: 8 GB; it was 470 MB on the free plan).

create table if not exists demo_feed.back_mr (mr_id uuid primary key);
create table if not exists demo_feed.back_tried (flow_id uuid primary key, day date not null);
create table if not exists demo_feed.back_state (id int primary key default 1 check (id = 1), next_day date not null, last_day date not null, done_days int not null default 0, stopped text);

-- One past day, first half: every chain of this file that is due moves one stage on. A day with many large requisitions does not fit in one call
-- (the database stops it after two minutes), so it leaves at p_until and says false; the next call goes on with the chains not tried that day.
create or replace function demo_feed.back_due(p_day date, p_until timestamptz) returns boolean language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare f demo_feed.flow;
begin
  if extract(isodow from p_day) = 7 or demo_feed.holiday(p_day) then return true; end if;
  for f in select y.* from demo_feed.flow y join demo_feed.back_mr b on b.mr_id = y.mr_id where y.due <= p_day and not exists (select 1 from demo_feed.back_tried t where t.flow_id = y.id and t.day = p_day) order by y.due, y.id loop
    if clock_timestamp() > p_until then return false; end if;
    begin
      perform demo_feed.advance(p_day, f);
    exception when query_canceled then raise;
      when others then
      insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, f.project_id, 'back:' || f.stage, sqlerrm);
    end;
    insert into demo_feed.back_tried values (f.id, p_day) on conflict (flow_id) do update set day = excluded.day;
  end loop;
  return true;
end $function$;

-- Second half: new requisitions on the working sites and findings.
create or replace function demo_feed.back_day(p_day date) returns void language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare p record; flt record; i int; v_who uuid; v_name text; v_no text; v_vendor uuid;
begin
  if extract(isodow from p_day) = 7 or demo_feed.holiday(p_day) then return; end if;
  -- A site works when its contract has begun and timesheets were written that week.
  for p in select x.id, x.org_id, x.job_no from projects x where x.is_active
             and not exists (select 1 from fin_prime_contracts pc where pc.project_id = x.id and (pc.status = 'draft' or pc.start_date > p_day))
             and exists (select 1 from timesheets t where t.project_id = x.id and t.work_date between p_day - 7 and p_day) order by x.job_no loop
    for i in 1 .. case when extract(isodow from p_day) < 6 then 1 + demo_feed.pct(p.id::text || p_day || 'geri') % 4 when demo_feed.pct(p.id::text || p_day || 'geri') < 30 then 1 else 0 end loop
      begin
        perform demo_feed.new_purchase(p_day, p.id);
      exception when others then
        insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, p.id, 'back:new_purchase', sqlerrm);
      end;
    end loop;
    insert into demo_feed.back_mr select g.row_id from demo_feed.log g where g.run_day = p_day and g.table_name = 'mr' and g.project_id = p.id on conflict do nothing;
    -- Quality: the inspectors of the site, as in demo_feed.quality.
    continue when extract(isodow from p_day) > 5 or demo_feed.pct(p.id::text || p_day || 'bulgu-geri') >= 33;
    begin
      select y.* into flt from demo_feed.faults() y where y.n < 9 order by demo_feed.pct(p_day::text || p.job_no || y.n || 'hata-geri'), y.n limit 1;
      select t.vendor_id into v_vendor from timesheets t where t.project_id = p.id and t.work_date between p_day - 7 and p_day and t.vendor_id is not null group by 1 order by demo_feed.pct(t.vendor_id::text || p_day), 1 limit 1;
      v_who := demo_feed.who(case when demo_feed.pct(p_day::text || p.job_no || 'kim-geri') < 50 then 'KL-01' else 'KL-02' end);
      select h.first_name || ' ' || h.last_name into v_name from hr_employees h where h.user_id = v_who;
      select 'NCR-' || p.job_no || '-' || lpad((coalesce(max(substring(c.number from '(\d+)$')::int), 0) + 1)::text, 3, '0') into v_no from ncr c where c.number ~ ('^NCR-' || p.job_no || '-\d+$');
      perform demo_feed.ins(p_day, p.id, 'ncr', jsonb_build_object('project_id', p.id, 'org_id', p.org_id, 'number', v_no, 'title', flt.title, 'discipline', flt.disc, 'severity', flt.sev, 'category', flt.category, 'location', (array['A blok', 'B blok', 'Kat 3', 'Aks C-D / 3-5', 'Açık saha', 'Teknik hacim'])[1 + demo_feed.pct(v_no) % 6],
        'vendor_id', v_vendor, 'status', 'open', 'due_date', p_day + 14, 'raised_by', v_name, 'created_by', v_who, 'source', 'inspection', 'description', flt.title || '. Ölçüm ve fotoğraflar kayda alındı.'));
    exception when others then
      insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, p.id, 'back:ncr', sqlerrm);
    end;
  end loop;
  -- Findings of the past move on like those of the daily play: action after two days, checked after about ten, closed after about three weeks.
  update ncr n set status = 'action', containment = 'Alan işaretlendi, devam eden imalat durduruldu.', disposition = case when x.n = 9 then 'return_to_vendor' when x.n = 3 then 'scrap' else 'rework' end, disposition_at = p_day + time '11:00', root_cause_code = x.cause, root_cause = x.why, category = coalesce(n.category, x.category)
    from demo_feed.log g, demo_feed.faults() x where g.row_id = n.id and g.table_name = 'ncr' and g.run_day <= p_day - 2 and n.status = 'open' and x.n = coalesce((select y.n from demo_feed.faults() y where y.title = n.title), 9);
  update ncr n set status = 'verify', corrective_action = x.fix, fix_kind = x.kind from demo_feed.log g, demo_feed.faults() x where g.row_id = n.id and g.table_name = 'ncr' and g.run_day <= p_day - 8 - demo_feed.pct(n.id::text) % 5 and n.status = 'action' and n.corrective_action is null and x.n = coalesce((select y.n from demo_feed.faults() y where y.title = n.title), 9);
  update ncr n set status = 'closed', closed_date = p_day, verification = 'Düzeltme sahada yerinde doğrulandı.', verified_by = demo_feed.who('KL-02'), verified_at = p_day + time '10:20', approval_note = 'Kapanış uygun.', approved_at = p_day + time '15:30', approved_by = (select h.first_name || ' ' || h.last_name from hr_employees h where h.position_code = 'KL-MD' limit 1), effectiveness_due = p_day + 30 + demo_feed.pct(n.id::text || 'etki') % 15
    from demo_feed.log g where g.row_id = n.id and g.table_name = 'ncr' and g.run_day <= p_day - 12 - demo_feed.pct(n.id::text) % 9 and n.status = 'verify';
end $function$;

-- The daily play must not touch these chains: their dates lie in the past, so it would move them all on today. Before it runs they are put
-- on hold (another stage name and a far date, still there so that nothing adopts them a second time), afterwards they are released.
alter table demo_feed.back_state add column if not exists held boolean not null default false;
create or replace function demo_feed.back_hold(p_hold boolean) returns void language plpgsql set search_path to 'public', 'pg_temp' as $function$
begin
  if p_hold then
    update demo_feed.flow y set stage = 'hold:' || y.stage, due = y.due + 36500 from demo_feed.back_mr b, demo_feed.back_state s where b.mr_id = y.mr_id and s.next_day <= s.last_day and y.stage not like 'hold:%';
  else
    update demo_feed.flow y set stage = substr(y.stage, 6), due = y.due - 36500 where y.stage like 'hold:%';
  end if;
  update demo_feed.back_state set held = p_hold where id = 1;
end $function$;

-- One portion: the next day, and a second one when the first was quick. Ends the cron job when the last day is done or the database is full.
create or replace function demo_feed.back_next() returns void language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare s demo_feed.back_state; t0 timestamptz := clock_timestamp();
begin
  for k in 1 .. 2 loop
    select * into s from demo_feed.back_state where id = 1 for update;
    if s.next_day > s.last_day or s.stopped is not null then
      perform demo_feed.back_hold(false);
      perform cron.unschedule(j.jobname) from cron.job j where j.jobname in ('demo-busier-past', 'demo-past-hold', 'demo-past-release');
      return;
    end if;
    if s.held then return; end if;
    if pg_database_size(current_database()) > 7000::bigint * 1024 * 1024 then
      update demo_feed.back_state set stopped = 'database over 7 GB on ' || s.next_day where id = 1;
      perform cron.unschedule('demo-busier-past');
      return;
    end if;
    if not demo_feed.back_due(s.next_day, t0 + interval '35 seconds') or clock_timestamp() - t0 > interval '25 seconds' then return; end if;
    perform demo_feed.back_day(s.next_day);
    update demo_feed.back_state set next_day = s.next_day + 1, done_days = done_days + 1 where id = 1;
    exit when clock_timestamp() - t0 > interval '20 seconds';
  end loop;
end $function$;

create or replace function demo_feed.back_start(p_from date, p_to date) returns void language plpgsql set search_path to 'public', 'pg_temp' as $function$
begin
  insert into demo_feed.back_state(id, next_day, last_day) values (1, p_from, p_to)
    on conflict (id) do update set next_day = excluded.next_day, last_day = excluded.last_day, done_days = 0, stopped = null;
  perform demo_feed.back_pace('*/6 * * * *');
end $function$;

-- The small database server slows down for everybody after some minutes of full work, so a portion runs only every six minutes. On a bigger server: '* * * * *'.
create or replace function demo_feed.back_pace(p_schedule text) returns void language plpgsql set search_path to 'public', 'pg_temp' as $function$
begin
  perform cron.schedule('demo-busier-past', p_schedule, 'select demo_feed.back_next()');
  perform cron.schedule('demo-past-hold', '25 4 * * *', 'select demo_feed.back_hold(true)');
  perform cron.schedule('demo-past-release', '40 5 * * *', 'select demo_feed.back_hold(false)');
end $function$;
