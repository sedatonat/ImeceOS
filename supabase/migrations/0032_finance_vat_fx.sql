-- SOPS008XA · Kurul 46 ek kararları (C-19, C-20): KDV tevkifatı (opsiyon) ve kapalı dönem için tarihsel kur seçimi.
-- 0031_finance_options.sql'den sonra çalışır. Tekrar çalıştırılabilir.

-- C-19 · KDV tevkifatı: işveren KDV'nin bir kısmını (inşaat işlerinde 4/10) kesip vergi dairesine öder
alter table public.fin_prime_contracts
  add column if not exists vat_wh_enabled boolean not null default false,
  add column if not exists vat_wh_num int not null default 4,      -- pay   (4/10)
  add column if not exists vat_wh_den int not null default 10;     -- payda
alter table public.fin_client_billings
  add column if not exists vat_withheld_amount numeric(18,2) not null default 0;

-- C-20 · Firma varsayılan kur yöntemi (kapalı dönem ve tahmin görüntüleri): current = bugünkü kur, period = dönem sonu kuru
alter table public.fin_company_settings
  add column if not exists fx_mode text not null default 'current' check (fx_mode in ('current', 'period'));

create index if not exists exchange_rates_cur_date on public.exchange_rates(currency, rate_date desc);
