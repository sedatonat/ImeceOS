// Search screens of shipment and warehouse (0110). Merged into GRIDS in grids.ts.
import type { Col, GridDef } from './grid';

const t = (key: string, label: string, more: Partial<Col> = {}): Col => ({ key, label, ...more });
const d = (key: string, label: string): Col => ({ key, label, type: 'date' });
const n = (key: string, label: string, digits = 3): Col => ({ key, label, type: 'num', digits });
const yes = (key: string, label: string): Col => ({ key, label, type: 'bool' });

const COST_KIND_OPTIONS: [string, string][] = [['freight', 'Freight'], ['inland', 'Inland haulage'], ['customs', 'Customs broker'], ['duty', 'Customs duty and tax'], ['port', 'Port and storage'], ['waiting', 'Container waiting'], ['insurance', 'Insurance'], ['other', 'Other costs']];
const DOC_TYPE: [string, string][] = [['receipt', 'Goods receipt'], ['withdrawal', 'Material issue'], ['debit', 'Custody'], ['return', 'Return to warehouse'], ['transfer', 'Transfer'], ['vendor_return', 'Return to vendor'], ['adjust', 'Count adjustment'], ['project_in', 'Incoming from project']];
const DOC_STATUS: [string, string][] = [['draft', 'Draft'], ['waiting', 'Pending approval'], ['approved', 'Approved'], ['declined', 'Rejected']];
const PT_STATUS: [string, string][] = [['pending', 'Waiting'], ['accepted', 'Accepted'], ['rejected', 'Rejected']];

const doc = (label: string) => t('number', label, { href: '/app/warehouse/{id}' });
const status: Col = { key: 'status', label: 'Status', type: 'select', options: DOC_STATUS };
const updated = [t('updated_by_name', 'Updated by'), d('updated_at', 'Update date')];
const inv = (label = 'Reserve #'): Col => n('inv_no', label, 0);
const only = (...types: string[]) => (q: any) => q.in('doc_type', types);
const list = (key: string, title: string, columns: Col[], extra?: GridDef['extra']): GridDef => ({ key, title, source: 'v_stock_doc_list', defaultSort: 'created_at', columns, extra });
const lines = (key: string, title: string, columns: Col[], ...types: string[]): GridDef => ({ key, title, source: 'v_stock_move_list', defaultSort: 'created_at', columns, extra: only(...types) });
const item = { href: '/app/warehouse/envanter/{item_id}' };
const transfers = (key: string, title: string, side: 'from' | 'to'): GridDef => ({
  key, title, source: 'v_project_transfer_list', defaultSort: 'number',
  extra: (q, sp) => (/^[0-9a-f-]{36}$/.test(sp.prj ?? '') ? q.eq(`${side}_project_id`, sp.prj) : q),
  columns: [
    t('number', 'ID', { href: '/app/warehouse/project-transfers/{id}' }), ...(side === 'to' ? [] : [d('transfer_date', 'Date')]),
    t(side === 'to' ? 'from_project' : 'to_project', side === 'to' ? 'From project' : 'To project'),
    t(side === 'to' ? 'from_project_name' : 'to_project_name', side === 'to' ? 'From project name' : 'To project name'),
    t('requested_by', 'Requested by'), t('issued_by', 'Issued by'), n('item_count', 'Items count', 0),
    { key: 'status', label: 'Status', type: 'select', options: PT_STATUS }, d('status_changed_at', 'Status change date'),
    ...(side === 'to' ? [] : [t('withdrawal_number', 'Withdrawal #', { href: '/app/warehouse/{withdrawal_doc_id}' })]), ...updated,
  ],
});

