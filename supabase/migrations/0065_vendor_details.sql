-- Other vendor fields from the source file (contact title, mobile, score, Kraljic, notes…): label → value.
-- May contain personal data; the RLS walls of the vendors table (organisation + external user) apply as is.
alter table public.vendors add column if not exists details jsonb not null default '{}'::jsonb;
insert into ops.schema_versions(version) values ('0065_vendor_details') on conflict do nothing;
