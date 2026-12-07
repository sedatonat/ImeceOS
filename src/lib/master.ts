export type MField = { key: string; label: string; type?: 'text' | 'num' | 'bool' | 'select'; options?: [string, string][]; required?: boolean; ref?: string };
export type MTable = { key: string; table: string; title: string; desc: string; pk: string[]; fields: MField[]; order: string; group: string };

export const ROLES: [string, string][] = [
  ['originator', 'Talep sahibi'], ['cost_control', 'Maliyet kontrol'], ['budget_owner', 'Bütçe sahibi (BLIO)'], ['materials_manager', 'Malzeme yöneticisi'],
  ['material_code_check', 'Malzeme kod kontrol'], ['procurement_manager', 'Satınalma müdürü'], ['buyer', 'Alıcı'], ['project_manager', 'Proje müdürü'],
  ['construction_manager', 'İnşaat müdürü'], ['general_manager', 'Genel müdür'], ['warehouse_manager', 'Ambar müdürü'], ['qc_manager', 'QA/QC müdürü'],
  ['hse_manager', 'İSG müdürü'], ['finance', 'Mali işler'], ['design_quality', 'Tasarım & kalite'], ['logistics', 'Lojistik'],
];

export const MASTERS: MTable[] = [
  { key: 'stok', table: 'stock_codes', group: 'Malzeme', title: 'Stok kodları', desc: 'Malzeme kataloğu: grup, birim, nitelikler. Kalemde stok kodu seçilince birim otomatik gelir; kapalı kod seçilemez.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Kod', required: true }, { key: 'description', label: 'Tanım', required: true }, { key: 'group_code', label: 'Malzeme grubu', type: 'select', ref: 'material_groups' }, { key: 'unit', label: 'Birim', type: 'select', ref: 'units' }, { key: 'status', label: 'Durum', type: 'select', options: [['draft', 'Taslak (kontrolde)'], ['approved', 'Onaylı'], ['closed', 'Kapalı']] }] },
  { key: 'grup', table: 'material_groups', group: 'Malzeme', title: 'Malzeme grupları', desc: 'Stok kodlarının grubu (brick); kategori koduna bağlı.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Kod', required: true }, { key: 'name', label: 'Ad', required: true }, { key: 'category_code', label: 'Kategori', type: 'select', ref: 'category_codes' }] },
  { key: 'kategori', table: 'category_codes', group: 'Malzeme', title: 'Kategori kodları', desc: 'Satın alma ve raporlama sınıfı (tedarikçi pazarı grubu). Tedarikçi önerisi bu koda göre yapılır.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Kod', required: true }, { key: 'name', label: 'Ad', required: true }, { key: 'owner', label: 'Kategori sahibi' }, { key: 'is_active', label: 'Aktif', type: 'bool' }] },
  { key: 'emtia', table: 'commodity_codes', group: 'Malzeme', title: 'Emtia (commodity) kodları', desc: 'Mühendisliğin hazırladığı kod; MR ve PO numarasına girer. Aile: C inşaat, E elektrik, M mekanik, U makine, T geçici, S hizmet.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Kod', required: true }, { key: 'name', label: 'Ad', required: true }, { key: 'family', label: 'Aile' }, { key: 'is_active', label: 'Aktif', type: 'bool' }] },
  { key: 'birim', table: 'units', group: 'Malzeme', title: 'Birimler', desc: 'Okunur birim adları, iki dilli.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Kod', required: true }, { key: 'name', label: 'Türkçe', required: true }, { key: 'name_en', label: 'English' }] },
  { key: 'donusum', table: 'unit_conversions', group: 'Malzeme', title: 'Birim dönüşümleri', desc: 'Kalem birimi ile stok kodu birimi farklıysa çevrim katsayısı.', pk: ['from_unit', 'to_unit'], order: 'from_unit',
    fields: [{ key: 'from_unit', label: 'Kaynak', type: 'select', ref: 'units', required: true }, { key: 'to_unit', label: 'Hedef', type: 'select', ref: 'units', required: true }, { key: 'factor', label: 'Katsayı', type: 'num', required: true }] },
  { key: 'bolum', table: 'divisions', group: 'Numaralandırma', title: 'Bölümler (division)', desc: 'MR/PO numarasının ikinci parçası.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Kod', required: true }, { key: 'name', label: 'Ad', required: true }] },
  { key: 'maliyet', table: 'cost_codes', group: 'Maliyet', title: 'Maliyet kodları', desc: 'WPS düğümüne bağlı maliyet kodları.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Kod', required: true }, { key: 'name', label: 'Ad', required: true }, { key: 'wps_code', label: 'WPS' }] },
  { key: 'blio', table: 'budget_items', group: 'Maliyet', title: 'Bütçe kalemleri (BLIO)', desc: 'Talep BLIO seçer; kalemde yalnız bu BLIO\'ya bağlı maliyet kodları seçilebilir.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Kod', required: true }, { key: 'name', label: 'Ad', required: true }, { key: 'project_id', label: 'Proje', type: 'select', ref: 'projects' }] },
  { key: 'onay', table: 'approval_matrix', group: 'Yetki', title: 'Onay matrisi (DoA)', desc: 'Belge türüne göre onay adımları; tutar eşiğinin üstündeki belgede adım devreye girer (TRY).', pk: ['id'], order: 'doc_type',
    fields: [{ key: 'doc_type', label: 'Belge', type: 'select', options: [['mr', 'MR'], ['po', 'PO / SO / SC'], ['receipt', 'Ambar girişi (MRR)']], required: true }, { key: 'step', label: 'Adım', type: 'num', required: true }, { key: 'role_name', label: 'Rol', type: 'select', options: ROLES, required: true }, { key: 'min_amount', label: 'Eşik (TRY)', type: 'num' }, { key: 'is_active', label: 'Aktif', type: 'bool' }] },
];
