import type { SupabaseClient } from '@supabase/supabase-js';
import { shellData } from './shell-data';
import { REGS, REG_DEFS } from './registers';
import { MASTERS, MASTER_DEFS } from './master';
import { tx, L, uiLocale } from './tx';
import { todayIst } from './day';

/** Permission catalogue: the app's modules (screen groups), actions and field access levels. */
export type PMod = { key: string; label: string; group: string; prefix: string; tables: string[] };
export type Act = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';
export type Acc = 'hidden' | 'read' | 'write';

export const ACTS = L<[Act, string, string][]>([
  ['view', 'See', 'Opens the module, sees lists and records'],
  ['create', 'Create', 'Creates new records'],
  ['edit', 'Edit', 'Changes existing records, advances status'],
  ['delete', 'Delete', 'Deletes / cancels records'],
  ['approve', 'Approve', 'Decides at approval steps'],
  ['export', 'Export', 'Takes Excel / PDF / label output'],
]);
export const ACCS = L<[Acc, string][]>([['hidden', 'Hidden'], ['read', 'Read only'], ['write', 'View + write']]);
export const accLabel = (a?: string | null) => ACCS.find(([k]) => k === a)?.[1] ?? tx('From module');

const CORE: PMod[] = [
  { key: 'dashboard', label: 'Management summary', group: 'General', prefix: '/app/overview', tables: [] },
  { key: 'supplychain', label: 'Supply Chain (whole chain)', group: 'Supply Chain', prefix: '/app/supply-chain', tables: [] },
  { key: 'procpages', label: 'Procurement boards and analysis', group: 'Procurement', prefix: '/app/procurement', tables: [] },
  { key: 'talepler', label: 'Material / service requisitions (MR)', group: 'Procurement', prefix: '/app/requisitions', tables: ['mr', 'mr_lines'] },
  { key: 'rfq', label: 'Requests for quotation (RFQ)', group: 'Procurement', prefix: '/app/rfq', tables: ['rfq', 'rfq_lines', 'rfq_quotes', 'rfq_vendors'] },
  { key: 'siparisler', label: 'Orders (PO / SO / SC)', group: 'Procurement', prefix: '/app/orders', tables: ['po', 'po_lines', 'po_payment_plan'] },
  { key: 'takip', label: 'Expediting · schedule', group: 'Procurement', prefix: '/app/expediting', tables: ['proc_schedule', 'expediting_log', 'vdr_items'] },
  { key: 'koordinasyon', label: 'Coordination board', group: 'Follow-up', prefix: '/app/expediting/coordination', tables: ['coord_items', 'coord_notes'] },
  { key: 'rutin', label: 'Routine tasks · handover', group: 'Follow-up', prefix: '/app/routines', tables: ['routine_templates', 'routine_runs', 'delegations'] },
  { key: 'tasks', label: 'Task management', group: 'Follow-up', prefix: '/app/tasks', tables: ['tm_spaces', 'tm_space_members', 'tm_items', 'tm_checklist', 'tm_comments', 'tm_approvals', 'tm_recurrences', 'tm_meetings', 'tm_record_links', 'tm_links'] },
  { key: 'logpages', label: 'Logistics boards and analysis', group: 'Logistics', prefix: '/app/logistics', tables: [] },
  { key: 'sevkiyat', label: 'Shipments · logistics', group: 'Logistics', prefix: '/app/shipments', tables: ['shipments', 'voyages', 'containers', 'customs', 'logistics_costs'] },
  { key: 'lojistik', label: 'Truck tracking · driver', group: 'Logistics', prefix: '/app/tracking', tables: ['lg_trip', 'lg_consignment', 'lg_driver_report', 'lg_position_event', 'lg_transport_contract'] },
  { key: 'wmspages', label: 'WMS boards and analysis', group: 'Warehouse', prefix: '/app/wms', tables: [] },
  { key: 'ambar', label: 'Warehouse · stock · transfer', group: 'Warehouse', prefix: '/app/warehouse', tables: ['stock_docs', 'stock_moves', 'inventory_items', 'uosd', 'cycle_counts', 'min_stock', 'warehouses'] },
  { key: 'maliyet', label: 'Cost report', group: 'Cost', prefix: '/app/cost', tables: ['cost_forecasts', 'cost_allocations'] },
  { key: 'butce', label: 'Budget · work items', group: 'Cost', prefix: '/app/cost/budget', tables: ['budget_lines', 'work_items'] },
  { key: 'faturalar', label: 'Invoices · matching', group: 'Cost', prefix: '/app/cost/invoices', tables: ['invoices', 'invoice_lines'] },
  { key: 'hakedis', label: 'Progress payments', group: 'Cost', prefix: '/app/cost/progress-payments', tables: ['hakedis', 'hakedis_lines'] },
  { key: 'nakit', label: 'Cash flow', group: 'Cost', prefix: '/app/cost/cash-flow', tables: ['po_payment_plan'] },
  { key: 'equipment', label: 'Plant and equipment (fleet, dispatch, internal rental)', group: 'Plant & Equipment', prefix: '/app/equipment', tables: ['eq_assets', 'eq_requests', 'eq_assignments', 'eq_rentals', 'eq_charges', 'eq_classes', 'eq_operators'] },
  { key: 'equipment-saha', label: 'Equipment usage · inspection · tool custody', group: 'Plant & Equipment', prefix: '/app/equipment/usage', tables: ['eq_usage', 'eq_inspections', 'eq_tool_checkouts'] },
  { key: 'equipment-bakim', label: 'Equipment maintenance · documents', group: 'Plant & Equipment', prefix: '/app/equipment/maintenance', tables: ['eq_work_orders', 'eq_pm_plans', 'eq_documents'] },
  { key: 'gunluk', label: 'Daily site report', group: 'Site', prefix: '/app/site/daily', tables: ['daily_reports', 'daily_report_lines'] },
  { key: 'uyarilar', label: 'Alert centre', group: 'Analysis', prefix: '/app/alerts', tables: [] },
  { key: 'kpi', label: 'KPI centre', group: 'Analysis', prefix: '/app/kpi', tables: ['kpi_definitions', 'kpi_notes'] },
  { key: 'raporlar', label: 'Reports', group: 'Analysis', prefix: '/app/reports', tables: [] },
  { key: 'geribildirim', label: 'Feedback · roadmap', group: 'Analysis', prefix: '/app/feedback', tables: ['feedback', 'feedback_comments'] },
  { key: 'kurlar', label: 'Exchange rates', group: 'Other', prefix: '/app/misc/rates', tables: ['exchange_rates'] },
  { key: 'puan', label: 'Vendor rating', group: 'Other', prefix: '/app/misc/rating', tables: ['vendor_ratings'] },
  { key: 'anaveri', label: 'Master data tables', group: 'Master data', prefix: '/app/master-data', tables: MASTER_DEFS.map((m) => m.table) },
  { key: 'projeler', label: 'Projects', group: 'Master data', prefix: '/app/projects', tables: ['projects', 'milestones'] },
  { key: 'tedarikciler', label: 'Vendors · subcontractors', group: 'Master data', prefix: '/app/vendors', tables: ['vendors'] },
  { key: 'wps', label: 'WPS and cost codes', group: 'Master data', prefix: '/app/wps', tables: ['wps_nodes', 'cost_codes'] },
  { key: 'ekipler', label: 'Teams', group: 'Master data', prefix: '/app/teams', tables: ['teams', 'team_members'] },
  { key: 'moduller', label: 'Module map · schemas', group: 'Master data', prefix: '/app/m', tables: ['module_records'] },
  { key: 'dcc', label: 'DCC summary', group: 'Documentation', prefix: '/app/dcc', tables: [] },
  { key: 'dcc/mail', label: 'Correspondence · transmittal · announcement', group: 'Documentation', prefix: '/app/dcc/mail', tables: ['dc_mail', 'dc_mail_recipients', 'dc_mail_docs', 'dc_mail_links'] },
  { key: 'dcc/documents', label: 'Document registry', group: 'Documentation', prefix: '/app/dcc/documents', tables: ['dc_documents', 'dc_revisions', 'dc_shares', 'dc_doc_events'] },
  { key: 'dcc/reviews', label: 'Document workflows', group: 'Documentation', prefix: '/app/dcc/workflows', tables: ['dc_reviews', 'dc_review_steps', 'dc_review_tasks', 'dc_review_comments', 'dc_wf_doc_steps'] },
  { key: 'dcc/supplier', label: 'Vendor documents (packages)', group: 'Documentation', prefix: '/app/dcc/supplier', tables: ['vdr_items', 'dc_sd_packages', 'dc_sd_history'] },
  { key: 'dcc/settings', label: 'DCC settings · companies · distribution', group: 'Documentation', prefix: '/app/dcc/settings', tables: ['dc_orgs', 'dc_org_members', 'dc_project_orgs', 'dc_dist_rules', 'dc_wf_templates', 'dc_lists', 'dc_mail_types', 'dc_review_sets'] },
];
const REG_GROUP: Record<string, string> = { Quality: 'Quality', 'Health & safety': 'Health & safety', Documentation: 'Documentation', Site: 'Site' };

