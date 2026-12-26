// The report menu of /app/reports: every report is a list (GridDef) over an rp_* view (migration 0111), so
// per-column filters, sorting, column chooser and Excel / CSV come with the common grid. Columns are in the
// order of the report's own sheet; a project column is added at the end where the sheet has none.
// `guess`: there was no sample sheet for the report, its columns are chosen from its name.
import type { Col, GridDef, Params } from './grid';
import { MR_STATUS, PO_STATUS, RFQ_STATUS, URGENCY, MAT_TYPE, PO_TYPE } from './grids';
import { L } from './tx';
import { todayIst } from './day';

export type ReportDef = GridDef & { group: ReportGroup; guess?: boolean };
export const REPORT_GROUPS = ['Cost', 'Requisition', 'Blanket agreement', 'RFQ', 'Purchase order', 'Shipment', 'Warehouse'] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];

type O = [string, string][];
const t = (key: string, label: string, more: Partial<Col> = {}): Col => ({ key, label, ...more });
const d = (key: string, label: string): Col => ({ key, label, type: 'date' });
const n = (key: string, label: string, digits = 3): Col => ({ key, label, type: 'num', digits });
const no = (key: string, label: string): Col => ({ key, label, type: 'num', digits: 0, plain: true });
const money = (key: string, label: string): Col => ({ ...n(key, label, 2), money: true });
const unitPrice = (key: string, label: string): Col => ({ ...n(key, label, 4), money: true });
const b = (key: string, label: string): Col => ({ key, label, type: 'bool' });
const s = (key: string, label: string, options: O): Col => ({ key, label, type: 'select', options });
const PRJ = t('project_code', 'Project Code');
const DOC_STATUS = MR_STATUS;
const CONTAINER_STATUS: O = [['on_way', 'On the way'], ['at_port', 'At port'], ['at_site', 'On site'], ['exported', 'Exported']];
const SHIP_STATUS: O = [['ready', 'Ready to ship'], ['on_way', 'On the way'], ['at_port', 'At port'], ['at_site', 'On site']];
const TXN: O = [['receipt', 'Goods receipt'], ['withdrawal', 'Material issue'], ['debit', 'Custody'], ['return', 'Return to warehouse'], ['transfer', 'Transfer'], ['vendor_return', 'Return to vendor'], ['adjust', 'Count adjustment'], ['project_in', 'Incoming from project']];
const UUID = /^[0-9a-f-]{36}$/;

/** The project chosen at the top of the report page. */
const byProject = (extra?: (q: any, sp: Params) => any, column = 'project_id') => (q: any, sp: Params) => {
  if (sp.prj && UUID.test(sp.prj)) q = column === 'project_ids' ? q.contains(column, [sp.prj]) : q.eq(column, sp.prj);
  return extra ? extra(q, sp) : q;
};

const defs: ReportDef[] = [];
// The older sheets give some values twice, once as a link and once as text ("MR #", "MR #"). The second one holds the same and is not drawn.
const once = (columns: Col[]) => columns.map((c, i) => (c.key.endsWith('_2') && columns.slice(0, i).some((x) => x.label === c.label) ? { ...c, hidden: true } : c));
function report(key: string, group: ReportGroup, title: string, source: string, sort: string, columns: Col[],
  more: { where?: (q: any, sp: Params) => any; base?: Record<string, string>; guess?: boolean; dir?: 'asc' | 'desc'; project?: 'project_ids' | false } = {}) {
  defs.push({ key: 'rp_' + key, group, title, source, columns: once(columns), defaultSort: sort, defaultDir: more.dir ?? 'asc', base: more.base, guess: more.guess,
    extra: more.project === false ? more.where : byProject(more.where, more.project ?? 'project_id') });
}

const poLink = { href: '/app/orders/{po_id}' };
const mrLink = { href: '/app/requisitions/{mr_id}' };

// ── Cost ──
const COST = [PRJ, t('name', 'Name'), t('description', 'Description'), money('total_cost', 'Total Cost'), t('currency', 'Currency Code')];
report('cost_all', 'Cost', 'Cost By Cost Code - All POs', 'rp_cost_code_all', 'name', COST);
report('cost_approved', 'Cost', 'Cost By Cost Code - Approved POs', 'rp_cost_code', 'name', COST, { base: { approved: 'true' } });
report('cost_open', 'Cost', 'Cost By Cost Code - Not Approved POs', 'rp_cost_code', 'name', COST, { base: { approved: 'false' } });

// ── Requisition ──
const approvals = (no: string, title: string, dateLabel: string): Col[] => [t('number', no), t('title', title), s('status', 'Status', DOC_STATUS), d('doc_date', dateLabel), d('ros_date', 'ROS Date'),
  s('urgency', 'Priority', URGENCY), b('is_approved', 'IsApproved'), t('role_name', 'Role Name'), t('approved_by', 'Approved By'), t('behalf_of', 'Behalf Of'), d('approved_on', 'Approved On'), PRJ];
report('mr_approvals', 'Requisition', 'MR Approvals Report', 'rp_mr_approvals', 'approved_on', approvals('MR #', 'Title', 'MR Date'), { where: (q) => q.not('approved_on', 'is', null), dir: 'desc' });
report('mr_flow', 'Requisition', 'MR Flow Chart Report', 'rp_mr_po', 'mr_number', [t('mr_number', 'MR #', mrLink), t('po_number', 'PO #', poLink), t('title', 'Title'), d('mr_date', 'MR Date'),
  t('originator', 'Originator'), t('buyer', 'Buyer'), d('po_date', 'PO Date'), t('transport_mode', 'Means of Transport'), d('etd', 'ETD'), d('atd', 'ATD'), d('ros_date', 'ROS Date'), t('remarks', 'Remarks'),
  d('mr_closure_date', 'MR Closure Date'), d('po_closure_date', 'PO Closure Date'), PRJ]);
const inquiry: Col[] = [PRJ, t('originator', 'Originator'), t('blio', 'B.L.I.O.'), t('mr_number', 'MR #', mrLink), t('mr_number_2', 'MR #'), s('mr_status', 'Status', MR_STATUS), n('mr_item_no', 'No', 2),
  d('mr_date', 'MR Date'), d('ros_date', 'ROS Date'), t('remarks', 'Remarks'), t('title', 'Title'), t('buyer', 'Buyer Name'), t('po_number', 'PO #', poLink), d('po_date', 'PO Date'), t('vendor_name', 'Vendor'),
  n('po_item_no', 'PO Line Item #', 2), t('stock_code', 'Stock Code'), t('cost_code', 'Cost Code'), t('description', 'Description'), n('mr_qty', 'MR Qty'), t('mr_unit', 'MR UoM'), n('po_qty', 'PO Qty'), t('po_unit', 'PO UoM'),
  n('received_qty', 'Received Qty.'), n('issued_qty', 'Iss.Qty.'), n('in_stock_qty', 'Stck.Qty'), t('reserve_unit', 'Rsrv. UoM'), n('off_received_qty', 'Official Rec. Qty.'), n('off_issued_qty', 'Official Issued Qty'),
  n('off_stock_qty', 'Official Stock Qty'), t('official_unit', 'Off. UoM'), b('blocked', 'Is Blocked?')];
report('mr_inquiry', 'Requisition', 'MR Item Inquiry', 'rp_mr_po', 'mr_number', inquiry);
report('mr_originators', 'Requisition', 'MR Originators Line Item Report', 'rp_mr_line', 'originator', [t('originator', 'Originator'), t('blio', 'BLIO'), t('mr_number', 'MR #', mrLink), t('mr_number_2', 'MR #'),
  n('item_no', 'Item #', 2), s('material_type', 'Material Type', MAT_TYPE), t('description', 'Description'), PRJ, t('buyer', 'Buyer'), n('qty', 'Qty'), t('unit', 'Unit'), t('item_notes', 'Notes'), d('ros_date', 'ROS Date')]);
report('mr_without_po', 'Requisition', 'MR Without PO Report', 'rp_mr_line', 'mr_number', [t('mr_number', 'MR #', mrLink), t('mr_number_2', 'MR #'), t('originator', 'Originator'), t('title', 'Title'),
  s('mr_status', 'Status', MR_STATUS), t('item_notes', 'Item Notes'), d('mr_date', 'Opening Date'), d('approved_date', 'Approved Date'), t('remarks', 'Remarks'), t('blio_user', 'BLIO User'), n('item_no', 'Item #', 2),
  t('buyer', 'Buyer'), t('description', 'Description'), n('qty', 'Quantity'), t('unit', 'Unit'), n('po_qty', 'PO Quantity'), n('remaining_qty', 'Remaining Quantity'), unitPrice('est_unit_price', 'Estimated Unit Price'),
  t('currency', 'Curr.'), d('ros_date', 'ROS Date'), t('stock_code', 'Stock Code'), t('subdivision', 'Subdivision'), t('cost_code', 'Cost Code'), s('material_type', 'Material Type', MAT_TYPE), t('tag_no', 'Tag'), PRJ],
  { where: (q) => q.eq('mr_status', 'approved').gt('remaining_qty', 0) });
