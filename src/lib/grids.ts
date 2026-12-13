import type { GridDef } from './grid';
import { L } from './tx';

export const MR_STATUS = L<[string, string][]>([['draft', 'Draft'], ['waiting', 'In approval'], ['approved', 'Approved'], ['declined', 'Rejected'], ['closed', 'Closed']]);
export const PO_STATUS = L<[string, string][]>([['draft', 'Draft'], ['waiting', 'In approval'], ['approved', 'Approved'], ['declined', 'Rejected'], ['closed', 'Closed']]);
export const MAT_TYPE = L<[string, string][]>([['permanent', 'Permanent material'], ['consumable', 'Consumable'], ['service', 'Service · no registered entry (pest control, rented car)'], ['subcontract', 'Subcontract / registered-entry service (labour, erection)'], ['equipment', 'Equipment'], ['temporary', 'Temporary facility']]);
export const PO_TYPE = L<[string, string][]>([['PO', 'Purchasing order (PO)'], ['SO', 'Service order (SO)'], ['SC', 'Subcontract (SC)']]);
export const SOLE_REASONS = L(['Client imposed / nominated vendor', 'Single source due to sanctions', 'Approved product (MAF), no approved alternative', 'Manufacturer project registration (via distributor)', 'Only / dominant vendor in the market', 'Urgent purchase (urgency justified in the MR)', 'Compatibility with existing equipment (spare part)', 'Covered by framework agreement']);
export const BIDDING = L<[string, string][]>([['competitive', 'Competitive RFQ'], ['e_auction', 'E-auction'], ['sole_source', 'Sole source'], ['client_nominated', 'Client nominated'], ['framework', 'Framework agreement call-off'], ['own_initiative', 'Site group\'s own initiative']]);
export const URGENCY = L<[string, string][]>([['normal', 'Normal'], ['urgent', 'Urgent'], ['critical', 'Critical']]);

export const RFQ_STATUS = L<[string, string][]>([['open', 'Still open'], ['awarded', 'Award made'], ['closed', 'Closed'], ['cancelled', 'Cancelled']]);
export const RFQ_TYPE = L<[string, string][]>([['competitive', 'Competitive RFQ'], ['competitive_rfq', 'Live competitive RFQ'], ['e_auction', 'E-auction'], ['sole_source', 'Sole source'], ['client_nominated', 'Client nominated'], ['framework', 'From framework agreement']]);

