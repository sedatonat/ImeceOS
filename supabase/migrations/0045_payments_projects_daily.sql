-- 0045 · Payments (also partial), closed projects, locked daily reports.
-- Ödeme listesi ve kısmi ödeme, proje kapatma, onaylı günlük rapor kilidi.

create table public.fin_payments (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  invoice_id uuid references public.invoices(id) on delete restrict,
  hakedis_id uuid references public.hakedis(id) on delete restrict,
  paid_on    date not null default current_date,
  amount     numeric(18,2) not null check (amount > 0),
  note       text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((invoice_id is null) <> (hakedis_id is null))
);
alter table public.fin_payments enable row level security;
revoke all on public.fin_payments from anon;
revoke update on public.fin_payments from authenticated;
create index fin_payments_org on public.fin_payments(org_id);
create policy org_wall on public.fin_payments as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy ext_wall on public.fin_payments as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()));
create policy read on public.fin_payments for select to authenticated using (true);
create policy add on public.fin_payments for insert to authenticated with check (has_perm(org_id, case when invoice_id is null then 'maliyet.hakedis.decide' else 'maliyet.invoices.decide' end));
create policy remove on public.fin_payments for delete to authenticated using (has_perm(org_id, case when invoice_id is null then 'maliyet.hakedis.decide' else 'maliyet.invoices.decide' end));

-- Same formula as the progress payment screen: this period = cumulative payable minus the previous cumulative payable.
create view public.v_hakedis_payable with (security_invoker = true) as
with cum as (
  select h.id, h.po_id, h.period_no,
    (g.gross + sum(h.price_escalation) over w) * (1 + h.vat_pct / 100) - g.gross * h.retention_pct / 100
      - sum(h.advance_deduction) over w - sum(h.other_deductions) over w as payable_cum
  from public.hakedis h
  cross join lateral (select coalesce(sum(l.cum_qty * l.unit_price), 0) as gross from public.v_hakedis_lines l where l.hakedis_id = h.id) g
  window w as (partition by h.po_id order by h.period_no)
)
select id, po_id, period_no, round((payable_cum - coalesce(lag(payable_cum) over (partition by po_id order by period_no), 0))::numeric, 2) as payable from cum;

create view public.v_payables with (security_invoker = true) as
select x.*, coalesce(p.paid, 0) as paid, x.total - coalesce(p.paid, 0) as open_amount
from (
  select 'invoice' as kind, i.id, i.invoice_no as ref, i.vendor_id, i.project_id, i.currency, i.due_date, i.status,
         round(i.net_amount + i.vat_amount, 2) as total
  from public.invoices i where i.status in ('approved', 'paid')
  union all
  select 'hakedis', h.id, o.number || ' #' || h.period_no, o.vendor_id, o.project_id, o.currency, h.period_end, h.status, v.payable
  from public.hakedis h join public.po o on o.id = h.po_id join public.v_hakedis_payable v on v.id = h.id where h.status in ('approved', 'paid')
) x
left join lateral (select sum(amount) as paid from public.fin_payments f where coalesce(f.invoice_id, f.hakedis_id) = x.id) p on true;
grant select on public.v_hakedis_payable, public.v_payables to authenticated;

create or replace function public.fin_payment_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  -- Lock the record so two payments cannot both fit into the same balance.
  if new.invoice_id is not null then
    select status, org_id, round(net_amount + vat_amount, 2) as total into v from invoices where id = new.invoice_id for update;
  else
    select h.status, h.org_id, p.payable as total into v from hakedis h join v_hakedis_payable p on p.id = h.id where h.id = new.hakedis_id for update of h;
  end if;
  if v.org_id is distinct from new.org_id then raise exception 'Kayıt bu kuruluşta değil' using errcode = '42501'; end if;
  if v.status <> 'approved' then raise exception 'Yalnız onaylı ve açık kayda ödeme girilir'; end if;
  if new.amount > v.total - coalesce((select sum(amount) from fin_payments where coalesce(invoice_id, hakedis_id) = coalesce(new.invoice_id, new.hakedis_id)), 0) + 0.005 then
    raise exception 'Ödeme açık tutarı aşıyor';
  end if;
  return new;
end $$;
create trigger fin_payment_check before insert on public.fin_payments for each row execute function public.fin_payment_guard();

create or replace function public.fin_payment_closes() returns trigger
language plpgsql security definer set search_path = public as $$
declare t numeric; p numeric;
begin
  select total, paid into t, p from v_payables where id = coalesce(new.invoice_id, new.hakedis_id);
  if p >= t - 0.005 then
    if new.invoice_id is not null then update invoices set status = 'paid', paid_date = new.paid_on where id = new.invoice_id;
    else update hakedis set status = 'paid' where id = new.hakedis_id; end if;
  end if;
  return null;
end $$;
create trigger fin_payment_done after insert on public.fin_payments for each row execute function public.fin_payment_closes();

-- ───────────── A closed project stays readable and takes no new work ─────────────
create or replace function public.core_project_open() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and exists (select 1 from projects where id = new.project_id and not is_active) then
    raise exception 'Proje kapalı: yeni kayıt açılamaz';
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['mr', 'po', 'timesheets', 'daily_reports', 'shipments'] loop
    execute format('create trigger zz_project_open before insert on public.%I for each row execute function public.core_project_open()', t);
  end loop;
end $$;

-- ───────────── Daily report: someone else approves; an approved report is locked ─────────────
create or replace function public.saha_daily_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare o text; n text; v_org uuid; v_by uuid;
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name = 'daily_report_lines' then
    if exists (select 1 from daily_reports where id = case when tg_op = 'DELETE' then old.report_id else new.report_id end and status = 'approved') then
      raise exception 'Onaylı günlük rapor değiştirilemez';
    end if;
  else
    o := case when tg_op <> 'INSERT' then old.status end;
    n := case when tg_op <> 'DELETE' then new.status end;
    v_org := case when tg_op = 'DELETE' then old.org_id else new.org_id end;
    if o = 'approved' and not is_org_admin(v_org) then raise exception 'Onaylı günlük rapor değiştirilemez'; end if;
    if tg_op = 'UPDATE' and n = 'approved' and o is distinct from 'approved' and new.created_by = auth.uid() and not is_org_admin(v_org) then
      raise exception 'Görevler ayrılığı: raporu yazan onaylayamaz';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger zz_daily_lock before insert or update or delete on public.daily_reports for each row execute function public.saha_daily_guard();
create trigger zz_daily_lock before insert or update or delete on public.daily_report_lines for each row execute function public.saha_daily_guard();