const pending = (no: string, title: string, dateLabel: string): Col[] => [t('number', no), t('title', title), d('doc_date', dateLabel), d('ros_date', 'ROS Date'), s('urgency', 'Priority', URGENCY),
  t('pending_on', 'Pending On'), n('duration_days', 'Duration (Days)', 0), PRJ];
report('mr_pending', 'Requisition', 'Pending MR Report', 'rp_mr_pending', 'duration_days', pending('MR #', 'MR Title', 'MR Date'), { dir: 'desc' });
report('mr_without_rfq', 'Requisition', 'MRs Without Approved RFQ', 'rp_mr_rfq', 'mr_number', [t('mr_number', 'MR #'), t('mr_number_2', 'MR #'), n('item_no', 'Item #', 2), n('rev', 'RevNo', 0), n('qty', 'Quantity'),
  n('po_qty', 'In PO Quantity'), t('unit', 'Unit'), t('originator', 'MR Originator'), t('blio', 'B.L.I.O.'), t('buyer', 'Buyer'), t('title', 'Title'), s('mr_status', 'MR Status', MR_STATUS), d('mr_date', 'Opening Date'),
  d('status_change_date', 'Status Change Date'), t('description', 'Description'), t('rfq_number', 'RFQ #'), s('rfq_status', 'RFQ Status', RFQ_STATUS), d('rfq_date', 'Opening Date'), PRJ]);

// ── Blanket agreement ──
report('ba_with_mr', 'Blanket agreement', 'BA With MR Report', 'rp_ba_lines', 'ba_number', [n('item_no', '#', 2), t('ba_number', 'BA #'), t('mr_number', 'MR #'), t('description', 'Description'), t('vendor_name', 'Vendor Name'),
  n('qty', 'Quantity'), unitPrice('unit_price', 'Unit Price'), t('currency', 'Curr.'), PRJ], { base: { has_mr: 'true' } });
report('ba_without_mr', 'Blanket agreement', 'BA Without MR Report', 'rp_ba_lines', 'ba_number', [n('item_no', '#', 2), t('ba_number', 'BA #'), t('vendor_name', 'Vendor Name'), t('description', 'Description'), n('qty', 'Quantity'),
  unitPrice('unit_price', 'Unit Price'), t('unit', 'Unit'), t('currency', 'Curr.'), t('brand', 'Brand'), t('model', 'Model'), PRJ], { base: { has_mr: 'false' } });

// ── RFQ ──
report('rfq_tracking', 'RFQ', 'RFQ Tracking Report', 'rp_rfq', 'opening_date', [t('number', 'RFQ #', { href: '/app/rfq/{id}' }), t('number_2', 'RFQ #'), t('title', 'Title'), s('status', 'Status', RFQ_STATUS),
  d('status_change_date', 'Status Change Date'), b('competitive', 'Competitive RFQ'), d('opening_date', 'Opening Date'), t('originator', 'Originator'), t('eauction_no', 'EAuction No'), d('bid_due_date', 'Bid Due Date'),
  n('invited', 'Invited', 0), n('bidders', 'Bidders', 0), n('success_pct', 'Success %', 1), n('first_second_pct', 'First/Second Ratio %', 1), n('in_po_pct', 'In PO Percentage %', 1), PRJ], { dir: 'desc' });
report('rfq_bid', 'RFQ', 'Competitive RFQ Bid Analysis Report', 'rp_bid', 'rfq_number', [t('rfq_number', 'RFQ NO'), n('item_no', 'Item #', 2), t('description', 'Description'), t('vendor_name', 'Vendor Name'), n('qty', 'Qty'),
  t('unit', 'Unit'), t('currency', 'Currency Code'), unitPrice('start_price', 'Start Price'), unitPrice('end_price', 'End Price'), PRJ]);
report('rfq_vendor_suggest', 'RFQ', 'Vendor Suggest Report', 'rp_vendor_suggest', 'category_code', [t('category_code', 'Category Code'), t('category_name', 'Category Description'), t('vendor_name', 'Vendor Name'),
  t('vendor_no', 'Vendor ID'), t('country', 'Country'), t('city', 'City Name'), n('avg_rating', 'Avg Rating', 2)], { project: false,
  // Parameters of the report form; a ticked NULL box leaves that parameter out.
  where: (q, sp) => {
    const like = (col: string, v?: string) => { const x = v?.trim(); if (x && x !== 'null') q = q.ilike(col, `%${x}%`); };
    like('category_code', sp.p_code); like('category_name', sp.p_name); like('vendor_name', sp.p_vendor);
    if (sp.city_null !== '1') like('city', sp.p_city);
    if (sp.country_null !== '1') like('country', sp.p_country);
    return q;
  } });

// ── Purchase order ──
report('po_pending_total', 'Purchase order', 'Pending MRs/POs With Total', 'rp_pending_mr_po', 'doc_date', [s('doc_kind', 'Document', [['MR', 'MR'], ['PO', 'PO']]), t('number', 'No.'), t('title', 'Title'), s('status', 'Status', PO_STATUS),
  d('doc_date', 'Date'), t('vendor_name', 'Vendor'), money('total', 'Total'), t('currency', 'Curr.'), PRJ], { guess: true });
report('po_approval_pending', 'Purchase order', 'PO Approval Pending Report', 'rp_po_pending', 'duration_days', pending('PO #', 'PO Title', 'PO Date'), { dir: 'desc' });
report('po_approvals', 'Purchase order', 'PO Approval Report', 'rp_po_approvals', 'approved_on', approvals('PO #', 'PO Title', 'PO Date').map((c) => (c.key === 'status' ? s('status', 'Status', PO_STATUS) : c)),
  { where: (q) => q.not('approved_on', 'is', null), dir: 'desc' });
report('po_line_payments', 'Purchase order', 'PO Line Item Payments Report', 'rp_po_invoice', 'po_number', [t('po_number', 'PO #'), t('po_title', 'PO Title'), t('vendor_name', 'Vendor'), n('item_no', 'Item #', 2),
  t('description', 'PO Item Description'), t('invoice_no', 'Invoice #'), d('invoice_date', 'Invoice Date'), n('invoiced_qty', 'Qty'), unitPrice('unit_price', 'Unit Price'), money('amount', 'Amount'), t('currency', 'Curr.'),
  t('invoice_status', 'Status'), d('due_date', 'Due Date'), d('paid_date', 'Payment Date'), PRJ], { guess: true });
report('po_priced', 'Purchase order', 'PO Line Items Priced Report', 'rp_po_line', 'po_number', [t('stock_code', 'Stock Code'), t('po_number', 'PO #', poLink), s('po_type', 'PO Type', PO_TYPE), t('po_type_class', 'PO Type Class'),
  t('po_title', 'PO Title'), d('po_date', 'PO Date'), t('vendor_name', 'Vendor'), s('po_status', 'Status', PO_STATUS), t('manufacturer', 'Manufacturer'), t('buyer', 'Buyer'), t('cost_code', 'PO Cost Code'), n('item_no', 'Item #', 2),
  t('description', 'PO Item Description'), t('stock_status', 'Stock Status'), t('transport_mode', 'Transportation Method'), n('mr_qty', 'MR Qty.'), t('mr_unit', 'MR UoM'), t('mr_currency', 'MR Est. Curr.'), money('mr_est_total', 'MR Est. Tot. Price'),
  t('category_code', 'Category Code'), t('category_name', 'Category Code Name'), n('qty', 'Qty'), t('unit', 'PO Unit'), n('received_qty', 'Received Qty.'), t('phys_unit', 'Phys. UoM'), n('off_received_qty', 'Official Rec. Qty.'), t('official_unit', 'Official Unit'),
  t('currency', 'Curr.'), unitPrice('unit_price', 'Unit Price'), money('total_price', 'Total Price'), n('vat_pct', 'VAT %', 2), money('vat_total', 'VAT Total'), money('total_with_vat', 'Total Price (With VAT)'),
  n('invoiced_qty', 'Tot. Inv. Qty.'), money('invoiced_amount', 'Tot. Inv. Price'), t('invoice_currency', 'Invoice Currency'), t('schedule_b', 'Schedule-B'), PRJ]);
