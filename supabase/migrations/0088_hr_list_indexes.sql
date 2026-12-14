-- The HR screen sorts leaves by start date and filters certificates by expiry date.
create index if not exists hr_leaves_start_date on public.hr_leaves (org_id, start_date desc);
create index if not exists hr_certificates_expires_on on public.hr_certificates (org_id, expires_on);
insert into ops.schema_versions(version) values ('0088_hr_list_indexes') on conflict do nothing;
