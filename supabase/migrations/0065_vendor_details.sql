-- Tedarikçinin kaynak dosyadaki diğer alanları (yetkili unvanı, cep, puan, Kraljic, notlar…): etiket → değer.
-- Kişisel veri içerebilir; vendors tablosunun RLS duvarları (kuruluş + dış kullanıcı) aynen geçerlidir.
alter table public.vendors add column if not exists details jsonb not null default '{}'::jsonb;
insert into ops.schema_versions(version) values ('0065_vendor_details') on conflict do nothing;
