// Work tracking (/company/jobs): where the list of each kind of record is, and what its statuses are called in the module that owns them.
import { DECISION_STATUS } from './board';
import { CASE_STATUS, INSTRUCTION_STATUS } from './claims';
import { DSTATUS_NAME } from './completions';
import { claimStatusLabel } from './contract';
import { REQ_STATUS, WO_STATUS } from './equipment';
import { STATUS } from './format';
import { MR_STATUS, PO_STATUS, RFQ_STATUS } from './grids';
import { LEAVE_STATUS } from './leave';
import { OSTATUS_NAME } from './people-plan';
import { CAR_STATUS, CERT_STATUS, INSP_STATUS, ITP_STATUS, PUNCH_STATUS } from './qaqc';
import { REGS } from './registers';
import { BILL_STATUS } from './rental-bills';
import { TICKET_STATUS } from './site-day';
import { L } from './tx';

type Name = (s: string) => string | undefined;
const pairs = (list: [string, string][]): Name => (s) => list.find(([k]) => k === s)?.[1];
const named = (list: Record<string, string | { l: string }>): Name => (s) => { const x = list[s]; return typeof x === 'object' ? x.l : x; };
/** The registers of the site carry their own steps. */
const register = (table: string): Name => (s) => REGS.find((r) => r.table === table)?.status?.flow.find(([k]) => k === s)?.[1];

/** Names that no module keeps for others to use. */
const REST: Record<string, Record<string, string>> = {
  shipments: L({ on_way: 'On the way', at_port: 'At port' }), cycle_counts: L({ counted: 'Counted, not approved yet' }), invoices: L({ received: 'Not checked yet', matched: 'Matched', exception: 'Differs from the order' }),
  dc_reviews: L({ active: 'In review' }), edoc_inbox: L({ received: 'Waiting for an answer' }),
};

/** Per kind of record of `work_overview()` (0161): the page of the list and the name of a status there. */
export const OPEN_WORK: Record<string, { href: string; name?: Name }> = {
  mr: { href: '/app/requisitions', name: pairs(MR_STATUS) }, rfq: { href: '/app/rfq', name: pairs(RFQ_STATUS) }, po: { href: '/app/orders', name: pairs(PO_STATUS) }, vendor_claims: { href: '/app/vendors/claims', name: claimStatusLabel },
  shipments: { href: '/app/shipments', name: named(REST.shipments) }, lg_shipment_exceptions: { href: '/app/shipments/exceptions' }, stock_docs: { href: '/app/warehouse/belgeler' }, cycle_counts: { href: '/app/warehouse/sayim', name: named(REST.cycle_counts) },
  ncr: { href: '/app/site/ncr', name: register('ncr') }, qc_inspections: { href: '/app/qaqc/inspections', name: named(INSP_STATUS) }, qc_punch: { href: '/app/qaqc/punch', name: named(PUNCH_STATUS) }, qc_certificates: { href: '/app/qaqc/completions', name: named(CERT_STATUS) },
  qc_itps: { href: '/app/qaqc/itp', name: named(ITP_STATUS) }, qc_findings: { href: '/app/qaqc/audits', name: named(CAR_STATUS) },
  hse_events: { href: '/app/site/isg', name: register('hse_events') }, work_permits: { href: '/app/site/permits', name: register('work_permits') }, walkdowns: { href: '/app/site/yuruyus', name: register('walkdowns') }, st_tickets: { href: '/app/site/extra', name: named(TICKET_STATUS) },
  eq_requests: { href: '/app/equipment/requests', name: named(REQ_STATUS) }, eq_work_orders: { href: '/app/equipment/maintenance', name: named(WO_STATUS) }, eq_rental_bills: { href: '/app/equipment/rental-invoices', name: named(BILL_STATUS) },
  invoices: { href: '/app/cost/invoices', name: named(REST.invoices) }, hakedis: { href: '/app/cost/progress-payments' }, fin_budget_changes: { href: '/app/cost/budget' }, fin_change_events: { href: '/app/cost/changes' }, exp_claims: { href: '/app/cost/expenses' },
  edoc_inbox: { href: '/app/edoc/incoming', name: named(REST.edoc_inbox) }, ct_cases: { href: '/app/contracts/cases', name: named(CASE_STATUS) }, ct_instructions: { href: '/app/contracts/instructions', name: named(INSTRUCTION_STATUS) },
  td_tasks: { href: '/app/tender' }, cm_defects: { href: '/app/completions/warranty', name: named(DSTATUS_NAME) }, bd_decisions: { href: '/app/reports/decisions', name: named(DECISION_STATUS) },
  dc_mail: { href: '/app/dcc/mail' }, dc_reviews: { href: '/app/dcc/workflows', name: named(REST.dc_reviews) }, tm_items: { href: '/app/tasks/search' }, hr_leaves: { href: '/app/hr', name: named(LEAVE_STATUS) }, hr_openings: { href: '/app/hr/recruitment', name: named(OSTATUS_NAME) }, it_tickets: { href: '/app/it' },
};

/** The name of a status, or the status itself when nobody named it. Task statuses are records of their own and come in as `own`. */
export const workStatus = (type: string, status: string, own?: Map<string, string>) => own?.get(status) ?? OPEN_WORK[type]?.name?.(status) ?? STATUS[status.toLowerCase()]?.label ?? status;
