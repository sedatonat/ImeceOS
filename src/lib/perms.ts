import type { SupabaseClient } from '@supabase/supabase-js';
import { REGS } from './registers';
import { MASTERS } from './master';

/** Yetki kataloğu: uygulamadaki modüller (ekran grupları), işlemler ve alan erişim düzeyleri. */
export type PMod = { key: string; label: string; group: string; prefix: string; tables: string[] };
export type Act = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';
export type Acc = 'hidden' | 'read' | 'write';

export const ACTS: [Act, string, string][] = [
  ['view', 'Gör', 'Modüle girer, listeleri ve kayıtları görür'],
  ['create', 'Oluştur', 'Yeni kayıt açar'],
  ['edit', 'Düzenle', 'Mevcut kaydı değiştirir, durum ilerletir'],
  ['delete', 'Sil', 'Kaydı siler / iptal eder'],
  ['approve', 'Onayla', 'Onay adımında karar verir'],
  ['export', 'Dışa aktar', 'Excel / PDF / etiket çıktısı alır'],
];
export const ACCS: [Acc, string][] = [['hidden', 'Gizli'], ['read', 'Sadece görür'], ['write', 'Görür + yazar']];
export const accLabel = (a?: string | null) => ACCS.find(([k]) => k === a)?.[1] ?? 'Modülden';

