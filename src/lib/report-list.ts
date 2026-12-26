// Every report once: its group, its name and the question it answers. The names come from the report menus of older
// systems ("PO Short Report") and tell a newcomer little, so /app/reports shows and searches the question as well.
import { REPORT_GRIDS, REPORT_GROUP_OF, REPORT_KEYS, type ReportGroup } from './report-defs';
import { REPORTS } from './reports';
import { L } from './tx';

/** The same records under a second name. The old address leads to the fuller report; no list names it any more. */
export const SAME: Record<string, string> = {
  'maliyet-kod-all': 'rp_cost_all', 'maliyet-kod-approved': 'rp_cost_approved', 'maliyet-kod-open': 'rp_cost_open',
  'mr-onaylar': 'rp_mr_approvals', 'mr-bekleyen': 'rp_po_pending_total', 'mr-posuz': 'rp_mr_without_po', 'mr-bakiye': 'rp_mr_without_po', rp_wh_mr_inquiry: 'rp_mr_inquiry',
  'po-onaylar': 'rp_po_approvals', 'po-bekleyen': 'rp_po_pending_total', 'po-kisa': 'rp_po_short', 'po-ozet': 'rp_po_main', rp_po_uncompleted: 'rp_wh_uncompleted',
  'sevk-ready': 'rp_ship_ready', 'sevk-on_way': 'rp_ship_on_way', 'sevk-at_port': 'rp_ship_at_port', 'sevk-at_site': 'rp_ship_at_site', 'sevk-durum': 'rp_ship_status',
  'konteyner-tum': 'rp_ship_containers', 'konteyner-ihrac': 'rp_ship_to_export',
  cikislar: 'rp_wh_withdrawals', teslimler: 'rp_wh_delivery', 'tedarikci-iade': 'rp_wh_vendor_return', 'malzeme-akis': 'rp_wh_flow', stok: 'rp_wh_location', 'teslim-bakiye': 'rp_wh_uncompleted', zimmet: 'rp_wh_debit',
};

// Small letters: L() translates every other text it reads, and a translated group finds no report.
export type GroupKey = 'cost' | 'requisition' | 'rfq' | 'agreement' | 'order' | 'shipment' | 'warehouse' | 'buying' | 'company';
export const GROUPS = L<[GroupKey, string][]>([
  ['cost', 'Cost reports'], ['requisition', 'Requisition reports'], ['rfq', 'Quotation reports'], ['agreement', 'Agreement reports'], ['order', 'Order reports'],
  ['shipment', 'Shipment reports'], ['warehouse', 'Warehouse reports'], ['buying', 'Buying and vendor analyses'], ['company', 'Tasks and monthly numbers'],
]);
const CODE: Record<ReportGroup, GroupKey> = { Cost: 'cost', Requisition: 'requisition', RFQ: 'rfq', 'Blanket agreement': 'agreement', 'Purchase order': 'order', Shipment: 'shipment', Warehouse: 'warehouse' };

/** Where the analyses of lib/reports.ts stand. */
const PLACE: Record<string, GroupKey> = {
  kiralama: 'cost', 'is-kalemi': 'cost', 'lojistik-maliyet': 'cost', 'wps-taahhut': 'cost', 'mr-durum': 'requisition', 'rfq-tepki': 'rfq', 'rfq-teklifci': 'rfq',
  'po-sc': 'order', 'po-tedarikci': 'order', 'po-odeme': 'order', 'km-gecikme': 'order', 'po-taslak-suresi': 'order', 'teslim-alinmamis': 'order',
  gumruk: 'shipment', 'odenen-gelmeyen': 'warehouse', 'arac-bekleme': 'warehouse', 'acil-bekleyen': 'warehouse', 'beton-mutabakat': 'warehouse', 'atik-mutabakat': 'warehouse', 'hurda-satis': 'warehouse',
  'mukerrer-malzeme': 'warehouse', 'giris-gecikme': 'warehouse', 'malzeme-yas': 'warehouse',
  'fiyat-aykiri': 'buying', 'alici-yuk': 'buying', 'ihale-tipi': 'buying', 'po-kapanma': 'buying', 'birim-uyumsuz': 'buying', otd: 'buying', 'denetim-kontrol': 'buying', 'tedarikci-puan': 'buying',
  'rutin-uyum': 'company', koordinasyon: 'company', 'aylik-sayilar': 'company',
};

