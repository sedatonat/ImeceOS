-- 0050: three things a small contractor misses: a reminder on any record, a pipeline of tenders, expense claims.
-- Hatırlatma, ihale / iş fırsatı takibi, masraf talebi.

insert into public.permissions(key, module, name_en, name_tr) values
  ('maliyet.opportunities.create','maliyet','Tender / opportunity: add','İş fırsatı: ekle'),
  ('maliyet.opportunities.change','maliyet','Tender / opportunity: see and change','İş fırsatı: gör ve değiştir'),
  ('maliyet.expenses.create','maliyet','Expense claim: open','Masraf talebi: aç'),
  ('maliyet.expenses.decide','maliyet','Expense claims: see all, approve, mark paid','Masraf: tümünü gör, onayla, öde');

insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k from public.access_profiles p
  cross join (values ('maliyet.opportunities.create'), ('maliyet.opportunities.change'), ('maliyet.expenses.create')) x(k)
  where p.code = 'standard'
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'maliyet.expenses.decide' from public.access_profiles p
  where p.code = 'finance_approver' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

create or replace function public.core_standard_profile(p_org uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from access_profiles where org_id = p_org and code = 'standard';
  if v is null then
    insert into access_profiles(org_id, code, name) values (p_org, 'standard', 'Standart') returning id into v;
    insert into profile_permissions(org_id, profile_id, permission)
      select p_org, v, key from permissions
      where (module not in ('core','hr','it') and key ~ '\.(create|change|delete|decide)$'
             and key not in ('maliyet.invoices.decide','maliyet.hakedis.decide','maliyet.expenses.decide'))
         or key in ('it.tickets.create', 'procurement.po_line.unit_price.view');
  end if;
  return v;
end $$;
revoke all on function public.core_standard_profile(uuid) from public, anon, authenticated;

create or replace function public.core_finance_profile(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into access_profiles(org_id, code, name) values (p_org, 'finance_approver', 'Finans onayı') on conflict (org_id, code) do nothing returning id into v;
  if v is not null then
    insert into profile_permissions(org_id, profile_id, permission)
      values (p_org, v, 'maliyet.invoices.decide'), (p_org, v, 'maliyet.hakedis.decide'), (p_org, v, 'maliyet.expenses.decide');
  end if;
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, p.id, k from access_profiles p cross join (values ('maliyet.invoices.decide'), ('maliyet.hakedis.decide'), ('maliyet.expenses.decide')) x(k)
    where p.org_id = p_org and p.is_system and p.code = 'org_admin'
  on conflict do nothing;
end $$;
revoke all on function public.core_finance_profile(uuid) from public, anon, authenticated;

create table public.core_reminders (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  record_type text not null check (record_type in ('po','mr','vendor','tender')),
  record_id   uuid not null,
  title       text not null check (btrim(title) <> ''),
  due_date    date not null,
  assignee    uuid not null default auth.uid(),
  created_by  uuid not null default auth.uid(),
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);
create table public.crm_tenders (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  title       text not null check (btrim(title) <> ''),
  client      text not null check (btrim(client) <> ''),
  contact     text,
  stage       text not null default 'lead' check (stage in ('lead','preparing','submitted','won','lost')),
  amount      numeric(18,2) check (amount >= 0),
  currency    text not null default 'TRY',
  probability int not null default 50 check (probability between 0 and 100),
  due_date    date,
  note        text,
  lost_reason text,
  created_by  uuid not null default auth.uid(),
  created_at  timestamptz not null default now(),
  check (stage <> 'lost' or btrim(coalesce(lost_reason, '')) <> '')
);
create table public.exp_claims (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  requested_by uuid not null default auth.uid(),
  project_id   uuid references public.projects(id),
  spent_on     date not null,
  category     text not null default 'other' check (category in ('travel','meal','lodging','fuel','material','other')),
  description  text not null check (btrim(description) <> ''),
  amount       numeric(18,2) not null check (amount > 0),
  currency     text not null default 'TRY',
  status       text not null default 'pending' check (status in ('pending','approved','rejected','paid')),
  decided_by   uuid,
  decided_at   timestamptz,
  paid_at      timestamptz,
  created_at   timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['core_reminders','crm_tenders','exp_claims'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create index %I on public.%I(org_id)', t || '_org', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
  end loop;
end $$;
create index core_reminders_mine on public.core_reminders(assignee, due_date) where done_at is null;

-- A reminder belongs to its owner.
create policy read on public.core_reminders for select to authenticated using (assignee = auth.uid() or created_by = auth.uid());
create policy add on public.core_reminders for insert to authenticated
  with check (created_by = auth.uid() and assignee = auth.uid() and public.is_org_member(org_id));
create policy change on public.core_reminders for update to authenticated using (assignee = auth.uid()) with check (assignee = auth.uid());
create policy remove on public.core_reminders for delete to authenticated using (assignee = auth.uid());

-- Tenders carry the offered price: the price right is needed too.
create policy read on public.crm_tenders for select to authenticated
  using (public.has_perm(org_id, 'maliyet.opportunities.change') and (select public.can_see_price()));
create policy add on public.crm_tenders for insert to authenticated
  with check (created_by = auth.uid() and public.has_perm(org_id, 'maliyet.opportunities.create'));
create policy change on public.crm_tenders for update to authenticated
  using (public.has_perm(org_id, 'maliyet.opportunities.change')) with check (public.has_perm(org_id, 'maliyet.opportunities.change'));

create policy read on public.exp_claims for select to authenticated
  using (requested_by = auth.uid() or public.has_perm(org_id, 'maliyet.expenses.decide'));
create policy add on public.exp_claims for insert to authenticated
  with check (requested_by = auth.uid() and status = 'pending' and decided_by is null and paid_at is null
    and public.has_perm(org_id, 'maliyet.expenses.create')
    and (project_id is null or exists (select 1 from public.projects p where p.id = project_id)));
-- Nobody decides their own claim.
create policy decide on public.exp_claims for update to authenticated
  using (requested_by <> auth.uid() and public.has_perm(org_id, 'maliyet.expenses.decide'))
  with check (requested_by <> auth.uid() and public.has_perm(org_id, 'maliyet.expenses.decide'));
create policy withdraw on public.exp_claims for delete to authenticated using (requested_by = auth.uid() and status = 'pending');

-- What was claimed never changes; only the decision moves forward.
create or replace function public.exp_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_setting('role') <> 'authenticated' then return new; end if;
  if (to_jsonb(new) - array['status','decided_by','decided_at','paid_at']) <> (to_jsonb(old) - array['status','decided_by','decided_at','paid_at']) then
    raise exception 'Masraf talebinin içeriği değiştirilemez.' using errcode = '42501';
  end if;
  if old.status = 'pending' and new.status in ('approved','rejected') then
    new.decided_by := auth.uid(); new.decided_at := now(); new.paid_at := null;
  elsif old.status = 'approved' and new.status = 'paid' then
    new.decided_by := old.decided_by; new.decided_at := old.decided_at; new.paid_at := now();
  else
    raise exception 'Bu masrafta bu işlem yapılamaz.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger exp_guard before update on public.exp_claims for each row execute function public.exp_guard();
create trigger zz_log_status after insert or update on public.exp_claims for each row execute function public.core_log_status();
