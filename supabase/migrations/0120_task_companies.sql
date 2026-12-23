-- 0120 · Task Management: every group company has its own spaces.
--  A space belongs to a company of the group (org_units, kind company). People see the spaces of their own company;
--  the holding's management (org_units.sees_group) and the site admin see all. Members, and people a card was given to, see it from any company.

alter table public.org_units add column if not exists sees_group boolean not null default false;
comment on column public.org_units.sees_group is 'People in this unit see the task spaces of all group companies';

alter table public.tm_spaces add column if not exists company_id uuid;
alter table public.tm_spaces drop constraint if exists tm_spaces_company_fk;
alter table public.tm_spaces add constraint tm_spaces_company_fk foreign key (org_id, company_id) references public.org_units(org_id, id);
create index if not exists tm_spaces_company on public.tm_spaces(company_id);

/* The company a unit belongs to: the unit itself or the nearest company above it. */
create or replace function public.org_company_of(p_unit uuid) returns uuid
language sql stable security definer set search_path = public as $$
  with recursive up as (
    select id, parent_id, kind, 0 d from org_units where id = p_unit
    union all select u.id, u.parent_id, u.kind, up.d + 1 from org_units u join up on u.id = up.parent_id where up.kind <> 'company' and up.d < 20
  ) select id from up where kind = 'company' order by d limit 1;
$$;
/* The signed-in person's unit: the membership record, otherwise the employee card. */
create or replace function public.tm_my_unit() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce((select m.unit_id from org_members m where m.org_id = current_org() and m.user_id = auth.uid()),
                  (select e.unit_id from hr_employees e where e.org_id = current_org() and coalesce(e.user_id, e.id) = auth.uid() limit 1));
$$;
/* Spaces the signed-in person sees in full. A person without a unit counts as holding staff. */
create or replace function public.tm_my_spaces() returns uuid[]
language sql stable security definer set search_path = public as $$
  with me as (select tm_my_unit() unit),
  mine as (select coalesce(org_company_of(me.unit), (select u.id from org_units u where u.org_id = current_org() and u.kind = 'company' and u.parent_id is null order by u.name limit 1)) company,
                  is_admin() or coalesce((select u.sees_group from org_units u where u.id = me.unit), false) sees_all from me)
  select coalesce(array_agg(s.id), '{}') from tm_spaces s, mine
  where s.org_id = current_org() and (mine.sees_all or s.company_id is null or s.company_id = mine.company or s.lead_id = auth.uid() or s.created_by = auth.uid()
    or exists (select 1 from tm_space_members m where m.space_id = s.id and m.user_id = auth.uid())
    or exists (select 1 from team_members t where t.team_code = s.team_code and t.org_id = s.org_id and t.user_id = auth.uid()));
$$;
create or replace function public.tm_can_see(i public.tm_items) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active() and (
    i.assignee_id = auth.uid()
    or exists (select 1 from tm_item_assignees a where a.item_id = i.id and a.user_id = auth.uid())
    or (not public.tm_is_external() and (
      i.reporter_id = auth.uid()
      or exists (select 1 from tm_approvals a where a.item_id = i.id and a.decision <> 'void' and auth.uid() in (a.approver_id, a.delegated_from))
      or (i.space_id = any(tm_my_spaces()) and (not i.confidential or public.is_admin()
          or exists (select 1 from tm_space_members m where m.space_id = i.space_id and m.user_id = auth.uid()))))));
$$;
/* Name and key of a space also show to people who hold one of its cards. */
create or replace function public.tm_space_visible(p_space uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tm_items i where i.space_id = p_space and tm_can_see(i) and (i.assignee_id = auth.uid() or i.reporter_id = auth.uid()
    or exists (select 1 from tm_item_assignees a where a.item_id = i.id and a.user_id = auth.uid())
    or exists (select 1 from tm_approvals a where a.item_id = i.id and a.decision <> 'void' and auth.uid() in (a.approver_id, a.delegated_from))));
$$;
revoke all on function public.org_company_of(uuid), public.tm_my_unit(), public.tm_my_spaces(), public.tm_space_visible(uuid) from public, anon;
grant execute on function public.org_company_of(uuid), public.tm_my_unit(), public.tm_my_spaces(), public.tm_space_visible(uuid) to authenticated;

-- The list of a person's spaces is worked out once per query, not once per card.
alter policy tm_read on public.tm_items using (
  (select public.is_active())
  and case when not (select public.tm_is_external()) and not confidential and space_id = any((select public.tm_my_spaces())::uuid[]) then true else public.tm_can_see(tm_items.*) end);
alter policy tm_insert on public.tm_items with check ((select public.is_active()) and not public.tm_is_external() and space_id = any((select public.tm_my_spaces())::uuid[]));
-- created_by lets the person who opens a space read it back in the same statement
alter policy tm_read on public.tm_spaces using ((select public.is_active()) and (id = any((select public.tm_my_spaces())::uuid[]) or created_by = auth.uid() or public.tm_space_visible(id)));
do $$ declare t text; begin
  foreach t in array array['tm_space_members', 'tm_recurrences', 'tm_meetings', 'tm_boards'] loop
    execute format('drop policy if exists company_wall on public.%I', t);
    execute format('create policy company_wall on public.%I as restrictive for all to authenticated using (space_id is null or space_id = any((select public.tm_my_spaces())::uuid[])) with check (space_id is null or space_id = any((select public.tm_my_spaces())::uuid[]))', t);
  end loop;
end $$;

/* A new space without a company takes the company of its project, otherwise of the person who opens it. */
create or replace function public.tm_space_company() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.company_id is null then
    new.company_id := coalesce(org_company_of((select p.unit_id from projects p where p.id = new.project_id)), org_company_of(tm_my_unit()),
      (select u.id from org_units u where u.org_id = new.org_id and u.kind = 'company' and u.parent_id is null order by u.name limit 1));
  elsif auth.uid() is not null and not exists (select 1 from org_units u where u.id = new.company_id and u.org_id = new.org_id and u.kind = 'company') then
    raise exception 'Choose a company of the group.';
  end if;
  return new;
end $$;
revoke all on function public.tm_space_company() from public, anon, authenticated;
drop trigger if exists ac_company on public.tm_spaces;
create trigger ac_company before insert or update of company_id on public.tm_spaces for each row execute function public.tm_space_company();

update public.tm_spaces s set company_id = coalesce(public.org_company_of((select p.unit_id from public.projects p where p.id = s.project_id)),
  (select u.id from public.org_units u where u.org_id = s.org_id and u.kind = 'company' and u.parent_id is null order by u.name limit 1))
where company_id is null;

insert into ops.schema_versions(version) values ('0120_task_companies') on conflict do nothing;