const PMOD_DEFS: PMod[] = [
  ...CORE,
  ...REG_DEFS.filter((r) => !CORE.some((c) => c.prefix === `/app/site/${r.key}`)).map((r) => ({ key: `saha/${r.key}`, label: r.title.replace(/\s*\(.*\)$/, ''), group: REG_GROUP[r.group] ?? (['beton', 'atik', 'hurda', 'tup', 'iklim', 'taseron', 'kira'].includes(r.key) ? 'Warehouse' : 'Site'), prefix: `/app/site/${r.key}`, tables: [r.table] })),
];
export const PMODS: PMod[] = L(PMOD_DEFS);
export const PGROUPS = L(Array.from(new Set(PMOD_DEFS.map((m) => m.group))));
export const modByKey = (k: string) => PMODS.find((m) => m.key === k);
/** Module a path belongs to: longest matching prefix. */
export function modOfPath(path: string): PMod | undefined {
  let best: PMod | undefined;
  for (const m of PMODS) {
    const hit = path === m.prefix || path.startsWith(m.prefix + '/') || path.startsWith(m.prefix + '?');
    if (hit && (!best || m.prefix.length > best.prefix.length)) best = m;
  }
  return best;
}

// ---- Field catalogue ----
export type PField = { key: string; label: string; table: string; type: string; sensitive?: boolean };
const SKIP = new Set(['id', 'created_at', 'updated_at', 'created_by', 'updated_by']);
const LABELS = L<Record<string, string>>({
  number: 'Number', title: 'Title', description: 'Description', status: 'Status', project_id: 'Project', vendor_id: 'Vendor / company', qty: 'Qty', unit: 'Unit',
  unit_price: 'Unit price', price: 'Price', amount: 'Amount', total: 'Total', currency: 'Currency', discount: 'Discount', vat_rate: 'VAT rate', notes: 'Notes',
  stock_code: 'Stock code', work_code: 'Work item (BOQ)', cost_code: 'Cost code', wps_code: 'WPS', budget_item: 'BLIO', required_date: 'Need date', due_date: 'Target date',
  delivery_date: 'Delivery date', promised_date: 'Promised date', incoterm: 'Delivery terms', payment_terms: 'Payment term', buyer_id: 'Buyer', requester_id: 'Requested by',
  warehouse_id: 'Store', location: 'Place', pallets: 'Pallet count', gate_arrived_at: 'Arrived at gate', gate_entered_at: 'Admitted', free_minutes: 'Free waiting',
  supply_risk: 'Supply risk', profit_impact: 'Profit impact', lead_weeks: 'Lead time (wk)', name: 'Name', code: 'Code', email: 'E-mail', phone: 'Phone', tax_no: 'Tax no.',
  iban: 'Bank account', address: 'Address', contact: 'Contact person', rating: 'Rating', entered_qty: 'Entered quantity', entered_unit: 'Entered unit', line_no: 'Item no.',
  rate: 'Rate / fee', planned_amount: 'Planned amount', actual_amount: 'Realised amount', budget: 'Budget', committed: 'Commitment', forecast: 'Forecast value', retention: 'Retention deduction',
  advance: 'Advance', invoice_no: 'Invoice no.', po_id: 'Purchase order', mr_id: 'Requisition', rfq_id: 'RFQ',
});
const SENSITIVE = /price|amount|total|rate|cost|budget|committed|forecast|retention|advance|discount|iban|tax_no|salary|payment/;
const human = (c: string) => LABELS[c] ?? c.replace(/_id$/, '').replace(/_/g, ' ').replace(/^./, (x) => x.toLocaleUpperCase(uiLocale()));

