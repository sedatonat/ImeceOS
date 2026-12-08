-- 0040 · Personnel (file, leave) and IT (assets, help desk). Personal data is closed unless a permission opens it.
-- İnsan kaynakları ve bilgi işlem. Özlük bilgisi yetkisiz kimseye görünmez.

insert into public.modules(code, name_en, name_tr, is_core) values ('hr','Human resources','İnsan kaynakları',false), ('it','IT','Bilgi işlem',false);
insert into public.org_modules(org_id, module) select o.id, m from public.organizations o cross join (values ('hr'),('it')) v(m);

insert into public.permissions(key, module, name_en, name_tr)
  select k, split_part(k, '.', 1), en, tr from (values
    ('hr.employees.view','Personnel: see','Personel: gör'), ('hr.employees.create','Personnel: add','Personel: ekle'),
    ('hr.employees.change','Personnel: change','Personel: değiştir'), ('hr.leaves.decide','Leave: approve or reject','İzin: onayla / reddet'),
    ('it.assets.view','IT assets: see','BT varlığı: gör'), ('it.assets.create','IT assets: add','BT varlığı: ekle'),
    ('it.assets.change','IT assets: change','BT varlığı: değiştir'),
    ('it.tickets.create','Help request: open','Destek talebi: aç'), ('it.tickets.change','Help requests: handle all','Destek talepleri: tümünü yönet')) v(k, en, tr);

