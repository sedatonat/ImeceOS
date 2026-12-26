-- 95 · The general manager, the four deputies and the secretary of the board get the profile "General management" (0173): they see every module and what waits in it, and change nothing.
-- Can be run again.
insert into public.member_profiles(org_id, member_id, profile_id)
select e.org_id, m.id, a.id
  from public.hr_employees e
  join public.org_members m on m.user_id = e.user_id and m.org_id = e.org_id
  join public.access_profiles a on a.code = 'management' and a.org_id = e.org_id
 where e.position_code in ('GM-01', 'GMY-PRJ', 'GMY-TIC', 'GMY-MAL', 'GMY-KUR', 'YON-01')
   and not exists (select 1 from public.member_profiles z where z.member_id = m.id and z.profile_id = a.id);
