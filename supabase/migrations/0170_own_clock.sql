-- 0170: the work that has to happen by itself no longer needs the web host. Reminders of quality records, the queue of the test provider for
-- e-documents, requisitions from the minimum stock and the rates of the central bank run in the database (pg_cron), without any key.
-- Notices for other people were refused by the row rules when the site had no server key: nobody was told. They now go through notice_send.

-- ───────── Notices from one person to others ─────────
create or replace function public.notice_send(p jsonb) returns table(id uuid, user_id uuid, emailed_at timestamptz, push_wanted boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare org uuid := current_org();
begin
  if auth.uid() is null or org is null or not is_active() then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  return query
    insert into notifications(org_id, user_id, event, title, body, link, ncr_id, critical, dedupe_key, email_wanted, emailed_at, push_wanted, created_by)
      select org, r.user_id, r.event, left(r.title, 300), left(r.body, 1000), r.link, r.ncr_id, coalesce(r.critical, false), r.dedupe_key, coalesce(r.email_wanted, false), r.emailed_at, coalesce(r.push_wanted, false), auth.uid()
        from jsonb_to_recordset(p) as r(user_id uuid, event text, title text, body text, link text, ncr_id uuid, critical boolean, dedupe_key text, email_wanted boolean, emailed_at timestamptz, push_wanted boolean)
        join org_members m on m.org_id = org and m.user_id = r.user_id and m.status = 'active'
       where r.title is not null and r.link ~ '^/app(/|\?|$)' and exists (select 1 from notify_rules e where e.event = r.event)
         and (r.ncr_id is null or exists (select 1 from ncr n where n.id = r.ncr_id and n.org_id = org))
    on conflict (dedupe_key) do nothing
    returning notifications.id, notifications.user_id, notifications.emailed_at, notifications.push_wanted;
end $$;
revoke all on function public.notice_send(jsonb) from public, anon;
grant execute on function public.notice_send(jsonb) to authenticated;

-- ───────── Quality records: due, late, raised ─────────
-- The lead of a team and a deputy whose time has not run out; everybody when there is no lead, or when the team works without "lead first".
create or replace function public.nc_team_people(p_team text, p_leads boolean default false) returns setof uuid
language sql stable security definer set search_path = public as $$
  with m as (select user_id, role = 'lead' or role = 'deputy' and coalesce(deputy_until >= core_today(), true) as leads from team_members where team_code = p_team)
  select m.user_id from m join teams t on t.code = p_team
   where m.leads or not exists (select 1 from m x where x.leads) or not (p_leads or t.route_mode = 'lead_first')
$$;
revoke all on function public.nc_team_people(text, boolean) from public, anon, authenticated;

-- One line a morning per person, when something new is due or late, and on Mondays everything still open.
-- A late record is raised: after 1 day to the lead of the team, after 3 to the quality lead of the project, after 7 to its project manager and the head of quality; half the time when it is critical.
create or replace function public.nc_remind() returns integer
language plpgsql security definer set search_path = public as $$
declare v_day date := core_today(); n int; more int;
begin
  with o as materialized (
    select x.id, x.org_id, x.project_id, x.number || ' · ' || x.title as what, x.due_date as due, x.severity = 'critical' as crit from ncr x
     where x.status not in ('closed', 'void', 'draft') and x.due_date <= v_day + 2
  ), a as materialized (select o.*, s.kind, s.ref from o join ncr_assignees s on s.ncr_id = o.id and s.role = 'responsible'),
  own as (
    select a.id, a.ref::uuid as user_id from a where a.kind = 'user'
    union select a.id, u from a cross join lateral nc_team_people(a.ref) u where a.kind = 'team'
    union select a.id, p.id from a join vendors v on v.id::text = a.ref join profiles p on lower(btrim(p.company)) = lower(btrim(v.name)) where a.kind = 'vendor'
  ), up as (
    select a.id, u as user_id, 1 as d from a cross join lateral nc_team_people(a.ref, true) u where a.kind = 'team'
    union select o.id, u, s.d from o join lateral (values (3, 'project', array['Kalite%', 'QC%', 'Quality%']), (7, 'project', array['Proje%', 'Project%']), (7, 'central', array['Kalite%', 'QC%', 'Quality%'])) as s(d, scope, names) on true
      join teams t on t.org_id = o.org_id and t.is_active and t.scope = s.scope and t.department ilike any (s.names) and (s.scope = 'central' or t.project_id = o.project_id)
      cross join lateral nc_team_people(t.code, true) u
  ), item as (   -- `since`: the day on which it became so
    select o.*, w.user_id, case when o.due < v_day then 'late' else 'soon' end as kind, case when o.due < v_day then o.due + 1 else o.due - 2 end as since from own w join o on o.id = w.id
    union all
    select o.*, r.user_id, 'raised', min(o.due + case when o.crit then ceil(r.d / 2.0)::int else r.d end) from up r join o on o.id = r.id
     where not exists (select 1 from own w where w.id = r.id and w.user_id = r.user_id) and o.due + case when o.crit then ceil(r.d / 2.0)::int else r.d end <= v_day
     group by o.id, o.org_id, o.project_id, o.what, o.due, o.crit, r.user_id
  ), person as (
    select i.org_id, i.user_id, count(*) filter (where i.kind = 'late') as late, count(*) filter (where i.kind = 'soon') as soon, count(*) filter (where i.kind = 'raised') as raised,
           bool_or(i.since > k.told) as fresh, bool_or(i.crit and i.kind <> 'soon') as crit, count(*) filter (where i.kind <> 'soon') > 0 as over,
           array_agg(i.what || ' · ' || to_char(i.due, 'DD.MM.YYYY') order by array_position(array['late', 'soon', 'raised'], i.kind), i.crit desc, i.due, i.what) as list
      from item i join profiles p on p.id = i.user_id and p.status = 'active'
      cross join lateral (select greatest(v_day - 7, coalesce(max((x.created_at at time zone 'Europe/Istanbul')::date), v_day - 1)) as told   -- their last line, a week back at most
                            from notifications x where x.user_id = i.user_id and x.dedupe_key like 'nc:day:' || i.org_id || ':%') k
     group by i.org_id, i.user_id
  ), told as (
    insert into notifications(org_id, user_id, event, title, body, link, critical, dedupe_key, email_wanted, push_wanted, created_by)
      select p.org_id, p.user_id, e.event,
             'NCRs: ' || concat_ws(', ', case when late > 0 then late || ' late' end, case when soon > 0 then soon || ' due within 2 days' end, case when raised > 0 then raised || ' raised to you' end),
             array_to_string(list[1:3], ' | ') || case when cardinality(list) > 3 then ' +' || (cardinality(list) - 3) else '' end,
             case when late > 0 or raised > 0 then '/app/site/ncr?f=gecikmis' else '/app/site/ncr?f=acik' end, crit, 'nc:day:' || p.org_id || ':' || p.user_id || ':' || v_day,
             coalesce(r.email, true) and coalesce(f.email, true), coalesce(r.push, false) and coalesce(f.push, true), null
        from person p cross join lateral (select case when p.over then 'overdue' else 'due' end as event) e
        left join notify_rules r on r.event = e.event left join notify_prefs f on f.user_id = p.user_id and f.category = 'due'
       where fresh or extract(isodow from v_day) = 1
      on conflict (dedupe_key) do nothing returning 1
  )
  select count(*) into n from told;

  -- "Lead first": when no lead opened the notice of a new record within a day, the whole team gets it.
  insert into notifications(org_id, user_id, event, title, body, link, ncr_id, critical, dedupe_key, email_wanted, push_wanted, created_by)
    select x.org_id, m.user_id, 'assigned', x.number || ' assigned to your team · ' || x.title, 'Sent to the whole team because the team lead did not open it within 24 hours.', '/app/site/ncr/' || x.id, x.id, x.severity = 'critical',
           'fallback:' || x.id || ':' || a.ref || ':' || m.user_id, x.severity = 'critical' or coalesce(r.email, true) and coalesce(f.email, false), x.severity = 'critical' or coalesce(r.push, false) and coalesce(f.push, false), null
      from ncr x join ncr_assignees a on a.ncr_id = x.id and a.kind = 'team' and a.role = 'responsible' join teams t on t.code = a.ref and t.route_mode = 'lead_first'
      join team_members m on m.team_code = t.code join profiles p on p.id = m.user_id and p.status = 'active'
      left join notify_rules r on r.event = 'assigned' left join notify_prefs f on f.user_id = m.user_id and f.category = 'team'
      cross join lateral (select min(o.created_at) as first, bool_or(o.read_at is not null) as seen from notifications o where o.ncr_id = x.id and o.event in ('assigned', 'pending') and o.user_id in (select nc_team_people(t.code, true))) l
     where x.status not in ('closed', 'void', 'draft') and l.first < now() - interval '24 hours' and not l.seen and m.user_id not in (select nc_team_people(t.code, true))
    on conflict (dedupe_key) do nothing;
  get diagnostics more = row_count;
  return n + more;
end $$;
revoke all on function public.nc_remind() from public, anon, authenticated;
grant execute on function public.nc_remind() to service_role;

-- ───────── E-documents: the queue of the test provider ─────────
-- Same as before, plus the queue below: a signed-in person moves a document only through edoc_request or edoc_try_queue.
create or replace function public.edoc_doc_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  frozen text[] := array['status','provider','provider_ref','answer_note','queued_at','sent_at','answered_at'];
  via text := coalesce(current_setting('edoc.via', true), '');
  ok boolean;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' or old.number is not null then
      raise exception 'An e-document that has received a number or been sent cannot be deleted.' using errcode = '42501';
    end if;
    return old;
  end if;
  if new.org_id <> old.org_id or new.ettn <> old.ettn or new.kind <> old.kind or new.created_by <> old.created_by then
    raise exception 'The type, ETTN and owner of an e-document do not change.' using errcode = '42501';
  end if;
  if old.number is not null and new.number is distinct from old.number then
    raise exception 'The e-document number does not change once assigned.' using errcode = '42501';
  end if;
  if old.status <> 'draft' and (to_jsonb(new) - frozen) <> (to_jsonb(old) - frozen) then
    raise exception 'The content of an e-document that has gone out for sending cannot be changed.' using errcode = '42501';
  end if;
  if new.status = old.status then
    return new;
  end if;
  ok := (old.status, new.status) in (('draft','queued'), ('queued','sent'), ('queued','rejected'), ('sent','accepted'),
                                     ('sent','rejected'), ('sent','cancelled'), ('accepted','cancelled'));
  if not ok then
    raise exception 'An e-document cannot move from status % to status %.', old.status, new.status using errcode = '42501';
  end if;
  if auth.uid() is not null and current_setting('role') = 'authenticated' and via <> 'queue'
     and not (old.status = 'draft' and new.status = 'queued' and via = 'request') then
    raise exception 'The e-document status changes only through the sending queue.' using errcode = '42501';
  end if;
  return new;
end $$;

-- The test provider sends nothing to anybody, so the database can answer for it (as src/lib/edoc/providers/mock.ts does). Organisations with a real provider are left to the server of the site.
create or replace function public.edoc_try_queue(p_org uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q record; d edoc_documents; note text; bad text; went text; done int := 0; dead int := 0;
begin
  if auth.uid() is not null or current_setting('role', true) = 'authenticated' then
    if p_org is null or p_org is distinct from current_org() or not is_active() or not (has_perm(p_org, 'edoc.documents.view') or has_perm(p_org, 'edoc.inbox.answer')) then
      raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  end if;
  if p_org is null then   -- once a day: what became of the documents that were sent
    insert into edoc_outbox(org_id, document_id, op, idempotency_key)
      select e.org_id, e.id, 'status', e.id || ':status:' || to_char(core_today(), 'YYYYMMDD') from edoc_documents e left join edoc_settings s on s.org_id = e.org_id
       where e.status = 'sent' and coalesce(s.provider, 'mock') = 'mock' on conflict (org_id, idempotency_key) do nothing;
  end if;
  perform set_config('edoc.via', 'queue', true);
  for q in select o.* from edoc_outbox o left join edoc_settings s on s.org_id = o.org_id
            where o.state = 'pending' and o.next_at <= now() and coalesce(s.provider, 'mock') = 'mock' and (p_org is null or o.org_id = p_org) order by o.next_at, o.created_at limit 100 for update of o skip locked loop
    note := null; bad := null; went := null; d := null;
    if q.op = 'answer' then
      if (q.payload->>'accept')::boolean is not true and nullif(btrim(q.payload->>'note'), '') is null then bad := 'A rejection reason is required.';
      else
        note := case when (q.payload->>'accept')::boolean then 'Test: acceptance reply sent.' else 'Test: rejection reply sent.' end;
        update edoc_inbox set status = case when (q.payload->>'accept')::boolean then 'accepted' else 'rejected' end, answer_note = coalesce(q.payload->>'note', answer_note), answered_at = now() where id = q.inbox_id and status = 'received';
      end if;
    else
      select * into d from edoc_documents where id = q.document_id for update;
      if q.op = 'send' and d.status = 'queued' then
        bad := case when d.xml is null or d.number is null then 'XML or number is missing.'
                    when substring(d.xml from '<cbc:UUID[^>]*>([^<]*)</cbc:UUID>') is distinct from d.ettn::text then 'The ETTN in the XML differs from the ETTN being sent.'
                    when substring(d.xml from '<cbc:ID[^>]*>([^<]*)</cbc:ID>') is distinct from d.number then 'The document number in the XML is different.'
                    when d.kind = 'efatura' and length(d.receiver_vkn) <> 10 then 'The buyer is not an e-invoice user: issue an e-Archive invoice.' end;
        if bad is null then
          went := 'sent'; note := 'Test: sent (not sent to GİB)';
          update edoc_documents set provider = 'mock', provider_ref = concat_ws('|', 'MOCK', d.kind, case when d.xml ~ '<cbc:ProfileID[^>]*>TICARIFATURA<' then 'TICARI' else 'TEMEL' end, d.receiver_vkn, floor(extract(epoch from now()) * 1000)::bigint, d.ettn) where id = d.id;
        end if;
      elsif q.op = 'status' and d.status = 'sent' then went := 'accepted'; note := case d.kind when 'earsiv' then 'Test: added to the e-Archive report.' else 'Test: reached the buyer.' end;
      elsif q.op = 'cancel' and d.status in ('sent', 'accepted') then went := 'cancelled'; note := case d.kind when 'earsiv' then 'Test: e-Archive invoice cancelled.' else 'Test: cancel/objection recorded for ' || d.ettn || '.' end;
      end if;
      if bad is not null then went := 'rejected'; end if;
      if went is not null then
        update edoc_documents set status = went, answer_note = case when bad is null then note else 'The provider did not accept it: ' || bad end,
               sent_at = case when went = 'sent' then now() else sent_at end, answered_at = case when went = 'sent' then answered_at else now() end where id = d.id;
      end if;
    end if;
    update edoc_outbox set state = case when bad is null then 'done' else 'dead' end, done_at = case when bad is null then now() end, locked_at = null, last_error = bad, attempts = attempts + 1 where id = q.id;
    if bad is null then done := done + 1; else dead := dead + 1; end if;
    if note is not null or bad is not null then
      insert into edoc_events(org_id, document_id, inbox_id, kind, detail, actor) values (q.org_id, q.document_id, q.inbox_id, case when bad is not null then 'error' when q.op = 'send' then 'sent' else q.op end, coalesce(bad, note), null);
    end if;
  end loop;
  perform set_config('edoc.via', '', true);
  return jsonb_build_object('done', done, 'dead', dead);
end $$;
revoke all on function public.edoc_try_queue(uuid) from public, anon;
grant execute on function public.edoc_try_queue(uuid) to authenticated, service_role;

-- ───────── Minimum stock: requisitions by themselves ─────────
-- For approved rules marked "Auto MR": one draft per warehouse for what is below the reorder point. What is on the way or already asked for counts as stock (src/lib/minstock.ts holds the same sum for the pages).
create or replace function public.ms_order_run() returns integer
language plpgsql security definer set search_path = public as $$
declare w record; v uuid; n int := 0;
begin
  for w in
    with r as (
      select m.*, coalesce(s.on_hand, 0) + coalesce(s.on_order, 0) + coalesce(s.open_req, 0) as pos, coalesce(m.min_qty, 0) + coalesce(m.lead_days, 0) * coalesce(m.daily_usage, 0) as rop
        from min_stock m left join v_min_stock s on s.id = m.id where m.auto_mr and m.status = 'approved'
    ), q as (
      select r.*, ceil(case r.policy when 'cover' then greatest(rop - pos, 0) + coalesce(cover_days, 0) * coalesce(daily_usage, 0)
                                     when 'eoq' then greatest(round(sqrt(2 * coalesce(daily_usage, 0) * 365 * 50)), coalesce(reorder_qty, 0), rop - pos)
                                     else coalesce(nullif(reorder_qty, 0), greatest(rop - pos, 0)) end) as qty
        from r where pos < coalesce(min_qty, 0) or pos <= rop
    )
    select h.id, h.org_id, h.project_id, h.code, (array_agg(coalesce(q.approved_by, q.requested_by) order by q.description, q.id))[1] as owner, array_agg(q.id) as rules,
           jsonb_agg(jsonb_build_object('d', q.description, 's', q.stock_code, 'u', q.unit, 'q', q.qty, 'g', q.material_group) order by q.description, q.id) as list
      from q join warehouses h on h.id = q.warehouse_id where q.qty > 0 and h.project_id is not null group by h.id
  loop
    continue when w.owner is null;
    begin   -- a warehouse whose project is closed does not stop the others
      insert into mr(org_id, project_id, originator, division, mr_type, commodity, title, remarks, urgency)
        values (w.org_id, w.project_id, w.owner, '200', 'MR', 'GEN', 'Minimum stock replenishment · ' || w.code || ' · ' || to_char(core_today(), 'DD.MM.YYYY'), 'Opened automatically by the minimum stock scheduled job', 'normal') returning id into v;
      insert into mr_lines(org_id, mr_id, item_no, description, stock_code, unit, qty, material_type, notes)
        select w.org_id, v, x.n, x.j->>'d', x.j->>'s', x.j->>'u', (x.j->>'q')::numeric, 'consumable', 'Material group: ' || (x.j->>'g') from jsonb_array_elements(w.list) with ordinality as x(j, n);
      update min_stock set last_mr_id = v where id = any (w.rules);
      n := n + 1;
    exception when others then raise warning 'minimum stock %: %', w.code, sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.ms_order_run() from public, anon, authenticated;
grant execute on function public.ms_order_run() to service_role;

-- ───────── Exchange rates of the central bank ─────────
-- Reads the daily bulletin (today.xml) and keeps the forex buying rate per 1 unit, shared by all organisations. A rate somebody typed for that day stays.
create or replace function public.fx_take(p_xml text) returns integer
language plpgsql security definer set search_path = public as $$
declare raw text := substring(p_xml from '<Tarih_Date[^>]* Tarih="([^"]*)"'); n int;
begin
  if p_xml !~ '<Tarih_Date' then raise exception 'TCMB bulletin not recognised (no Tarih_Date).'; end if;
  if raw is null or raw !~ '^\d{2}[./]\d{2}[./]\d{4}$' then raise exception 'Could not read the TCMB bulletin date: %', coalesce(raw, ''); end if;
  insert into exchange_rates(rate_date, currency, rate_try)
    select make_date(right(raw, 4)::int, substr(raw, 4, 2)::int, left(raw, 2)::int), c.code, round(c.rate / c.unit, 6)
      from (select coalesce(substring(x from 'CurrencyCode="([A-Z]{3})"'), substring(x from 'Kod="([A-Z]{3})"')) as code, coalesce(nullif(substring(x from '<Unit>\s*([0-9.]+)\s*</Unit>'), '')::numeric, 1) as unit,
                   nullif(substring(x from '<ForexBuying>\s*([0-9.]+)\s*</ForexBuying>'), '')::numeric as rate from regexp_split_to_table(p_xml, '</Currency>') x) c
     where c.code is not null and c.rate > 0 and c.unit > 0
  on conflict (rate_date, currency) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function public.fx_fetch() returns integer
language plpgsql security definer set search_path = public as $$
declare st int; body text;
begin
  -- The sample company lives with rates of its own: real ones would make its amounts jump.
  if exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'demo_feed' and p.proname = 'step') then return 0; end if;
  if not exists (select 1 from pg_extension where extname = 'http') then raise exception 'The database extension "http" is not installed.'; end if;
  execute 'select extensions.http_set_curlopt(''CURLOPT_TIMEOUT_MS'', ''20000'')';
  execute 'select status, content from extensions.http_get(''https://www.tcmb.gov.tr/kurlar/today.xml'')' into st, body;
  if st <> 200 then raise exception 'TCMB responded %', st; end if;
  return fx_take(body);
end $$;
revoke all on function public.fx_take(text), public.fx_fetch() from public, anon, authenticated;
grant execute on function public.fx_take(text), public.fx_fetch() to service_role;

-- ───────── What runs by itself, for the administrator ─────────
create or replace function public.core_jobs() returns table(name text, schedule text, last_at timestamptz, ok boolean, message text, failed integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  return query execute $q$
    select j.jobname::text, j.schedule::text, l.start_time, l.status = 'succeeded', case when l.status = 'failed' then left(l.return_message, 200) end,
           (select count(*)::int from cron.job_run_details f where f.jobid = j.jobid and f.status = 'failed' and f.start_time > now() - interval '7 days')
      from cron.job j left join lateral (select d.start_time, d.status, d.return_message from cron.job_run_details d where d.jobid = j.jobid order by d.runid desc limit 1) l on true
     where j.active order by j.jobname $q$;
end $$;
revoke all on function public.core_jobs() from public, anon;
grant execute on function public.core_jobs() to authenticated;

-- ───────── Consent of a new account ─────────
-- Somebody who signs up with Google or Apple is still waiting for approval when the two boxes are kept: everybody may write their own consent.
alter policy "add" on public.core_consents with check (user_id = (select auth.uid()) and length(version) <= 40);

do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('nc-remind', '30 5 * * 1-6', 'select public.nc_remind()');           -- 08:30 in Istanbul
    perform cron.schedule('edoc-try-queue', '15 5 * * *', 'select public.edoc_try_queue()');
    perform cron.schedule('ms-order', '30 3 * * 1-6', 'select public.ms_order_run()');
    perform cron.schedule('fx-tcmb', '50 12 * * 1-5', 'select public.fx_fetch()');             -- the bulletin appears at 15:30
    perform cron.schedule('core-jobs-tidy', '15 2 * * 0', $c$delete from cron.job_run_details where end_time < now() - interval '30 days'$c$);
  end if;
  if exists (select 1 from pg_available_extensions where name = 'http') and not exists (select 1 from pg_namespace where nspname = 'demo_feed') then
    create extension if not exists http with schema extensions;
  end if;
end $do$;

insert into ops.schema_versions(version) values ('0170_own_clock') on conflict do nothing;
