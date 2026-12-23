-- 0124: people on a work permit, with a warning when their safety training has run out; figures of the people centre.
-- A person with expired training is still added: the permit shows it and the manager is told. Nothing is blocked.
insert into public.permissions(key, module, name_en, name_tr) values
  ('hse.hse_permit_crew.change', 'hse', 'Work permit: add and remove people', 'Çalışma izni: kişi ekle ve çıkar')
on conflict (key) do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select org_id, profile_id, 'hse.hse_permit_crew.change' from public.profile_permissions where permission = 'hse.work_permits.change'
on conflict do nothing;

create table public.hse_permit_crew (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  permit_id     uuid not null references public.work_permits(id) on delete cascade,
  employee_id   uuid not null references public.hr_employees(id) on delete cascade,
  training      text not null default 'missing' check (training in ('valid', 'expired', 'missing')),  -- on the day the person was added
  trained_until date,
  told          text not null default 'nobody' check (told in ('manager', 'hr', 'nobody')),             -- who was notified
  added_by      uuid default auth.uid(),
  added_at      timestamptz not null default now(),
  unique (permit_id, employee_id)
);
create index hse_permit_crew_org on public.hse_permit_crew(org_id);
create index hse_permit_crew_employee on public.hse_permit_crew(employee_id);
alter table public.hse_permit_crew enable row level security;
revoke all on public.hse_permit_crew from anon;
revoke update on public.hse_permit_crew from authenticated;
create policy org_wall on public.hse_permit_crew as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy ext_wall on public.hse_permit_crew as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()));
-- Whose training ran out is personal: only those who manage the permit crew, Human Resources and the person see it.
create policy read on public.hse_permit_crew for select to authenticated
  using ((select public.has_perm(public.current_org(), 'hse.hse_permit_crew.change')) or (select public.has_perm(public.current_org(), 'hr.employees.view')) or public.hr_is_self(employee_id));
create policy add on public.hse_permit_crew for insert to authenticated with check (public.has_perm(org_id, 'hse.hse_permit_crew.change'));
create policy remove on public.hse_permit_crew for delete to authenticated using (public.has_perm(org_id, 'hse.hse_permit_crew.change'));
create trigger aa_fill_org before insert on public.hse_permit_crew for each row execute function public.core_fill_wall('org_id', 'permit_id:work_permits:id', 'employee_id:hr_employees:id');

-- Safety training is recognised by its name; the newest document counts, one without an end date does not expire.
create or replace function public.hse_training(p_employee uuid, out training text, out until date)
language plpgsql stable security definer set search_path = public as $$
declare n int; open_ended boolean;
begin
  select count(*), bool_or(expires_on is null), max(expires_on) into n, open_ended, until from hr_certificates
   where employee_id = p_employee and name ~* '(İSG|ISG|HSE|iş sağlığı|safety).*(eğitim|training|induction)';
  if open_ended then until := null; end if;
  training := case when n = 0 then 'missing' when open_ended or until >= current_date then 'valid' else 'expired' end;
end $$;
revoke all on function public.hse_training(uuid) from public, anon, authenticated;

create or replace function public.hse_permit_crew_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_permit work_permits; e hr_employees; boss uuid; v_who uuid[]; u uuid;
begin
  select * into v_permit from work_permits where id = case when tg_op = 'DELETE' then old.permit_id else new.permit_id end;
  if tg_op = 'DELETE' then
    -- the permit itself being deleted takes its people along
    if auth.uid() is not null and found and pg_trigger_depth() = 1 and v_permit.status in ('closed', 'cancelled') then raise exception 'PERMIT: a closed permit cannot be changed.'; end if;
    return old;
  end if;
  if v_permit.status in ('closed', 'cancelled') then raise exception 'PERMIT: a closed permit cannot be changed.'; end if;
  select * into e from hr_employees where id = new.employee_id;
  if e.org_id <> v_permit.org_id then raise exception 'PERMIT: this person does not work for this organisation.'; end if;
  if e.exit_completed_at is not null or e.end_date < current_date then raise exception 'PERMIT: this person has left the company.'; end if;
  new.added_by := auth.uid(); new.added_at := now(); new.told := 'nobody';
  select t.training, t.until into new.training, new.trained_until from hse_training(new.employee_id) t;
  if new.training = 'expired' and not exists (select 1 from hse_permit_crew where permit_id = new.permit_id and employee_id = new.employee_id) then
    select m.user_id into boss from hr_employees m where m.id = e.manager_id and m.user_id is not null and m.exit_completed_at is null;
    if boss is not null then
      v_who := array[boss]; new.told := 'manager';
    else   -- no manager on the card: Human Resources
      select array_agg(m.user_id) into v_who from org_members m where m.org_id = e.org_id and m.status = 'active' and (_decide(m.user_id, m.org_id, 'hr.employees.change', null, null)).allowed;
      if v_who is not null then new.told := 'hr'; end if;
    end if;
    foreach u in array coalesce(v_who, '{}') loop
      insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by)
        values (e.org_id, u, 'due', 'Safety training expired: ' || e.first_name || ' ' || e.last_name, v_permit.number || ' · ' || to_char(new.trained_until, 'DD.MM.YYYY'),
                '/app/site/permits?id=' || v_permit.id, 'permit-training:' || v_permit.id || ':' || e.id || ':' || u, auth.uid())
        on conflict (dedupe_key) do nothing;
    end loop;
  end if;
  return new;
