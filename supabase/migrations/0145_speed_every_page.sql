-- 0145: two sums ran on every page and took most of its time: who may see a name was asked again for every person, and the message counter checked every card
-- the person ever wrote on. The first is now asked once per question, the second stops when the list of the newest thirty is full. What people see does not change.

create or replace function public.current_org_people() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from org_members where org_id = current_org() $$;
revoke all on function public.current_org_people() from public, anon;
grant execute on function public.current_org_people() to authenticated, service_role;

alter policy "org_wall_sel" on public.profiles using (id = (select auth.uid()) or id = any ((select public.current_org_people())::uuid[]) or (select public.is_installation_admin()));
alter policy "org_wall_upd" on public.profiles using (id = (select auth.uid()) or id = any ((select public.current_org_people())::uuid[]) or (select public.is_installation_admin()));
alter policy "org_wall_del" on public.profiles using (id = any ((select public.current_org_people())::uuid[]) or (select public.is_installation_admin()));
alter policy "profil: kuruluş isim listesi" on public.profiles using ((select public.is_active()) and id = any ((select public.current_org_people())::uuid[]));

create or replace function public.tm_card_chats(p_limit int default 30) returns table (
  id uuid, key text, title text, last_at timestamptz, last_body text, last_author uuid, unread bigint)
language sql stable security definer set search_path = public as $$
  with ids as (                                       -- small sets first
    select id from tm_items where assignee_id = auth.uid() or reporter_id = auth.uid() or related_ids @> array[auth.uid()]
    union select item_id from tm_item_assignees where user_id = auth.uid()
    union select item_id from tm_watchers where user_id = auth.uid()
    union select item_id from tm_comments where author_id = auth.uid()
  ), talked as materialized (select c.item_id, max(c.created_at) as last from ids join tm_comments c on c.item_id = ids.id group by c.item_id
  ), mine as materialized (                           -- newest first: the visibility rule runs only until the list is full
    select (t.i).id, (t.i).key, (t.i).title from (
      select i, talked.last from talked join tm_items i on i.id = talked.item_id where i.org_id = current_org() and i.archived_at is null order by talked.last desc, i.id offset 0) t
    where is_active() and tm_can_see(t.i) limit least(greatest(coalesce(p_limit, 30), 1), 200))
  select m.id, m.key, m.title, l.created_at, l.body, l.author_id,
    (select count(*) from tm_comments c where c.item_id = m.id and c.author_id is distinct from auth.uid() and c.created_at > coalesce(r.read_at, now() - interval '2 days'))
  from mine m
  join lateral (select c.created_at, c.body, c.author_id from tm_comments c where c.item_id = m.id order by c.created_at desc limit 1) l on true
  left join tm_comment_reads r on r.item_id = m.id and r.user_id = auth.uid()
  order by l.created_at desc, m.id $$;

-- The morning notice of expiring certificates asked every member's right again for every certificate (16 to 30 seconds). Now once per member.
create or replace function public.hr_certificate_notices() returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with due as materialized (
    select x.id, x.org_id, x.name, x.expires_on, x.employee_id, e.user_id, e.first_name || ' ' || e.last_name as who from hr_certificates x join hr_employees e on e.id = x.employee_id
    where x.expires_on between current_date - 7 and current_date + 30 and e.exit_completed_at is null
  ), readers as materialized (
    select m.org_id, m.user_id from org_members m where m.status = 'active' and m.org_id in (select org_id from due) and (_decide(m.user_id, m.org_id, 'hr.employees.view', null, null)).allowed
  ), told as (
    select d.*, r.user_id as reader from due d join readers r on r.org_id = d.org_id
    union select d.*, m.user_id from due d join org_members m on m.org_id = d.org_id and m.status = 'active' and m.user_id = d.user_id)
  insert into notifications(user_id, event, title, body, link, dedupe_key, created_by)
    select t.reader, 'due', case when t.expires_on < current_date then 'Certificate expired: ' else 'Certificate expiring: ' end || t.name,
      t.who || ' · ' || to_char(t.expires_on, 'DD.MM.YYYY'), '/app/hr?id=' || t.employee_id,
      'cert:' || t.id || ':' || t.expires_on || ':' || (t.expires_on < current_date) || ':' || t.reader, null from told t
    on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

insert into ops.schema_versions(version) values ('0145_speed_every_page') on conflict do nothing;
