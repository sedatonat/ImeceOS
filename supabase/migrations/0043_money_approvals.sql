-- 0043 · Money is approved only by who may, never changed afterwards.
-- Fatura ve hakediş onayı: yetki ister, hazırlayan onaylayamaz, onaylı kayıt kilitlidir.

insert into public.permissions(key, module, name_en, name_tr) values
  ('maliyet.invoices.decide','maliyet','Invoice: approve and mark paid','Fatura: onayla ve ödendi yap'),
  ('maliyet.hakedis.decide','maliyet','Progress payment: approve and mark paid','Hakediş: onayla ve ödendi yap');

-- "Standard" never contains money approval.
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
             and key not in ('maliyet.invoices.decide','maliyet.hakedis.decide')) or key = 'it.tickets.create';
  end if;
  return v;
end $$;

create or replace function public.core_finance_profile(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into access_profiles(org_id, code, name) values (p_org, 'finance_approver', 'Finans onayı') on conflict (org_id, code) do nothing returning id into v;
  if v is not null then
    insert into profile_permissions(org_id, profile_id, permission) values (p_org, v, 'maliyet.invoices.decide'), (p_org, v, 'maliyet.hakedis.decide');
  end if;
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, p.id, k from access_profiles p cross join (values ('maliyet.invoices.decide'), ('maliyet.hakedis.decide')) x(k)
    where p.org_id = p_org and p.is_system and p.code = 'org_admin'
  on conflict do nothing;
end $$;
revoke all on function public.core_finance_profile(uuid) from public, anon, authenticated;

create or replace function public.core_new_org_finance() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform core_finance_profile(new.id); return null; end $$;
-- Deferred: the administrator profile is created after the organisation row.
create constraint trigger organizations_finance after insert on public.organizations
  deferrable initially deferred for each row execute function public.core_new_org_finance();
select public.core_finance_profile(id) from public.organizations;

create or replace function public.fin_guard_approval() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  r jsonb := o || n;
  was boolean := coalesce(o->>'status' in ('approved','paid'), false);
  will boolean := coalesce(n->>'status' in ('approved','paid'), false);
  v_org uuid := (r->>'org_id')::uuid;
  frozen text[] := array['po_id','vendor_id','project_id','currency','net_amount','vat_amount','invoice_no','invoice_date',
    'retention_pct','advance_deduction','price_escalation','other_deductions','vat_pct','period_no','period_start','period_end'];
  k text;
begin
  -- Only requests of signed-in people; loading data as the database owner is not checked.
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return case when tg_op = 'DELETE' then old else new end; end if;
  if (was or will) and (o->>'status' is distinct from n->>'status' or tg_op = 'DELETE') then
    if not has_perm(v_org, 'maliyet.' || tg_table_name || '.decide', null, (r->>'project_id')::uuid) then
      raise exception 'Yetkiniz yok: % onayı', case tg_table_name when 'invoices' then 'fatura' else 'hakediş' end using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and n->>'status' = 'approved' and not was and (r->>'created_by')::uuid = auth.uid()
       and not (tg_table_name = 'invoices' and is_org_admin(v_org)) then
      raise exception 'Görevler ayrılığı: kaydı hazırlayan onaylayamaz' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and was then
    foreach k in array frozen loop
      if o->k is distinct from n->k then raise exception 'Onaylı kayıt değiştirilemez'; end if;
    end loop;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger fin_approval before insert or update or delete on public.invoices for each row execute function public.fin_guard_approval();
create trigger fin_approval before insert or update or delete on public.hakedis for each row execute function public.fin_guard_approval();

create or replace function public.fin_guard_lines() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); s text;
begin
  if auth.uid() is not null and current_setting('role', true) = 'authenticated' then
    execute format('select status from public.%I where id = $1', tg_argv[0]) into s using (r->>tg_argv[1])::uuid;
    -- An invoice is open until approved; a progress payment only while it is a draft.
    if s in ('approved','paid') or (tg_argv[0] = 'hakedis' and s <> 'draft') then
      raise exception 'Onaya giden kaydın kalemleri değiştirilemez';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger fin_lines before insert or update or delete on public.invoice_lines for each row execute function public.fin_guard_lines('invoices', 'invoice_id');
create trigger fin_lines before insert or update or delete on public.hakedis_lines for each row execute function public.fin_guard_lines('hakedis', 'hakedis_id');
create trigger ac_child before insert or update or delete on public.invoice_lines for each row execute function public.core_check_child('maliyet', 'invoices', 'invoice_id', 'line');
create trigger ac_child before insert or update or delete on public.hakedis_lines for each row execute function public.core_check_child('maliyet', 'hakedis', 'hakedis_id', 'line');