const CORE: PMod[] = [
  { key: 'dashboard', label: 'Yönetim özeti', group: 'Genel', prefix: '/app/overview', tables: [] },
  { key: 'talepler', label: 'Malzeme / hizmet talepleri (MR)', group: 'Satın alma', prefix: '/app/requisitions', tables: ['mr', 'mr_lines'] },
  { key: 'rfq', label: 'Teklif talepleri (RFQ)', group: 'Satın alma', prefix: '/app/rfq', tables: ['rfq', 'rfq_lines', 'rfq_quotes', 'rfq_vendors'] },
  { key: 'siparisler', label: 'Siparişler (PO / SO / SC)', group: 'Satın alma', prefix: '/app/orders', tables: ['po', 'po_lines', 'po_payment_plan'] },
  { key: 'takip', label: 'Takip · takvim (expediting)', group: 'Satın alma', prefix: '/app/expediting', tables: ['proc_schedule', 'expediting_log', 'vdr_items'] },
  { key: 'koordinasyon', label: 'Koordinasyon panosu', group: 'Takip', prefix: '/app/expediting/coordination', tables: ['coord_items', 'coord_notes'] },
  { key: 'rutin', label: 'Rutin görevler · iş devri', group: 'Takip', prefix: '/app/routines', tables: ['routine_templates', 'routine_runs', 'delegations'] },
  { key: 'tasks', label: 'Görev yönetimi (Task Management)', group: 'Takip', prefix: '/app/tasks', tables: ['tm_spaces', 'tm_space_members', 'tm_items', 'tm_checklist', 'tm_comments', 'tm_approvals', 'tm_recurrences', 'tm_meetings', 'tm_record_links', 'tm_links'] },
  { key: 'sevkiyat', label: 'Sevkiyat · lojistik', group: 'Lojistik', prefix: '/app/shipments', tables: ['shipments', 'voyages', 'containers', 'customs', 'logistics_costs'] },
  { key: 'lojistik', label: 'Araç takibi · şoför', group: 'Lojistik', prefix: '/app/tracking', tables: ['lg_trip', 'lg_consignment', 'lg_driver_report', 'lg_position_event', 'lg_transport_contract'] },
  { key: 'ambar', label: 'Ambar · stok · transfer', group: 'Ambar', prefix: '/app/warehouse', tables: ['stock_docs', 'stock_moves', 'inventory_items', 'uosd', 'cycle_counts', 'min_stock', 'warehouses'] },
  { key: 'maliyet', label: 'Maliyet raporu', group: 'Maliyet', prefix: '/app/cost', tables: ['cost_forecasts', 'cost_allocations'] },
  { key: 'butce', label: 'Bütçe · iş kalemleri', group: 'Maliyet', prefix: '/app/cost/budget', tables: ['budget_lines', 'work_items'] },
  { key: 'faturalar', label: 'Faturalar · eşleşme', group: 'Maliyet', prefix: '/app/cost/invoices', tables: ['invoices', 'invoice_lines'] },
  { key: 'hakedis', label: 'Hakedişler', group: 'Maliyet', prefix: '/app/cost/progress-payments', tables: ['hakedis', 'hakedis_lines'] },
  { key: 'nakit', label: 'Nakit akışı', group: 'Maliyet', prefix: '/app/cost/cash-flow', tables: ['po_payment_plan'] },
  { key: 'equipment', label: 'Makina ekipman (filo, sevk, iç kira)', group: 'Makina Ekipman', prefix: '/app/equipment', tables: ['eq_assets', 'eq_requests', 'eq_assignments', 'eq_rentals', 'eq_charges', 'eq_classes', 'eq_operators'] },
  { key: 'equipment-saha', label: 'Ekipman kullanımı · muayene · alet zimmeti', group: 'Makina Ekipman', prefix: '/app/equipment/usage', tables: ['eq_usage', 'eq_inspections', 'eq_tool_checkouts'] },
  { key: 'equipment-bakim', label: 'Ekipman bakım · belgeler', group: 'Makina Ekipman', prefix: '/app/equipment/maintenance', tables: ['eq_work_orders', 'eq_pm_plans', 'eq_documents'] },
  { key: 'gunluk', label: 'Günlük saha raporu', group: 'Saha', prefix: '/app/site/daily', tables: ['daily_reports', 'daily_report_lines'] },
  { key: 'uyarilar', label: 'Uyarı merkezi', group: 'Analiz', prefix: '/app/alerts', tables: [] },
  { key: 'kpi', label: 'KPI merkezi', group: 'Analiz', prefix: '/app/kpi', tables: ['kpi_definitions', 'kpi_notes'] },
  { key: 'raporlar', label: 'Raporlar', group: 'Analiz', prefix: '/app/reports', tables: [] },
  { key: 'geribildirim', label: 'Geri bildirim · yol haritası', group: 'Analiz', prefix: '/app/feedback', tables: ['feedback', 'feedback_comments'] },
  { key: 'kurlar', label: 'Döviz kurları', group: 'Diğer', prefix: '/app/misc/rates', tables: ['exchange_rates'] },
  { key: 'puan', label: 'Tedarikçi puanı', group: 'Diğer', prefix: '/app/misc/rating', tables: ['vendor_ratings'] },
  { key: 'anaveri', label: 'Ana veri tabloları', group: 'Ana veri', prefix: '/app/master-data', tables: MASTERS.map((m) => m.table) },
  { key: 'projeler', label: 'Projeler', group: 'Ana veri', prefix: '/app/projects', tables: ['projects', 'milestones'] },
  { key: 'tedarikciler', label: 'Tedarikçiler · taşeronlar', group: 'Ana veri', prefix: '/app/vendors', tables: ['vendors'] },
  { key: 'wps', label: 'WPS ve maliyet kodları', group: 'Ana veri', prefix: '/app/wps', tables: ['wps_nodes', 'cost_codes'] },
  { key: 'ekipler', label: 'Ekipler', group: 'Ana veri', prefix: '/app/teams', tables: ['teams', 'team_members'] },
  { key: 'moduller', label: 'Modül haritası · şemalar', group: 'Ana veri', prefix: '/app/m', tables: ['module_records'] },
  { key: 'dcc', label: 'DCC özeti', group: 'Doküman', prefix: '/app/dcc', tables: [] },
  { key: 'dcc/mail', label: 'Yazışma · transmittal · duyuru', group: 'Doküman', prefix: '/app/dcc/mail', tables: ['dc_mail', 'dc_mail_recipients', 'dc_mail_docs', 'dc_mail_links'] },
  { key: 'dcc/documents', label: 'Doküman kayıt defteri', group: 'Doküman', prefix: '/app/dcc/documents', tables: ['dc_documents', 'dc_revisions', 'dc_shares', 'dc_doc_events'] },
  { key: 'dcc/reviews', label: 'İş akışları (Workflows)', group: 'Doküman', prefix: '/app/dcc/workflows', tables: ['dc_reviews', 'dc_review_steps', 'dc_review_tasks', 'dc_review_comments', 'dc_wf_doc_steps'] },
  { key: 'dcc/supplier', label: 'Tedarikçi dokümanları (paketler)', group: 'Doküman', prefix: '/app/dcc/supplier', tables: ['vdr_items', 'dc_sd_packages', 'dc_sd_history'] },
  { key: 'dcc/settings', label: 'DCC ayarları · firmalar · dağıtım', group: 'Doküman', prefix: '/app/dcc/settings', tables: ['dc_orgs', 'dc_org_members', 'dc_project_orgs', 'dc_dist_rules', 'dc_wf_templates', 'dc_lists', 'dc_mail_types', 'dc_review_sets'] },
];
const REG_GROUP: Record<string, string> = { Kalite: 'Kalite', 'İSG': 'İSG', 'Doküman': 'Doküman', Saha: 'Saha' };

