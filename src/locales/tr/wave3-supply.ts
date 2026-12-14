// Wave 3 · supply (OneNote commission). UI texts and database messages (% = a value).
export const wave3Supply: Record<string, string> = {
  // W3-09 stock and duplicate check on MR
  'Stock and duplicate check': 'Stok ve mükerrer kontrolü',
  'Free in own warehouse': 'Kendi ambarında serbest',
  'Free in other warehouses': 'Diğer ambarlarda serbest',
  'Open requests': 'Açık talep',
  'In transit / open order': 'Yolda / açık sipariş',
  'Reason to keep buying': 'Satınalmaya devam gerekçesi',
  'Reason saved.': 'Gerekçe kaydedildi.',
  'Free in own warehouse {a} · free in other warehouses {b} · open requests {c} · in transit / open order {d}': 'Kendi ambarında serbest {a} · diğer ambarlarda serbest {b} · açık talep {c} · yolda / açık sipariş {d}',
  'You can still add the line; a reason will be asked before approval.': 'Satırı yine de ekleyebilirsiniz; onaydan önce gerekçe istenir.',
  'These lines have free stock, open requests or open orders. Each needs a reason before the requisition goes to approval.': 'Bu satırlarda serbest stok, açık talep ya da açık sipariş var. Talep onaya gitmeden önce her birine gerekçe yazın.',
  'Item {item_no} added. Note: {a}. Enter a reason on the line before sending for approval.': 'Kalem {item_no} eklendi. Not: {a}. Onaya göndermeden önce satıra gerekçe yazın.',
  'Stock and duplicate check: lines {a} have free stock, open requests or open orders. Enter a reason on each line, then send again.': 'Stok ve mükerrer kontrolü: {a} numaralı satırlarda serbest stok, açık talep ya da açık sipariş var. Her satıra gerekçe yazıp yeniden gönderin.',
  // W3-10 lessons learned
  'Lessons learned on this topic ({a})': 'Bu konuda öğrenilmiş dersler ({a})',
  'I have read it': 'Okudum',
  'Save as lesson': 'Ders olarak kaydet',
  'Category codes (comma separated)': 'Kategori kodları (virgülle ayırın)',
  'Source no.': 'Kaynak no.',
  'Shipment exception': 'Sevkiyat sapması',
  '5 whys (one why per line)': '5 Neden (her satıra bir neden)',
  'Once a lesson is "published" it is shown on requisitions, RFQs and orders with the same category code or vendor; users confirm they have read it.': 'Ders "yayında" olunca aynı kategori kodu ya da tedarikçiyle açılan talep, teklif ve siparişlerde gösterilir; kullanıcı okuduğunu onaylar.',
  // W3-11 expiry, FEFO, shelf life
  'Due to expire': 'Süresi dolacak',
  'Within': 'Önümüzdeki',
  'First expired, first out (FEFO)': 'İlk biten ilk çıkar (FEFO)',
  'A lot that expires earlier exists': 'Daha erken biten parti var',
  'Use-by date is before the project end': 'Son kullanma tarihi proje bitişinden önce',
  'Nothing expires within {n} days.': '{n} gün içinde süresi dolan malzeme yok.',
  'Remaining quantity per use-by date is estimated first expired, first out: what is still in stock is taken to be the latest-expiring lots. Issuing expired stock needs the expired-issue right.': 'Her son kullanma tarihinde kalan miktar "ilk biten ilk çıkar" varsayımıyla tahmin edilir: stokta kalanın en geç biten partiler olduğu kabul edilir. Süresi geçmiş malın çıkışı için ayrı yetki gerekir.',
  'The transfer line could not be saved.': 'Transfer satırı kaydedilemedi.',
};
export const wave3SupplyDb: Record<string, string> = {
  'MRCHK: % line(s) have open requests, open orders or free stock; enter a reason on each.': 'MRCHK: % satırda açık talep, açık sipariş ya da serbest stok var; her birine gerekçe yazın.',
  'EXP: % is past its expiry date (%); issuing needs the expired-issue right.': 'EXP: % son kullanma tarihini geçti (%); çıkış için süresi geçmiş mal çıkış yetkisi gerekir.',
};