report('po_receipts', 'Purchase order', 'PO Line Items With Receipt Total Report', 'rp_move', 'po_number', [PRJ, t('po_number', 'PO Identifier'), n('po_item_no', 'PO Item #', 2), t('description', 'PO Item Description'),
  d('doc_date', 'Receipt Date'), t('delivery_note_no', 'Delivery Note No'), n('abs_qty', 'Rcpt. Qty'), t('unit', 'Rsrv. UoM'), n('off_qty', 'Official qty'), t('official_unit', 'Off. UoM')],
  { base: { doc_type: 'receipt' }, where: (q) => q.not('po_line_id', 'is', null) });
report('po_payments', 'Purchase order', 'PO Payments Report', 'rp_po_payment', 'paid_on', [t('po_number', 'PO #'), t('po_title', 'PO Title'), t('vendor_name', 'Vendor'), t('invoice_no', 'Invoice #'), d('invoice_date', 'Invoice Date'),
  d('paid_on', 'Payment Date'), money('amount', 'Payment Amount'), t('currency', 'Curr.'), t('note', 'Note'), PRJ], { guess: true, dir: 'desc' });
report('po_short', 'Purchase order', 'PO Short Report', 'rp_po', 'po_number', [t('po_number', 'PO #', { href: '/app/orders/{id}' }), n('po_rev', 'RevNo', 0), n('release_no', 'Release No', 0), t('budget_item', 'B.L.I.O.'), d('po_date', 'PO Date'),
  t('po_title', 'PO Title'), t('vendor_name', 'Vendor'), t('vendor_country', 'Vendor Country'), s('po_status', 'PO Status', PO_STATUS), money('po_amount', 'PO Amount'), money('grand_total', 'Grand Total'), t('currency', 'PO Curr.'),
  money('po_amount_project', 'PO Amount In Proj.Curr.'), money('grand_total_project', 'Grand Total In Proj.Curr.'), t('project_currency', 'Proj. Curr.'), n('received_pct', 'Rec. %', 1), PRJ]);
report('po_sc', 'Purchase order', 'PO S/C Report', 'rp_po', 'po_number', [t('mr_numbers', 'MRs'), t('po_number', 'PO #', { href: '/app/orders/{id}' }), d('approved_date', 'Approved Date'), t('po_title', 'PO Title'), t('vendor_name', 'Vendor'),
  t('currency', 'Curr.'), money('po_amount', 'PO Item Tot. Amount'), money('grand_total', 'Grand Total'), d('po_date', 'PO Date'), money('payment_amount', 'Payment Amount'), d('payment_date', 'Payment Date'), PRJ],
  { where: (q) => q.in('po_type', ['SC', 'SO']) });
report('po_reserve_priced', 'Purchase order', 'PO Reserve Item Priced Report', 'rp_reserve', 'inv_no', [no('inv_no', 'Reserve'), t('stock_code', 'Stock Code'), t('material_type', 'Material Type'), t('classification_1', 'Classification #1'),
  t('classification_2', 'Classification #2'), t('description', 'Desc.'), t('po_number', 'PO #', poLink), t('po_title', 'PO Title'), d('po_date', 'PO Date'), t('cost_code', 'PO Cost Code'), n('po_item_no', 'PO Item #', 2), t('vendor_name', 'Vendor'),
  t('manufacturer', 'Manufacturer'), n('mr_qty', 'MR Qty.'), t('mr_unit', 'MR UoM'), n('po_qty', 'PO Qty'), t('po_unit', 'PO UoM'), n('reserve_qty', 'Reserve Qty.'), n('received_qty', 'Received Qty.'), n('issued_qty', 'Iss.Qty.'), n('returned_qty', 'Ret. Qty.'),
  n('in_stock_qty', 'InStock Qty.'), t('unit', 'Rsrv. UoM'), n('official_qty', 'Official Q-ty'), n('off_received_qty', 'Official Rec. Qty.'), n('off_issued_qty', 'Official Issued Qty'), n('off_returned_qty', 'Off. Returned Qty.'),
  n('off_stock_qty', 'Official Stock Qty'), t('official_unit', 'Off. UoM'), t('currency', 'Curr.'), unitPrice('unit_price', 'Unit Price'), money('reserve_amount', 'Resrv. Amnt.'), money('received_amount', 'Received Amnt.'), money('issued_amount', 'Issued Amount'),
  money('stock_amount', 'Stock Amount'), PRJ], { where: (q) => q.not('item_id', 'is', null) });
const commitment = [t('vendor_name', 'Vendor Name'), t('po_number', 'PONo', { href: '/app/orders/{id}' }), n('release_no', 'Rel.', 0), d('po_date', 'Opening Date'), s('po_status', 'Status', PO_STATUS), t('material_types', 'Material Permenancy'),
  money('po_amount', 'PO Total'), money('grand_total', 'PO Grand Total'), t('currency', 'PO Currency'), money('received_total', 'Received Total'), t('reserve_currency', 'Reserve Currency'), t('vendor_city', 'City'), t('vendor_country', 'Country'), PRJ];
report('po_commitment', 'Purchase order', 'PO Vendor Commitment Report', 'rp_po', 'vendor_name', commitment);
report('po_commitment_total', 'Purchase order', 'PO Vendor Commitment Total Report', 'rp_vendor_commitment_total', 'vendor_name', [t('vendor_name', 'Vendor Name'), n('po_count', 'PO Count', 0), money('po_total', 'PO Total'),
  money('grand_total', 'PO Grand Total'), t('currency', 'PO Currency'), money('received_total', 'Received Total'), PRJ], { guess: true });
report('po_buyout_data', 'Purchase order', 'PO Data for Buyout Report', 'rp_po_cost_code', 'po_number', [t('po_number', 'PO #'), d('po_date', 'PO Date'), t('po_title', 'PO Title'), t('cost_code', 'Cost Code'), t('cost_code_description', 'Cost Code Description'),
  money('usd_amount', 'CC Amount ($)'), t('vendor_name', 'Vendor'), t('vendor_address', 'Street Address'), t('vendor_state', 'State/Province'), t('vendor_zip', 'Zip Code'), t('vendor_city', 'City'), t('vendor_country', 'Country'),
  t('note_1', 'Note 1'), t('note_2', 'Note 2'), b('is_closed', 'Is Closed'), PRJ]);
report('po_log', 'Purchase order', 'PO Log Report', 'rp_ship_line', 'po_number', [t('po_number', 'PO #', poLink), d('po_etd', 'PO ETD'), d('ros_date', 'ROS Date'), t('scn', 'SCN'), t('voyage_name', 'Voyage #'), t('description', 'Item Desc.'),
  t('vendor_name', 'Vendor'), n('item_no', 'Line Item #', 2), unitPrice('unit_price', 'Unit Price'), t('currency', 'Curr.'), t('unit', 'Unit'), n('qty', 'PO Quantity'), money('total_price', 'Line Item Total PO Value'), n('shipped_ratio', 'Shipped Ratio', 1),
  money('shipped_total_amount', 'Shipped Total Amount'), t('po_originator', 'PO Originator'), t('cost_code', 'Cost Code'), t('mr_number', 'MR #'), n('shipped_qty', 'Shipped Quantity'), n('total_shipped_qty', 'Total Shipped Qty'), n('balance_qty', 'Qty Balance'),
  money('shipped_amount', 'Shipped Amount'), t('po_title', 'PO Title'), t('origin_country', 'Origin Country'), t('origin_city', 'Origin City'), t('transport_mode', 'Means of Transport'), t('vehicle_info', 'Vehicle'), d('etd', 'ETD'), d('atd', 'ATD'),
  d('eta_port', 'ETA Port'), d('ata_port', 'ATA Port'), d('eta', 'ETA Jobsite'), d('ata', 'ATA Jobsite'), d('ata_2', 'ATA'), t('remarks', 'Remarks'), t('imp_no', 'IMP No'), t('container_no', 'ContainerNo'), t('container_content', 'Container Content'),
  n('container_weight', 'Container Weight'), d('container_ata_port', 'Container ATA Port'), n('container_allowance', 'Container Allowance', 0), t('container_type', 'Container Type'), t('container_size', 'Container Size'),
  d('container_export_date', 'Container Export Date'), s('container_status', 'Container Status', CONTAINER_STATUS), PRJ]);