/** A module's field list: defined form fields + the other columns of its tables. */
export function fieldsOf(m: PMod, cols: { table_name: string; column_name: string; data_type: string }[]): PField[] {
  const out: PField[] = [];
  const seen = new Set<string>();
  const push = (f: PField) => { if (seen.has(f.key) || SKIP.has(f.key)) return; seen.add(f.key); out.push({ ...f, sensitive: SENSITIVE.test(f.key) }); };
  const reg = m.key.startsWith('saha/') ? REGS.find((r) => `saha/${r.key}` === m.key) : undefined;
  if (reg) { reg.fields.forEach((f) => push({ key: f.key, label: f.label, table: reg.table, type: f.type ?? (f.options || f.ref ? 'select' : 'text') })); if (reg.status) push({ key: reg.status.key, label: tx('Status'), table: reg.table, type: 'select' }); }
  if (m.key === 'anaveri') MASTERS.forEach((t) => t.fields.forEach((f) => push({ key: `${t.table}.${f.key}`, label: `${t.title} · ${f.label}`, table: t.table, type: f.type ?? 'text' })));
  for (const t of m.tables) for (const c of cols.filter((x) => x.table_name === t)) {
    const key = m.tables.length > 1 && t !== m.tables[0] ? `${t}.${c.column_name}` : c.column_name;
    if (m.key === 'anaveri') continue;
    push({ key, label: (m.tables.length > 1 && t !== m.tables[0] ? `${t.replace(/_/g, ' ')} · ` : '') + human(c.column_name), table: t, type: c.data_type });
  }
  return out;
}