export const PMODS: PMod[] = [
  ...CORE,
  ...REGS.filter((r) => !CORE.some((c) => c.prefix === `/app/site/${r.key}`)).map((r) => ({ key: `saha/${r.key}`, label: r.title.replace(/\s*\(.*\)$/, ''), group: REG_GROUP[r.group] ?? (['beton', 'atik', 'hurda', 'tup', 'iklim', 'taseron', 'kira'].includes(r.key) ? 'Ambar' : 'Saha'), prefix: `/app/site/${r.key}`, tables: [r.table] })),
];
export const PGROUPS = Array.from(new Set(PMODS.map((m) => m.group)));
export const modByKey = (k: string) => PMODS.find((m) => m.key === k);
/** Yolun ait olduğu modül: en uzun eşleşen önek. */
export function modOfPath(path: string): PMod | undefined {
  let best: PMod | undefined;
  for (const m of PMODS) {
    const hit = path === m.prefix || path.startsWith(m.prefix + '/') || path.startsWith(m.prefix + '?');
    if (hit && (!best || m.prefix.length > best.prefix.length)) best = m;
  }
  return best;
}

// ---- Alan kataloğu ----
export type PField = { key: string; label: string; table: string; type: string; sensitive?: boolean };
const SKIP = new Set(['id', 'created_at', 'updated_at', 'created_by', 'updated_by']);
const LABELS: Record<string, string> = {
  number: 'Numara', title: 'Başlık', description: 'Açıklama', status: 'Durum', project_id: 'Proje', vendor_id: 'Tedarikçi / firma', qty: 'Miktar', unit: 'Birim',
  unit_price: 'Birim fiyat', price: 'Fiyat', amount: 'Tutar', total: 'Toplam', currency: 'Para birimi', discount: 'İskonto', vat_rate: 'KDV oranı', notes: 'Notlar',
  stock_code: 'Stok kodu', work_code: 'İş kalemi (BOQ)', cost_code: 'Maliyet kodu', wps_code: 'WPS', budget_item: 'BLIO', required_date: 'İhtiyaç tarihi', due_date: 'Termin',
  delivery_date: 'Teslim tarihi', promised_date: 'Söz verilen tarih', incoterm: 'Teslim şekli', payment_terms: 'Ödeme şartı', buyer_id: 'Alıcı', requester_id: 'Talep eden',
  warehouse_id: 'Depo', location: 'Yer', pallets: 'Palet sayısı', gate_arrived_at: 'Kapıya geldi', gate_entered_at: 'İçeri alındı', free_minutes: 'Ücretsiz bekleme',
  supply_risk: 'Tedarik riski', profit_impact: 'Kâr etkisi', lead_weeks: 'Tedarik süresi (hf)', name: 'Ad', code: 'Kod', email: 'E-posta', phone: 'Telefon', tax_no: 'Vergi no',
  iban: 'Banka hesabı', address: 'Adres', contact: 'İlgili kişi', rating: 'Puan', entered_qty: 'Girilen miktar', entered_unit: 'Girilen birim', line_no: 'Kalem no',
  rate: 'Kur / ücret', planned_amount: 'Planlanan tutar', actual_amount: 'Gerçekleşen tutar', budget: 'Bütçe', committed: 'Taahhüt', forecast: 'Tahmin', retention: 'Teminat kesintisi',
  advance: 'Avans', invoice_no: 'Fatura no', po_id: 'Sipariş', mr_id: 'Talep', rfq_id: 'RFQ',
};
const SENSITIVE = /price|amount|total|rate|cost|budget|committed|forecast|retention|advance|discount|iban|tax_no|salary|payment/;
const human = (c: string) => LABELS[c] ?? c.replace(/_id$/, '').replace(/_/g, ' ').replace(/^./, (x) => x.toLocaleUpperCase('tr'));

/** Modülün alan listesi: tanımlı form alanları + tablolarının diğer kolonları. */
export function fieldsOf(m: PMod, cols: { table_name: string; column_name: string; data_type: string }[]): PField[] {
  const out: PField[] = [];
  const seen = new Set<string>();
  const push = (f: PField) => { if (seen.has(f.key) || SKIP.has(f.key)) return; seen.add(f.key); out.push({ ...f, sensitive: SENSITIVE.test(f.key) }); };
  const reg = m.key.startsWith('saha/') ? REGS.find((r) => `saha/${r.key}` === m.key) : undefined;
  if (reg) { reg.fields.forEach((f) => push({ key: f.key, label: f.label, table: reg.table, type: f.type ?? (f.options || f.ref ? 'select' : 'text') })); if (reg.status) push({ key: reg.status.key, label: 'Durum', table: reg.table, type: 'select' }); }
  if (m.key === 'anaveri') MASTERS.forEach((t) => t.fields.forEach((f) => push({ key: `${t.table}.${f.key}`, label: `${t.title} · ${f.label}`, table: t.table, type: f.type ?? 'text' })));
  for (const t of m.tables) for (const c of cols.filter((x) => x.table_name === t)) {
    const key = m.tables.length > 1 && t !== m.tables[0] ? `${t}.${c.column_name}` : c.column_name;
    if (m.key === 'anaveri') continue;
    push({ key, label: (m.tables.length > 1 && t !== m.tables[0] ? `${t.replace(/_/g, ' ')} · ` : '') + human(c.column_name), table: t, type: c.data_type });
  }
  return out;
}