report('po_commitment_summary', 'Purchase order', 'PO Total Commitment Summary Report', 'rp_commitment_summary', 'division', [t('division', 'Division'), t('material_type', 'Material Permanency'), s('po_status', 'Status', PO_STATUS),
  t('def_currency', 'Def. Curr.'), money('po_total', 'POTotal'), money('po_grand_total', 'POGrand Total'), PRJ]);
report('po_item_buyout', 'Purchase order', 'PO Line Item Buyout Report', 'rp_po_line', 'po_number', [t('po_number', 'PO #', poLink), t('project_code', 'Project'), t('cost_code', 'Cost Code'), d('po_date', 'PO Date'), t('vendor_name', 'Vendor'), n('item_no', 'Item #', 2),
  t('description', 'Item Desc.'), n('qty', 'Qty'), t('unit', 'Unit'), unitPrice('unit_price', 'Unit Price'), money('total_price', 'Orig. Amount'), t('currency', 'Curr.'), n('usd_rate', 'Ex. Rate', 6), money('usd_amount', 'Amount In (USD)'), t('mr_originator', 'Originator'), s('po_status', 'PO Status', PO_STATUS)]);
report('po_spool', 'Purchase order', 'PO Spool Tracking Report', 'rp_spool', 'po_number', [t('po_number', 'PO #'), t('supplier_part_no', 'Supp. Part No'), t('description', 'PO Item Description'), t('system_code', 'System Code (Paint Code)'), t('spool_type', 'Type'), t('material_info', 'Material'),
  n('qty', 'PO Quantity'), t('unit', 'PO Item UoM'), t('tag_no', 'Tag #'), t('drawing_no', 'Drawing #'), t('voyage_name', 'Voyage #'), t('scn', 'SCN'), n('pack_item_no', 'Pack Item #', 2), n('pack_item_qty', 'Pack Item Quantity'), t('pack_item_unit', 'Pack Item UoM'),
  t('pack_item_description', 'Pack Item Desc.'), t('manufacturer', 'Manufacturer'), t('tag_no_2', 'Tag'), t('drawing_no_2', 'Drawing #'), n('weight_coef', 'W.Coeff.', 4), t('size_info', 'Size'), t('size_2', 'Size #2'), t('group_info', 'Group Info'),
  t('ref_1', 'Ref #1'), t('ref_2', 'Ref #2'), t('ref_3', 'Ref #3'), t('ref_4', 'Ref #4'), d('eta', 'ETA'), d('ata', 'ATA'), PRJ]);
const lineCols: Col[] = [PRJ, t('po_number', 'PO #', poLink), t('po_title', 'PO Title'), d('po_date', 'PO Date'), t('vendor_name', 'Vendor'), n('item_no', 'Item #', 2), t('description', 'PO Item Description'), t('stock_code', 'Stock Code'),
  t('cost_code', 'PO Cost Code'), n('qty', 'Qty'), t('unit', 'PO Unit'), unitPrice('unit_price', 'Unit Price'), money('total_price', 'Total Price'), t('currency', 'Curr.')];
report('po_without_receipt', 'Purchase order', 'PO without Receipt', 'rp_po_line', 'po_number', [...lineCols, d('ros_date', 'ROS Date'), t('buyer', 'Buyer')], { guess: true, where: (q) => q.eq('po_status', 'approved').eq('received_qty', 0) });
report('po_item_warehouse', 'Purchase order', 'PO Item Warehouse Status With UOSD', 'rp_reserve', 'po_number', [PRJ, no('inv_no', 'Resrv.#'), t('mr_number', 'MR #'), t('mr_number_2', 'MR #'), n('mr_item_no', 'MR Item #', 2), t('po_number', 'PO #', poLink), t('po_title', 'PO Title'),
  d('po_date', 'PO Date'), n('po_item_no', 'PO Item #', 2), t('po_description', 'PO Item Description'), t('cost_code', 'PO Cost Code'), t('stock_code', 'Stock Code'), t('drawing_no', 'PO LI Drawing No'), d('ros_date', 'PO LI ROS Date'), t('material_type', 'Material Type Name'),
  t('supplier_part_no', 'Supp. Part No'), n('initial_supply_days', 'Initial Supply Duration', 0), n('current_supply_days', 'Current Supply Duration', 0), n('mr_qty', 'MR Qty.'), t('mr_unit', 'MR UoM'), n('po_qty', 'PO Quantity'), t('po_unit', 'PO Unit'), t('size_info', 'Size'),
  n('reserve_qty', 'Reserve Qty.'), n('received_qty', 'Rcpt. Qty.'), n('issued_qty', 'Iss.Qty.'), n('in_stock_qty', 'InStock Qty.'), n('returned_qty', 'Ret. Qty.'), t('unit', 'Phys. UoM'), n('official_qty', 'Official Q-ty'), n('off_received_qty', 'Official Rec. Qty.'),
  n('off_issued_qty', 'Official Issued Qty'), n('off_stock_qty', 'Off. InStock Q-ty'), t('official_unit', 'Off. UoM'), n('unsatisfactory_qty', 'Unsatisfactory'), n('over_qty', 'Over'), n('short_qty', 'Short'), n('damaged_qty', 'Damaged')], { where: (q) => q.not('po_line_id', 'is', null) });
report('po_main', 'Purchase order', 'PO Main Report', 'rp_po', 'po_number', [PRJ, t('po_number', 'PO #', { href: '/app/orders/{id}' }), n('po_rev', 'RevNo', 0), s('po_type', 'PO Type', PO_TYPE), t('po_title', 'PO Title'), t('vendor_name', 'Vendor'), s('po_status', 'Status', PO_STATUS),
  d('po_date', 'PO Date'), d('approved_date', 'Approved Date'), t('po_originator', 'PO Originator'), money('po_amount', 'PO Amount'), money('grand_total', 'Grand Total'), t('currency', 'Curr.')], { guess: true });
const approvedSince = (q: any) => q.in('po_status', ['approved', 'closed']).gte('po_date', `${Number(todayIst().slice(0, 4)) - 5}-${todayIst().slice(5, 10).replace('02-29', '02-28')}`);
report('po_last5', 'Purchase order', 'PO Line Item Approved Last 5 Years', 'rp_po_line', 'po_date', lineCols, { guess: true, where: approvedSince, dir: 'desc' });
report('po_last5_summary', 'Purchase order', 'PO Line Item Approved Summary Report Last 5 Years', 'rp_po_last5_summary', 'po_year', [no('po_year', 'Year'), t('stock_code', 'Stock Code'), t('description', 'Description'), n('line_count', 'Line Count', 0),
  n('qty', 'Qty'), t('unit', 'Unit'), unitPrice('avg_unit_price', 'Average Unit Price'), money('total_price', 'Total Price'), t('currency', 'Curr.'), PRJ], { guess: true, dir: 'desc' });
report('po_pending_cost', 'Purchase order', 'Pending POs by Cost Code', 'rp_po_cost_code', 'cost_code', [t('cost_code', 'Cost Code'), t('cost_code_description', 'Cost Code Description'), t('po_number', 'PO #'), t('po_title', 'PO Title'), t('vendor_name', 'Vendor'),
  s('po_status', 'Status', PO_STATUS), d('po_date', 'PO Date'), money('amount', 'Amount'), t('currency', 'Curr.'), PRJ], { guess: true, where: (q) => q.in('po_status', ['draft', 'waiting']) });

// ── Shipment ──
const containers = [PRJ, t('scn', 'SCN'), t('consignment_number', 'Consignment Number'), t('voyage_name', 'Voyage'), t('container_no', 'ContainerNo'), t('content', 'Content'), d('ata_port', 'ATA Port'), t('vehicle_info', 'Vehicle Info'), t('transport_mode', 'Means of Transport'),
  t('container_type', 'Container Type'), n('allowance_days', 'Allowance (days)', 0), s('container_status', 'Container Status', CONTAINER_STATUS), d('export_date', 'Export Date'), d('atd', 'ATD'), d('ata', 'ATA Jobsite'), t('shipment_type', 'Shipment Type')];
