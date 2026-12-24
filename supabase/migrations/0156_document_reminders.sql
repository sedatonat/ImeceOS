-- 0156: the reminders of document control ran on the web host only, with a line for every late letter and review step.
-- Now the database writes them: one line a morning per person, when something new is due or late, and on Mondays everything still open.
-- A step without a person belongs to a company that does not use the system: whoever started the review is told that the answer is missing.
create or replace function public.dc_remind() returns integer
language plpgsql security definer set search_path = public as $$
declare v_day date := core_today(); n int;
begin
  with item as materialized (
    select d.org_id, a.user_id, case when d.date_due < v_day then 'late' else 'soon' end as kind, d.date_due as due, r.number || ' · ' || st.name as what
      from dc_wf_doc_steps d join dc_reviews r on r.id = d.review_id and r.status = 'active' join dc_review_steps st on st.id = d.step_id cross join unnest(d.assignees) as a(user_id)
     where d.status = 'in_progress' and d.date_due <= v_day + 2
    union   -- one line per step, however many documents it holds
    select d.org_id, r.initiator, 'waited', d.date_due, r.number || ' · ' || st.name
      from dc_wf_doc_steps d join dc_reviews r on r.id = d.review_id and r.status = 'active' join dc_review_steps st on st.id = d.step_id
     where d.status = 'in_progress' and d.date_due < v_day and r.initiator <> all (d.assignees)
    union
    select m.org_id, c.user_id, case when m.due_date < v_day then 'late' else 'soon' end, m.due_date, m.number || ' · ' || m.subject
      from dc_mail m join dc_mail_recipients c on c.mail_id = m.id and c.kind = 'to' and c.responded_at is null
     where m.status = 'sent' and m.closed_at is null and m.response_type in ('reply', 'action', 'approval') and m.due_date <= v_day + 2
    union
    select m.org_id, m.from_user, 'waited', m.due_date, m.number || ' · ' || m.subject
      from dc_mail m join dc_mail_recipients c on c.mail_id = m.id and c.kind = 'to' and c.responded_at is null
     where m.status = 'sent' and m.closed_at is null and m.response_type in ('reply', 'action', 'approval') and m.due_date < v_day
    union
    select v.org_id, o.user_id, 'late', v.required_date, coalesce(p.number || ' ', '') || v.code || ' · ' || v.title
      from vdr_items v join dc_org_members o on o.org_id = v.vendor_org_id left join dc_sd_packages p on p.id = v.package_id
     where v.submission_status = 'submission_required' and v.required_date < v_day
  ), person as (
    select i.org_id, i.user_id, count(*) filter (where i.kind = 'late') as late, count(*) filter (where i.kind = 'soon') as soon, count(*) filter (where i.kind = 'waited') as waited,
           bool_or(i.due >= k.since and i.due < v_day or i.kind = 'soon' and i.due > k.since + 2) as fresh,
           array_agg(i.what || ' · ' || to_char(i.due, 'DD.MM.YYYY') order by array_position(array['late', 'soon', 'waited'], i.kind), i.due, i.what) as list
      from item i join profiles p on p.id = i.user_id and p.status = 'active'
      cross join lateral (select greatest(v_day - 7, coalesce(max((o.created_at at time zone 'Europe/Istanbul')::date), v_day - 1)) as since   -- since their last line, a week at most
                            from notifications o where o.user_id = i.user_id and o.dedupe_key like 'dc:day:' || i.org_id || ':%') k
     group by i.org_id, i.user_id
  ), told as (
    insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, email_wanted, created_by)
      select org_id, user_id, 'dc_due',
             'Documents: ' || concat_ws(', ', case when late > 0 then late || ' late' end, case when soon > 0 then soon || ' due within 2 days' end, case when waited > 0 then waited || ' without an answer' end),
             array_to_string(list[1:3], ' | ') || case when cardinality(list) > 3 then ' +' || (cardinality(list) - 3) else '' end, '/app/dcc/tasks', 'dc:day:' || org_id || ':' || user_id || ':' || v_day,
             coalesce((select r.email from notify_rules r where r.event = 'dc_due'), true) and coalesce((select f.email from notify_prefs f where f.user_id = person.user_id and f.category = 'due'), true), null
        from person where fresh or extract(isodow from v_day) = 1
      on conflict (dedupe_key) do nothing returning 1
  )
  select count(*) into n from told;
  return n;
end $$;
revoke all on function public.dc_remind() from public, anon, authenticated;
grant execute on function public.dc_remind() to service_role;
do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('dc-remind', '52 4 * * 1-6', 'select public.dc_remind()'); -- 07:52 in Istanbul, just before the morning summary
  end if;
end $do$;

insert into ops.schema_versions(version) values ('0156_document_reminders') on conflict do nothing;