/** What each list draws at first; the other columns wait in its column list. */
const FIRST: Record<string, string> = {
  voyages: 'projects name description origin_city dest_city shipment_count consignment_count',
  waybills: 'projects waybill_no voyage_name transport_mode vehicle_info etd eta_port eta ata',
  ship_invoices: 'scn kind invoice_no invoice_date company description amount currency',
  doc_all: 'number doc_type status doc_date job_no warehouse_code to_warehouse_code delivery_note_no line_count',
  doc_receipt: 'number delivery_note_no received_by doc_date status job_no vendor_name warehouse_code line_count',
  doc_issue: 'number doc_type doc_date requested_by issued_by work_order status job_no warehouse_code',
  doc_return: 'number doc_date returned_by received_by notes status job_no warehouse_code',
  doc_vendor_return: 'job_no number delivery_note_no notes vendor_name returned_by doc_date status',
  doc_transfer: 'number transferred_by doc_date notes job_no warehouse_code to_warehouse_code status',
  receipt_items: 'number inv_no po_number vendor_name stock_code description qty unit warehouse_code location_code doc_date',
  issue_items: 'number doc_type doc_date stock_code description qty unit warehouse_code requested_by issued_by',
  return_items: 'number ref_number doc_date stock_code description qty unit location_code returned_by received_by',
  transfer_items: 'number doc_date from_warehouse to_warehouse description qty unit in_stock stock_code',
  reserves: 'inv_no po_number description vendor_name qty received withdrawn unit stock_code in_stock',
  pt_in: 'number from_project_name requested_by issued_by item_count status',
  pt_out: 'number transfer_date to_project_name requested_by issued_by item_count status',
};