report('ship_containers', 'Shipment', 'All Containers', 'rp_container', 'container_no', containers, { project: 'project_ids' });
const shipments: Col[] = [PRJ, t('scn', 'SCN', { href: '/app/shipments/{id}' }), t('consignment_number', 'Consignment #'), t('vehicle_info', 'Vehicle Info'), t('voyage_name', 'Voyage'), d('scn_date', 'SCN Date'), t('po_number', 'PO #'), t('description', 'Description'), t('vendor_name', 'Vendor'),
  t('contract_split', 'Contract Split'), t('incoterms', 'Incoterms'), t('origin_country', 'Origin Country'), t('transport_mode', 'Means of Transport'), n('gross_weight', 'Gross W.'), t('weight_unit', 'Gross W. Unit'), d('etd', 'ETD'), d('atd', 'ATD'), d('eta_port', 'ETA Port'), d('ata_port', 'ATA Port'),
  d('eta', 'ETA'), d('ata', 'ATA'), t('package_numbers', 'Package Numbers'), t('container_numbers', 'Container Numbers'), t('shipment_type', 'Shipment Type'), t('from_place', 'From'), t('to_place', 'To')];
const inStatus = (key: string, title: string, status: string) => report(key, 'Shipment', title, 'rp_shipment', 'scn', shipments, { base: { status } });
inStatus('ship_at_port', 'At The Port', 'at_port');
inStatus('ship_at_site', 'At The Site', 'at_site');
report('ship_site_containers', 'Shipment', 'At The Site Containers', 'rp_container', 'container_no', containers, { project: 'project_ids', base: { container_status: 'at_site' } });
inStatus('ship_on_way', 'On The Way', 'on_way');
inStatus('ship_ready', 'Ready To Ship', 'ready');
report('ship_status', 'Shipment', 'Status Report', 'rp_shipment', 'scn', [...shipments.slice(0, 2), s('status', 'Status', SHIP_STATUS), ...shipments.slice(2)], { guess: true });
report('ship_to_export', 'Shipment', 'To Be Exported Containers', 'rp_container', 'container_no', containers, { project: 'project_ids', guess: true, where: (q) => q.eq('ownership', 'carrier').is('export_date', null) });
const withScn: Col[] = [t('project_code', 'Project'), t('po_number', 'PO #', poLink), n('po_rev', 'PO Rev. No', 0), d('po_etd', 'PO ETD'), d('ros_date', 'PO ROS'), t('scn', 'SCN'), t('description', 'Item Description'), t('vendor_name', 'Vendor'), t('voyage_name', 'Voyage #'), n('item_no', 'Line Item #', 2),
  unitPrice('unit_price', 'Unit Price'), t('currency', 'Currency'), t('unit', 'Unit'), n('qty', 'PO Qty'), money('total_price', 'PO Total Amount'), n('shipped_ratio', 'Shipped Ratio', 1), money('shipped_total_amount', 'Shipped Total Amount'), t('cost_code', 'Cost Code'), t('mr_number', 'MR #'), t('mr_number_2', 'MR #'),
  n('mr_rev', 'MR Rev No', 0), n('shipped_qty', 'Shipped Quantity'), n('balance_qty', 'Qty Balance'), money('shipped_amount', 'Shipped Amount'), t('po_title', 'PO Title'), t('origin_country', 'Origin Country'), t('origin_city', 'Origin City'), t('transport_mode', 'Means of Trn.'), t('vehicle_info', 'Vehicle'),
  d('etd', 'ETD'), d('atd', 'ATD'), d('eta_port', 'ETA Port'), d('ata_port', 'ATA Port'), d('eta', 'ETA Jobsite'), d('ata', 'ATA Jobsite'), t('remarks', 'Remarks')];
report('ship_scn', 'Shipment', 'Search With SCN', 'rp_ship_line', 'scn', withScn, { where: (q) => q.not('shipment_id', 'is', null) });
report('ship_ratio', 'Shipment', 'Shipment Ratio', 'rp_po', 'po_number', [t('po_number', 'PO NO', { href: '/app/orders/{id}' }), PRJ, d('po_etd', 'PO ETD'), t('vendor_name', 'Vendor'), t('po_title', 'PO Title'), n('shipped_pct', 'Shipped Ratio (USD) %', 1), t('po_originator', 'Originator'),
  d('po_closure_date', 'PO Closure Date'), money('po_amount', 'PO Amount'), t('currency', 'Original Currency')]);
report('ship_statistics', 'Shipment', 'Shipment Statistics', 'rp_ship_stats', 'project_code', [n('ready_count', 'ReadyToShip', 0), n('on_way_count', 'OnTheWay', 0), n('at_port_count', 'AtThePort', 0), n('at_site_count', 'AtTheSite', 0), t('project_id', 'ProjectID'), t('project_code', 'ProjectCode')]);
report('ship_po_priced', 'Shipment', 'Shipment PO Priced', 'rp_ship_line', 'po_number', [t('po_number', 'PO #', poLink), t('scn', 'SCN'), t('voyage_name', 'Voyage #'), t('container_no', 'ContainerNo'), t('description', 'Item Desc.'), PRJ, t('vendor_name', 'Vendor'), t('schedule_b', 'Schedule-B'), t('eccn', 'ECCN-xxx'),
  n('item_no', 'Item #', 2), unitPrice('unit_price', 'Unit Price'), t('currency', 'Currency Code'), t('unit', 'UoM'), n('qty', 'PO Qty'), n('total_shipped_qty', 'Shipped Quantity'), money('total_price', 'Item Amount'), n('shipped_qty', 'SCN Qty'), t('buyer', 'Buyer'), t('po_title', 'PO Title'), t('scn_remarks', 'SCN Remarks')],
  { where: (q) => q.not('shipment_id', 'is', null) });
report('ship_total', 'Shipment', 'Shipment Total Price Summary', 'rp_ship_total', 'scn', [t('container_no', 'Container'), t('scn', 'SCN'), t('description', 'Description'), t('vendor_name', 'Vendor'), money('total_value', 'Total SCN Value'), t('currency', 'Curr.'), t('vehicle_info', 'Vehicle'), t('waybill_no', 'Waybill Number'), PRJ]);

// ── Warehouse ──
report('wh_below_min', 'Warehouse', 'Exceeded Min. Stock Quantities Report', 'rp_below_min', 'stock_code', [no('inv_no', 'Reserve ID'), t('stock_code', 'Stock Code'), PRJ, t('description', 'Description'), n('received_qty', 'Rec. Qty.'), n('reserve_qty', 'Qty'), t('unit', 'UoM'), n('withdrawn_qty', 'Withdrawn Qty.'), n('in_stock_qty', 'InStock Qty.'),
  n('off_received_qty', 'Official Rec. Qty.'), n('official_qty', 'Official Q-ty'), t('official_unit', 'Off. UoM'), n('off_withdrawn_qty', 'Off. Withdr. Qty'), n('off_stock_qty', 'Off. InStock Q-ty'), n('min_qty', 'Min. Stock Qty.'), t('mr_blio', 'B.L.I.O.')]);
report('wh_general', 'Warehouse', 'General Stock Report', 'rp_stock_general', 'stock_code', [t('stock_code', 'Stock Code'), PRJ, t('description', 'Description'), n('received_qty', 'Tot.Rec.Qty'), n('issued_qty', 'Iss.Qty.'), n('in_stock_qty', 'Stck.Qty'), t('unit', 'Rsrv. UoM'), n('off_received_qty', 'Off. Tot. Rec. Qty.'), n('off_issued_qty', 'Official Issued Qty'), n('off_stock_qty', 'Official Stock Qty'), t('official_unit', 'Off.Rsrv.UoM'), t('official_unit_alias', 'Official Unit 2 Alias')]);
report('wh_general_priced', 'Warehouse', 'General Stock Report - Priced', 'rp_stock_priced', 'stock_code', [t('stock_code', 'Stock Code'), PRJ, t('description', 'Description'), n('received_qty', 'Tot.Rec.'), n('issued_qty', 'Iss.Qty.'), n('in_stock_qty', 'Stck.Qty'), t('unit', 'Rsrv. UoM'), money('received_amount', 'Tot. Rec. Amount'), money('issued_amount', 'Issued Amount'), money('stock_amount', 'Stock Amount'), t('currency', 'Currency Code')]);
report('wh_delivery', 'Warehouse', 'Material Delivery', 'rp_move', 'doc_date', [d('doc_date', 'Receive Date'), t('mr_number', 'MR No.'), t('po_number', 'PO No.'), d('mr_date', 'MR Date'), d('po_date', 'PO Date'), t('number', 'Receipt No', { href: '/app/warehouse/{doc_id}' }), no('inv_no', 'Reserve ID'), t('material_type', 'Material Type'), t('classification_1', 'Classification #1'), t('classification_2', 'Classification #2'), t('description', 'Description'),
  n('mr_qty', 'MR Qty'), t('mr_unit', 'MR UoM'), n('reserve_qty', 'Reserve Qty.'), n('total_received_qty', 'Tot.Rec.Qty'), n('qty', 'Received Qty.'), n('unreceived_qty', 'UnRecv. Q-ty'), t('unit', 'UoM'), n('off_reserve_qty', 'Resrv. Off. Q-ty'), n('off_total_received_qty', 'Off. Tot. Rec. Qty.'), n('off_qty', 'Official Rec. Qty.'), n('off_unreceived_qty', 'Off. UnRecv. Q-ty'), t('official_unit', 'Off. UoM'),
  PRJ, t('stock_code', 'Stock Code'), t('cost_code', 'Cost Code'), t('currency', 'Currency'), unitPrice('unit_price', 'Unit Price'), money('amount', 'Total Amount'), t('buyer', 'Buyer'), t('mr_originator', 'MR Originator'), t('mr_title', 'Title'), t('mr_remarks', 'Remarks'), t('mr_blio', 'B.L.I.O.'), t('manufacturer', 'Manufacturer'), t('delivery_note_no', 'Delivery Note'), t('invoice_no', 'Invoice #'), t('supplier_name', 'Supplier'), t('section', 'Section'), t('doc_notes', 'Receipt Note'), t('line_notes', 'Receipt Item Note'), t('po_line_id', 'POLine ID'), t('received_by', 'Received By'), t('location_code', 'Location'), t('warehouse_name', 'Warehouse Name')],
  { base: { doc_type: 'receipt' }, dir: 'desc' });
