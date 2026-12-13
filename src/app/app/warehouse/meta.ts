export const DOC: Record<string, { label: string; prefix: string; sign: 1 | -1; who: string; desc: string }> = {
  receipt: { label: 'Ambar girişi', prefix: 'GR', sign: 1, who: 'received_by', desc: 'Sipariş satırına karşı gelen malzemenin ambara alınması' },
  withdrawal: { label: 'Malzeme çıkışı', prefix: 'WD', sign: -1, who: 'issued_by', desc: 'Sarf malzemenin iş emrine / sahaya verilmesi' },
  debit: { label: 'Zimmet', prefix: 'DB', sign: -1, who: 'issued_by', desc: 'Demirbaş ve aletin kişiye zimmetlenmesi' },
  return: { label: 'Ambara iade', prefix: 'RT', sign: 1, who: 'returned_by', desc: 'Çıkış veya zimmetin geri alınması' },
  transfer: { label: 'Transfer', prefix: 'TR', sign: -1, who: 'transferred_by', desc: 'Ambarlar arası taşıma' },
  vendor_return: { label: 'Tedarikçiye iade', prefix: 'VR', sign: -1, who: 'returned_by', desc: 'Uygunsuz malzemenin tedarikçiye geri gönderilmesi' },
};
// Sayım düzeltmesi yalnız sayım onayıyla oluşur (0053): belge ekranında adı görünsün, "yeni belge" listelerinde çıkmasın.
Object.defineProperty(DOC, 'adjust', { enumerable: false, value: { label: 'Sayım düzeltmesi', prefix: 'ADJ', sign: 1, who: 'issued_by', desc: 'Onaylı sayım farkının stoğa yazılması' } });
export const UOSD: Record<string, string> = { unsatisfactory: 'Uygunsuz', over: 'Fazla', short: 'Eksik', damaged: 'Hasarlı' };
