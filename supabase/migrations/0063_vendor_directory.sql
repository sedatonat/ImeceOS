-- Records synced from the vendor directory (TradeArtery): source information and directory fields.
-- A firm coming from the directory is status='candidate'; it is not on order and quote lists until activated.
alter table public.vendors
  add column if not exists source text,
  add column if not exists source_id text,
  add column if not exists source_hash text,
  add column if not exists source_synced_at timestamptz,
  add column if not exists legal_name text,
  add column if not exists address text,
  add column if not exists website text,
  add column if not exists brands text,
  add column if not exists materials text;
create unique index if not exists vendors_source_uq on public.vendors (org_id, source, source_id);
create index if not exists vendors_status_name on public.vendors (org_id, status, name);
insert into ops.schema_versions(version) values ('0063_vendor_directory') on conflict do nothing;