-- The standard profile never opens personnel files or IT administration.
create or replace function public.core_standard_profile(p_org uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from access_profiles where org_id = p_org and code = 'standard';
  if v is null then
    insert into access_profiles(org_id, code, name) values (p_org, 'standard', 'Standart') returning id into v;
    insert into profile_permissions(org_id, profile_id, permission)
      select p_org, v, key from permissions
      where (module not in ('core','hr','it') and key ~ '\.(create|change|delete|decide)$') or key = 'it.tickets.create';
  end if;
  return v;
end $$;
revoke all on function public.core_standard_profile(uuid) from public, anon, authenticated;

create or replace function public.core_department_profiles() returns trigger
language plpgsql security definer set search_path = public as $$
declare d record; v uuid;
begin
  for d in select * from (values ('hr_staff', 'İnsan kaynakları', '^hr\.'), ('it_staff', 'Bilgi işlem', '^it\.')) x(code, name, pat) loop
    insert into access_profiles(org_id, code, name) values (new.id, d.code, d.name) on conflict (org_id, code) do nothing returning id into v;
    if v is not null then
      insert into profile_permissions(org_id, profile_id, permission) select new.id, v, key from permissions where key ~ d.pat;
    end if;
  end loop;
  return null;
end $$;
create trigger organizations_departments after insert on public.organizations for each row execute function public.core_department_profiles();
do $$ declare o record; d record; v uuid; begin
  for o in select id from organizations loop
    for d in select * from (values ('hr_staff', 'İnsan kaynakları', '^hr\.'), ('it_staff', 'Bilgi işlem', '^it\.')) x(code, name, pat) loop
      insert into access_profiles(org_id, code, name) values (o.id, d.code, d.name) on conflict (org_id, code) do nothing returning id into v;
      if v is not null then insert into profile_permissions(org_id, profile_id, permission) select o.id, v, key from permissions where key ~ d.pat; end if;
    end loop;
    insert into profile_permissions(org_id, profile_id, permission)
      select o.id, id, 'it.tickets.create' from access_profiles where org_id = o.id and code = 'standard' on conflict do nothing;
  end loop;
end $$;

create table public.hr_employees (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  unit_id     uuid,
  user_id     uuid references auth.users(id) on delete set null,   -- if the person also signs in
  reg_no      text not null check (btrim(reg_no) <> ''),
  first_name  text not null check (btrim(first_name) <> ''),
  last_name   text not null check (btrim(last_name) <> ''),
  title       text,
  email       text,
  phone       text,
  start_date  date not null,
  end_date    date,
  note        text,
  created_at  timestamptz not null default now(),
  unique (org_id, reg_no), unique (org_id, user_id), unique (org_id, id),
  check (end_date is null or end_date >= start_date),
  foreign key (org_id, unit_id) references public.org_units(org_id, id)
);
create table public.hr_leaves (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  employee_id uuid not null,
  kind        text not null default 'annual' check (kind in ('annual','sick','unpaid','excuse','other')),
  start_date  date not null,
  end_date    date not null,
  days        numeric not null check (days > 0),
  status      text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  note        text,
  decided_by  uuid,
  decided_at  timestamptz,
  created_at  timestamptz not null default now(),
  check (end_date >= start_date),
  foreign key (org_id, employee_id) references public.hr_employees(org_id, id) on delete cascade
);
create table public.it_assets (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  tag          text not null check (btrim(tag) <> ''),
  kind         text not null default 'laptop',
  model        text,
  serial_no    text,
  holder       text,
  status       text not null default 'stock' check (status in ('stock','in_use','repair','retired')),
  warranty_end date,
  note         text,
  created_at   timestamptz not null default now(),
  unique (org_id, tag)
);
create table public.it_tickets (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  title        text not null check (btrim(title) <> ''),
  description  text,
  priority     text not null default 'normal' check (priority in ('low','normal','urgent')),
  status       text not null default 'open' check (status in ('open','in_progress','done','cancelled')),
  requested_by uuid not null default auth.uid(),
  answer       text,
  created_at   timestamptz not null default now(),
  closed_at    timestamptz
);

create or replace function public.hr_is_self(p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from hr_employees where id = p_employee and user_id = auth.uid() and org_id = current_org());
$$;

do $$ declare t text; begin
  foreach t in array array['hr_employees','hr_leaves','it_assets','it_tickets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create index %I on public.%I(org_id)', t || '_org', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
  end loop;
end $$;

create policy read on public.hr_employees for select to authenticated using (user_id = auth.uid() or has_perm(org_id, 'hr.employees.view'));
create policy add on public.hr_employees for insert to authenticated with check (has_perm(org_id, 'hr.employees.create'));
create policy change on public.hr_employees for update to authenticated using (has_perm(org_id, 'hr.employees.change')) with check (has_perm(org_id, 'hr.employees.change'));

create policy read on public.hr_leaves for select to authenticated using (hr_is_self(employee_id) or has_perm(org_id, 'hr.employees.view'));
create policy add on public.hr_leaves for insert to authenticated
  with check (status = 'pending' and decided_by is null and (hr_is_self(employee_id) or has_perm(org_id, 'hr.employees.change')));
-- Nobody decides their own leave.
create policy decide on public.hr_leaves for update to authenticated
  using (has_perm(org_id, 'hr.leaves.decide') and not hr_is_self(employee_id)) with check (has_perm(org_id, 'hr.leaves.decide') and not hr_is_self(employee_id));

create policy read on public.it_assets for select to authenticated using (has_perm(org_id, 'it.assets.view'));
create policy add on public.it_assets for insert to authenticated with check (has_perm(org_id, 'it.assets.create'));
create policy change on public.it_assets for update to authenticated using (has_perm(org_id, 'it.assets.change')) with check (has_perm(org_id, 'it.assets.change'));

create policy read on public.it_tickets for select to authenticated using (requested_by = auth.uid() or has_perm(org_id, 'it.tickets.change'));
create policy add on public.it_tickets for insert to authenticated with check (requested_by = auth.uid() and status = 'open' and has_perm(org_id, 'it.tickets.create'));
create policy change on public.it_tickets for update to authenticated using (has_perm(org_id, 'it.tickets.change')) with check (has_perm(org_id, 'it.tickets.change'));

create trigger zz_log_status after insert or update on public.hr_leaves for each row execute function public.core_log_status();
create trigger zz_log_status after insert or update on public.it_tickets for each row execute function public.core_log_status();
do $$ declare d text := pg_get_functiondef('public.work_overview'::regproc); begin
  if position($p$('tm_items','gorev','Görev')$p$ in d) = 0 then raise exception 'work_overview changed'; end if;
  execute replace(d, $p$('tm_items','gorev','Görev')$p$, $p$('tm_items','gorev','Görev'), ('hr_leaves','hr','İzin talebi'), ('it_tickets','it','Destek talebi')$p$);
end $$;

grant execute on function public.hr_is_self(uuid) to authenticated;
