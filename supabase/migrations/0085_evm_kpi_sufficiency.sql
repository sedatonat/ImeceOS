-- 0085: earned value alert thresholds per project and minimum sample size per KPI target. Additive only.
-- fin_settings (one row per project): CPI / SPI below these values raise an alert (src/lib/evm-load.ts → alert centre).
alter table public.fin_settings
  add column if not exists evm_cpi_alert numeric(4,2) not null default 0.90 check (evm_cpi_alert > 0 and evm_cpi_alert <= 2),
  add column if not exists evm_spi_alert numeric(4,2) not null default 0.90 check (evm_spi_alert > 0 and evm_spi_alert <= 2);

-- kpi_targets (0079): below min_n records the KPI shows "insufficient data" and is never marked off target.
alter table public.kpi_targets
  add column if not exists min_n int not null default 5 check (min_n >= 0);

insert into ops.schema_versions(version) values ('0085_evm_kpi_sufficiency') on conflict do nothing;
