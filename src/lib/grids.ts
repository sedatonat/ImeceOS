import type { GridDef } from './grid';

export const MR_STATUS: [string, string][] = [['draft', 'Taslak'], ['waiting', 'Onayda'], ['approved', 'Onaylı'], ['declined', 'Reddedildi'], ['closed', 'Kapalı']];
export const PO_STATUS: [string, string][] = [['draft', 'Taslak'], ['waiting', 'Onayda'], ['approved', 'Onaylı'], ['declined', 'Reddedildi'], ['closed', 'Kapalı']];
export const MAT_TYPE: [string, string][] = [['permanent', 'Kalıcı malzeme'], ['consumable', 'Sarf'], ['service', 'Hizmet · resmî girişsiz (ilaçlama, kiralık araç)'], ['subcontract', 'Taşeron / resmî girişli hizmet (işçilik, montaj)'], ['equipment', 'Ekipman'], ['temporary', 'Geçici tesis']];
export const PO_TYPE: [string, string][] = [['PO', 'Satın alma siparişi (PO)'], ['SO', 'Hizmet siparişi (SO)'], ['SC', 'Taşeron sözleşmesi (SC)']];
export const SOLE_REASONS = ['İşveren dayatması / atanmış tedarikçi', 'Yaptırım nedeniyle tek kaynak', 'Onaylı ürün (MAF), alternatif onaylı değil', 'Üretici proje kaydı (distribütör üzerinden)', 'Pazarda tek / baskın tedarikçi', 'Acil alım (aciliyet gerekçesi MR\'da)', 'Mevcut ekipmanla uyumluluk (yedek parça)', 'Çerçeve anlaşma kapsamı'];
export const BIDDING: [string, string][] = [['competitive', 'Rekabetçi RFQ'], ['e_auction', 'E-ihale'], ['sole_source', 'Tek kaynak'], ['client_nominated', 'İşveren atadı'], ['framework', 'Çerçeve anlaşma çekişi'], ['own_initiative', 'Saha grubunun kendi girişimi']];
export const URGENCY: [string, string][] = [['normal', 'Normal'], ['urgent', 'Acil'], ['critical', 'Kritik']];

export const RFQ_STATUS: [string, string][] = [['open', 'Açık'], ['awarded', 'Ödüllendi'], ['closed', 'Kapalı'], ['cancelled', 'İptal']];
export const RFQ_TYPE: [string, string][] = [['competitive', 'Rekabetçi RFQ'], ['competitive_rfq', 'Canlı rekabetçi RFQ'], ['e_auction', 'E-ihale'], ['sole_source', 'Tek kaynak'], ['client_nominated', 'İşveren atadı'], ['framework', 'Çerçeve anlaşmadan']];

