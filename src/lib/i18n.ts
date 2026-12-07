import { cookies } from 'next/headers';

export type Lang = 'tr' | 'en' | 'ar';
export const LANGS: Lang[] = ['tr', 'en', 'ar'];
/** Sağdan sola yazılan diller (Kurul 48 · U-29). */
export const isRtl = (l: Lang) => l === 'ar';
export function getLang(): Lang {
  const v = cookies().get('lang')?.value;
  return v === 'en' ? 'en' : 'tr'; // Arapça seçeneği kaldırıldı (istenmedi); eski 'ar' çerezi Türkçeye döner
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
// Arapça (Libya, Suudi Arabistan sahaları). Taban İngilizce; Arapça karşılığı olmayan metin İngilizceye düşer.
// Not: ilk çeviri; yerel kullanıcıyla gözden geçirilmeli.
const AR: Record<string, string> = {
  'Today': 'اليوم', 'MR operations': 'عمليات طلبات المواد', 'Requisitions': 'طلبات المواد', 'New MR': 'طلب مواد جديد',
  'PO operations': 'عمليات أوامر الشراء', 'RFQs': 'طلبات عروض الأسعار', 'Purchase orders': 'أوامر الشراء', 'New PO': 'أمر شراء جديد',
  'Shipment': 'الشحنة', 'Shipments': 'الشحنات', 'Voyages': 'الرحلات', 'Invoice search': 'البحث عن فاتورة',
  'Warehouse': 'المستودع', 'Warehouse overview': 'نظرة عامة على المستودع', 'Inventory': 'المخزون', 'Warehouse documents': 'مستندات المستودع',
  'UOS&D': 'زيادة ونقص وتلف', 'Warehouses': 'المستودعات', 'Reports': 'التقارير', 'Misc': 'متفرقات', 'Exchange rates': 'أسعار الصرف',
  'Cost codes': 'رموز التكلفة', 'Vendor rating': 'تقييم المورد', 'Master data': 'البيانات الرئيسية', 'Projects': 'المشاريع',
  'Vendors': 'الموردون', 'WPS & cost': 'هيكل الحزم والتكلفة', 'Modules': 'الوحدات', 'Module map': 'خريطة الوحدات',
  'Schemas & board': 'المخططات واللجنة', 'Admin': 'الإدارة', 'Overview': 'نظرة عامة', 'Signup approvals': 'موافقات التسجيل',
  'Users': 'المستخدمون', 'Audit trail': 'سجل التدقيق', 'Settings': 'الإعدادات', 'Account': 'الحساب', 'Sign out': 'تسجيل الخروج',
  'Save': 'حفظ', 'Add': 'إضافة', 'Delete': 'حذف', 'Search': 'بحث', 'New record': 'سجل جديد', 'Records': 'السجلات',
  'Status': 'الحالة', 'Title': 'العنوان', 'Project': 'المشروع', 'Date': 'التاريخ', 'Description': 'الوصف', 'Quantity': 'الكمية',
  'Main': 'الرئيسية', 'Attachments': 'المرفقات', 'Order classifications': 'تصنيفات الطلب', 'Milestones': 'المعالم',
  'History': 'السجل', 'Upload item list': 'رفع قائمة البنود', 'Change number': 'تغيير الرقم',
  'Inventory items': 'بنود المخزون', 'Warehouse transactions': 'حركات المستودع', 'Packing list': 'قائمة التعبئة',
  'Revisions': 'المراجعات', 'Blanket releases': 'إصدارات الاتفاقية الإطارية', 'Print': 'طباعة', 'Comments': 'التعليقات',
  'Material receipt': 'استلام المواد', 'Withdrawal': 'صرف المواد', 'Debit': 'عهدة', 'Return': 'إرجاع إلى المستودع',
  'Transfer': 'تحويل', 'Vendor return': 'إرجاع إلى المورد',
};
export function t(s: string, lang: Lang = getLang()) {
  if (lang === 'en') return EN[s] ?? s;
  if (lang === 'ar') { const e = EN[s]; return (e && AR[e]) ?? e ?? s; }
  return s;
}