/** What each standard report answers. */
const ABOUT = L<Record<string, string>>({
  rp_cost_all: 'Order amounts per cost code, drafts included',
  rp_cost_approved: 'Amounts of the approved orders per cost code',
  rp_cost_open: 'Amounts per cost code of orders not approved yet',
  rp_mr_approvals: 'Who approved which requisition, and when',
  rp_mr_flow: 'The dates from requisition to order and shipment',
  rp_mr_inquiry: 'Each requisition line with its order, receipt, issue and stock',
  rp_mr_originators: 'Requisition lines by the person who asked for them',
  rp_mr_without_po: 'Approved requisition lines that still wait for an order',
  rp_mr_pending: 'Requisitions waiting for approval: with whom, for how many days',
  rp_mr_without_rfq: 'Requisition lines without an approved request for quotation',
  rp_ba_with_mr: 'Agreement lines that belong to a requisition',
  rp_ba_without_mr: 'Agreement lines without a requisition',
  rp_rfq_tracking: 'Every request for quotation: dates, firms invited, quotes received',
  rp_rfq_bid: 'First and last price of each bidder, line by line',
  rp_rfq_vendor_suggest: 'Vendors for a category, with their city and average score',
  designer: 'Requests for quotation with the fields you choose',
  rp_po_pending_total: 'Requisitions and orders not approved yet, with their amounts',
  rp_po_approval_pending: 'Orders waiting for approval: with whom, for how many days',
  rp_po_approvals: 'Who approved which order, and when',
  rp_po_line_payments: 'Invoices of each order line, with due date and payment date',
  rp_po_priced: 'Order lines with price, VAT, received and invoiced quantity',
  rp_po_receipts: 'The receipts of each order line, with the delivery note',
  rp_po_payments: 'Payments made for each order',
  rp_po_short: 'One line per order: the amount and how much of it has arrived',
  rp_po_sc: 'Service orders and subcontracts with their payments',
  rp_po_reserve_priced: 'Order lines with the amounts received, issued and in stock',
  rp_po_commitment: 'The orders of each vendor: ordered and received amount',
  rp_po_commitment_total: 'Ordered and received in total, per vendor',
  rp_po_buyout_data: 'Orders split by cost code, in dollars, with the address of the vendor',
  rp_po_log: 'Order lines with their shipment, voyage and container',
  rp_po_commitment_summary: 'Order totals by work division and status',
  rp_po_item_buyout: 'Order lines with their amount in dollars',
  rp_po_spool: 'Pipe spools: order, drawing, package and arrival',
  rp_po_without_receipt: 'Approved order lines of which nothing has arrived',
  rp_po_item_warehouse: 'Order lines in the warehouse: received, over, short, damaged',
  rp_po_main: 'One line per order: type, vendor, dates and amount',
  rp_po_last5: 'Every order line approved in the last five years, with its price',
  rp_po_last5_summary: 'Quantity and average price per material and year',
  rp_po_pending_cost: 'Orders not approved yet, by cost code',
  rp_ship_containers: 'Every container: voyage, arrival at the port, free days',
  rp_ship_at_port: 'Shipments waiting at the port',
  rp_ship_at_site: 'Shipments that have reached the site',
  rp_ship_site_containers: 'Containers standing on the site',
  rp_ship_on_way: 'Shipments on the way, with the day they are expected',
  rp_ship_ready: 'Shipments ready to leave the vendor',
  rp_ship_status: 'Every shipment with its status and dates',
  rp_ship_to_export: 'Containers of the carrier that still have to go back',
  rp_ship_scn: 'What is in which shipment, by shipment number',
  rp_ship_ratio: 'How much of each order has been shipped',
  rp_ship_statistics: 'Number of shipments per project and status',
  rp_ship_po_priced: 'Shipped order lines with their amounts',
  rp_ship_total: 'The total value of each shipment',
  rp_wh_below_min: 'Material that has fallen below its minimum quantity',
  rp_wh_general: 'Received, issued and in stock, per material',
  rp_wh_general_priced: 'Received, issued and in stock, per material, with amounts',
  rp_wh_delivery: 'Everything that came in, receipt by receipt',
  rp_wh_min: 'Minimum quantity and stock on hand, per material',
  rp_wh_vendor_stock: 'Ordered, received and in stock, per vendor',
  rp_wh_slow: 'Value of the stock that has not moved for 180 days',
  rp_wh_stock_card: 'Stock codes with their group, size and colour',
  rp_wh_by_group: 'Stock lines by material group',
  rp_wh_group_totals: 'Stock totals per material group',
  rp_wh_uncompleted: 'What is still missing from each order line, with amounts',
  rp_wh_undelivered: 'Missing material per vendor',
  rp_wh_debit: 'Material handed out in custody, and what came back',
  rp_wh_debit_user: 'What one person holds in custody',
  rp_wh_expiry: 'Stock with an expiry date, and where it lies',
  rp_wh_shelf_life: 'The expiry date noted at each receipt',
  rp_wh_flow: 'Every movement: receipt, issue, custody, return',
  rp_wh_material_stock: 'Stock line by line, with order and vendor',
  rp_wh_location: 'What lies where: warehouse, location, lot',
  rp_wh_location_priced: 'What lies where, with unit price and stock value',
  rp_wh_location_independent: 'What lies where, with its value in dollars',
  rp_wh_receipt_month: 'Receipts per month, and how late they were entered',
  rp_wh_vendor_return: 'Material sent back to vendors',
  rp_wh_withdrawals: 'Material issued: to whom, for which job',
  rp_wh_mr_based: 'Requisition lines with their payment, receipt and stock',
  rp_wh_commodity_totals: 'Ordered and received amount by division and commodity',
  rp_wh_commodity_detail: 'Order lines by division and commodity',
  rp_wh_transfer: 'Transfers between warehouses and locations',
});
export const aboutReport = (key: string) => ABOUT[key] as string | undefined;