// ---- Etkin yetki ----
export type Flags = Record<Act, boolean>;
const ALL: Flags = { view: true, create: true, edit: true, delete: true, approve: true, export: true };
const NONE: Flags = { view: false, create: false, edit: false, delete: false, approve: false, export: false };
export type Eff = {
  admin: boolean; restricted: boolean; roles: string[];
  mod: (k: string) => Flags; field: (m: string, f: string) => Acc; why: (m: string, f?: string) => string; can: (m: string, a: Act) => boolean;
};
type Data = { roles: string[]; mp: any[]; fp: any[]; ov: any[]; admin: boolean };

export function compute({ roles, mp, fp, ov, admin }: Data): Eff {
  const today = new Date().toISOString().slice(0, 10);
  const ovs = ov.filter((o) => !o.expires_on || o.expires_on >= today);
  const myMp = mp.filter((r) => roles.includes(r.role_code));
  const restricted = !admin && myMp.length > 0;
  const rank: Record<Acc, number> = { hidden: 0, read: 1, write: 2 };
  const mod = (k: string): Flags => {
    if (!restricted) return { ...ALL };
    const o = ovs.find((x) => x.module === k && !x.field);
    if (o) return o.access === 'hidden' ? { ...NONE } : o.access === 'read' ? { ...NONE, view: true, export: true } : { ...NONE, view: true, create: true, edit: true, export: true };
    const f = { ...NONE };
    for (const r of myMp.filter((x) => x.module === k)) for (const [a] of ACTS) if (r[`can_${a}`]) f[a] = true;
    return f;
  };
  const field = (m: string, key: string): Acc => {
    if (admin) return 'write';
    const o = ovs.find((x) => x.module === m && x.field === key);
    if (o) return o.access;
    if (!restricted) return 'write';
    const mo = ovs.find((x) => x.module === m && !x.field);
    if (mo) return mo.access;
    // Her rol kendi modül yetkisini alan kuralıyla daraltır; roller arasında en geniş olan geçer.
    let best: Acc = 'hidden';
    for (const r of myMp.filter((x) => x.module === m && x.can_view)) {
      let a: Acc = r.can_edit || r.can_create ? 'write' : 'read';
      const rule = fp.find((x) => x.role_code === r.role_code && x.module === m && x.field === key);
      if (rule && rank[rule.access as Acc] < rank[a]) a = rule.access;
      if (rank[a] > rank[best]) best = a;
    }
    return best;
  };
  const why = (m: string, key?: string) => {
    if (admin) return 'Admin hesabı';
    if (!restricted) return 'Kısıt tanımlı rolü yok → tam erişim';
    if (key) {
      if (ovs.find((x) => x.module === m && x.field === key)) return 'Kullanıcı istisnası';
      const r = fp.filter((x) => roles.includes(x.role_code) && x.module === m && x.field === key);
      if (r.length) return `Alan kuralı: ${r.map((x) => `${x.role_code}=${accLabel(x.access)}`).join(', ')}`;
      return 'Modül yetkisinden';
    }
    if (ovs.find((x) => x.module === m && !x.field)) return 'Kullanıcı istisnası (modül)';
    const r = myMp.filter((x) => x.module === m).map((x) => x.role_code);
    return r.length ? `Rol: ${r.join(', ')}` : 'Hiçbir rolde yok';
  };
  return { admin, restricted, roles, mod, field, why, can: (m, a) => mod(m)[a] };
}

export async function loadEff(supabase: SupabaseClient, userId: string, accountRole: string): Promise<Eff> {
  const [{ data: ur }, { data: mp }, { data: fp }, { data: ov }] = await Promise.all([
    supabase.from('user_roles').select('role_name').eq('user_id', userId),
    supabase.from('role_module_perms').select('*'),
    supabase.from('role_field_perms').select('*'),
    supabase.from('user_perm_overrides').select('*').eq('user_id', userId),
  ]);
  return compute({ roles: (ur ?? []).map((r) => r.role_name), mp: mp ?? [], fp: fp ?? [], ov: ov ?? [], admin: accountRole === 'admin' });
}