export const GRIDS = L<Record<string, GridDef>>({
  rfq: {
    key: 'rfq', title: 'Requests for quotation', source: 'rfq_r', defaultSort: 'created_at',
    columns: [
      { key: 'number', label: 'RFQ no.', href: '/app/rfq/{id}', width: 160 },
      { key: 'title', label: 'Title', width: 240 },
      { key: 'rfq_type', label: 'Type', type: 'select', options: RFQ_TYPE },
      { key: 'status', label: 'Status', type: 'select', options: RFQ_STATUS },
      { key: 'category_code', label: 'Category' },
      { key: 'due_date', label: 'Quote deadline', type: 'date' },
      { key: 'qa_deadline', label: 'Q&A deadline', type: 'date' },
      { key: 'budget', label: 'Budget', type: 'num' },
      { key: 'created_at', label: 'Opened', type: 'date' },
    ],
  },
  mr: {
    key: 'mr', title: 'Requisitions', source: 'v_mr', defaultSort: 'created_at',
    columns: [
      { key: 'number', label: 'MR no.', href: '/app/requisitions/{id}', width: 190 },
      { key: 'title', label: 'Title', width: 220 },
      { key: 'status', label: 'Status', type: 'select', options: MR_STATUS },
      { key: 'rev', label: 'Rev', type: 'num', digits: 0 },
      { key: 'originator_name', label: 'Requisitioner' },
      { key: 'budget_item', label: 'BLIO' },
      { key: 'wps_code', label: 'WPS' },
      { key: 'urgency', label: 'Urgency', type: 'select', options: URGENCY },
      { key: 'line_count', label: 'No. of lines', type: 'num', digits: 0 },
      { key: 'est_total', label: 'Est. amount', type: 'num' },
      { key: 'ros_date', label: 'ROS', type: 'date' },
      { key: 'created_at', label: 'Opened', type: 'date' },
    ],
  },
  mr_lines: {
    key: 'mr_lines', title: 'Requisition lines', source: 'v_mr_lines', defaultSort: 'mr_number', scope: 'mr_id',
    columns: [
      { key: 'mr_number', label: 'MR no.', href: '/app/requisitions/{mr_id}', width: 190 },
      { key: 'mr_status', label: 'MR status', type: 'select', options: MR_STATUS },
      { key: 'item_no', label: '#', type: 'num' },
      { key: 'rev', label: 'Rev', type: 'num', digits: 0 },
      { key: 'description', label: 'Item description', width: 240 },
      { key: 'material_type', label: 'Kind', type: 'select', options: MAT_TYPE },
      { key: 'stock_code', label: 'Stock code' },
      { key: 'cost_code', label: 'Cost code' },
      { key: 'qty', label: 'Qty', type: 'num', digits: 3 },
      { key: 'unit', label: 'Unit' },
      { key: 'rfq_qty', label: 'RFQ quantity', type: 'num', digits: 3 },
      { key: 'ordered_qty', label: 'Ordered', type: 'num', digits: 3 },
      { key: 'est_unit_price', label: 'Est. price', type: 'num' },
      { key: 'buyer_name', label: 'Buyer' },
      { key: 'ros_date', label: 'ROS', type: 'date' },
    ],
  },
  po: {
    key: 'po', title: 'Orders', source: 'v_po', defaultSort: 'created_at',
    columns: [
      { key: 'number', label: 'PO no.', href: '/app/orders/{id}', width: 190 },
      { key: 'po_type', label: 'Kind', type: 'select', options: PO_TYPE },
      { key: 'title', label: 'Title', width: 220 },
      { key: 'vendor_name', label: 'Vendor' },
      { key: 'status', label: 'Status', type: 'select', options: PO_STATUS },
      { key: 'rev', label: 'Rev', type: 'num', digits: 0 },
      { key: 'is_blanket', label: 'Blanket', type: 'bool' },
      { key: 'net_total', label: 'Net', type: 'num' },
      { key: 'gross_total', label: 'Incl. VAT', type: 'num' },
      { key: 'plan_total', label: 'Payment plan', type: 'num' },
      { key: 'currency', label: 'Ccy' },
      { key: 'created_at', label: 'Opened', type: 'date' },
    ],
  },
  po_lines: {
    key: 'po_lines', title: 'Order line items', source: 'v_po_lines', defaultSort: 'po_number', scope: 'po_id',
    columns: [
      { key: 'po_number', label: 'PO no.', href: '/app/orders/{po_id}', width: 190 },
      { key: 'po_status', label: 'PO status', type: 'select', options: PO_STATUS },
      { key: 'vendor_name', label: 'Vendor' },
      { key: 'item_no', label: '#', type: 'num' },
      { key: 'description', label: 'Item description', width: 240 },
      { key: 'qty', label: 'Qty', type: 'num', digits: 3 },
      { key: 'unit', label: 'Unit' },
      { key: 'unit_price', label: 'Unit price', type: 'num', digits: 4 },
      { key: 'amount', label: 'Amount', type: 'num' },
      { key: 'currency', label: 'Ccy' },
      { key: 'received_qty', label: 'Received to warehouse', type: 'num', digits: 3 },
      { key: 'cost_code', label: 'Cost code' },
      { key: 'wps_code', label: 'WPS' },
      { key: 'mr_number', label: 'MR no.' },
      { key: 'ros_date', label: 'ROS', type: 'date' },
    ],
  },
});
