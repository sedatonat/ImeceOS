import type { Alert } from './alerts';

/** One line of the answer of api/alerts. `lost`: something in this part could not be read, so a zero may not mean "nothing". */
export type AlertLine = { part: number; alerts: Alert[]; lost: boolean };

/** The alert centre is read in these parts, one after the other, so the first numbers appear at once and a slow part does not hold up the rest.
 *  Every alert stands in exactly one part (tests/alert-centre.test.mjs); alerts that come from the same reading stand together. */
export const ALERT_PARTS: string[][] = [
  ['onay-mr', 'onay-po', 'onay-hakedis', 'fatura-istisna', 'ncr', 'talimat', 'rfq-suresi', 'vdr', 'uosd', 'transfer', 'mrr', 'sayim-onay', 'skt'],
  ['koord-gecik', 'koord-durgun', 'rutin-dun', 'aksiyon', 'is-sahipsiz'],
  ['teslim-alinmamis', 'eta-ros', 'teyitsiz-siparis', 'kilometre-gecik', 'sozlesme-imzasiz', 'tedarikci-alacak', 'kabul-bekleyen', 'takip-gunu', 'gecici-ithalat'],
  ['kira', 'kapi-bekleme', 'float-negatif', 'teslim-ros-sonra', 'teminat-bitis'],
  ['alicisiz', 'rfqsuz', 'odenen-gelmeyen'],
  ['hak-suresi', 'sozlu-talimat', 'sureli-belge', 'ihale-tarih', 'teklif-suresi', 'ihale-devir'],
  ['nakit-acik', 'cek-gun', 'vergi-gun', 'fatura-itiraz', 'faturasiz-degisiklik'],
  ['ekstre-acik', 'alacak-takip', 'kesin-hesap'],
  ['iade-bekler', 'ortak-alim', 'taseron-malzeme', 'beton-fark', 'yakit-fark'],
  ['yarin-plan', 'adam-gun', 'okundu'],
  ['evrak-bitti', 'egitim-sonuc', 'rotasyon', 'kidem'],
  ['degisti', 'sayac', 'abonelik', 'duzeltme', 'taban-fiyat'],
  ['finans-taksit', 'finans-akreditif', 'finans-limit', 'finans-mektup'],
  ['imalat-vinc', 'imalat-revizyon', 'imalat-duzeltme', 'revizyon-etki', 'iskele-kontrol'],
  ['arazi-durur', 'arazi-soz', 'komsu-cevap', 'iskan-gec', 'gecici-izin'],
  ['ortak-odeme', 'ortak-karar', 'sigorta-haber', 'sigorta-para'],
  ['demuraj', 'konteyner-gun', 'siparis-kapat', 'fazla-malzeme'],
  ['sertifika-gec', 'adim-gec', 'garanti-kusur', 'garanti-biter', 'kaynak-test', 'kaynakci-belge'],
  ['eski-baski', 'is-cizim', 'arayuz-gec'],
  ['ekis-imza', 'ekis-fiyat', 'isg-konusma'],
  ['kadro-acik', 'aday-bekler', 'giris-eksik', 'cikis-acik'],
  ['kira-itiraz', 'asgari-iscilik', 'taseron-sgk', 'kamp-yatak', 'yemek-fatura', 'kamp-yansit'],
  ['emlak-gec', 'emlak-kira', 'emlak-borc', 'emlak-ayir'],
  ['risk-bakis', 'risk-tedbir', 'kurul-konu', 'kurul-karar', 'kurul-toplanti', 'kurul-imza', 'veri-durdurur', 'kapanis-adim'],
  ['tek-kaynak', 'risk-gozden', 'tedarikci-belge', 'nda-bitti', 'ncr-kronik', 'evm-cpi'],
  ['minimum'],
];
