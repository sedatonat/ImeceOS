import { cookies } from 'next/headers';

/** Arayüz dilleri: Türkçe ve İngilizce (karar 12.12.2026: Arapça / RTL yok). */
export type Lang = 'tr' | 'en';
export const LANGS: Lang[] = ['tr', 'en'];
export function getLang(): Lang {
  const v = cookies().get('lang')?.value;
  return v === 'en' ? 'en' : 'tr'; // eski 'ar' (ya da bilinmeyen) çerez Türkçeye döner
}

// Kodlar ve alan adları İngilizce; ekran metinleri Türkçe, seçiciyle İngilizce.
const EN: Record<string, string> = {
  'Bugün': 'Today', 'MR işlemleri': 'MR operations', 'Talepler': 'Requisitions', 'Yeni talep': 'New MR',
  'PO işlemleri': 'PO operations', 'Teklif talepleri': 'RFQs', 'Siparişler': 'Purchase orders', 'Yeni sipariş': 'New PO',
  'Sevkiyat': 'Shipment', 'Sevkiyatlar': 'Shipments', 'Seferler': 'Voyages', 'Fatura arama': 'Invoice search',
  'Ambar': 'Warehouse', 'Ambar özeti': 'Warehouse overview', 'Envanter': 'Inventory', 'Ambar belgeleri': 'Warehouse documents',
  'UOS&D': 'UOS&D', 'Depolar': 'Warehouses', 'Raporlar': 'Reports', 'Diğer': 'Misc', 'Döviz kurları': 'Exchange rates',
  'Maliyet kodları': 'Cost codes', 'Tedarikçi puanı': 'Vendor rating', 'Ana veri': 'Master data', 'Projeler': 'Projects',
  'Tedarikçiler': 'Vendors', 'WPS ve maliyet': 'WPS & cost', 'Modüller': 'Modules', 'Modül haritası': 'Module map',
  'Şemalar ve kurul': 'Schemas & board', 'Admin': 'Admin', 'Genel bakış': 'Overview', 'Kayıt onayları': 'Signup approvals',
  'Kullanıcılar': 'Users', 'Denetim izi': 'Audit trail', 'Ayarlar': 'Settings', 'Hesap': 'Account', 'Çıkış': 'Sign out',
  'Kaydet': 'Save', 'Ekle': 'Add', 'Sil': 'Delete', 'Ara': 'Search', 'Yeni kayıt': 'New record', 'Kayıtlar': 'Records',
  'Durum': 'Status', 'Başlık': 'Title', 'Proje': 'Project', 'Tarih': 'Date', 'Açıklama': 'Description', 'Miktar': 'Quantity',
  'Ana': 'Main', 'Ekler': 'Attachments', 'Sınıflandırma': 'Order classifications', 'Kilometre taşları': 'Milestones',
  'Geçmiş': 'History', 'Satır listesi yükle': 'Upload item list', 'Numara değiştir': 'Change number',
  'Envanter kalemleri': 'Inventory items', 'Ambar hareketleri': 'Warehouse transactions', 'Paket listesi': 'Packing list',
  'Revizyonlar': 'Revisions', 'Çerçeve çekişleri': 'Blanket releases', 'Yazdır': 'Print', 'Yorumlar': 'Comments',
  'Ambar girişi': 'Material receipt', 'Malzeme çıkışı': 'Withdrawal', 'Zimmet': 'Debit', 'Ambara iade': 'Return',
  'Transfer': 'Transfer', 'Tedarikçiye iade': 'Vendor return',
};
export function t(s: string, lang: Lang = getLang()) {
  return lang === 'en' ? EN[s] ?? s : s;
}
