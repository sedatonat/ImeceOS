-- 0058 · Which migrations this database has. Kept outside "public" so no app user can read or write it.
-- Uygulanan migration'ların kaydı. "public" dışında tutulur; uygulama kullanıcıları göremez, yazamaz.

create schema if not exists ops;
revoke all on schema ops from public;

create table if not exists ops.schema_versions (
  version    text primary key,            -- dosya adı, ör. 0058_schema_versions
  applied_at timestamptz not null default now()
);
revoke all on ops.schema_versions from public;

-- Kurulum betiği (kurulum/olustur.mjs) her migration'dan sonra bir satır ekler.
-- Elle uygulanan veritabanlarında (ör. Kalamış) bu dosya uygulanınca o ana kadarki dosyalar topluca yazılır.
insert into ops.schema_versions(version)
select v from unnest(array[
  '0001_init','0002_mr_po','0003_erp_core','0004_master_mr_rfq_po','0005_ambar_sevkiyat','0006_maliyet_saha',
  '0007_kpi_geribildirim_tedarikci','0008_minstok_rfq_kural','0009_rutin_koordinasyon_defterler','0010_rutin_kanit_defterler',
  '0011_yol_haritasi_v04','0012_yetki_modul_alan','0013_moduller','0013_ncr_saha_akisi','0014_ekip_bildirim_qr',
  '0020_lojistik_arac_takibi','0021_lojistik_konum_gecmisi','0022_dcc','0023_equipment','0024_tasks','0025_tasks_pg_cron',
  '0026_security_hardening','0027_dcc_aconex','0027_finance','0027_tasks_boards','0028_qaqc','0028_tasks_hierarchy',
  '0030_finance','0031_finance_options','0032_finance_vat_fx','0032_qaqc_invites_wet','0033_push_eposta_yanit',
  '0034_invite_admin_approval','0035_core_org_permissions','0036_wall_procurement_warehouse','0037_wall_everything',
  '0038_admin_screen','0039_named_actions_work_log','0040_hr_it','0041_org_settings','0042_security_board',
  '0043_money_approvals','0044_logistics_chain','0045_payments_projects_daily','0046_receipt_lock','0047_status_guard',
  '0048_approver_role_guard','0049_price_lock','0050_reminders_tenders_expenses','0051_certificates_leave',
  '0052_security_fixes','0053_supply_accuracy','0054_accounting_core','0055_edoc_payroll','0056_project_site',
  '0057_hr_kvkk','0058_schema_versions'
]) v
on conflict do nothing;