export const GRIDS: Record<string, GridDef> = {
  rfq: {
    key: 'rfq', title: 'Teklif talepleri', source: 'rfq_r', defaultSort: 'created_at',
    columns: [
      { key: 'number', label: 'RFQ no', href: '/app/rfq/{id}', width: 160 },
      { key: 'title', label: 'Başlık', width: 240 },
      { key: 'rfq_type', label: 'Tür', type: 'select', options: RFQ_TYPE },
      { key: 'status', label: 'Durum', type: 'select', options: RFQ_STATUS },
      { key: 'category_code', label: 'Kategori' },
      { key: 'due_date', label: 'Teklif son gün', type: 'date' },
      { key: 'qa_deadline', label: 'S&C son gün', type: 'date' },
      { key: 'budget', label: 'Bütçe', type: 'num' },
      { key: 'created_at', label: 'Açılış', type: 'date' },
    ],
  },
  mr: {
    key: 'mr', title: 'Talepler', source: 'v_mr', defaultSort: 'created_at',
    columns: [
      { key: 'number', label: 'MR no', href: '/app/requisitions/{id}', width: 190 },
      { key: 'title', label: 'Başlık', width: 220 },
      { key: 'status', label: 'Durum', type: 'select', options: MR_STATUS },
      { key: 'rev', label: 'Rev', type: 'num', digits: 0 },
      { key: 'originator_name', label: 'Talep sahibi' },
      { key: 'budget_item', label: 'BLIO' },
      { key: 'wps_code', label: 'WPS' },
      { key: 'urgency', label: 'Aciliyet', type: 'select', options: URGENCY },
      { key: 'line_count', label: 'Kalem', type: 'num', digits: 0 },
      { key: 'est_total', label: 'Tah. tutar', type: 'num' },
      { key: 'ros_date', label: 'ROS', type: 'date' },
      { key: 'created_at', label: 'Açılış', type: 'date' },
    ],
  },
  mr_lines: {
    key: 'mr_lines', title: 'Talep kalemleri', source: 'v_mr_lines', defaultSort: 'mr_number', scope: 'mr_id',
    columns: [
      { key: 'mr_number', label: 'MR no', href: '/app/requisitions/{mr_id}', width: 190 },
      { key: 'mr_status', label: 'MR durumu', type: 'select', options: MR_STATUS },
      { key: 'item_no', label: '#', type: 'num' },
      { key: 'rev', label: 'Rev', type: 'num', digits: 0 },
      { key: 'description', label: 'Tanım', width: 240 },
      { key: 'material_type', label: 'Tip', type: 'select', options: MAT_TYPE },
      { key: 'stock_code', label: 'Stok kodu' },
      { key: 'cost_code', label: 'Maliyet kodu' },
      { key: 'qty', label: 'Miktar', type: 'num', digits: 3 },
      { key: 'unit', label: 'Birim' },
      { key: 'rfq_qty', label: 'RFQ miktarı', type: 'num', digits: 3 },
      { key: 'ordered_qty', label: 'Siparişli', type: 'num', digits: 3 },
      { key: 'est_unit_price', label: 'Tah. fiyat', type: 'num' },
      { key: 'buyer_name', label: 'Alıcı' },
      { key: 'ros_date', label: 'ROS', type: 'date' },
    ],
  },
  po: {
    key: 'po', title: 'Siparişler', source: 'v_po', defaultSort: 'created_at',
    columns: [
      { key: 'number', label: 'PO no', href: '/app/orders/{id}', width: 190 },
      { key: 'po_type', label: 'Tip', type: 'select', options: PO_TYPE },
      { key: 'title', label: 'Başlık', width: 220 },
      { key: 'vendor_name', label: 'Tedarikçi' },
      { key: 'status', label: 'Durum', type: 'select', options: PO_STATUS },
      { key: 'rev', label: 'Rev', type: 'num', digits: 0 },
      { key: 'is_blanket', label: 'Çerçeve', type: 'bool' },
      { key: 'net_total', label: 'Net', type: 'num' },
      { key: 'gross_total', label: 'KDV dahil', type: 'num' },
      { key: 'plan_total', label: 'Ödeme planı', type: 'num' },
      { key: 'currency', label: 'Para' },
      { key: 'created_at', label: 'Açılış', type: 'date' },
    ],
  },
  po_lines: {
    key: 'po_lines', title: 'Sipariş kalemleri', source: 'v_po_lines', defaultSort: 'po_number', scope: 'po_id',
    columns: [
      { key: 'po_number', label: 'PO no', href: '/app/orders/{po_id}', width: 190 },
      { key: 'po_status', label: 'PO durumu', type: 'select', options: PO_STATUS },
      { key: 'vendor_name', label: 'Tedarikçi' },
      { key: 'item_no', label: '#', type: 'num' },
      { key: 'description', label: 'Tanım', width: 240 },
      { key: 'qty', label: 'Miktar', type: 'num', digits: 3 },
      { key: 'unit', label: 'Birim' },
      { key: 'unit_price', label: 'Birim fiyat', type: 'num', digits: 4 },
      { key: 'amount', label: 'Tutar', type: 'num' },
      { key: 'currency', label: 'Para' },
      { key: 'received_qty', label: 'Ambara giren', type: 'num', digits: 3 },
      { key: 'cost_code', label: 'Maliyet kodu' },
      { key: 'wps_code', label: 'WPS' },
      { key: 'mr_number', label: 'MR no' },
      { key: 'ros_date', label: 'ROS', type: 'date' },
    ],
  },
};