end $$;
create trigger hse_permit_crew_guard before insert or delete on public.hse_permit_crew for each row execute function public.hse_permit_crew_guard();

-- People of a permit with their names: whoever manages permits has no access to personnel cards, so only these columns are given.
create or replace function public.hse_permit_people(p_permit uuid)
returns table(id uuid, employee_id uuid, reg_no text, name text, title text, training text, trained_until date, told text)
language sql stable security definer set search_path = public as $$
  select c.id, e.id, e.reg_no, e.first_name || ' ' || e.last_name, e.title, c.training, c.trained_until, c.told
    from hse_permit_crew c join hr_employees e on e.id = c.employee_id
   where c.permit_id = p_permit and c.org_id = current_org() and not core_is_external()
     and (has_perm(current_org(), 'hse.hse_permit_crew.change') or has_perm(current_org(), 'hr.employees.view'))
   order by c.training = 'valid', e.last_name, e.first_name
$$;

create or replace function public.hse_find_people(p_q text)
returns table(id uuid, reg_no text, name text, title text)
language sql stable security definer set search_path = public as $$
  with f as (select translate(lower(replace(trim(p_q), 'İ', 'i')), 'ışğüçö', 'isguco') as q)
  select e.id, e.reg_no, e.first_name || ' ' || e.last_name, e.title from hr_employees e, f
   where length(f.q) >= 2 and e.org_id = current_org() and not core_is_external() and has_perm(current_org(), 'hse.hse_permit_crew.change')
     and e.exit_completed_at is null and (e.end_date is null or e.end_date >= current_date)
     and position(f.q in translate(lower(replace(e.reg_no || ' ' || e.first_name || ' ' || e.last_name, 'İ', 'i')), 'ışğüçö', 'isguco')) > 0
   order by e.last_name, e.first_name limit 12
$$;

-- Documents of today's employees that have run out or run out within 30 days; only the newest one of each name counts.
create or replace function public.hr_document_watch()
returns table(employee_id uuid, name text, expires_on date)
language sql stable security invoker set search_path = public as $$
  select c.employee_id, c.name, max(c.expires_on) from hr_certificates c join hr_employees e on e.id = c.employee_id
   where e.exit_completed_at is null and (e.end_date is null or e.end_date >= current_date)
   group by c.employee_id, c.name having bool_and(c.expires_on is not null) and max(c.expires_on) <= current_date + 30
$$;

-- The people centre in one read. security invoker: it counts only the cards the reader may see.
create or replace function public.hr_people_overview() returns jsonb
language sql stable security invoker set search_path = public as $$
  with e as materialized (select id, unit_id, start_date, end_date, exit_completed_at from hr_employees),
       act as (select * from e where exit_completed_at is null and (end_date is null or end_date >= current_date)),
       y as (select date_trunc('year', current_date)::date as d),
       doc as (select w.name, count(*) filter (where w.expires_on < current_date)::int as expired, count(*) filter (where w.expires_on >= current_date)::int as soon from hr_document_watch() w group by 1)
  select jsonb_build_object(
    'active', (select count(*) from act),
    'units', coalesce((select jsonb_agg(jsonb_build_object('name', z.name, 'n', z.n) order by z.n desc) from (select u.name, count(*)::int as n from act left join org_units u on u.id = act.unit_id group by u.name) z), '[]'),
    'months', (select jsonb_agg(jsonb_build_object('month', m, 'hired', (select count(*) from e where date_trunc('month', e.start_date) = y.d + make_interval(months => m - 1)),
                 'left', (select count(*) from e where date_trunc('month', e.end_date) = y.d + make_interval(months => m - 1) and e.end_date <= current_date)) order by m)
                 from y, generate_series(1, extract(month from current_date)::int) m),
    'documents', coalesce((select jsonb_agg(to_jsonb(doc) order by doc.expired desc, doc.soon desc, doc.name) from doc), '[]'),
    'leaves', (select count(*) from hr_leaves where status = 'pending'),
    'leaves_started', (select count(*) from hr_leaves where status = 'pending' and start_date <= current_date))
$$;

revoke all on function public.hse_permit_people(uuid), public.hse_find_people(text), public.hr_document_watch(), public.hr_people_overview() from public, anon;
grant execute on function public.hse_permit_people(uuid), public.hse_find_people(text), public.hr_document_watch(), public.hr_people_overview() to authenticated;

insert into ops.schema_versions(version) values ('0124_people_centre') on conflict do nothing;