report('wh_min', 'Warehouse', 'Min. Stock Quantities Report', 'rp_min_stock', 'stock_code', [no('inv_no', 'Reserve ID'), PRJ, t('stock_code', 'Stock Code'), t('description', 'Description'), n('off_min_qty', 'Off.MinStockQty'), t('official_unit', 'Off. UoM'), n('off_stock_qty', 'Off. InStock Q-ty'), n('in_stock_qty', 'Phys. In Stock Qty'), t('unit', 'Phys. UoM'), t('warehouse_code', 'Warehouse'), t('location_code', 'Location')]);
report('wh_mr_inquiry', 'Warehouse', 'MR Item Inquiry', 'rp_mr_po', 'mr_number', inquiry);
const vendorStock = (tot: string): Col[] => [t('vendor_name', 'Vendor Name'), PRJ, t('stock_code', 'Stock Code'), t('description', 'Description'), n('po_qty', 'PO Qty'), t('po_unit', 'PO Unit'), n('po_received_qty', 'PO Rec. Qty.'), n('direct_received_qty', 'Dir. Rec. Qty.'), n('received_qty', tot), n('issued_qty', 'Iss.Qty.'), n('in_stock_qty', 'Stck.Qty'), t('unit', 'Rsrv. UoM'), n('off_received_qty', 'Off. Tot. Rec. Qty.'), n('off_issued_qty', 'Official Issued Qty'), n('off_stock_qty', 'Official Stock Qty'), t('official_unit', 'Off.Rsrv.UoM')];
report('wh_vendor_stock', 'Warehouse', 'Quantities by Vendor and Stock Code', 'rp_vendor_stock', 'vendor_name', vendorStock('Tot.Rec.Qty'));
report('wh_slow', 'Warehouse', 'Slow Moving Item Report', 'rp_slow_total', 'warehouse_name', [t('warehouse_name', 'Warehouse Name'), money('total_amount', 'Total Amount'), t('currency', 'Currency Code'), PRJ]);
report('wh_stock_card', 'Warehouse', 'Stock Card', 'rp_stock_card', 'stock_code', [t('project_code', 'Project'), t('stock_code', 'Stock Code'), t('description', 'Description'), t('unit', 'Unit'), t('groups', 'Groups'), t('size_info', 'Size'), t('color', 'Color'), t('updated_by', 'UpdateBy'), d('updated_at', 'Update Date')], { project: 'project_ids' });
report('wh_by_group', 'Warehouse', 'Stock Report By Material Groups', 'rp_reserve_group', 'group_code', [t('group_code', 'Group Code'), t('group_name', 'Group Name'), t('stock_code', 'Stock Code'), no('inv_no', 'Reserve ID'), t('description', 'Description'), n('received_qty', 'Rec. Qty.'), n('withdrawn_qty', 'With. Qty.'), n('in_stock_qty', 'Stock Quantity'), t('unit', 'UoM'), PRJ], { guess: true });
report('wh_group_totals', 'Warehouse', 'Total Quantities by MaterialGroup', 'rp_group_totals', 'group_code', [t('group_code', 'Group Code'), t('group_name', 'Group Name'), n('inventory_qty', 'Inventory Quantity'), t('unit', 'Inventory Unit'), n('received_qty', 'Rec. Qty.'), n('withdrawn_qty', 'With. Qty.'), n('in_stock_qty', 'Stock Quantity'), PRJ]);
const uncompleted: Col[] = [t('vendor_name', 'Vendor'), no('inv_no', 'Resrv.#'), n('po_item_no', 'Item #', 2), t('vendor_name_2', 'Vendor'), t('buyer', 'Buyer'), t('description', 'Description'), n('balance_qty', 'Balance'), t('currency', 'Currency'), money('po_total_amount', 'Total Amount'), money('received_amount', 'Tot. Rec. Amount'), n('po_qty', 'PO Qty'), n('received_qty', 'Received Qty.'), t('unit', 'Phys. UoM'),
  n('off_received_qty', 'Official Rec. Qty.'), t('official_unit', 'Off. UoM'), unitPrice('unit_price', 'Unit Price'), t('po_number', 'PO #', poLink), s('po_status', 'PO Status', PO_STATUS), d('po_date', 'PO Date'), t('material_type', 'Material Type'), t('classification_1', 'Classification #1'), t('classification_2', 'Classification #2'), t('subdivision', 'Subdivision'), PRJ];
const open = { where: (q: any) => q.eq('po_status', 'approved').gt('balance_qty', 0) };
report('po_uncompleted', 'Purchase order', 'Warehouse Uncompleted Commitment', 'rp_reserve', 'po_number', uncompleted, open);
report('wh_uncompleted', 'Warehouse', 'Uncompleted Commitments', 'rp_reserve', 'po_number', uncompleted, open);
report('wh_undelivered', 'Warehouse', 'Undelivered Material by Vendor and Stock Code', 'rp_vendor_stock', 'vendor_name', [t('vendor_name', 'Vendor Name'), t('stock_code', 'Stock Code'), t('description', 'Description'), n('po_qty', 'PO Qty'), t('po_unit', 'PO Unit'), n('received_qty', 'Received Qty.'), n('issued_qty', 'Iss.Qty.'), n('in_stock_qty', 'Stck.Qty'), t('unit', 'Rsrv. UoM'),
  n('off_received_qty', 'Off. Tot. Rec. Qty.'), n('off_issued_qty', 'Official Issued Qty'), n('off_stock_qty', 'Off. InStock Q-ty'), t('official_unit', 'Off.Rsrv.UoM'), PRJ], { where: (q) => q.gt('undelivered_qty', 0) });
const debit: Col[] = [no('inv_no', 'Reserve'), t('number', 'No', { href: '/app/warehouse/{doc_id}' }), d('doc_date', 'Date'), t('requested_by', 'Requested By'), t('doc_notes', 'Notes'), t('serial_no', 'Serial#'), t('description', 'Description'), t('stock_code', 'Stock Code'), t('issued_by', 'Issued By'), t('classification_1', 'Classification #1'), t('classification_2', 'Classification #2'),
  n('abs_qty', 'With. Qty.'), n('returned_from_line', 'Ret. Qty.'), n('remaining_qty', 'Rem. Qty.'), t('unit', 'UoM'), n('off_qty', 'Off. Withdr. Q-ty'), n('off_returned_qty', 'Off. Returned Qty.'), n('off_remaining_qty', 'Off. Remaining Q-ty.'), t('official_unit', 'Off.Unit Alias'), unitPrice('unit_price', 'Unit Price'), t('currency', 'Curr.'), PRJ];