/** What managers ask most, and the page that answers it. */
export const ASKED = L<{ q: string; about: string; href: string }[]>([
  { q: 'Which project is behind its plan?', about: 'Actual and planned progress of all projects', href: '/app/projects/compare' },
  { q: 'Are we within the budget?', about: 'Budget, committed, spent and expected cost per cost code', href: '/app/cost' },
  { q: 'Will there be enough money in the coming weeks?', about: 'Money in and out over the next 13 weeks', href: '/app/cost/cash-weeks' },
  { q: 'Which payments fall due?', about: 'Approved and not paid yet, this week first', href: '/app/cost/payments' },
  { q: 'What waits for a decision, and with whom?', about: 'All approvals of the company, longest wait first', href: '/app/approvals?v=all' },
  { q: 'What changed since the last meeting?', about: 'End date, cost, risks and decisions of every project', href: '/app/reports/changes' },
  { q: 'What did we order that is late?', about: 'Order lines not fully received, with the days late', href: '/app/reports?r=teslim-alinmamis' },
  { q: 'What did we pay for that has not arrived?', about: 'Invoiced quantity above the received quantity', href: '/app/reports?r=odenen-gelmeyen' },
  { q: 'Which requisitions have no order yet?', about: 'Approved lines with the quantity still to be ordered', href: '/app/reports?r=rp_mr_without_po' },
  { q: 'Which vendors deliver on time?', about: 'Share of lines and quantity received by the promised day', href: '/app/reports?r=otd' },
  { q: 'Where do we pay more for the same material?', about: 'Order prices that stand far from the average', href: '/app/reports?r=fiyat-aykiri' },
  { q: 'What has been lying in the warehouse for long?', about: 'Stock by the days since it was received', href: '/app/reports?r=malzeme-yas' },
]);

/** Pages of the modules that are reports by nature; their names come from the menu. */
export const MODULE_REPORTS = [
  '/app/overview', '/app/kpi', '/app/kpi/portfolio', '/app/kpi/pareto', '/app/reports/risks', '/app/cost/general', '/app/cost/forecast', '/app/cost/cvr', '/app/cost/earned-value', '/app/cost/cash-flow', '/app/cost/fx-exposure',
  '/app/accounting/reports', '/app/accounting/trial-balance', '/app/accounting/ledger', '/app/supply-chain/scorecard', '/app/supply-chain/real-cost', '/app/procurement/prices', '/app/logistics/freight',
  '/app/wms/stock-health', '/app/qaqc/ncr-ageing', '/app/site/man-days', '/app/tasks/workload',
];

export const reportHref = (key: string, prj?: string) => (key === 'rp_rfq_vendor_suggest' ? '/app/reports/vendor-suggest' : key === 'designer' ? '/app/reports/rfq-designer' : `/app/reports?r=${key}${prj ? `&prj=${prj}` : ''}`);

export type ReportLine = { key: string; group: GroupKey; title: string; about: string };
/** All reports in the order of the groups, each one once. `rfqDesigner`: its name, as it is a page and no report of the lists. */
export function reportLines(rfqDesigner: string): ReportLine[] {
  const rows: ReportLine[] = [
    ...REPORT_KEYS.map((k) => ({ key: k, group: CODE[REPORT_GROUP_OF[k]], title: REPORT_GRIDS[k].title, about: ABOUT[k] })),
    { key: 'designer', group: 'rfq', title: rfqDesigner, about: ABOUT.designer },
    ...REPORTS.map((r) => ({ key: r.key, group: PLACE[r.key], title: r.title, about: r.desc })),
  ];
  return GROUPS.flatMap(([g]) => rows.filter((r) => r.group === g && !SAME[r.key]));
}
/** The group a report stands in, also for one that is no longer listed. */
export const groupOf = (key: string): GroupKey => (key === 'designer' ? 'rfq' : CODE[REPORT_GROUP_OF[SAME[key] ?? key]] ?? PLACE[key]);
