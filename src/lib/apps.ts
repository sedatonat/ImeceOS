import type { SGroup } from '@/components/Sidebar';

/**
 * Bağımsız modüller (Kurul Tur 43): her modülün kendi ana sayfası ve kendi menüsü var.
 * Girişte modül seçim ekranı (/app) açılır; firma kurulumda hangi modülleri açtığını Admin › Ayarlar'dan seçer.
 */
export type Counts = { tm?: { starred: { key: string; name: string }[]; recent: { key: string; name: string }[]; filters: { id: string; name: string }[]; approvals: number; admin: boolean }; mrOpen?: number | null; mrWaiting?: number | null; poOpen?: number | null; pending?: number | null; rfqOpen?: number | null; notif?: number | null; dccOpen?: number | null; dccTasks?: number | null };
export type App = { key: string; name: string; short: string; desc: string; icon: string; tone: string; home: string; group?: string; groups: (c: Counts) => SGroup[] };

/** Bir üst başlık altında toplanan modüller (modül değiştiricide ağaç olarak görünür). */
export const APP_GROUPS: Record<string, { name: string; icon: string; tone: string }> = { supply: { name: 'Supply Chain', icon: 'ShoppingCart', tone: '#d4a64a' } };
/** Eski anahtarlar: "tedarik" üç alt modüle ayrıldı (cookie, firma ayarı, eski bağlantılar). */
export const LEGACY_APPS: Record<string, string[]> = { tedarik: ['procurement', 'logistics', 'wms'] };

const COMMON: SGroup = { title: 'Ortak', items: [
  { href: '/app/notifications', label: 'Bildirimler', icon: 'BellRing' },
  { href: '/app/alerts', key: 'U', label: 'Uyarı merkezi', icon: 'BellRing' },
  { href: '/app/feedback', key: '?', label: 'Geri bildirim', icon: 'MessageSquarePlus' },
] };

