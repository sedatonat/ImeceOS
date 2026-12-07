// Koordinasyon panosu: bir talebin/siparişin satın alma hattındaki gerçek durumu + kimden ne beklendiği.
// İş takip arşivindeki "Procurement" panosunun 13 durumu sadeleştirildi; "Cevap bekleniyor" ve "Beklemede" gerekçe ister.
export const CO_ST: [string, string, string][] = [
  ['todo', 'Yapılacak', 'b'], ['sourcing', 'Tedarikçi bulma · kaynak', 'b'], ['rfq', 'Teklif (RFQ)', 'b'], ['waiting', 'Cevap bekleniyor', 'a'],
  ['contract', 'Sözleşme', 'b'], ['po', 'Sipariş (PO)', 'b'], ['approval', 'Onayda', 'a'], ['payment', 'Ödeme / avans', 'a'],
  ['delivery', 'Teslimat ve evrak', 'b'], ['hold', 'Beklemede (hold)', 'r'], ['done', 'Tamamlandı', 'ok'],
];
export const coLabel = (k?: string | null) => CO_ST.find((s) => s[0] === k)?.[1] ?? k ?? '—';
export const WAIT_ON = ['İşveren', 'Tasarım / dizayn ofisi', 'Saha grubu (talep sahibi)', 'Tedarikçi', 'Sözleşme birimi', 'Muhasebe / finans', 'Merkez ofis', 'Kalite', 'Lojistik / gümrük', 'Ambar'];
export const PRIO: [string, string][] = [['highest', 'En yüksek'], ['high', 'Yüksek'], ['normal', 'Normal'], ['low', 'Düşük']];
/** Kartın güncel termini: revize varsa revize, yoksa ilk termin */
export const dueOf = (c: any) => c.revised_due ?? c.initial_due ?? null;
/** Durgun: son güncellemeden bu yana gün */
export const staleDays = (c: any) => Math.floor((Date.now() - Date.parse(c.last_update_at)) / 864e5);
