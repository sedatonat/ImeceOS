import type { SGroup } from '@/components/Sidebar';
import { tx } from '@/lib/tx';

/**
 * Independent modules (Board round 43): each module has its own home page and its own menu.
 * The module picker (/app) opens after sign-in; the company chooses its modules in Admin > Settings.
 * Labels go through tx() at read time (inside groups() and getters), because the language is per request.
 */
export type Counts = { tm?: { starred: { key: string; name: string }[]; recent: { key: string; name: string }[]; filters: { id: string; name: string }[]; approvals: number; admin: boolean }; mrOpen?: number | null; mrWaiting?: number | null; poOpen?: number | null; pending?: number | null; rfqOpen?: number | null; notif?: number | null; dccOpen?: number | null; dccTasks?: number | null; msg?: number | null };
export type App = { key: string; name: string; short: string; desc: string; icon: string; tone: string; home: string; group?: string; groups: (c: Counts) => SGroup[] };

/** Modules grouped under one heading (shown as a tree in the module switcher). */
export const APP_GROUPS: Record<string, { name: string; icon: string; tone: string; lead?: string }> = { supply: { name: 'Supply Chain', icon: 'Workflow', tone: '#d4a64a', lead: 'supply' } };
/** The lead module of a group sees the group as a whole; it is on when any other module of the group is on. */
export const isLead = (a: { key: string; group?: string }) => !!a.group && APP_GROUPS[a.group]?.lead === a.key;
export const withLeads = (keys: string[]) => [...APPS.filter((a) => isLead(a) && !keys.includes(a.key) && APPS.some((b) => b.group === a.group && keys.includes(b.key))).map((a) => a.key), ...keys];
/** Old keys: "tedarik" was split into three sub-modules (cookie, company setting, old links). */
export const LEGACY_APPS: Record<string, string[]> = { tedarik: ['procurement', 'logistics', 'wms'] };

const common = (): SGroup => ({ title: tx('Common'), items: [
  { href: '/app/alerts', key: 'U', label: tx('Alert centre'), icon: 'BellRing' },
  { href: '/app/why', label: tx('Why can’t I do this?'), icon: 'KeyRound' },
  { href: '/app/feedback', key: '?', label: tx('Feedback'), icon: 'MessageSquarePlus' },
] });

