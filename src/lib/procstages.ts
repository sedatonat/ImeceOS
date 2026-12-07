export const STAGES = ['MR hazır', 'MR onayı', 'RFQ çıkışı', 'Teklif toplama', 'Teknik değerlendirme', 'Ticari değ. / ödül', 'PO onayı', 'Vendor doküman onayı', 'Üretim / imalat', 'Muayene / sevk', 'Sahaya teslim (ROS)'];

/** Kraljic: tedarik riski (1–3) × kâr/maliyet etkisi (1–3). Takvimde öncelik ve takip sıklığı bu kadrana göre. */
export const kraljic = (risk?: number | null, impact?: number | null) => {
  if (!risk || !impact) return null;
  if (risk >= 2 && impact >= 2) return { k: 'strategic', l: 'Stratejik', tone: 'text-danger', note: 'Erken başlat, alternatif kaynak, haftalık takip' };
  if (risk >= 2) return { k: 'bottleneck', l: 'Darboğaz', tone: 'text-warn', note: 'Stok / tampon, uzun teslim izleme' };
  if (impact >= 2) return { k: 'leverage', l: 'Kaldıraç', tone: 'text-gold', note: 'Rekabet, toplu alım, çerçeve sipariş' };
  return { k: 'routine', l: 'Rutin', tone: 'text-muted', note: 'Basitleştir, minimum stok, katalog' };
};
export const KRAL_ORDER: Record<string, number> = { strategic: 0, bottleneck: 1, leverage: 2, routine: 3 };