const LISTS: Record<string, GridDef> = {
  voyages: { key: 'voyages', title: 'Voyages', source: 'v_voyage_list', defaultSort: 'created_at', columns: [
    t('projects', 'Project'), t('name', 'Voyage name', { href: '/app/shipments/voyages/{id}' }), t('description', 'Description'), t('origin_country', 'Origin country'), t('origin_city', 'Origin city'),
    t('dest_country', 'Destination country'), t('dest_city', 'Destination city'), t('remarks', 'Note'), n('shipment_count', 'Shipments', 0), n('consignment_count', 'Waybills', 0)] },
  waybills: { key: 'waybills', title: 'Waybills', source: 'v_waybill_list', defaultSort: 'voyage_name', columns: [
    t('projects', 'Project'), t('waybill_no', 'Waybill #', { href: '/app/shipments/voyages/{voyage_id}' }), t('voyage_name', 'Voyage', { href: '/app/shipments/voyages/{voyage_id}' }),
    t('transport_mode', 'Means of transport'), t('vehicle_info', 'Vehicle'), t('notes', 'Note'), t('shipping_agent', 'Shipping agent'), t('shipment_type', 'Shipment type'),
    d('etd', 'ETD'), d('atd', 'ATD'), d('eta_port', 'Port ETA'), d('ata_port', 'Port ATA'), d('eta', 'Site ETA'), d('ata', 'Site ATA')] },
  ship_invoices: { key: 'ship_invoices', title: 'Logistics invoices', source: 'v_logistics_invoice_list', defaultSort: 'invoice_date', columns: [
    t('scn', 'SCN', { href: '/app/shipments/{shipment_id}?sekme=maliyet' }), t('voyage_name', 'Voyage name', { href: '/app/shipments/voyages/{voyage_id}?sekme=maliyet' }), { key: 'kind', label: 'Invoice type', type: 'select', options: COST_KIND_OPTIONS },
    t('invoice_no', 'Invoice #'), d('invoice_date', 'Invoice date'), t('company', 'Company'), t('issued_to', 'Issued company'), t('description', 'Description'), { ...n('amount', 'Amount', 2), money: true }, t('currency', 'Currency'),
    t('cost_code', 'Cost code'), yes('is_backcharge', 'Backcharge'), d('backcharge_date', 'Backcharge date'), t('created_by_name', 'Created by'), d('created_at', 'Creation date')] },

  doc_all: list('doc_all', 'Warehouse documents', [doc('No.'), { key: 'doc_type', label: 'Type', type: 'select', options: DOC_TYPE }, status, d('doc_date', 'Date'), t('job_no', 'Project'), t('warehouse_code', 'Warehouse'), t('to_warehouse_code', 'To warehouse'), t('invoice_no', 'Invoice #'), t('delivery_note_no', 'Delivery note'), t('work_order', 'Work order'), n('line_count', 'Line count', 0), ...updated]),
  doc_receipt: list('doc_receipt', 'Receipts', [doc('Receipt #'), t('scn', 'SCN'), t('invoice_no', 'Invoice #'), t('delivery_note_no', 'Delivery note'), t('truck_no', 'Truck #'), t('notes', 'Note'), t('received_by', 'Received by'), d('doc_date', 'Receive date'), status, t('job_no', 'Project'), t('vendor_name', 'Vendor'), t('warehouse_code', 'Warehouse'), n('line_count', 'Line count', 0), ...updated], only('receipt')),
  doc_issue: list('doc_issue', 'Issues and custody', [doc('Withdrawal #'), { key: 'doc_type', label: 'Type', type: 'select', options: DOC_TYPE }, d('doc_date', 'Date'), yes('is_liquid', 'Liquid operation'), t('requested_by', 'Requested by'), t('issued_by', 'Issued by'), t('work_order', 'Work order'), t('equipment_code', 'Equipment code'), t('eq_wo_number', 'Equipment work order'), status, t('job_no', 'Project'), t('warehouse_code', 'Warehouse'), ...updated], only('withdrawal', 'debit')),
  doc_return: list('doc_return', 'Returns to warehouse', [doc('Return #'), d('doc_date', 'Date'), t('returned_by', 'Returned by'), t('received_by', 'Received by'), t('notes', 'Note'), status, t('job_no', 'Project'), t('warehouse_code', 'Warehouse'), ...updated], only('return')),
  doc_vendor_return: list('doc_vendor_return', 'Returns to vendor', [t('job_no', 'Project'), doc('Vendor return #'), t('invoice_no', 'Invoice #'), t('truck_no', 'Truck #'), t('delivery_note_no', 'Delivery note'), t('notes', 'Note'), t('vendor_name', 'Vendor name'), t('returned_by', 'Returned by'), d('doc_date', 'Return date'), status, ...updated], only('vendor_return')),
  doc_transfer: list('doc_transfer', 'Warehouse transfers', [doc('Trans. #'), t('transferred_by', 'Transferred by'), d('doc_date', 'Transfer date'), t('notes', 'Note'), t('job_no', 'Project'), t('warehouse_code', 'From warehouse'), t('to_warehouse_code', 'To warehouse'), yes('mass_process', 'Mass process'), status, ...updated], only('transfer')),

  receipt_items: lines('receipt_items', 'Receipt items', [doc0(), inv(), t('po_number', 'PO #'), { key: 'po_item_no', label: 'PO item #', type: 'num', digits: 0, plain: true }, t('scn', 'SCN'), t('vendor_name', 'Vendor'), t('invoice_no', 'Invoice #'), t('delivery_note_no', 'Delivery note'), t('truck_no', 'Truck #'), t('stock_code', 'Stock code'), t('description', 'Description', item), n('qty', 'Quantity'), t('unit', 'Unit'), t('section', 'Section'), t('warehouse_code', 'Warehouse'), t('location_code', 'Location'), d('expiry_date', 'Expiry date'), t('lot_no', 'Lot #'), t('notes', 'Note'), t('received_by', 'Received by'), d('doc_date', 'Receive date'), n('vendor_returned_qty', 'Vendor return qty'), t('official_unit', 'Official unit'), n('official_qty', 'Official quantity'), t('updated_by_name', 'Updated by')], 'receipt'),
  issue_items: lines('issue_items', 'Issue and custody items', [inv(), t('number', 'Issue / custody #', { href: '/app/warehouse/{doc_id}' }), { key: 'doc_type', label: 'Type', type: 'select', options: DOC_TYPE }, d('doc_date', 'Date'), yes('is_liquid', 'Liquid operation'), t('eq_wo_number', 'Equipment work order'), t('po_number', 'PO #'), { key: 'po_item_no', label: 'PO item #', type: 'num', digits: 0, plain: true }, t('stock_code', 'Stock code'), t('description', 'Description', item), n('qty', 'Quantity'), t('unit', 'Unit'), t('external_ref', 'External ref.'), t('serial_no', 'Serial #'), t('section', 'Section'), t('warehouse_code', 'Warehouse'), t('location_code', 'Location'), d('expiry_date', 'Expiry date'), t('lot_no', 'Lot #'), t('classification_1', 'Classification #1'), t('classification_2', 'Classification #2'), t('notes', 'Note'), t('requested_by', 'Requested by'), t('issued_by', 'Issued by'), t('official_unit', 'Official unit'), n('official_qty', 'Official quantity')], 'withdrawal', 'debit'),
  return_items: lines('return_items', 'Return items', [t('number', 'Return #', { href: '/app/warehouse/{doc_id}' }), t('ref_number', 'Issue / custody #'), inv(), d('doc_date', 'Return date'), t('stock_code', 'Stock code'), t('description', 'Description', item), n('qty', 'Quantity'), t('unit', 'Unit'), t('location_code', 'Location'), d('expiry_date', 'Expiry date'), d('created_at', 'Creation date'), d('updated_at', 'Update date'), t('updated_by_name', 'Updated by'), t('lot_no', 'Lot #'), t('section', 'Section'), t('serial_no', 'Serial #'), t('classification_1', 'Classification #1'), t('classification_2', 'Classification #2'), t('notes', 'Note'), t('returned_by', 'Returned by'), t('received_by', 'Received by')], 'return'),
  transfer_items: { key: 'transfer_items', title: 'Warehouse transfer items', source: 'v_transfer_item_list', defaultSort: 'number', columns: [
    t('number', 'Trans. #', { href: '/app/warehouse/{doc_id}' }), t('transferred_by', 'Transferred by'), d('doc_date', 'Transfer date'), t('notes', 'Note'), t('from_project', 'Project'), t('from_warehouse', 'From warehouse'), t('from_location', 'From location'), d('from_expiry', 'From expiry date'), t('from_lot', 'From lot #'),
    t('to_project', 'To project'), t('to_warehouse', 'To warehouse'), t('to_location', 'To location'), d('to_expiry', 'To expiry date'), t('to_lot', 'To lot #'), t('description', 'Description'), n('qty', 'Quantity'), n('in_stock', 'In stock'), n('debited', 'In custody qty'), t('unit', 'Unit'), t('item_notes', 'Item note'), t('stock_code', 'Stock code')] },
  uosd: { key: 'uosd', title: 'UOS&D', source: 'v_uosd_list', defaultSort: 'number', columns: [
    n('attachment_count', 'Attachments', 0), t('number', 'UOS&D', { href: '/app/warehouse/uosd/{id}' }), t('receipt_number', 'Receipt #'),
    { key: 'status', label: 'Status', type: 'select', options: [['open', 'Open (status)'], ['closed', 'Closed']] }, t('notes', 'Note'), t('opened_by', 'Opened by'), d('opening_date', 'Opened date'), n('item_count', 'Item', 0)] },
  reserves: { key: 'reserves', title: 'Reserves', source: 'v_reserve_list', defaultSort: 'inv_no', columns: [
    n('inv_no', '#', 0), t('po_number', 'PO #'), { key: 'po_status', label: 'PO status', type: 'select', options: [['draft', 'Draft'], ['waiting', 'In approval'], ['approved', 'Approved'], ['declined', 'Rejected'], ['closed', 'Closed']] }, { key: 'po_item_no', label: 'PO line item #', type: 'num', digits: 0, plain: true },
    t('description', 'Description', { href: '/app/warehouse/envanter/{id}' }), t('cost_code', 'Cost code'), t('vendor_name', 'Vendor'), n('qty', 'Quantity'), n('received', 'Received qty'), n('withdrawn', 'Withdrawn qty'), t('unit', 'Unit'), t('tag_no', 'Tag'), t('stock_code', 'Stock code'), t('third_party_code', '3rd party stock code'), t('category_code', 'Category code'), t('material_type', 'Material type'), t('classification_1', 'Classification #1'), t('classification_2', 'Classification #2'), t('groups', 'Groups'), t('manufacturer', 'Manufacturer'), t('drawing_no', 'Drawing number'), t('supplier_name', 'Manufacturer / supplier'), t('info1', 'Opt. 1'), t('info2', 'Opt. 2'), t('info3', 'Opt. 3'), t('info4', 'Opt. 4'),
    t('job_no', 'Project'), t('buyer_name', 'Buyer'), t('equipment_brand', 'Equipment brand'), n('in_stock', 'In stock'), t('official_unit', 'Official unit'), n('official_qty', 'Official quantity'), t('supplier_part_no', 'Supplier part no.'), t('notes', 'Note')] },
  pt_in: transfers('pt_in', 'Incoming transfers', 'to'),
  pt_out: transfers('pt_out', 'Outgoing transfers', 'from'),
};

export const WH_GRIDS: Record<string, GridDef> = Object.fromEntries(Object.entries(LISTS).map(([k, g]) => [k, { ...g, first: FIRST[k]?.split(' ') }]));

function doc0(): Col { return { key: 'number', label: 'Receipt #', href: '/app/warehouse/{doc_id}' }; }