export const APPS: App[] = [
  { key: 'supply', group: 'supply', name: 'Supply Chain', short: 'SC', icon: 'Workflow', tone: '#d4a64a', home: '/app/supply-chain',
    get desc() { return tx('The whole chain on one screen, from requisition to warehouse: metro line, map, scorecard and scenarios.'); },
    groups: () => [
      { items: [
        { href: '/app/supply-chain', key: 'B', label: tx('Metro line'), icon: 'GitBranch', exact: true },
        { href: '/app/supply-chain/map', key: 'H', label: tx('Map'), icon: 'Map' },
        { href: '/app/supply-chain/scorecard', key: 'K', label: tx('Scorecard'), icon: 'Gauge' },
        { href: '/app/supply-chain/scenario', key: 'S', label: tx('Scenario desk'), icon: 'Workflow' },
        { href: '/app/supply-chain/real-cost', label: tx('Real cost of an order'), icon: 'Calculator' },
        { href: '/app/supply-chain/together', label: tx('Buy together'), icon: 'Combine' },
      ] },
      { title: tx('Modules'), items: [
        { href: '/app/mod/procurement', key: 'P', label: tx('Procurement'), icon: 'ShoppingCart' },
        { href: '/app/mod/logistics', key: 'L', label: tx('Logistics'), icon: 'Truck' },
        { href: '/app/mod/wms', key: 'W', label: 'WMS', icon: 'Warehouse' },
      ] },
      { title: tx('Control'), items: [
        { href: '/app/supply-control', label: tx('Supply control centre'), icon: 'Target' },
        { href: '/app/supply-risks', label: tx('Supply risk register'), icon: 'ShieldAlert' },
      ] },
      common(),
    ] },
  { key: 'procurement', group: 'supply', get name() { return tx('Procurement'); }, short: 'PR', icon: 'ShoppingCart', tone: '#e0b04f', home: '/app/mod/procurement',
    get desc() { return tx('Material requisition (MR), request for quotation, purchase order, expediting and vendors.'); },
    groups: (c) => [
      { items: [{ href: '/app/mod/procurement', key: 'B', label: tx('Procurement overview'), icon: 'LayoutDashboard', exact: true }] },
      { title: tx('Boards and analysis'), items: [
        { href: '/app/procurement/board', label: tx('Flow board'), icon: 'KanbanSquare' },
        { href: '/app/procurement/desks', label: tx('Buyer desks'), icon: 'Users' },
        { href: '/app/procurement/quotes', label: tx('Quote comparison'), icon: 'Scale' },
        { href: '/app/procurement/league', label: tx('Vendor league'), icon: 'Star' },
        { href: '/app/procurement/categories', label: tx('Category strategy'), icon: 'Shapes' },
        { href: '/app/procurement/prices', label: tx('Price tracking'), icon: 'BarChart3' },
        { href: '/app/procurement/closing', label: tx('Orders to close'), icon: 'PackageCheck' },
        { href: '/app/procurement/returns', label: tx('Goods that went back'), icon: 'Undo2' },
      ] },
      { title: tx('MR operations'), items: [
        { href: '/app/requisitions', key: 'M', label: tx('Find MR'), count: c.mrOpen, icon: 'Search' },
        { href: '/app/requisitions/items', key: 'K', label: tx('MR items'), icon: 'ListChecks' },
        { href: '/app/requisitions/status', label: tx('MR line status'), icon: 'GanttChart' },
        { href: '/app/requisitions/new', key: '1', label: tx('New requisition'), icon: 'FilePlus2', exact: true },

      ] },
      { title: tx('PO operations'), items: [
        { href: '/app/rfq', key: 'R', label: tx('RFQs'), count: c.rfqOpen, icon: 'FileQuestion' },
        { href: '/app/rfq/items', label: tx('RFQ items'), icon: 'ListChecks' },
        { href: '/app/orders', key: 'P', label: tx('Find PO'), count: c.poOpen, icon: 'ShoppingCart' },
        { href: '/app/orders/items', key: 'L', label: tx('PO items'), icon: 'List' },
        { href: '/app/orders/prices', label: tx('Price history'), icon: 'Coins' },
        { href: '/app/orders/new', key: '2', label: tx('New order'), icon: 'PackagePlus', exact: true },
        { href: '/app/orders/reserves', label: tx('PO awaiting reserves'), icon: 'ClipboardCheck' },
        { href: '/app/orders/forward-rates', label: tx('Forward rates'), icon: 'Coins' },
        { href: '/app/orders/deviations', label: tx('Procedure deviations'), icon: 'ShieldAlert' },
        { href: '/app/orders/contract-policy', label: tx('Contract rules'), icon: 'FileText' },
        { href: '/app/orders/overage-policy', label: tx('Over-quantity rules'), icon: 'ShieldAlert' },
        { href: '/app/expediting', key: 'X', label: tx('Expediting'), icon: 'Radar', exact: true },
        { href: '/app/expediting/calendar', label: tx('Purchasing calendar'), icon: 'Clock' },
        { href: '/app/supply-control', label: tx('Supply control centre'), icon: 'Target' },

      ] },
      { title: tx('Blanket agreements'), items: [
        { href: '/app/agreements', label: tx('Find agreement'), icon: 'FileText', exact: true },
        { href: '/app/agreements/items', label: tx('Agreement items'), icon: 'List' },
        { href: '/app/agreements/new', label: tx('New agreement'), icon: 'FilePlus2', exact: true },
        { href: '/app/agreements/requests', label: tx('Registration requests'), icon: 'ClipboardCheck' },
      ] },
      { title: tx('Vendors'), items: [
        { href: '/app/vendors', key: 'W', label: tx('Vendors'), icon: 'Users' },
        { href: '/app/misc/rating', key: '8', label: tx('Vendor rating'), icon: 'Star' },
        { href: '/app/vendors/claims', label: tx('Vendor claims'), icon: 'Scale' },
        { href: '/app/vendors/documents', label: tx('Documents before payment'), icon: 'ShieldCheck' },
        { href: '/app/supply-risks', label: tx('Supply risk register'), icon: 'ShieldAlert' },

      ] },
      common(),
    ] },
  { key: 'logistics', group: 'supply', get name() { return tx('Logistics'); }, short: 'LG', icon: 'Truck', tone: '#7aa7f5', home: '/app/mod/logistics',
    get desc() { return tx('Shipments, voyages, vehicle tracking, driver app, gate and unloading.'); },
    groups: () => [
      { items: [{ href: '/app/mod/logistics', key: 'B', label: tx('Logistics overview'), icon: 'LayoutDashboard', exact: true }] },
      { title: tx('Boards and analysis'), items: [
        { href: '/app/logistics/corridors', label: tx('Corridors'), icon: 'GitBranch' },
        { href: '/app/logistics/arrivals', label: tx('Arrival calendar'), icon: 'CalendarDays' },
        { href: '/app/logistics/documents', label: tx('Document check'), icon: 'ClipboardCheck' },
        { href: '/app/logistics/freight', label: tx('Freight analysis'), icon: 'BarChart3' },
        { href: '/app/logistics/gate', label: tx('Gate at the site'), icon: 'Clock' },
        { href: '/app/logistics/containers', label: tx('Container clock'), icon: 'Container' },
      ] },
      { title: tx('Shipment'), items: [
        { href: '/app/shipments', key: 'S', label: tx('Shipments'), icon: 'Truck', exact: true },
        { href: '/app/shipments/voyages', key: 'V', label: tx('Voyages'), icon: 'Ship' },
        { href: '/app/shipments/waybills', label: tx('Search waybill'), icon: 'FileText' },
        { href: '/app/shipments/exceptions', label: tx('Shipment exceptions'), icon: 'AlertTriangle' },
        { href: '/app/shipments/invoices', key: '3', label: tx('Invoice search'), icon: 'ReceiptText' },
        { href: '/app/shipments/permits', label: tx('Temporary import permits'), icon: 'PlaneTakeoff' },
      ] },
      { title: tx('Vehicle tracking'), items: [
        { href: '/app/tracking', label: tx('Vehicle tracking (map)'), icon: 'Map', exact: true },
        { href: '/app/tracking/driver', label: tx('Driver app'), icon: 'Footprints' },
        { href: '/app/tracking/history', label: tx('Location history'), icon: 'Clock' },
        { href: '/app/tracking/devices', label: tx('Trackers'), icon: 'Radar' },
      ] },
      { title: tx('Site gate'), items: [
        { href: '/app/site/arac', label: tx('Vehicle requests · gate'), icon: 'Truck' },
        { href: '/app/site/tup', label: tx('Bonded truck unloading'), icon: 'ClipboardCheck' },
        { href: '/app/site/beton', label: tx('Concrete orders'), icon: 'Truck' },
      ] },
      common(),
    ] },
  { key: 'wms', group: 'supply', name: 'WMS', short: 'WM', icon: 'Warehouse', tone: '#4fc7a8', home: '/app/mod/wms',
    get desc() { return tx('Inventory, warehouse documents, transfer, stock count, minimum stock, warehouses and site materials.'); },
    groups: () => [
      { items: [{ href: '/app/mod/wms', key: 'B', label: tx('WMS overview'), icon: 'LayoutDashboard', exact: true }] },
      { title: tx('Boards and analysis'), items: [
        { href: '/app/wms/find', label: tx('Search and find'), icon: 'Search' },
        { href: '/app/wms/plan', label: tx('Warehouse plan'), icon: 'Warehouse' },
        { href: '/app/wms/stock-health', label: tx('Stock health'), icon: 'Gauge' },
        { href: '/app/wms/counts', label: tx('Count programme'), icon: 'ClipboardCheck' },
        { href: '/app/wms/pulse', label: tx('In and out pulse'), icon: 'BarChart3' },
        { href: '/app/wms/surplus', label: tx('Another site has it'), icon: 'ArrowLeftRight' },
        { href: '/app/wms/handed', label: tx('Material given to subcontractors'), icon: 'HardHat' },
      ] },
      { title: tx('Stock'), items: [
        { href: '/app/warehouse', key: 'A', label: tx('Warehouse overview'), icon: 'Warehouse', exact: true },
        { href: '/app/warehouse/envanter', key: 'E', label: tx('Inventory'), icon: 'Boxes' },
        { href: '/app/warehouse/sayim', key: 'Y', label: tx('Stock count'), icon: 'ClipboardCheck' },
        { href: '/app/warehouse/minimum', key: '4', label: tx('Minimum stock'), icon: 'Gauge' },
        { href: '/app/warehouse/stock-health', label: tx('Stock health · dead stock'), icon: 'BarChart3' },
        { href: '/app/warehouse/qc-hold', label: tx('QC hold · inspection pending'), icon: 'SearchCheck' },
        { href: '/app/warehouse/tanks', label: tx('Liquid tanks'), icon: 'Gauge' },
      ] },
      { title: tx('Reserve'), items: [
        { href: '/app/warehouse/reserves', label: tx('Search reserve'), icon: 'Search', exact: true },
        { href: '/app/warehouse/reserves/new', label: tx('New reserve item'), icon: 'PackagePlus', exact: true },
        { href: '/app/warehouse/reorganize', label: tx('Inventory reorganization'), icon: 'ArrowLeftRight' },
      ] },
      { title: tx('Receipt'), items: [
        { href: '/app/warehouse/belgeler?tur=receipt', label: tx('Search receipt'), icon: 'Search' },
        { href: '/app/warehouse/new?tur=receipt', label: tx('New receipt'), icon: 'FilePlus2', exact: true },
        { href: '/app/warehouse/items?tur=receipt', label: tx('Search receipt item'), icon: 'ListChecks' },
        { href: '/app/warehouse/uosd', label: 'UOS&D', icon: 'AlertTriangle' },
        { href: '/app/warehouse/belgeler?tur=vendor_return', label: tx('Search vendor returns'), icon: 'Search' },
        { href: '/app/warehouse/new?tur=vendor_return', label: tx('New vendor return'), icon: 'FilePlus2', exact: true },
      ] },
      { title: tx('Issue and custody'), items: [
        { href: '/app/warehouse/new?tur=withdrawal', label: tx('New withdrawal'), icon: 'FilePlus2', exact: true },
        { href: '/app/warehouse/new?tur=debit', label: tx('New debit'), icon: 'FilePlus2', exact: true },
        { href: '/app/warehouse/debit-transfer', label: tx('Debit transfer'), icon: 'ArrowLeftRight' },
        { href: '/app/warehouse/belgeler', key: 'G', label: tx('Warehouse documents'), icon: 'FileStack' },
        { href: '/app/warehouse/items?tur=issue', label: tx('Search issue items'), icon: 'ListChecks' },
      ] },
      { title: tx('Returns'), items: [
        { href: '/app/warehouse/belgeler?tur=return', label: tx('Search return'), icon: 'Search' },
        { href: '/app/warehouse/new?tur=return', label: tx('New return'), icon: 'FilePlus2', exact: true },
        { href: '/app/warehouse/items?tur=return', label: tx('Search return item'), icon: 'ListChecks' },
      ] },
      { title: tx('Transfers'), items: [
        { href: '/app/warehouse/transfer', key: 'T', label: 'Transfer', icon: 'ArrowLeftRight' },
        { href: '/app/warehouse/items?tur=transfer', label: tx('Search transfer items'), icon: 'ListChecks' },
        { href: '/app/warehouse/project-transfers', label: tx('Transfers between projects'), icon: 'ArrowLeftRight' },
      ] },
      { title: tx('Layout'), items: [
        { href: '/app/warehouse/depolar', label: tx('Warehouses'), icon: 'Building2' },
        { href: '/app/warehouse/3d', label: tx('3D warehouse · designer'), icon: 'Shapes' },
        { href: '/app/site/iklim', label: tx('Temperature · humidity'), icon: 'Gauge' },
      ] },
      { title: tx('Site materials'), items: [
        { href: '/app/site/taseron', label: tx('Subcontractor material'), icon: 'ArrowLeftRight' },
        { href: '/app/site/atik', label: tx('Waste dispatch'), icon: 'Layers' },
        { href: '/app/site/hurda', label: tx('Scrap sales'), icon: 'Scale' },
      ] },
      common(),
    ] },
  { key: 'gorev', get name() { return tx('Task Management'); }, short: 'TM', icon: 'KanbanSquare', tone: '#7aa2f7', home: '/app/tasks',
    get desc() { return tx('Jira-style task management: spaces, board, workflow and approval, queries, recurring tasks, meeting actions.'); },
    // Jira left panel: For you · Starred · Recent, Spaces (starred + recent), Filters, Boards. Administration is not in the menu but behind the gear in the top bar.
    groups: (c) => [
      { items: [
        { href: '/app/tasks', key: 'F', label: tx('For you'), icon: 'UserRoundCheck', exact: true, count: c.tm?.approvals || null },
        { href: '/app/tasks/my', key: 'T', label: tx('My to-dos'), icon: 'ListChecks', exact: true },
        { href: '/app/tasks?tab=viewed', key: 'R', label: tx('Recently viewed'), icon: 'Clock', exact: true },
        { href: '/app/tasks?tab=starred', key: 'S', label: tx('Starred'), icon: 'Star', exact: true },
        { href: '/app/tasks/workload', label: tx('Workload'), icon: 'UsersRound' },
      ] },
      { title: tx('Spaces'), items: [
        ...(c.tm?.starred ?? []).map((x) => ({ href: `/app/tasks/s/${x.key}`, label: x.name, icon: 'Star' })),
        ...(c.tm?.recent ?? []).filter((x) => !(c.tm?.starred ?? []).some((y) => y.key === x.key)).map((x) => ({ href: `/app/tasks/s/${x.key}`, label: x.name, icon: 'KanbanSquare' })),
        { href: '/app/tasks/spaces', key: 'A', label: tx('All spaces'), icon: 'FolderKanban', exact: true },
      ] },
      { title: tx('Filters'), items: [
        ...(c.tm?.filters ?? []).map((f) => ({ href: `/app/tasks/search?filter=${f.id}`, label: f.name, icon: 'Star' })),
        { href: '/app/tasks/search', key: 'Q', label: tx('Search work'), icon: 'Search' },
        { href: '/app/tasks/filters', label: tx('All filters'), icon: 'ListChecks' },
      ] },
      { items: [{ href: '/app/tasks/boards', key: 'P', label: tx('Boards'), icon: 'KanbanSquare' }] },
      common(),
    ] },
  { key: 'hse', get name() { return tx('HSE'); }, short: 'HSE', icon: 'HardHat', tone: '#e0884a', home: '/app/mod/hse',
    get desc() { return tx('Incidents and near misses, work permits, site walks, environment.'); },
    groups: () => [
      { items: [{ href: '/app/mod/hse', key: 'B', label: tx('HSE centre'), icon: 'LayoutDashboard', exact: true }] },
      { title: tx('Safety'), items: [
        { href: '/app/site/isg', key: 'I', label: tx('Incidents · near misses'), icon: 'HardHat' },
        { href: '/app/site/permits', key: 'Z', label: tx('Work permits'), icon: 'KeyRound' },
        { href: '/app/site/permits/risk', key: 'R', label: tx('Risk analyses (JSA)'), icon: 'ShieldCheck' },
        { href: '/app/site/yuruyus', key: 'Y', label: tx('Site walks'), icon: 'Footprints' },
        { href: '/app/site/talks', key: 'K', label: tx('Toolbox talks'), icon: 'Megaphone' },
        { href: '/app/site/scaffolds', key: 'S', label: tx('Scaffolds and temporary works'), icon: 'Fence' },
      ] },
      { title: tx('Environment'), items: [{ href: '/app/site/atik', key: 'A', label: tx('Waste dispatch'), icon: 'Layers' }] },
      common(),
    ] },
  { key: 'qaqc', name: 'QA / QC', short: 'QC', icon: 'ShieldAlert', tone: '#9ece6a', home: '/app/mod/qaqc',
    get desc() { return tx('Nonconformance (NCR), inspection requests (IR), client handover, lessons learned.'); },
    groups: () => [
      { items: [{ href: '/app/mod/qaqc', key: 'B', label: tx('Quality overview'), icon: 'LayoutDashboard', exact: true }] },
      { title: tx('Quality'), items: [
        { href: '/app/qaqc/inspections', key: 'İ', label: tx('Inspection requests'), icon: 'SearchCheck' },
        { href: '/app/site/ncr', key: 'N', label: 'NCR', icon: 'ShieldAlert' },
        { href: '/app/qaqc/punch', key: 'P', label: tx('Punch list'), icon: 'ListTodo' },
        { href: '/app/qaqc/tests', key: 'M', label: tx('Material tests'), icon: 'FlaskConical' },
        { href: '/app/qaqc/welds', key: 'K', label: tx('Weld log'), icon: 'Flame' },
        { href: '/app/qaqc/ncr-ageing', label: tx('NCR ageing'), icon: 'Clock' },
        { href: '/app/qaqc/effects', label: tx('Did the correction hold?'), icon: 'Repeat' },
      ] },
      { title: tx('Handover'), items: [
        { href: '/app/completions', label: tx('Commissioning and handover'), icon: 'Power' },
        { href: '/app/site/teslim', key: 'T', label: tx('Client handover'), icon: 'PackageCheck' },
        { href: '/app/site/ders', key: 'D', label: tx('Lessons learned'), icon: 'NotebookPen' },
      ] },
      { title: tx('Plans and settings'), items: [
        { href: '/app/qaqc/itp', label: tx('Inspection plans (ITP)'), icon: 'ClipboardCheck' },
        { href: '/app/qaqc/instruments', label: tx('Calibration'), icon: 'Gauge' },
        { href: '/app/qaqc/audits', label: tx('Audits'), icon: 'ScanSearch' },
        { href: '/app/site/ncr/locations', label: tx('Locations · floor plans'), icon: 'Map' },
        { href: '/app/site/ncr/qr', key: 'Q', label: tx('Area QR codes'), icon: 'Hash' },
        { href: '/app/qaqc/chronic-policy', label: tx('Chronic rule'), icon: 'Clock' },
      ] },
      common(),
    ] },
  { key: 'saha', get name() { return tx('Site operations'); }, short: 'SH', icon: 'Tractor', tone: '#bb9af7', home: '/app/mod/site',
    get desc() { return tx('Daily site report, timesheets, rentals (scaffolding, containers). Plant and machinery live in their own module (Equipment).'); },
    groups: () => [
      { items: [{ href: '/app/mod/site', key: 'B', label: tx('Site centre'), icon: 'LayoutDashboard', exact: true }] },
      { title: tx('Site operations'), items: [
        { href: '/app/planning', key: 'İ', label: tx('Schedule'), icon: 'GanttChart', exact: true },
        { href: '/app/planning/lookahead', key: 'H', label: tx('6-week work plan'), icon: 'ClipboardCheck' },
        { href: '/phone', label: tx('On site, from the phone'), icon: 'Smartphone' },
        { href: '/app/site/daily', key: 'G', label: tx('Daily report'), icon: 'NotebookPen' },
        { href: '/app/site/result', key: 'S', label: tx('Yesterday\'s result'), icon: 'Gauge' },
        { href: '/app/site/tomorrow', key: 'Y', label: tx('Tomorrow on site'), icon: 'CalendarClock' },
        { href: '/app/site/extra', key: 'E', label: tx('Extra-work tickets'), icon: 'FileSignature' },
        { href: '/app/site/concrete', key: 'C', label: tx('Concrete check'), icon: 'Droplets' },
        { href: '/app/site/puantaj', key: 'P', label: tx('Timesheets'), icon: 'Clock' },
        { href: '/app/site/man-days', key: 'A', label: tx('Man-days of the firms'), icon: 'UsersRound' },
        { href: '/app/site/kira', key: 'K', label: tx('Site rentals'), icon: 'Clock' },
      ] },
      common(),
    ] },
  { key: 'equipment', get name() { return tx('Equipment'); }, short: 'EQ', icon: 'Tractor', tone: '#f7768e', home: '/app/equipment',
    get desc() { return tx('Plant and machinery department: fleet, requests and dispatch, daily usage, internal rent, maintenance, inspection, document lock, operators, tool custody, external rental.'); },
    groups: () => [
      { items: [{ href: '/app/equipment', key: 'B', label: tx('Equipment overview'), icon: 'LayoutDashboard', exact: true }] },
      { title: tx('Fleet'), items: [
        { href: '/app/equipment/assets', key: 'E', label: tx('Equipment list'), icon: 'Tractor' },
        { href: '/app/equipment/requests', key: 'T', label: tx('Requests · dispatch'), icon: 'Truck', exact: true },
        { href: '/app/equipment/requests?v=board', key: 'P', label: tx('Dispatch board'), icon: 'Clock' },
        { href: '/app/equipment/rentals', key: 'K', label: tx('External rental'), icon: 'HandCoins' },
        { href: '/app/equipment/rental-invoices', key: 'F', label: tx('Rental invoice check'), icon: 'ReceiptText' },
      ] },
      { title: tx('Site operations'), items: [
        { href: '/app/equipment/usage', key: 'G', label: tx('Daily usage'), icon: 'NotebookPen' },
        { href: '/app/equipment/fuel', key: 'Y', label: tx('Fuel check'), icon: 'Fuel' },
        { href: '/app/equipment/inspections', key: 'M', label: tx('Inspection · checks'), icon: 'ClipboardCheck' },
        { href: '/app/equipment/tools', key: 'Z', label: tx('Tool custody'), icon: 'ArrowLeftRight' },
        { href: '/app/equipment/procurement', label: tx('Requisitions and orders'), icon: 'ShoppingCart' },
      ] },
      { title: tx('Maintenance'), items: [
        { href: '/app/equipment/maintenance', key: 'İ', label: tx('Work orders'), icon: 'Gauge' },
        { href: '/app/equipment/maintenance?tab=pm', key: 'R', label: tx('Preventive maintenance (PM)'), icon: 'Repeat' },
      ] },
      { title: tx('Control'), items: [
        { href: '/app/equipment/documents', key: 'D', label: tx('Documents · compliance'), icon: 'ShieldAlert' },
        { href: '/app/equipment/operators', key: 'O', label: tx('Operators'), icon: 'Users' },
        { href: '/app/equipment/charges', key: 'C', label: tx('Internal rent'), icon: 'Coins' },
        { href: '/app/equipment/settings', key: 'A', label: tx('Classes · rates'), icon: 'Settings' },
      ] },
      common(),
    ] },
  { key: 'maliyet', get name() { return tx('Cost & Finance'); }, get short() { return tx('CF'); }, icon: 'Wallet', tone: '#73daca', home: '/app/cost',
    get desc() { return tx('Cost report, budget and work items, invoices, progress payments, cash flow.'); },
    groups: () => [
      { title: tx('Cost'), items: [
        { href: '/app/cost', key: 'C', label: tx('Cost report'), icon: 'PieChart', exact: true },
        { href: '/app/cost/budget', key: 'Ü', label: tx('Budget'), icon: 'Wallet' },
        { href: '/app/cost/work-items', key: 'İ', label: tx('Work items (BOQ)'), icon: 'ListChecks' },
        { href: '/app/cost/changes/negotiations', label: tx('Change negotiations'), icon: 'Scale' },
        { href: '/app/cost/changes/unbilled', label: tx('Changes nobody has billed'), icon: 'FileText' },
        { href: '/app/cost/invoices', key: 'F', label: tx('Invoices · matching'), icon: 'Scale' },
        { href: '/app/cost/progress-payments', key: 'H', label: tx('Progress payments'), icon: 'HandCoins' },
        { href: '/app/cost/final-accounts', label: tx('Final accounts'), icon: 'FileCheck2' },
        { href: '/app/cost/payments', key: 'O', label: tx('Payment list'), icon: 'HandCoins' },
        { href: '/app/vendors/documents', label: tx('Documents before payment'), icon: 'ShieldCheck' },
        { href: '/app/cost/cash-weeks', label: tx('Weekly cash'), icon: 'CalendarCheck' },
        { href: '/app/cost/cheques', label: tx('Cheques and notes'), icon: 'ReceiptText' },
        { href: '/app/cost/cash-flow', key: 'Q', label: tx('Cash flow'), icon: 'Banknote' },
        { href: '/app/cost/expenses', label: tx('Expenses'), icon: 'Coins' },
        { href: '/app/cost/opportunities', label: tx('Bids and opportunities'), icon: 'Radar' },
        { href: '/app/cost/bonds', label: tx('Bonds & guarantees'), icon: 'ShieldCheck' },
        { href: '/app/cost/fx-exposure', label: tx('FX exposure'), icon: 'Coins' },
        { href: '/app/cost/earned-value', label: tx('Earned value'), icon: 'Gauge' },
        { href: '/app/cost/percentages', label: tx('Which percentage?'), icon: 'Percent' },
      ] },
      { title: tx('Definitions'), items: [
        { href: '/app/misc/rates', key: '6', label: tx('Exchange rates'), icon: 'Coins' },
        { href: '/app/misc/cost', key: '7', label: tx('Cost codes'), icon: 'Hash' },
      ] },
      common(),
    ] },
  { key: 'tender', get name() { return tx('Tender and estimating'); }, get short() { return tx('TD'); }, icon: 'Stamp', tone: '#e5a50a', home: '/app/tender',
    get desc() { return tx('Bid days, the decision to bid, the list of what must be ready, the priced bill, results and the hand-over to the project.'); },
    groups: () => [
      { items: [
        { href: '/app/tender', key: 'B', label: tx('Tenders'), icon: 'Stamp', exact: true },
        { href: '/app/tender/results', key: 'S', label: tx('Results and lessons'), icon: 'BarChart3' },
        { href: '/app/tender/held', label: tx('Did our bid hold?'), icon: 'Scale' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/contracts/papers', label: tx('Papers that expire'), icon: 'FileBadge' },
        { href: '/app/procurement/prices', label: tx('Price tracking'), icon: 'Coins' },
        { href: '/app/cost/bonds', label: tx('Bonds & guarantees'), icon: 'ShieldCheck' },
      ] },
      common(),
    ] },
  { key: 'contracts', get name() { return tx('Contracts and claims'); }, get short() { return tx('CT'); }, icon: 'Scale', tone: '#c678dd', home: '/app/contracts',
    get desc() { return tx('Time limits of every contract, claim files with their evidence, verbal instructions, papers that expire, disputes.'); },
    groups: () => [
      { items: [
        { href: '/app/contracts', key: 'B', label: tx('Time limits'), icon: 'CalendarClock', exact: true },
        { href: '/app/contracts/claims', key: 'H', label: tx('Claims'), icon: 'Scale' },
        { href: '/app/contracts/instructions', key: 'S', label: tx('Verbal instructions'), icon: 'MessageSquareQuote' },
      ] },
      { title: tx('Contract file'), items: [
        { href: '/app/contracts/terms', key: 'K', label: tx('Contract terms'), icon: 'FileText' },
        { href: '/app/contracts/papers', key: 'E', label: tx('Papers that expire'), icon: 'FileBadge' },
        { href: '/app/contracts/cases', key: 'D', label: tx('Disputes and lawsuits'), icon: 'Gavel' },
        { href: '/app/contracts/damages', key: 'Z', label: tx('Insurance damages'), icon: 'ShieldAlert' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/cost/changes', label: tx('Change management'), icon: 'GitBranch', exact: true },
        { href: '/app/cost/bonds', label: tx('Bonds & guarantees'), icon: 'ShieldCheck' },
      ] },
      common(),
    ] },
  { key: 'design', get name() { return tx('Design'); }, get short() { return tx('DES'); }, icon: 'PencilRuler', tone: '#5cc8c0', home: '/app/design',
    get desc() { return tx('Is each drawing on time, which work waits for it, who holds a question, and what one discipline owes another.'); },
    groups: () => [
      { items: [
        { href: '/app/design', key: 'B', label: tx('Design status'), icon: 'PencilRuler', exact: true },
        { href: '/app/design/list', key: 'L', label: tx('Drawing list'), icon: 'ListChecks' },
        { href: '/app/design/questions', key: 'S', label: tx('Open questions'), icon: 'HelpCircle' },
        { href: '/app/design/interfaces', key: 'A', label: tx('Interfaces'), icon: 'ArrowLeftRight' },
        { href: '/app/design/impact', key: 'R', label: tx('Who works from an old revision?'), icon: 'GitCompareArrows' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/dcc/documents', label: tx('Register'), icon: 'FolderOpen' },
        { href: '/app/dcc/prints', label: tx('Prints on site'), icon: 'QrCode' },
        { href: '/app/planning/lookahead', label: tx('6-week work plan'), icon: 'CalendarRange' },
      ] },
      common(),
    ] },
  { key: 'fabrication', get name() { return tx('Fabrication and erection'); }, get short() { return tx('FAB'); }, icon: 'Factory', tone: '#c9a27a', home: '/app/fabrication',
    get desc() { return tx('Steel, precast and pipe spools: what each piece waits for, what is on which truck, and whether the crane can come.'); },
    groups: () => [
      { items: [
        { href: '/app/fabrication', key: 'B', label: tx('Shop board'), icon: 'Factory', exact: true },
        { href: '/app/fabrication/pieces', key: 'P', label: tx('Pieces'), icon: 'Boxes' },
        { href: '/app/fabrication/loads', key: 'S', label: tx('Truckloads'), icon: 'Truck' },
        { href: '/app/fabrication/zones', key: 'V', label: tx('Can the crane come?'), icon: 'Construction' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/design/impact', label: tx('Who works from an old revision?'), icon: 'GitCompareArrows' },
        { href: '/app/qaqc/welds', label: tx('Weld log'), icon: 'Flame' },
        { href: '/app/equipment', label: tx('Machines'), icon: 'Tractor' },
      ] },
      common(),
    ] },
  { key: 'land', get name() { return tx('Land and neighbours'); }, get short() { return tx('LND'); }, icon: 'MapPinned', tone: '#a9c27a', home: '/app/land',
    get desc() { return tx('Which part of the route may be entered, what was promised to its owners, and what the neighbours complain about.'); },
    groups: () => [
      { items: [
        { href: '/app/land', key: 'B', label: tx('Where may the crew work?'), icon: 'MapPinned', exact: true },
        { href: '/app/land/promises', key: 'S', label: tx('Promises to neighbours'), icon: 'Handshake' },
        { href: '/app/land/complaints', key: 'K', label: tx('Complaints of neighbours'), icon: 'Megaphone' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/planning/lookahead', label: tx('6-week work plan'), icon: 'CalendarRange' },
        { href: '/app/contracts', label: tx('Contracts and claims'), icon: 'Scale' },
      ] },
      common(),
    ] },
  { key: 'ventures', get name() { return tx('Joint ventures'); }, get short() { return tx('JV'); }, icon: 'HeartHandshake', tone: '#d9a066', home: '/app/ventures',
    get desc() { return tx('What every partner has given against his share, the next cash call, and the decisions that need all partners.'); },
    groups: () => [
      { items: [
        { href: '/app/ventures', key: 'B', label: tx('Where do the partners stand?'), icon: 'HeartHandshake', exact: true },
        { href: '/app/ventures/calls', key: 'S', label: tx('Cash calls'), icon: 'HandCoins' },
        { href: '/app/ventures/decisions', key: 'K', label: tx('Decisions of the partners'), icon: 'Vote' },
        { href: '/app/ventures/statement', key: 'E', label: tx('Statement of a partner'), icon: 'ReceiptText' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/cost/cash-weeks', label: tx('Weekly cash'), icon: 'CalendarCheck' },
        { href: '/app/contracts', label: tx('Contracts and claims'), icon: 'Scale' },
      ] },
      common(),
    ] },
  { key: 'completions', get name() { return tx('Commissioning and handover'); }, get short() { return tx('CMS'); }, icon: 'Power', tone: '#9ab8e0', home: '/app/completions',
    get desc() { return tx('What stands before each signature, the tests week by week, the handover file and the warranty time.'); },
    groups: () => [
      { items: [
        { href: '/app/completions', key: 'B', label: tx('Handover status'), icon: 'Power', exact: true },
        { href: '/app/completions/weeks', key: 'H', label: tx('Week plan'), icon: 'CalendarRange' },
        { href: '/app/completions/file', key: 'D', label: tx('Handover file'), icon: 'FolderCheck' },
        { href: '/app/completions/occupancy', key: 'S', label: tx('Papers before the occupancy permit'), icon: 'Building2' },
        { href: '/app/completions/warranty', key: 'G', label: tx('Warranty time'), icon: 'Wrench' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/qaqc/completions', label: tx('Certificates'), icon: 'Stamp' },
        { href: '/app/qaqc/punch', label: tx('Punch list'), icon: 'ListTodo' },
        { href: '/app/qaqc/welds', label: tx('Weld log'), icon: 'Flame' },
        { href: '/app/site/teslim', label: tx('Client handover'), icon: 'PackageCheck' },
      ] },
      common(),
    ] },
  { key: 'dokuman', get name() { return tx('Documents (DCC)'); }, short: 'DC', icon: 'FolderOpen', tone: '#7dcfff', home: '/app/dcc',
    get desc() { return tx('Document control centre (Aconex layout): My tasks, Correspondence (Mail), Documents (register, transmittal), Workflows, Vendor documents, Settings.'); },
    groups: (c) => [
      { items: [{ href: '/app/dcc/tasks', key: 'B', label: tx('My tasks'), count: c.dccTasks, icon: 'ListChecks', exact: true }] },
      { title: tx('Correspondence (Mail)'), items: [
        { href: '/app/dcc/mail?box=inbox', key: 'G', label: tx('Inbox'), count: c.dccOpen, icon: 'Inbox', exact: true },
        { href: '/app/dcc/mail?box=sent', key: 'S', label: tx('Sent items'), icon: 'Send' },
        { href: '/app/dcc/mail?box=draft', key: 'T', label: tx('Drafts'), icon: 'FileEdit' },
        { href: '/app/dcc/mail/new', key: 'Y', label: tx('New letter'), icon: 'PenSquare' },
      ] },
      { title: tx('Documents'), items: [
        { href: '/app/dcc/documents', key: 'D', label: tx('Register'), icon: 'FolderOpen', exact: true },
        { href: '/app/dcc/documents/upload', key: '1', label: tx('Add / update document'), icon: 'FileUp' },
        { href: '/app/dcc/prints', key: 'P', label: tx('Prints on site'), icon: 'QrCode' },
        { href: '/app/dcc/read', key: 'O', label: tx('Read and understood'), icon: 'BookOpenCheck' },
      ] },
      { title: tx('Workflows'), items: [
        { href: '/app/dcc/workflows?mine=1', key: 'İ', label: tx('Reviews assigned to me'), count: c.dccTasks, icon: 'ClipboardCheck' },
        { href: '/app/dcc/workflows', key: 'W', label: tx('Find workflow'), icon: 'GitBranch', exact: true },
        { href: '/app/dcc/workflows/templates', key: 'Ş', label: tx('Templates'), icon: 'Workflow' },
      ] },
      { title: tx('Vendor documents'), items: [
        { href: '/app/dcc/supplier', key: 'V', label: tx('Packages'), icon: 'PackageCheck', exact: true },
        { href: '/app/dcc/supplier/items', key: 'K', label: tx('Requested documents'), icon: 'ListTodo' },
      ] },
      { title: tx('Quality'), items: [{ href: '/app/site/talimat', key: 'T', label: tx('Formal instructions'), icon: 'Stamp' }] },
      { title: tx('Settings'), fold: true, items: [{ href: '/app/dcc/settings', key: 'A', label: tx('DCC settings (Setup)'), icon: 'Settings' }] },
      common(),
    ] },
  { key: 'acc', get name() { return tx('Accounting'); }, get short() { return tx('AC'); }, icon: 'BookOpen', tone: '#e5c07b', home: '/app/accounting',
    get desc() { return tx('Turkish uniform chart of accounts, journal, trial balance, accounts, bank and cash, sales invoices, collections, balance sheet.'); },
    groups: () => [
      { items: [{ href: '/app/accounting', key: 'B', label: tx('Accounting overview'), icon: 'LayoutDashboard', exact: true }] },
      { title: tx('Entries'), items: [
        { href: '/app/accounting/entries', key: 'F', label: tx('Journal vouchers'), icon: 'FileText' },
        { href: '/app/accounting/sales', key: 'S', label: tx('Sales invoices'), icon: 'ReceiptText' },
        { href: '/app/accounting/collections', key: 'T', label: tx('Customer collections'), icon: 'HandCoins' },
        { href: '/app/accounting/follow-up', label: tx('Late clients'), icon: 'PhoneCall' },
        { href: '/app/accounting/bank', key: 'K', label: tx('Bank · cash'), icon: 'Landmark' },
        { href: '/app/accounting/statements', label: tx('Bank statement'), icon: 'FileSpreadsheet' },
        { href: '/app/accounting/accounts', key: 'C', label: tx('Accounts'), icon: 'Users' },
        { href: '/app/accounting/assets', label: tx('Fixed assets'), icon: 'Boxes' },
        { href: '/app/accounting/taxes', label: tx('Tax calendar'), icon: 'CalendarCheck' },
        { href: '/app/accounting/month-end', label: tx('Month end'), icon: 'CalendarCheck' },
      ] },
      { title: tx('Reports'), items: [
        { href: '/app/accounting/ledger', key: 'D', label: tx('General ledger'), icon: 'BookOpen' },
        { href: '/app/accounting/trial-balance', key: 'M', label: tx('Trial balance'), icon: 'Scale' },
        { href: '/app/accounting/reports', key: 'R', label: tx('Balance sheet · P&L'), icon: 'PieChart' },
      ] },
      { title: tx('Definitions'), fold: true, items: [
        { href: '/app/accounting/chart-of-accounts', key: 'H', label: tx('Chart of accounts'), icon: 'ListTree' },
        { href: '/app/accounting/periods', key: 'Ö', label: tx('Periods'), icon: 'CalendarCheck' },
      ] },
      common(),
    ] },
  { key: 'edoc', get name() { return tx('E-documents'); }, get short() { return tx('ED'); }, icon: 'FileCode', tone: '#7dcfff', home: '/app/edoc',
    get desc() { return tx('e-Invoice, e-Archive invoice, e-Despatch; outgoing queue and inbox.'); },
    groups: () => [
      { title: tx('E-documents'), items: [
        { href: '/app/edoc', key: 'B', label: tx('Outgoing documents'), icon: 'FileCode', exact: true },
        { href: '/app/edoc/incoming', key: 'G', label: tx('Incoming invoices'), icon: 'Inbox' },
        { href: '/app/edoc?sekme=ayar', key: 'A', label: tx('Provider settings'), icon: 'Settings' },
      ] },
      common(),
    ] },
  { key: 'payroll', get name() { return tx('Payroll'); }, get short() { return tx('PY'); }, icon: 'Calculator', tone: '#f7768e', home: '/app/payroll',
    get desc() { return tx('Payroll periods, salary cards, parameters, social security files.'); },
    groups: () => [
      { title: tx('Payroll'), items: [
        { href: '/app/payroll', key: 'B', label: tx('Periods'), icon: 'CalendarDays', exact: true },
        { href: '/app/payroll/employees', key: 'P', label: tx('Salary cards'), icon: 'Users' },
        { href: '/app/payroll/parameters', key: 'A', label: tx('Parameters and calculation'), icon: 'Calculator' },
        { href: '/app/payroll/severance', key: 'Y', label: tx('What we owe our people'), icon: 'HandCoins' },
      ] },
      { title: tx('Social security'), items: [
        { href: '/app/payroll/min-labour', key: 'M', label: tx('Minimum labour'), icon: 'Scale' },
        { href: '/app/payroll/firms', key: 'T', label: tx('Subcontractor social security'), icon: 'ShieldCheck' },
      ] },
      common(),
    ] },
  { key: 'camp', get name() { return tx('Camp and meals'); }, short: 'KMP', icon: 'BedDouble', tone: '#e6c08a', home: '/app/camp',
    get desc() { return tx('Who sleeps where, meals against the invoice, shuttles, and what the firms owe for them.'); },
    groups: () => [
      { items: [
        { href: '/app/camp', key: 'B', label: tx('Beds'), icon: 'BedDouble', exact: true },
        { href: '/app/camp/meals', key: 'Y', label: tx('Meals'), icon: 'UtensilsCrossed' },
        { href: '/app/camp/shuttles', key: 'S', label: tx('Shuttles'), icon: 'Bus' },
        { href: '/app/camp/firms', key: 'F', label: tx('What the firms owe'), icon: 'HandCoins' },
        { href: '/app/camp/meters', label: tx('Meters'), icon: 'Gauge' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/camp/moves', key: 'G', label: tx('Joiners and leavers'), icon: 'ArrowLeftRight' },
        { href: '/app/vendors/claims', label: tx('Vendor claims'), icon: 'ReceiptText' },
        { href: '/app/camp/setup', label: tx('Camp set-up'), icon: 'Settings' },
      ] },
      common(),
    ] },
  { key: 'financing', get name() { return tx('Financing'); }, short: 'FN', icon: 'Landmark', tone: '#8fc7e8', home: '/app/financing',
    get desc() { return tx('Bank limits, loans, leasing and letters of credit: what is used, what is due, and which offer costs least.'); },
    groups: () => [
      { items: [
        { href: '/app/financing', key: 'L', label: tx('Bank limits'), icon: 'Landmark', exact: true },
        { href: '/app/financing/loans', key: 'K', label: tx('Loans and leasing'), icon: 'Banknote' },
        { href: '/app/financing/offers', key: 'T', label: tx('Offers of the banks'), icon: 'Scale' },
        { href: '/app/financing/letters', key: 'A', label: tx('Letters of credit'), icon: 'ScrollText' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/cost/cash-weeks', label: tx('Weekly cash'), icon: 'CalendarCheck' },
        { href: '/app/cost/bonds', label: tx('Bonds & guarantees'), icon: 'ShieldCheck' },
        { href: '/app/accounting/bank', label: tx('Bank and cash'), icon: 'Wallet' },
      ] },
      common(),
    ] },
  { key: 'property', get name() { return tx('Property'); }, short: 'GYM', icon: 'Building2', tone: '#9ccfb4', home: '/app/property',
    get desc() { return tx('Flats, offices and warehouses that are ours: what is free, sold and rented, and who is late.'); },
    groups: () => [
      { items: [
        { href: '/app/property', key: 'B', label: tx('Flats and offices'), icon: 'Building2', exact: true },
        { href: '/app/property/sales', key: 'S', label: tx('Sales'), icon: 'Tag' },
        { href: '/app/property/rents', key: 'K', label: tx('Leases'), icon: 'KeyRound' },
        { href: '/app/property/money', key: 'T', label: tx('Collections'), icon: 'Banknote' },
        { href: '/app/property/remaining', label: tx('Lowest price'), icon: 'ArrowDownToLine' },
      ] },
      { title: tx('Related'), items: [
        { href: '/app/accounting', label: tx('Accounting'), icon: 'BookOpen' },
        { href: '/app/property/setup', label: tx('Property set-up'), icon: 'Settings' },
      ] },
      common(),
    ] },
  { key: 'hr', get name() { return tx('Human Resources'); }, get short() { return tx('HR'); }, icon: 'Users', tone: '#c3a6ff', home: '/app/hr/centre',
    get desc() { return tx('Personnel cards, leave and documents.'); },
    groups: () => [
      { title: tx('Personnel'), items: [
        { href: '/app/hr/centre', key: 'M', label: tx('People centre'), icon: 'LayoutDashboard' },
        { href: '/app/hr', key: 'B', label: tx('Personnel and leave'), icon: 'Users', exact: true },
        { href: '/app/hr/moves', key: 'G', label: tx('Joiners and leavers'), icon: 'ArrowLeftRight' },
        { href: '/app/hr/holidays', key: 'T', label: tx('Public holidays'), icon: 'CalendarDays' },
      ] },
      { title: tx('Papers and journeys'), items: [
        { href: '/app/hr/training', key: 'E', label: tx('Training table'), icon: 'GraduationCap' },
        { href: '/app/hr/rotation', key: 'R', label: tx('Rotation and journeys home'), icon: 'PlaneTakeoff' },
      ] },
      { title: tx('Finding people'), items: [
        { href: '/app/hr/headcount', key: 'K', label: tx('Headcount plan'), icon: 'CalendarRange' },
        { href: '/app/hr/recruitment', key: 'A', label: tx('Recruitment'), icon: 'UserSearch' },
      ] },
      common(),
    ] },
  { key: 'it', get name() { return tx('IT'); }, get short() { return tx('ICT'); }, icon: 'Database', tone: '#8bd5ca', home: '/app/it',
    get desc() { return tx('Support tickets and IT assets.'); },
    groups: () => [
      { title: tx('IT'), items: [
        { href: '/app/it', key: 'B', label: tx('Support and assets'), icon: 'Database', exact: true },
        { href: '/app/it/moves', key: 'G', label: tx('Joiners and leavers'), icon: 'ArrowLeftRight' },
        { href: '/app/it/subscriptions', label: tx('Subscriptions'), icon: 'CreditCard' },
      ] },
      common(),
    ] },
  { key: 'rapor', get name() { return tx('Reports & KPI'); }, short: 'RP', icon: 'BarChart3', tone: '#ff9e64', home: '/app/overview',
    get desc() { return tx('Management overview, KPI centre, reports, alerts, roadmap.'); },
    groups: () => [
      { title: tx('Analysis'), items: [
        { href: '/app/projects/compare', label: tx('Project 360'), icon: 'Gauge' },
        { href: '/app/overview', key: 'B', label: tx('Management overview'), icon: 'LayoutDashboard', exact: true },
        { href: '/app/kpi', key: 'O', label: tx('KPI centre'), icon: 'Target' },
        { href: '/app/kpi/portfolio', label: tx('KPI portfolio'), icon: 'Gauge' },
        { href: '/app/kpi/pareto', label: tx('Pareto analysis'), icon: 'BarChart3' },
        { href: '/app/reports', key: 'Ö', label: tx('Reports'), icon: 'BarChart3', exact: true },
        { href: '/app/reports/changes', label: tx('What changed?'), icon: 'GitCompareArrows' },
        { href: '/app/reports/risks', label: tx('Project risks'), icon: 'Radar' },
        { href: '/app/reports/decisions', label: tx('Board decisions'), icon: 'Gavel' },
        { href: '/app/approvals', label: tx('Approval tracking'), icon: 'Stamp' },
        { href: '/app/reports/builder', label: tx('Build your own report'), icon: 'PenSquare' },
        { href: '/app/alerts', key: 'U', label: tx('Alert centre'), icon: 'BellRing' },
        { href: '/app/red-flags', label: tx('Red-flag board'), icon: 'ShieldAlert', exact: true },
        { href: '/app/red-flags/sod', label: tx('Segregation of duties'), icon: 'Users' },
        { href: '/app/feedback', key: '?', label: tx('Feedback · roadmap'), icon: 'MessageSquarePlus' },
      ] },
    ] },
  { key: 'anaveri', get name() { return tx('Master data'); }, short: 'AV', icon: 'Database', tone: '#a9b1d6', home: '/app/master-data',
    get desc() { return tx('Projects, vendors, WPS and cost codes, master data tables, module map.'); },
    groups: () => [
      { title: tx('Master data'), items: [
        { href: '/app/master-data', key: '9', label: tx('Master data tables'), icon: 'Database' },
        { href: '/app/master-data/health', label: tx('Data health'), icon: 'ScanSearch' },
        { href: '/app/master-data/bulk', label: tx('Bulk update from Excel'), icon: 'FileUp' },
        { href: '/app/warehouse/users', label: tx('Warehouse authorised users'), icon: 'Users' },
        { href: '/app/reports/schedules', label: tx('Scheduled report mails'), icon: 'BarChart3' },
        { href: '/app/projects', key: 'J', label: tx('Projects'), icon: 'FolderKanban' },
        { href: '/app/projects/closing', label: tx('Closing a project'), icon: 'FolderCheck' },
        { href: '/app/vendors', key: 'W', label: tx('Vendors'), icon: 'Users' },
        { href: '/app/wps', key: 'Ş', label: tx('WPS & cost'), icon: 'Network' },
        { href: '/app/teams', key: 'E', label: tx('Teams'), icon: 'Users' },
      ] },
      { title: tx('Structure'), fold: true, items: [
        { href: '/app/m', key: '0', label: tx('Module map'), icon: 'Map', exact: true },
        { href: '/app/schema', label: tx('Schemas & board'), icon: 'Shapes' },
      ] },
      common(),
    ] },
];
export const appByKey = (k?: string | null) => APPS.find((a) => a.key === (k && LEGACY_APPS[k] ? LEGACY_APPS[k][0] : k));

const base = (h: string) => h.split('?')[0];
const hit = (path: string, href: string, exact?: boolean) => (exact ? path === base(href) : path === base(href) || path.startsWith(base(href) + '/'));

/** Module a path belongs to: the longest matching menu row. A module's own home is always its own; other pages listed in several modules keep the last visited one. */
export function appOfPath(path: string, last?: string | null): App | undefined {
  const mod = path.startsWith('/app/mod/') ? appByKey(path.split('/')[3]) : undefined; // /app/mod/site is found through its menu row below
  if (mod) return mod;
  if (path === '/app/tasks' || path.startsWith('/app/tasks/')) return appByKey('gorev'); // sub-pages not in the menu, such as a space board or a task detail
  if (path.startsWith('/app/site/print/')) return appByKey('dokuman'); // the page behind the label of a paper copy
  let best: { a: App; len: number }[] = [];
  for (const a of APPS) for (const g of a.groups({})) for (const it of g.items) if (hit(path, it.href, it.exact)) {
    const len = base(it.href).length;
    if (!best.length || len > best[0].len) best = [{ a, len }]; else if (len === best[0].len && !best.some((b) => b.a === a)) best.push({ a, len });
  }
  if (!best.length) return APPS.find((x) => path.startsWith(`${x.home}/`)) ?? appByKey(last); // a record page of a module whose first menu row is exact
  return (best.find((b) => b.a.home === path) ?? best.find((b) => b.a.key === last) ?? best[0]).a;
}
