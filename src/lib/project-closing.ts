// Closing a project (0151): what the records still hold open, and the steps no record knows.
import { L } from './tx';

export type OpenRow = { key: string; n: number; sums: Record<string, number> | null; since: string | null };
export type Closing = { id: string; job_no: string; name: string; active: boolean; near: boolean | null; since: string | null; closed_on: string | null; closed_by: string | null; note: string | null; end: string | null; finish: string | null; done: number | null; rows: OpenRow[] | null; n: number; kinds: number; steps_open: number; steps: number };
export type Step = { id: string; project_id: string; key: string | null; title: string; sort: number; owner_id: string | null; due_on: string | null; status: 'open' | 'done' | 'skipped'; done_on: string | null; note: string | null };

/** The usual steps, in the order they are walked; `after` = days after the end of the contract. */
export const USUAL: { key: string; sort: number; after: number }[] = [
  { key: 'taking_over', sort: 10, after: 30 }, { key: 'site', sort: 20, after: 45 }, { key: 'utilities', sort: 30, after: 60 }, { key: 'insurance', sort: 40, after: 90 }, { key: 'account', sort: 50, after: 120 }, { key: 'sgk', sort: 60, after: 150 },
  { key: 'retention', sort: 70, after: 180 }, { key: 'release', sort: 80, after: 200 }, { key: 'archive', sort: 90, after: 210 }, { key: 'bank', sort: 100, after: 240 }, { key: 'final', sort: 110, after: 365 },
];
export const STEP = L({
  taking_over: 'Taking-over certificate', site: 'Handing back the site', utilities: 'Electricity, water and internet contracts', insurance: 'End of the insurance policies', account: 'Final account', sgk: 'Clearance from the social security', retention: 'Collecting the retention',
  release: 'Mutual release with the client', archive: 'Collecting the archive', bank: 'Project bank account', final: 'Final acceptance',
}) as Record<string, string>;
export const stepTitle = (s: { key: string | null; title: string }) => (s.key && STEP[s.key]) || s.title;

export const OPEN_ROW = L({
  mr: 'Requests not finished', po: 'Orders not closed', ship: 'Shipments that have not arrived', pay: 'Invoices we have to pay', bill: 'Certificates the client has not paid', bond_out: 'Our guarantees with the client', bond_in: 'Guarantees of subcontractors we hold', cheque: 'Cheques and notes on their way',
  change: 'Changes not settled', claim: 'Claims still running', ncr: 'Open non-conformities', punch: 'Snags', handover: 'Systems not signed over', defect: 'Defects reported by the client', permit: 'Work permits not closed', stock: 'Material left in the warehouse', machine: 'Machines still on site', rental: 'Rented machines still paid for',
  people: 'People still registered here', bed: 'People living in the camp', device: 'Phones and computers handed out', paper: 'Insurance and permit papers', action: 'Meeting actions', lesson: 'No lesson has been written',
}) as Record<string, string>;
/** The list behind each row, narrowed to the project where the page can do it. */
export const openHref = (key: string, p: { id: string; job_no: string }): string => ({
  mr: `/app/requisitions?f_project_code=${p.job_no}`, po: `/app/orders?f_project_code=${p.job_no}`, ship: `/app/shipments?prj=${p.id}`, pay: '/app/cost/payments', bill: '/app/accounting/collections', bond_out: '/app/cost/bonds', bond_in: '/app/cost/bonds', cheque: '/app/cost/cheques',
  change: `/app/cost/changes?p=${p.id}`, claim: `/app/contracts/claims?p=${p.id}`, ncr: `/app/site/ncr?p=${p.id}`, punch: '/app/qaqc/punch', handover: `/app/completions?p=${p.id}`, defect: `/app/completions/warranty?p=${p.id}`, permit: `/app/site/permits?p=${p.id}`, stock: '/app/wms/surplus',
  machine: '/app/equipment/assets', rental: '/app/equipment/rentals', people: '/app/hr', bed: '/app/camp', device: '/app/it', paper: `/app/contracts/papers?p=${p.id}`, action: '/app/site/teslim', lesson: '/app/site/ders',
} as Record<string, string>)[key] ?? `/app/projects/${p.id}`;

export type Phase = 'closing' | 'loose' | 'near' | 'running' | 'closed';
/** closing = somebody is on it; loose = switched off although things are open; near = the end is close and nobody has begun. */
export const phaseOf = (p: Closing): Phase => (p.closed_on ? 'closed' : p.since ? 'closing' : !p.active ? 'loose' : p.near ? 'near' : 'running');