report('wh_debit', 'Warehouse', 'Warehouse Debit Report', 'rp_move', 'doc_date', debit, { base: { doc_type: 'debit' }, dir: 'desc' });
report('wh_debit_user', 'Warehouse', 'Warehouse Debit Report For User', 'rp_move', 'requested_by', debit, { base: { doc_type: 'debit' }, guess: true, where: (q, sp) => (sp.p_user?.trim() ? q.ilike('requested_by', `%${sp.p_user.trim()}%`) : q) });
report('wh_expiry', 'Warehouse', 'Warehouse Expiration Dates Report', 'rp_location_stock', 'expiry_date', [no('inv_no', 'Resrv.#'), t('po_number', 'PO #'), t('mr_originator', 'MR Originator'), t('mr_blio', 'MR B.L.I.O.'), t('stock_code', 'Stock Code'), t('description', 'Description'), t('vendor_name', 'Vendor'), n('in_stock_qty', 'InStock Qty.'), n('debit_qty', 'Curr. Debit Qty.'), t('unit', 'UoM'), unitPrice('unit_price', 'Unit Price'), money('stock_amount', 'Stock Amount'), money('debit_amount', 'Debit Amount'), t('currency', 'Curr.'), d('expiry_date', 'Expr.Date'), t('lot_no', 'Lot #'), t('warehouse_code', 'Warehouse'), t('location_code', 'Location'), PRJ],
  { where: (q) => q.not('expiry_date', 'is', null).gt('in_stock_qty', 0) });
report('wh_shelf_life', 'Warehouse', 'Warehouse Shelf Life Log (By Receipt Item)', 'rp_move', 'expiry_date', [no('inv_no', 'Resrv. ID'), t('description', 'Desc.'), t('manufacturer', 'Manufacturer'), t('vendor_name', 'Vendor'), t('lot_no', 'Lot #'), d('expiry_date', 'Expr. Date'), n('abs_qty', 'Rsrv.Rec.Qty.'), n('in_stock_qty', 'InStock Qty.'), t('unit', 'Unit'), t('delivery_note_no', 'Rec. Del. Note'), d('doc_date', 'Receipt Date'), t('invoice_no', 'Receipt Invoice No'), unitPrice('unit_price', 'Res. Unit Price'), money('amount', 'Total Price'), unitPrice('usd_unit_price', 'Res. Unit Price In USD'), money('usd_amount', 'Res. Total Unit Price In USD'), t('po_number', 'PO #'), t('warehouse_name', 'Wh.Name'), t('location_code', 'Wh.Lct.'), n('days_to_expiry', 'Rem. Days to Expr.', 0), PRJ],
  { base: { doc_type: 'receipt' }, where: (q) => q.not('expiry_date', 'is', null) });
report('wh_flow', 'Warehouse', 'Warehouse Material Flow Chart', 'rp_move', 'doc_date', [t('stock_code', 'Stock Code'), t('mr_number', 'MR #'), t('mr_originator', 'Originator'), t('mr_blio', 'B.L.I.O.'), no('inv_no', 'Reserve ID'), t('description', 'Description'), t('po_number', 'PO #'), d('po_date', 'PO Date'), t('vendor_name', 'Vendor'), t('cost_code', 'Cost Code'), n('mr_qty', 'MR Qty.'), t('mr_unit', 'MR UoM'), n('po_qty', 'PO Qty'), t('po_unit', 'PO UoM'),
  s('doc_type', 'Transaction Type', TXN), t('number', 'Transaction Nr.', { href: '/app/warehouse/{doc_id}' }), d('doc_date', 'Transaction Date'), t('done_by', 'Done By'), t('requested_by', 'Requested By'), n('qty', 'Phys. Trans. Qty.'), t('unit', 'Phys. UoM'), n('off_qty', 'Off. Trans. Qty #1'), t('official_unit', 'Off. UoM #1'), unitPrice('unit_price', 'Unit Price'), t('currency', 'Curr.'), money('amount', 'Transaction Amount'), money('line_total_amount', 'Total Amount'), PRJ], { dir: 'desc' });
report('wh_material_stock', 'Warehouse', 'Warehouse Material Stock Report', 'rp_reserve', 'inv_no', [no('inv_no', 'Resrv.#'), PRJ, t('stock_code', 'Stock Code'), t('description', 'Item Description'), t('po_number', 'PO #'), t('vendor_name', 'Vendor'), n('reserve_qty', 'Reserve Qty.'), n('received_qty', 'Rec. Qty.'), n('issued_qty', 'Withdrawn Qty.'), n('returned_qty', 'Ret. Qty.'), n('in_stock_qty', 'InStock Qty.'), t('unit', 'UoM'), n('off_stock_qty', 'Official Stock Qty'), t('official_unit', 'Off. UoM')], { guess: true, where: (q) => q.not('item_id', 'is', null) });
const place: Col[] = [t('warehouse_code', 'Warehouse'), t('location_code', 'Location'), d('expiry_date', 'Expr.Date'), t('lot_no', 'Lot #'), t('stock_code', 'Stock Code'), t('classification_1', 'Classification #1'), t('classification_2', 'Classification #2'), t('description', 'Item Description'), no('inv_no', 'Resrv.#'), n('reserve_qty', 'Reserve Qty.'), n('received_qty', 'Rec. Qty.'), n('in_transfer_qty', 'In.Transfer Qty.'), n('out_transfer_qty', 'Out.Transfer Qty.')];
const place2: Col[] = [n('withdrawn_qty', 'Withdrawn Qty.'), n('in_stock_qty', 'Rsrv.InStock Qty.'), t('unit', 'Rsrv. UoM'), n('off_reserve_qty', 'Off. Res. Qty.'), n('off_received_qty', 'Official Rec. Qty.'), n('off_in_transfer_qty', 'Off.In.Transfer Qty.'), n('off_out_transfer_qty', 'Off.Out.Transfer Qty.')];
const place3: Col[] = [n('off_withdrawn_qty', 'Off.Withdrawn Qty.'), n('off_stock_qty', 'Off. Res. InStock Qty.'), t('official_unit', 'Off.Rsrv.UoM'), t('po_number', 'PO #'), t('material_type', 'Material Type'), n('po_item_no', 'PO Item #', 2), n('po_qty', 'PO Qty'), t('po_unit', 'PO Unit')];
const price: Col[] = [unitPrice('unit_price', 'Unit Price'), money('total_price', 'Total Price'), money('stock_amount', 'InStock Tot. Price')];
const tail: Col[] = [t('currency', 'Curr.'), t('cost_code', 'PO Cost Code'), t('supplier_part_no', 'Supp. Part No'), PRJ];
report('wh_location', 'Warehouse', 'Location Based Warehouse Material Stock Report', 'rp_location_stock', 'warehouse_code', [...place, n('in_total_qty', 'In.Total Qty.'), ...place2, n('off_in_total_qty', 'Off.In.Total Qty.'), ...place3, t('supplier_part_no', 'Supp. Part No'), PRJ], { guess: true });
report('wh_location_priced', 'Warehouse', 'Location Based Warehouse Material Stock Priced Report', 'rp_location_stock', 'warehouse_code', [...place, n('in_total_qty', 'In.Total Qty.'), ...place2, n('off_in_total_qty', 'Off.In.Total Qty.'), ...place3, ...price, unitPrice('def_unit_price', 'Unit Price Def. Curr.'), money('def_total_price', 'Total Price Def. Curr.'), money('def_stock_amount', 'InStock Tot. Price Def. Curr.'), ...tail]);
report('wh_location_independent', 'Warehouse', 'Location Based Warehouse Material Stock Priced Independed PO Report', 'rp_location_stock', 'warehouse_code', [...place, ...place2, ...place3, ...price, unitPrice('usd_unit_price', 'Unit Price(USD)'), money('usd_total_price', 'Total Price (USD)'), money('usd_stock_amount', 'InStock Tot. Price (USD)'), ...tail]);
report('wh_receipt_month', 'Warehouse', 'Warehouse Receipt Monthly Performance Report', 'rp_receipt_month', 'month', [t('month', 'Month'), n('receipt_count', 'Receipt Count', 0), n('line_count', 'Line Count', 0), n('qty', 'Received Qty.'), n('avg_entry_days', 'Average Entry Delay (Days)', 1), PRJ], { guess: true, dir: 'desc' });
report('wh_vendor_return', 'Warehouse', 'Warehouse Vendor Return Report', 'rp_move', 'doc_date', [t('number', 'Vendor Return #', { href: '/app/warehouse/{doc_id}' }), d('doc_date', 'Return Date'), t('returned_by', 'Returned By'), no('inv_no', 'Reserve No.'), t('po_number', 'PO #'), t('description', 'Item Description'), t('supplier_name', 'Vendor Name'), t('stock_code', 'Material Code'), t('line_notes', 'Notes'), n('abs_qty', 'Q-ty'), t('unit', 'UoM'), n('off_qty', 'Off. Q-ty'), t('official_unit', 'Off. UoM'), PRJ], { base: { doc_type: 'vendor_return' }, dir: 'desc' });
report('wh_withdrawals', 'Warehouse', 'Withdrawals', 'rp_move', 'doc_date', [t('number', 'Withdrawal #', { href: '/app/warehouse/{doc_id}' }), d('doc_date', 'With. Date'), t('requested_by', 'Requested By'), t('issued_by', 'Issued By'), t('work_order', 'Work Order#'), t('lot_no', 'Lot #'), t('equipment_code', 'Equipment #'), t('description', 'Desc.'), t('stock_code', 'Stock Code'), t('classification_1', 'Classification #1'), t('classification_2', 'Classification #2'), t('serial_no', 'Serial#'), t('line_notes', 'Notes'), t('section', 'Section'),
  n('abs_qty', 'With. Qty.'), n('off_qty', 'Official Q-ty'), t('official_unit', 'Off. UoM'), unitPrice('unit_price', 'Unit Price'), t('currency', 'Currency Code'), money('amount', 'Total Price'), unitPrice('def_unit_price', 'Unit Price(Def. Curr.)'), money('def_amount', 'Total Price(Def. Curr.)'), PRJ], { base: { doc_type: 'withdrawal' }, dir: 'desc' });
