// WMS pages: search and find, warehouse plan, stock health, count programme, in and out pulse.
export const wmsPages: Record<string, string> = {
  'WMS boards and analysis': 'WMS panoları ve analiz',
  'Search and find': 'Ara ve bul', 'Warehouse plan': 'Ambar planı', 'Count programme': 'Sayım programı', 'In and out pulse': 'Giriş ve çıkış nabzı',
  '{n} materials': '{n} kalem', 'On hand': 'Elde', 'Lasts': 'Yeter', 'Used per day': 'Günlük çıkış', 'no issue': 'çıkış yok', 'no shelf': 'raf yok',
  'Running out': 'Tükenecek', 'Healthy': 'Sağlıklı', 'Excess': 'Fazla', 'Not moving': 'Hareketsiz',
  'Will be gone before a new purchase arrives': 'Yeni alım gelmeden bitecek',
  'Covers the purchase time and does not exceed 90 days': 'Alım süresini karşılıyor, 90 günü geçmiyor',
  'Lasts longer than 90 days and ties up money': '90 günden uzun yetecek, para bağlıyor',
  'Nothing was issued in the last 90 days': 'Son 90 günde hiç çıkmadı',
  'Held by quality control': 'Kalite kontrolde bekleyen', 'Purchase time': 'Alım süresi', 'ABC class': 'ABC sınıfı', 'Shelves': 'Raflar',
  'See this material everywhere': 'Bu malzemeyi her yerde gör', 'Open a requisition': 'Talep aç',
  'How long it lasts is worked out from the issues of the last 90 days, without what quality control holds.': 'Kaç gün yeteceği son 90 günün çıkışlarından hesaplanır; kalite kontrolde bekleyen miktar sayılmaz.',
  // warehouse plan
  'Nothing is in stock yet': 'Henüz stokta malzeme yok', 'On this shelf': 'Bu rafta',
  'Search a material, see its shelf': 'Malzeme ara, rafını gör', 'Colour the shelves by': 'Rafları neye göre renklendir', 'Main corridor': 'Ana koridor', 'Entrance': 'Giriş kapısı',
  '{n} materials found': '{n} kalem bulundu', 'Not in this warehouse': 'Bu ambarda bulunamadı',
  'Dark orange: the most valuable shelf.': 'Koyu turuncu: en değerli raf.',
  'Dark orange: a large share of the shelf was not used in the last 90 days.': 'Koyu turuncu: raftaki malın büyük kısmı son 90 günde kullanılmadı.',
  'Dark orange: the most materials running out.': 'Koyu turuncu: en çok kalemin tükendiği raf.',
  '{n} materials are waiting in quality control.': '{n} kalem kalite kontrolde bekliyor.',
  'Shelf {s}': 'Raf {s}', 'Without a shelf': 'Rafı girilmemiş', 'Contents of the shelf': 'Rafın içindekiler', 'This shelf is empty': 'Bu raf boş',
  // stock health
  'Up: worth more. Right: lasts longer.': 'Yukarı çıktıkça değerli, sağa gittikçe uzun yeter.', '1 year': '1 yıl', 'lasts {n} days': '{n} gün yeter',
  'no issue in the last 90 days': 'son 90 günde çıkış yok', 'The chart needs the right to see prices': 'Grafik için fiyat görme yetkisi gerekir', 'No material in this group': 'Bu grupta malzeme yok',
  // count programme
  '{n} of {t} materials were never counted, {d} are due': '{t} kalemin {n} tanesi hiç sayılmamış, {d} tanesinin sayım vakti geldi', 'Go to counting': 'Sayıma git',
  'Days since the last count, on average': 'Son sayımdan bu yana, ortalama gün', 'Green is within the target; the darker the orange, the longer ago.': 'Yeşil hedefin içinde; turuncu koyulaştıkça sayım eskiyor.',
  'Class {c}': '{c} sınıfı', 'target {n} days': 'hedef {n} gün', 'Never counted': 'Hiç sayılmamış', 'Materials to count per day': 'Günde sayılacak kalem',
  'At this pace {n} materials are counted in two weeks. All that are due take {d} working days.': 'Bu hızla iki haftada {n} kalem sayılır. Vakti gelenlerin tamamı {d} iş günü sürer.',
  'That checks {p} of the stock value.': 'Bu, stok değerinin {p} kadarını doğrular.', 'Count list for {d}': 'Sayım listesi: {d}',
  'Nothing left to count on this day': 'Bu güne sayılacak kalem kalmadı', 'The next two weeks': 'Önümüzdeki iki hafta',
  'A suggestion: class A first, then what was never counted, then by value; warehouses take turns.': 'Öneridir: önce A sınıfı, sonra hiç sayılmamışlar, sonra değerliler; ambarlar sırayla dönüşür.',
  // pulse
  'Goods in': 'Giriş', 'Goods out': 'Çıkış', 'Return from site': 'Şantiyeden iade', 'Return to vendor': 'Tedarikçiye iade', 'Correction': 'Düzeltme', 'Custody': 'Zimmet', 'waiting': 'bekliyor',
  '{a} to {b}, counted in document lines': '{a} ile {b} arası, fiş satırı olarak', 'In: {n} lines': 'Giriş: {n} satır', 'Out: {n} lines': 'Çıkış: {n} satır', 'Shaded: weekend': 'Gölgeli: hafta sonu',
  'Lines per day': 'Günlük satır', '{i} in, {o} out': '{i} giriş, {o} çıkış', '{p} of an average day': 'ortalama günün {p} kadarı', 'Documents of the day': 'Günün fişleri', 'No movement on this day': 'Bu gün hareket yok',
  'By warehouse': 'Ambarlara göre', 'Lines in and out over the whole period': 'Bütün dönemde giriş ve çıkış satırları', 'No movement in this period': 'Bu dönemde hareket yok',
  // search and find
  'Which material are you looking for?': 'Hangi malzemeyi arıyorsun?', 'For example cable, concrete, pipe': 'Örneğin kablo, beton, boru', 'Search a material': 'Malzeme ara',
  'Used in the most warehouses': 'En çok ambarda kullanılanlar', 'No material with this name': 'Bu adla malzeme bulunamadı', 'in {n} warehouses': '{n} ambarda', 'Total stock': 'Toplam stok', 'Latest price': 'Son fiyat',
  'Where is it?': 'Nerede?', 'Not in stock anywhere': 'Hiçbir ambarda yok', 'What is coming?': 'Ne geliyor?', 'estimated': 'tahmini', 'Nothing on order or on the way': 'Siparişte ya da yolda yok',
  'Use per month': 'Aylık kullanım', 'Issues to site, {u}. The last month is not over yet.': 'Şantiyeye çıkış, {u}. Son ay henüz bitmedi.',
  'WMS has five new pages: one search box that tells everything about a material, a warehouse plan where the search lights up the shelf, a stock health chart, a count programme for the next two weeks, and the daily pulse of goods in and out.':
    'WMS\'e beş yeni sayfa geldi: bir malzemenin bütün hikâyesini anlatan arama kutusu, aranan rafı yakıp gösteren ambar planı, stok sağlığı grafiği, önümüzdeki iki haftanın sayım programı ve günlük giriş çıkış nabzı.',
};
