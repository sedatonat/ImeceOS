-- M5 yetki örnekleri: birkaç rolün modül ve alan yetkileri (kişi atanmadığı sürece kimseyi etkilemez)
insert into public.access_roles (code, name, description) values
  ('site_viewer', 'Saha izleyici', 'Saha defterlerini ve raporları görür; hiçbir şey yazmaz.'),
  ('site_chief', 'Saha şefi', 'Saha defterlerine yazar; fiyat ve tutar alanlarını görmez.')
on conflict (code) do nothing;

delete from public.role_module_perms where role_code in ('buyer','warehouse_manager','finance','hse_manager','site_viewer','site_chief');
delete from public.role_field_perms where role_code in ('buyer','warehouse_manager','finance','hse_manager','site_viewer','site_chief');

insert into public.role_module_perms (role_code, module, can_view, can_create, can_edit, can_delete, can_approve, can_export) values
  ('buyer','dashboard',true,false,false,false,false,false), ('buyer','talepler',true,false,false,false,false,true), ('buyer','rfq',true,true,true,true,false,true),
  ('buyer','siparisler',true,true,true,false,false,true), ('buyer','takip',true,true,true,false,false,true), ('buyer','tedarikciler',true,true,true,false,false,true),
  ('buyer','raporlar',true,false,false,false,false,true), ('buyer','koordinasyon',true,true,true,false,false,false),
  ('warehouse_manager','dashboard',true,false,false,false,false,false), ('warehouse_manager','ambar',true,true,true,true,true,true), ('warehouse_manager','siparisler',true,false,false,false,false,false),
  ('warehouse_manager','saha/beton',true,true,true,false,false,true), ('warehouse_manager','saha/atik',true,true,true,false,false,true), ('warehouse_manager','saha/hurda',true,true,true,false,false,true),
  ('warehouse_manager','saha/tup',true,true,true,false,false,true), ('warehouse_manager','saha/iklim',true,true,true,false,false,false), ('warehouse_manager','saha/taseron',true,true,true,false,false,false),
  ('warehouse_manager','saha/kira',true,true,true,false,false,true), ('warehouse_manager','saha/arac',true,true,true,false,false,true),
  ('finance','dashboard',true,false,false,false,false,false), ('finance','maliyet',true,false,false,false,false,true), ('finance','butce',true,true,true,false,true,true),
  ('finance','faturalar',true,true,true,false,true,true), ('finance','hakedis',true,true,true,false,true,true), ('finance','nakit',true,true,true,false,false,true),
  ('finance','siparisler',true,false,false,false,false,true), ('finance','kurlar',true,true,true,false,false,true), ('finance','tedarikciler',true,false,true,false,false,true),
  ('hse_manager','dashboard',true,false,false,false,false,false), ('hse_manager','saha/isg',true,true,true,true,true,true), ('hse_manager','saha/izin',true,true,true,true,true,true),
  ('hse_manager','saha/yuruyus',true,true,true,false,false,true), ('hse_manager','saha/talimat',true,true,true,false,false,true), ('hse_manager','gunluk',true,false,false,false,false,true),
  ('site_viewer','dashboard',true,false,false,false,false,false), ('site_viewer','gunluk',true,false,false,false,false,false), ('site_viewer','saha/ncr',true,false,false,false,false,false),
  ('site_viewer','saha/isg',true,false,false,false,false,false), ('site_viewer','saha/puantaj',true,false,false,false,false,false), ('site_viewer','raporlar',true,false,false,false,false,false),
  ('site_chief','dashboard',true,false,false,false,false,false), ('site_chief','gunluk',true,true,true,false,false,true), ('site_chief','saha/puantaj',true,true,true,false,false,true),
  ('site_chief','saha/ekipman',true,true,true,false,false,true), ('site_chief','saha/kira',true,true,true,false,false,false), ('site_chief','saha/beton',true,true,true,false,false,false),
  ('site_chief','saha/aksiyon',true,true,true,false,false,false), ('site_chief','talepler',true,true,true,false,false,false);

insert into public.role_field_perms (role_code, module, field, access) values
  ('warehouse_manager','siparisler','po_lines.unit_price','hidden'), ('warehouse_manager','siparisler','payment_terms','hidden'),
  ('warehouse_manager','saha/kira','rate','hidden'), ('warehouse_manager','saha/hurda','unit_price','read'),
  ('buyer','tedarikciler','bank_iban','read'), ('buyer','tedarikciler','tax_no','read'),
  ('finance','tedarikciler','name','read'),
  ('site_chief','saha/ekipman','daily_rate','hidden'), ('site_chief','saha/kira','rate','hidden'), ('site_chief','saha/kira','currency','hidden'),
  ('site_chief','saha/beton','qty_invoiced','read'), ('site_chief','talepler','mr_lines.est_unit_price','hidden'),
  ('site_viewer','saha/isg','injured_count','hidden');

-- Geri bildirim: yetki talebi kaydı
insert into public.feedback (module, title, body, kind, status, release_version, release_note)
select 'Genel / arayüz', 'Rol bazlı modül ve alan yetkisi', 'Kullanıcı rolleri hangi modüle girip ne yapabileceğini ve her modüldeki alanları (gör / yaz) belirlemeli; kullanıcılar ekranında roller görünüp değiştirilebilmeli.', 'idea', 'released', 'v0.5', 'v0.5: 10 yetki ekranı · modül × işlem matrisi · alan kataloğu · kullanıcı istisnaları · kayıt defterlerinde alan düzeyinde uygulama'
where not exists (select 1 from public.feedback where title = 'Rol bazlı modül ve alan yetkisi');