report('wh_mr_based', 'Warehouse', 'MR Based Stock Report', 'rp_mr_po', 'mr_number', [t('mr_number', 'MR #', mrLink), t('mr_number_2', 'MR #'), n('mr_item_no', 'MR Item #', 2), d('mr_date', 'MR Date'), t('remarks', 'Remarks'), t('title', 'Title'), t('mr_description', 'MR Item Desc.'), t('po_number', 'PO #', poLink), n('po_item_no', 'PO Item #', 2), t('po_title', 'PO Title'), t('po_description', 'PO Item Description'), n('po_qty', 'PO Qty'), t('po_unit', 'PO UoM'), unitPrice('po_unit_price', 'PO Unit Price'), money('po_total_price', 'PO Tot. Price'), t('po_currency', 'PO Curr.'), t('vendor_name', 'Vendor'), t('po_remarks', 'PO Remarks'),
  d('last_payment_date', 'Last Payment Date'), n('payment_pct', '% Payment', 1), n('to_be_invoiced_qty', 'To Be Inv. Qty.'), n('to_be_received_qty', 'To Be Rec. Qty.'), money('to_be_received_amount', 'To Be Rec. Tot. Amount'), t('invoice_nos', 'Invoice #'), n('received_qty', 'Received Qty.'), n('issued_qty', 'With. Qty.'), t('reserve_unit', 'Reserve Unit'), n('in_stock_qty', 'InStock Qty.'), t('warehouses', 'Warehouse'), t('locations', 'Location'), t('buyer', 'Buyer'), t('originator', 'MR Originator'), s('material_type', 'Material Type', MAT_TYPE), PRJ]);
report('wh_commodity_totals', 'Warehouse', 'Commodity Based Division Totals Report', 'rp_commodity_total', 'division', [t('division', 'Division'), t('commodity', 'Commodity'), n('po_count', 'PO Count', 0), money('total_price', 'Ordered Amount'), money('received_amount', 'Received Amount'), t('currency', 'Curr.'), PRJ], { guess: true });
report('wh_commodity_detail', 'Warehouse', 'Commodity Based Division Detail Report', 'rp_commodity_detail', 'division', [t('division', 'Division'), t('commodity', 'Commodity'), t('po_number', 'PO #'), n('item_no', 'Item #', 2), t('description', 'Description'), n('qty', 'Qty'), t('unit', 'Unit'), money('total_price', 'Ordered Amount'), n('received_qty', 'Received Qty.'), money('received_amount', 'Received Amount'), t('currency', 'Curr.'), PRJ], { guess: true });
report('wh_transfer', 'Warehouse', 'Warehouse Transfer', 'rp_transfer', 'number', [t('number', 'Trans.#', { href: '/app/warehouse/{doc_id}' }), t('transferred_by', 'Transfered By'), d('doc_date', 'Trans.Date'), t('notes', 'Notes'), t('from_project', 'Project'), t('from_warehouse', 'From Warehouse'), t('from_location', 'From Location'), d('from_expiry', 'From Expr.Date'), t('from_lot', 'From Lot #'),
  t('to_project', 'Project'), t('to_warehouse', 'To Warehouse'), t('to_location', 'To Location'), d('to_expiry', 'To Expr.Date'), t('to_lot', 'To Lot #'), t('description', 'Description'), n('qty', 'Quantity'), n('in_stock', 'In Stock'), n('debited', 'In Debit Qty.'), t('unit', 'UoM'), t('item_notes', 'Item Notes'), t('stock_code', 'Stock Code')]);

export const REPORT_GRIDS: Record<string, ReportDef> = L<Record<string, ReportDef>>(Object.fromEntries(defs.map((x) => [x.key, x])));
export const REPORT_KEYS = defs.map((x) => x.key);
/** The group of a report as a code: REPORT_GRIDS gives every text, the group too, in the reader's language. */
export const REPORT_GROUP_OF: Record<string, ReportGroup> = Object.fromEntries(defs.map((x) => [x.key, x.group]));
/** Asked for in the source menus, but their content is not known. */
export const UNKNOWN_REPORTS = ['E-Auction Responsible Assignment', 'Shipment Custom Report #1'];

// ── RFQ report designer: the fields a template may choose from ──
export const DESIGN_KEY = 'rp_rfq_designer';
const designFields: Col[] = [t('number', 'RFQ #'), t('title', 'Title'), s('status', 'Status', RFQ_STATUS), PRJ, t('company_name', 'Company'), t('mr_number', 'MR #'), t('buyer', 'Buyer'), t('originator', 'Originator'),
  d('opening_date', 'Opening Date'), d('status_change_date', 'Status Change Date'), d('bid_due_date', 'Bid Due Date'), d('qa_deadline', 'Q&A deadline'), d('latest_delivery_date', 'Latest delivery date'), b('competitive', 'Competitive RFQ'), b('sealed_bid', 'Sealed bid'),
  t('rfq_type', 'RFQ type'), t('category_code', 'Category Code'), t('division', 'Division'), t('commodity', 'Commodity'), money('budget', 'Budget'), t('currency', 'Curr.'), t('pricing_type', 'Pricing type'), d('price_validity', 'Price validity'), t('payment_terms', 'Payment terms'),
  t('incoterm_code', 'Incoterms'), t('country', 'Country'), t('city', 'City Name'), t('delivery_address', 'Delivery address'), t('invited_vendors', 'Invited vendors'), n('invited', 'Invited', 0), n('bidders', 'Bidders', 0), n('success_pct', 'Success %', 1),
  n('first_second_pct', 'First/Second Ratio %', 1), n('in_po_pct', 'In PO Percentage %', 1), n('line_count', 'Line Count', 0), t('po_numbers', 'PO #')];
export const DESIGN_GRID: GridDef = L<GridDef>({ key: DESIGN_KEY, title: 'RFQ Report', source: 'rp_rfq', columns: designFields, defaultSort: 'opening_date', defaultDir: 'desc', extra: byProject() });

/** The designer's choice: which fields, which grouping, which rules. */
export function designChoice(get: (k: string) => string[]) {
  const known = (k: string) => designFields.some((c) => c.key === k);
  const cols = get('col').filter(known);
  const group = get('grp').find(known) ?? '';
  const rules = [0, 1, 2, 3, 4, 5].map((i) => ({ c: get(`r_c${i}`)[0] ?? '', o: get(`r_o${i}`)[0] || 'cs', v: get(`r_v${i}`)[0] ?? '' })).filter((r) => known(r.c));
  return { cols: cols.length ? cols : ['number', 'title', 'status', 'project_code', 'opening_date', 'bid_due_date'], group, rules, op: get('advop')[0] === 'or' ? 'or' : 'and' };
}
export const designParams = (c: ReturnType<typeof designChoice>): Params => ({
  adv: c.rules.length ? Buffer.from(JSON.stringify(c.rules)).toString('base64url') : undefined, advop: c.op,
  ...(c.group ? { s: c.group, d: 'asc' } : {}),
});
export const findGrid = (key: string): GridDef | undefined => (key === DESIGN_KEY ? DESIGN_GRID : REPORT_GRIDS[key]);