export const APPS: App[] = [
  { key: 'procurement', group: 'supply', name: 'Procurement', short: 'PR', icon: 'ShoppingCart', tone: '#e0b04f', home: '/app/mod/procurement',
    desc: 'Malzeme talebi (MR), teklif talebi, sipariş, takip ve tedarikçiler.',
    groups: (c) => [
      { items: [{ href: '/app/mod/procurement', key: 'B', label: 'Procurement özeti', icon: 'LayoutDashboard', exact: true }] },
      { title: 'MR işlemleri', items: [
        { href: '/app/requisitions', key: 'M', label: 'MR ara', count: c.mrOpen, icon: 'Search' },
        { href: '/app/requisitions/items', key: 'K', label: 'MR kalemleri', icon: 'ListChecks' },
        { href: '/app/requisitions/new', key: '1', label: 'Yeni talep', icon: 'FilePlus2', exact: true },

      ] },
      { title: 'PO işlemleri', items: [
        { href: '/app/rfq', key: 'R', label: 'Teklif talepleri', count: c.rfqOpen, icon: 'FileQuestion' },
        { href: '/app/orders', key: 'P', label: 'PO ara', count: c.poOpen, icon: 'ShoppingCart' },
        { href: '/app/orders/items', key: 'L', label: 'PO kalemleri', icon: 'List' },
        { href: '/app/orders/prices', label: 'Fiyat geçmişi', icon: 'Coins' },
        { href: '/app/orders/new', key: '2', label: 'Yeni sipariş', icon: 'PackagePlus', exact: true },
        { href: '/app/expediting', key: 'X', label: 'Takip (expediting)', icon: 'Radar', exact: true },
        { href: '/app/expediting/calendar', label: 'Satın alma takvimi', icon: 'Clock' },

      ] },
      { title: 'Tedarikçiler', items: [
        { href: '/app/vendors', key: 'W', label: 'Tedarikçiler', icon: 'Users' },
        { href: '/app/misc/rating', key: '8', label: 'Tedarikçi puanı', icon: 'Star' },

      ] },
      COMMON,
    ] },
  { key: 'logistics', group: 'supply', name: 'Logistics', short: 'LG', icon: 'Truck', tone: '#7aa7f5', home: '/app/mod/logistics',
    desc: 'Sevkiyat, sefer, araç takibi, şoför uygulaması, kapı ve boşaltma.',
    groups: () => [
      { items: [{ href: '/app/mod/logistics', key: 'B', label: 'Logistics özeti', icon: 'LayoutDashboard', exact: true }] },
      { title: 'Sevkiyat', items: [
        { href: '/app/shipments', key: 'S', label: 'Sevkiyatlar', icon: 'Truck', exact: true },
        { href: '/app/shipments/voyages', key: 'V', label: 'Seferler', icon: 'Ship' },
        { href: '/app/shipments/invoices', key: '3', label: 'Fatura arama', icon: 'ReceiptText' },
      ] },
      { title: 'Araç takibi', items: [
        { href: '/app/tracking', label: 'Araç takibi (harita)', icon: 'Map', exact: true },
        { href: '/app/tracking/driver', label: 'Şoför uygulaması', icon: 'Footprints' },
        { href: '/app/tracking/history', label: 'Konum geçmişi', icon: 'Clock' },
        { href: '/app/tracking/devices', label: 'Takip cihazları', icon: 'Radar' },
      ] },
      { title: 'Saha girişi', items: [
        { href: '/app/site/arac', label: 'Araç talepleri · kapı', icon: 'Truck' },
        { href: '/app/site/tup', label: 'Gümrüklü araç boşaltma', icon: 'ClipboardCheck' },
        { href: '/app/site/beton', label: 'Beton siparişleri', icon: 'Truck' },
      ] },
      COMMON,
    ] },
  { key: 'wms', group: 'supply', name: 'WMS', short: 'WM', icon: 'Warehouse', tone: '#4fc7a8', home: '/app/mod/wms',
    desc: 'Envanter, ambar belgeleri, transfer, sayım, minimum stok, depolar ve saha malzemesi.',
    groups: () => [
      { items: [{ href: '/app/mod/wms', key: 'B', label: 'WMS özeti', icon: 'LayoutDashboard', exact: true }] },
      { title: 'Stok', items: [
        { href: '/app/warehouse', key: 'A', label: 'Ambar özeti', icon: 'Warehouse', exact: true },
        { href: '/app/warehouse/envanter', key: 'E', label: 'Envanter', icon: 'Boxes' },
        { href: '/app/warehouse/belgeler', key: 'G', label: 'Ambar belgeleri', icon: 'FileStack' },
        { href: '/app/warehouse/transfer', key: 'T', label: 'Transfer', icon: 'ArrowLeftRight' },
        { href: '/app/warehouse/sayim', key: 'Y', label: 'Sayım', icon: 'ClipboardCheck' },
        { href: '/app/warehouse/minimum', key: '4', label: 'Minimum stok', icon: 'Gauge' },
        { href: '/app/warehouse/uosd', label: 'UOS&D', icon: 'AlertTriangle' },
      ] },
      { title: 'Yerleşim', items: [
        { href: '/app/warehouse/depolar', label: 'Depolar', icon: 'Building2' },
        { href: '/app/warehouse/3d', label: '3D ambar · tasarımcı', icon: 'Shapes' },
        { href: '/app/site/iklim', label: 'Sıcaklık · nem', icon: 'Gauge' },
      ] },
      { title: 'Saha malzemesi', items: [
        { href: '/app/site/taseron', label: 'Taşeron malzemesi', icon: 'ArrowLeftRight' },
        { href: '/app/site/atik', label: 'Atık çıkışları', icon: 'Layers' },
        { href: '/app/site/hurda', label: 'Hurda satışları', icon: 'Scale' },
      ] },
      COMMON,
    ] },
  { key: 'gorev', name: 'Task Management', short: 'TM', icon: 'KanbanSquare', tone: '#7aa2f7', home: '/app/tasks',
    desc: 'Jira mantığında görev yönetimi: alanlar, pano, iş akışı ve onay, sorgu, tekrar eden görevler, toplantı aksiyonları.',
    // Jira sol paneli: For you · Starred · Recent, Spaces (yıldızlı + son), Filters, Boards. Yönetim menüde değil, üst çubuktaki dişlide.
    groups: (c) => [
      { items: [
        { href: '/app/tasks', key: 'F', label: 'Sana özel', icon: 'UserRoundCheck', exact: true, count: c.tm?.approvals || null },
        { href: '/app/tasks?tab=viewed', key: 'R', label: 'Son görüntülenen', icon: 'Clock', exact: true },
        { href: '/app/tasks?tab=starred', key: 'S', label: 'Yıldızlı', icon: 'Star', exact: true },
      ] },
      { title: 'Alanlar', items: [
        ...(c.tm?.starred ?? []).map((x) => ({ href: `/app/tasks/s/${x.key}`, label: x.name, icon: 'Star' })),
        ...(c.tm?.recent ?? []).filter((x) => !(c.tm?.starred ?? []).some((y) => y.key === x.key)).map((x) => ({ href: `/app/tasks/s/${x.key}`, label: x.name, icon: 'KanbanSquare' })),
        { href: '/app/tasks/spaces', key: 'A', label: 'Tüm alanlar', icon: 'FolderKanban', exact: true },
      ] },
      { title: 'Filtreler', items: [
        ...(c.tm?.filters ?? []).map((f) => ({ href: `/app/tasks/search?filter=${f.id}`, label: f.name, icon: 'Star' })),
        { href: '/app/tasks/search', key: 'Q', label: 'İş ara', icon: 'Search' },
        { href: '/app/tasks/filters', label: 'Tüm filtreler', icon: 'ListChecks' },
      ] },
      { items: [{ href: '/app/tasks/boards', key: 'P', label: 'Panolar', icon: 'KanbanSquare' }] },
      COMMON,
    ] },
  { key: 'hse', name: 'HSE · İSG', short: 'HSE', icon: 'HardHat', tone: '#e0884a', home: '/app/mod/hse',
    desc: 'Olay ve ramak kala, çalışma izinleri, saha yürüyüşleri, çevre.',
    groups: () => [
      { items: [{ href: '/app/mod/hse', key: 'B', label: 'HSE özeti', icon: 'LayoutDashboard', exact: true }] },
      { title: 'İSG', items: [
        { href: '/app/site/isg', key: 'I', label: 'Olaylar · ramak kala', icon: 'HardHat' },
        { href: '/app/site/permits', key: 'Z', label: 'Çalışma izinleri', icon: 'KeyRound' },
        { href: '/app/site/permits/risk', key: 'R', label: 'Risk analizleri (JSA)', icon: 'ShieldCheck' },
        { href: '/app/site/yuruyus', key: 'Y', label: 'Saha yürüyüşü', icon: 'Footprints' },
      ] },
      { title: 'Çevre', items: [{ href: '/app/site/atik', key: 'A', label: 'Atık çıkışları', icon: 'Layers' }] },
      COMMON,
    ] },
  { key: 'qaqc', name: 'QA / QC', short: 'QC', icon: 'ShieldAlert', tone: '#9ece6a', home: '/app/mod/qaqc',
    desc: 'Uygunsuzluk (NCR), muayene talepleri (IR), işverene teslim, öğrenilmiş dersler.',
    groups: () => [
      { items: [{ href: '/app/mod/qaqc', key: 'B', label: 'Kalite özeti', icon: 'LayoutDashboard', exact: true }] },
      { title: 'Kalite', items: [
        { href: '/app/site/ncr', key: 'N', label: 'NCR', icon: 'ShieldAlert' },
        { href: '/app/site/ncr/qr', key: 'Q', label: 'Mahal QR kodları', icon: 'Hash' },
        { href: '/app/site/ncr/locations', label: 'Lokasyonlar · kat planları', icon: 'Map' },
        { href: '/app/site/ir', key: 'İ', label: 'Muayene talepleri (IR)', icon: 'SearchCheck' },
        { href: '/app/site/teslim', key: 'T', label: 'İşverene teslim', icon: 'PackageCheck' },
        { href: '/app/site/ders', key: 'D', label: 'Öğrenilmiş dersler', icon: 'NotebookPen' },
      ] },
      COMMON,
    ] },
  { key: 'saha', name: 'Saha', short: 'SH', icon: 'Tractor', tone: '#bb9af7', home: '/app/mod/site',
    desc: 'Günlük saha raporu, puantaj, kiralamalar (iskele, konteyner). Makina ekipman ayrı modülde (Equipment).',
    groups: () => [
      { items: [{ href: '/app/mod/site', key: 'B', label: 'Saha özeti', icon: 'LayoutDashboard', exact: true }] },
      { title: 'Saha', items: [
        { href: '/app/planning', key: 'İ', label: 'İş programı', icon: 'GanttChart' },
        { href: '/app/site/daily', key: 'G', label: 'Günlük rapor', icon: 'NotebookPen' },
        { href: '/app/site/puantaj', key: 'P', label: 'Puantaj', icon: 'Clock' },
        { href: '/app/site/kira', key: 'K', label: 'Kiralamalar', icon: 'Clock' },
      ] },
      COMMON,
    ] },
  { key: 'equipment', name: 'Equipment', short: 'EQ', icon: 'Tractor', tone: '#f7768e', home: '/app/equipment',
    desc: 'Makina Ekipman departmanı: filo, talep ve sevk, günlük kullanım, iç kira, bakım, muayene, belge kilidi, operatör, alet zimmeti, dış kiralama.',
    groups: () => [
      { items: [{ href: '/app/equipment', key: 'B', label: 'Equipment özeti', icon: 'LayoutDashboard', exact: true }] },
      { title: 'Filo', items: [
        { href: '/app/equipment/assets', key: 'E', label: 'Ekipman listesi', icon: 'Tractor' },
        { href: '/app/equipment/requests', key: 'T', label: 'Talepler · sevk', icon: 'Truck', exact: true },
        { href: '/app/equipment/requests?v=board', key: 'P', label: 'Sevk panosu', icon: 'Clock' },
        { href: '/app/equipment/rentals', key: 'K', label: 'Dış kiralama', icon: 'HandCoins' },
      ] },
      { title: 'Saha', items: [
        { href: '/app/equipment/usage', key: 'G', label: 'Günlük kullanım', icon: 'NotebookPen' },
        { href: '/app/equipment/inspections', key: 'M', label: 'Muayene · kontrol', icon: 'ClipboardCheck' },
        { href: '/app/equipment/tools', key: 'Z', label: 'Alet zimmeti', icon: 'ArrowLeftRight' },
      ] },
      { title: 'Bakım', items: [
        { href: '/app/equipment/maintenance', key: 'İ', label: 'İş emirleri', icon: 'Gauge' },
        { href: '/app/equipment/maintenance?tab=pm', key: 'R', label: 'Periyodik bakım (PM)', icon: 'Repeat' },
      ] },
      { title: 'Kontrol', items: [
        { href: '/app/equipment/documents', key: 'D', label: 'Belgeler · uygunluk', icon: 'ShieldAlert' },
        { href: '/app/equipment/operators', key: 'O', label: 'Operatörler', icon: 'Users' },
        { href: '/app/equipment/charges', key: 'C', label: 'İç kira', icon: 'Coins' },
        { href: '/app/equipment/settings', key: 'A', label: 'Sınıflar · oranlar', icon: 'Settings' },
      ] },
      COMMON,
    ] },
  { key: 'maliyet', name: 'Maliyet & Finans', short: 'MF', icon: 'Wallet', tone: '#73daca', home: '/app/cost',
    desc: 'Maliyet raporu, bütçe ve iş kalemleri, faturalar, hakedişler, nakit akışı.',
    groups: () => [
      { title: 'Maliyet', items: [
        { href: '/app/cost', key: 'C', label: 'Maliyet raporu', icon: 'PieChart', exact: true },
        { href: '/app/cost/budget', key: 'Ü', label: 'Bütçe', icon: 'Wallet' },
        { href: '/app/cost/work-items', key: 'İ', label: 'İş kalemleri (BOQ)', icon: 'ListChecks' },
        { href: '/app/cost/invoices', key: 'F', label: 'Faturalar · eşleşme', icon: 'Scale' },
        { href: '/app/cost/progress-payments', key: 'H', label: 'Hakedişler', icon: 'HandCoins' },
        { href: '/app/cost/payments', key: 'O', label: 'Ödeme listesi', icon: 'HandCoins' },
        { href: '/app/cost/cash-flow', key: 'Q', label: 'Nakit akışı', icon: 'Banknote' },
        { href: '/app/cost/expenses', label: 'Masraflar', icon: 'Coins' },
        { href: '/app/cost/opportunities', label: 'İhale ve fırsatlar', icon: 'Radar' },
      ] },
      { title: 'Tanımlar', items: [
        { href: '/app/misc/rates', key: '6', label: 'Döviz kurları', icon: 'Coins' },
        { href: '/app/misc/cost', key: '7', label: 'Maliyet kodları', icon: 'Hash' },
      ] },
      COMMON,
    ] },
  { key: 'dokuman', name: 'Doküman (DCC)', short: 'DC', icon: 'FolderOpen', tone: '#7dcfff', home: '/app/dcc',
    desc: 'Doküman kontrol merkezi (Aconex düzeni): Görevlerim, Yazışma (Mail), Dokümanlar (kayıt defteri, transmittal), İş akışları, Tedarikçi dokümanları, Ayarlar.',
    groups: (c) => [
      { items: [{ href: '/app/dcc/tasks', key: 'B', label: 'Görevlerim', count: c.dccTasks, icon: 'ListChecks', exact: true }] },
      { title: 'Yazışma (Mail)', items: [
        { href: '/app/dcc/mail?box=inbox', key: 'G', label: 'Gelen kutusu', count: c.dccOpen, icon: 'Inbox', exact: true },
        { href: '/app/dcc/mail?box=sent', key: 'S', label: 'Gönderilen', icon: 'Send' },
        { href: '/app/dcc/mail?box=draft', key: 'T', label: 'Taslaklar', icon: 'FileEdit' },
        { href: '/app/dcc/mail/new', key: 'Y', label: 'Yeni yazı', icon: 'PenSquare' },
      ] },
      { title: 'Dokümanlar', items: [
        { href: '/app/dcc/documents', key: 'D', label: 'Kayıt defteri', icon: 'FolderOpen', exact: true },
        { href: '/app/dcc/documents/upload', key: '1', label: 'Doküman ekle / güncelle', icon: 'FileUp' },
      ] },
      { title: 'İş akışları', items: [
        { href: '/app/dcc/workflows?mine=1', key: 'İ', label: 'Bana atanan incelemeler', count: c.dccTasks, icon: 'ClipboardCheck' },
        { href: '/app/dcc/workflows', key: 'W', label: 'İş akışı ara', icon: 'GitBranch', exact: true },
        { href: '/app/dcc/workflows/templates', key: 'Ş', label: 'Şablonlar', icon: 'Workflow' },
      ] },
      { title: 'Tedarikçi dokümanları', items: [
        { href: '/app/dcc/supplier', key: 'V', label: 'Paketler', icon: 'PackageCheck', exact: true },
        { href: '/app/dcc/supplier/items', key: 'K', label: 'İstenen dokümanlar', icon: 'ListTodo' },
      ] },
      { title: 'Kalite', items: [{ href: '/app/site/talimat', key: 'T', label: 'Resmi talimatlar', icon: 'Stamp' }] },
      { title: 'Ayarlar', fold: true, items: [{ href: '/app/dcc/settings', key: 'A', label: 'DCC ayarları (Setup)', icon: 'Settings' }] },
      COMMON,
    ] },
  { key: 'acc', name: 'Muhasebe', short: 'MH', icon: 'BookOpen', tone: '#e5c07b', home: '/app/accounting',
    desc: 'Tekdüzen hesap planı, yevmiye, mizan, cari, banka-kasa, satış faturası, tahsilat, bilanço.',
    groups: () => [
      { items: [{ href: '/app/accounting', key: 'B', label: 'Muhasebe özeti', icon: 'LayoutDashboard', exact: true }] },
      { title: 'Kayıt', items: [
        { href: '/app/accounting/entries', key: 'F', label: 'Yevmiye fişleri', icon: 'FileText' },
        { href: '/app/accounting/sales', key: 'S', label: 'Satış faturaları', icon: 'ReceiptText' },
        { href: '/app/accounting/collections', key: 'T', label: 'Tahsilat', icon: 'HandCoins' },
        { href: '/app/accounting/bank', key: 'K', label: 'Banka · kasa', icon: 'Landmark' },
        { href: '/app/accounting/accounts', key: 'C', label: 'Cariler', icon: 'Users' },
      ] },
      { title: 'Raporlar', items: [
        { href: '/app/accounting/ledger', key: 'D', label: 'Büyük defter', icon: 'BookOpen' },
        { href: '/app/accounting/trial-balance', key: 'M', label: 'Mizan', icon: 'Scale' },
        { href: '/app/accounting/reports', key: 'R', label: 'Bilanço · gelir tablosu', icon: 'PieChart' },
      ] },
      { title: 'Tanımlar', fold: true, items: [
        { href: '/app/accounting/chart-of-accounts', key: 'H', label: 'Hesap planı', icon: 'ListTree' },
        { href: '/app/accounting/periods', key: 'Ö', label: 'Dönemler', icon: 'CalendarCheck' },
      ] },
      COMMON,
    ] },
  { key: 'edoc', name: 'E-belge', short: 'EB', icon: 'FileCode', tone: '#7dcfff', home: '/app/edoc',
    desc: 'e-Fatura, e-Arşiv, e-İrsaliye; gönderim kuyruğu ve gelen kutusu.',
    groups: () => [
      { title: 'E-belge', items: [
        { href: '/app/edoc', key: 'B', label: 'Giden belgeler', icon: 'FileCode', exact: true },
        { href: '/app/edoc?sekme=gelen', key: 'G', label: 'Gelen kutusu', icon: 'Inbox' },
        { href: '/app/edoc?sekme=ayar', key: 'A', label: 'Sağlayıcı ayarı', icon: 'Settings' },
      ] },
      COMMON,
    ] },
  { key: 'payroll', name: 'Bordro', short: 'BR', icon: 'Calculator', tone: '#f7768e', home: '/app/payroll',
    desc: 'Bordro dönemleri, ücret kartı, parametreler, SGK dosyaları.',
    groups: () => [
      { title: 'Bordro', items: [
        { href: '/app/payroll', key: 'B', label: 'Dönemler', icon: 'CalendarDays', exact: true },
        { href: '/app/payroll/employees', key: 'P', label: 'Personel ücret kartı', icon: 'Users' },
        { href: '/app/payroll/parameters', key: 'A', label: 'Parametreler ve hesap', icon: 'Calculator' },
      ] },
      COMMON,
    ] },
  { key: 'hr', name: 'İnsan Kaynakları', short: 'İK', icon: 'Users', tone: '#c3a6ff', home: '/app/hr',
    desc: 'Personel kartları, izin ve belgeler.',
    groups: () => [
      { title: 'Personel', items: [
        { href: '/app/hr', key: 'B', label: 'Personel ve izin', icon: 'Users' },
        { href: '/app/hr/holidays', key: 'T', label: 'Resmî tatiller', icon: 'CalendarDays' },
      ] },
      COMMON,
    ] },
  { key: 'it', name: 'Bilgi İşlem', short: 'BT', icon: 'Database', tone: '#8bd5ca', home: '/app/it',
    desc: 'Destek talepleri ve bilgi işlem varlıkları.',
    groups: () => [
      { title: 'Bilgi işlem', items: [{ href: '/app/it', key: 'B', label: 'Destek ve varlıklar', icon: 'Database' }] },
      COMMON,
    ] },
  { key: 'rapor', name: 'Raporlar & KPI', short: 'RP', icon: 'BarChart3', tone: '#ff9e64', home: '/app/overview',
    desc: 'Yönetim özeti, KPI merkezi, raporlar, uyarılar, yol haritası.',
    groups: () => [
      { title: 'Analiz', items: [
        { href: '/app/overview', key: 'B', label: 'Yönetim özeti', icon: 'LayoutDashboard', exact: true },
        { href: '/app/kpi', key: 'O', label: 'KPI merkezi', icon: 'Target' },
        { href: '/app/reports', key: 'Ö', label: 'Raporlar', icon: 'BarChart3' },
        { href: '/app/alerts', key: 'U', label: 'Uyarı merkezi', icon: 'BellRing' },
        { href: '/app/feedback', key: '?', label: 'Geri bildirim · yol haritası', icon: 'MessageSquarePlus' },
      ] },
    ] },
  { key: 'anaveri', name: 'Ana veri', short: 'AV', icon: 'Database', tone: '#a9b1d6', home: '/app/master-data',
    desc: 'Projeler, tedarikçiler, WPS ve maliyet kodları, ana veri tabloları, modül haritası.',
    groups: () => [
      { title: 'Ana veri', items: [
        { href: '/app/master-data', key: '9', label: 'Ana veri tabloları', icon: 'Database' },
        { href: '/app/projects', key: 'J', label: 'Projeler', icon: 'FolderKanban' },
        { href: '/app/vendors', key: 'W', label: 'Tedarikçiler', icon: 'Users' },
        { href: '/app/wps', key: 'Ş', label: 'WPS ve maliyet', icon: 'Network' },
        { href: '/app/teams', key: 'E', label: 'Ekipler', icon: 'Users' },
      ] },
      { title: 'Yapı', fold: true, items: [
        { href: '/app/m', key: '0', label: 'Modül haritası', icon: 'Map', exact: true },
        { href: '/app/schema', label: 'Şemalar ve kurul', icon: 'Shapes' },
      ] },
      COMMON,
    ] },
];
export const appByKey = (k?: string | null) => APPS.find((a) => a.key === (k && LEGACY_APPS[k] ? LEGACY_APPS[k][0] : k));

const base = (h: string) => h.split('?')[0];
const hit = (path: string, href: string, exact?: boolean) => (exact ? path === base(href) : path === base(href) || path.startsWith(base(href) + '/'));

/** Yolun ait olduğu modül: en uzun eşleşen menü satırı. Birden çok modülde olan ortak sayfalarda son girilen modül korunur. */
export function appOfPath(path: string, last?: string | null): App | undefined {
  if (path.startsWith('/app/mod/')) return appByKey(path.split('/')[3]);
  if (path === '/app/tasks' || path.startsWith('/app/tasks/')) return appByKey('gorev'); // alan panosu, görev detayı gibi menüde olmayan alt sayfalar
  let best: { a: App; len: number }[] = [];
  for (const a of APPS) for (const g of a.groups({})) for (const it of g.items) if (hit(path, it.href, it.exact)) {
    const len = base(it.href).length;
    if (!best.length || len > best[0].len) best = [{ a, len }]; else if (len === best[0].len && !best.some((b) => b.a === a)) best.push({ a, len });
  }
  if (!best.length) return appByKey(last);
  return best.find((b) => b.a.key === last)?.a ?? best[0].a;
}
