-- 0044 · Logistics chain: permissions on every step, goods receipt closes the shipment.
-- Gümrük, navlun, paket ve takip kayıtları yetkiye bağlanır; onaylanan ambar girişi sevkiyatı kapatır.

create temporary table _lg(t text primary key, module text, tr text, en text) on commit preserve rows;
insert into _lg values
  ('voyages','logistics','Sefer','Voyage'), ('consignments','logistics','Taşıma partisi','Consignment'),
  ('containers','logistics','Konteyner','Container'), ('packs','logistics','Paket','Pack'), ('pack_items','logistics','Paket kalemi','Pack item'),
  ('customs','logistics','Gümrük','Customs'), ('logistics_costs','logistics','Navlun ve masraf','Logistics cost'),
  ('cost_allocations','logistics','Masraf dağıtımı','Cost allocation'), ('expediting_log','procurement','Takip notu','Expediting note');

insert into public.permissions(key, module, name_en, name_tr)
  select module || '.' || t || '.' || v.a, module, en || ': ' || v.en2, tr || ': ' || v.tr2
  from _lg cross join (values ('create','create','oluştur'), ('change','change','değiştir'), ('delete','delete','sil')) v(a, en2, tr2);
-- Nobody loses anything today: "Standard" gets the new rights, an administrator can remove them per person.
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, l.module || '.' || l.t || '.' || a
  from public.access_profiles p cross join _lg l cross join (values ('create'), ('change'), ('delete')) x(a)
  where p.code = 'standard'
on conflict do nothing;
do $$ declare a record; begin
  for a in select * from _lg loop
    execute format('create trigger ac_perm before insert or update or delete on public.%I for each row execute function public.core_check_action(%L)', a.t, a.module);
  end loop;
end $$;
drop table _lg;

create or replace function public.wh_shipment_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.shipment_id is not null and not exists (select 1 from shipments where id = new.shipment_id and org_id = new.org_id) then
    raise exception 'Sevkiyat bu kuruluşta değil' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger zz_shipment_org before insert or update of shipment_id on public.stock_docs for each row execute function public.wh_shipment_guard();

create or replace function public.wh_receipt_closes_shipment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.doc_type = 'receipt' and new.status = 'approved' and old.status is distinct from 'approved' and new.shipment_id is not null then
    update shipments set status = 'at_site' where id = new.shipment_id;
  end if;
  return null;
end $$;
create trigger zz_close_shipment after update of status on public.stock_docs for each row execute function public.wh_receipt_closes_shipment();

-- A shipment on site is no longer open work.
do $$ declare d text; begin
  select pg_get_functiondef('public.work_overview'::regproc) into d;
  if position('|arrived)$' in d) = 0 then raise exception 'work_overview changed; patch it by hand'; end if;
  execute replace(d, '|arrived)$', '|arrived|at_site)$');
end $$;
