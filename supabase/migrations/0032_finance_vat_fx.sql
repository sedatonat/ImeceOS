-- SOPS008XA · Board 46 additional decisions (C-19, C-20): VAT withholding (optional) and historical rate choice for closed periods.
-- Runs after 0031_finance_options.sql. Re-runnable.

-- C-19 · VAT withholding: the client withholds part of the VAT (4/10 for construction works) and pays it to the tax office
alter table public.fin_prime_contracts
  add column if not exists vat_wh_enabled boolean not null default false,
  add column if not exists vat_wh_num int not null default 4,      -- numerator   (4/10)
  add column if not exists vat_wh_den int not null default 10;     -- denominator
alter table public.fin_client_billings
  add column if not exists vat_withheld_amount numeric(18,2) not null default 0;

-- C-20 · Company default rate method (closed period and forecast views): current = today's rate, period = period-end rate
alter table public.fin_company_settings
  add column if not exists fx_mode text not null default 'current' check (fx_mode in ('current', 'period'));

create index if not exists exchange_rates_cur_date on public.exchange_rates(currency, rate_date desc);