// ---- Effective permission ----
export type Flags = Record<Act, boolean>;
const ALL: Flags = { view: true, create: true, edit: true, delete: true, approve: true, export: true };
const NONE: Flags = { view: false, create: false, edit: false, delete: false, approve: false, export: false };
export type Eff = {
  admin: boolean; restricted: boolean; roles: string[];
  mod: (k: string) => Flags; field: (m: string, f: string) => Acc; why: (m: string, f?: string) => string; can: (m: string, a: Act) => boolean;
};
type Data = { roles: string[]; mp: any[]; fp: any[]; ov: any[]; admin: boolean };

export function compute({ roles, mp, fp, ov, admin }: Data): Eff {
  const today = todayIst();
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
    // Each role narrows its own module permission with field rules; the widest among roles wins.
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
    if (admin) return tx('Admin account');
    if (!restricted) return tx('No role with restrictions → full access');
    if (key) {
      if (ovs.find((x) => x.module === m && x.field === key)) return tx('User exception');
      const r = fp.filter((x) => roles.includes(x.role_code) && x.module === m && x.field === key);
      if (r.length) return tx('Field rule: {rules}', { rules: r.map((x) => `${x.role_code}=${accLabel(x.access)}`).join(', ') });
      return tx('From module permission');
    }
    if (ovs.find((x) => x.module === m && !x.field)) return tx('User exception (module)');
    const r = myMp.filter((x) => x.module === m).map((x) => x.role_code);
    return r.length ? tx('Role: {roles}', { roles: r.join(', ') }) : tx('Not in any role');
  };
  return { admin, restricted, roles, mod, field, why, can: (m, a) => mod(m)[a] };
}

export async function loadEff(supabase: SupabaseClient, userId: string, accountRole: string): Promise<Eff> {
  const d = await shellData(supabase);
  if (d?.uid === userId) return compute({ roles: d.user_roles.map((r) => r.role_name), mp: d.module_perms, fp: d.field_perms, ov: d.overrides, admin: accountRole === 'admin' });
  const [{ data: ur }, { data: mp }, { data: fp }, { data: ov }] = await Promise.all([
    supabase.from('user_roles').select('role_name').eq('user_id', userId),
    supabase.from('role_module_perms').select('*'),
    supabase.from('role_field_perms').select('*'),
    supabase.from('user_perm_overrides').select('*').eq('user_id', userId),
  ]);
  return compute({ roles: (ur ?? []).map((r) => r.role_name), mp: mp ?? [], fp: fp ?? [], ov: ov ?? [], admin: accountRole === 'admin' });
}
