import { tx } from './tx';

/** What the database does by itself (pg_cron), in plain words. A job without a line here is shown by its own name. */
const J: Record<string, string> = {
  'nc-remind': 'Quality records: due, late and raised', 'dc-remind': 'Document control: replies and reviews due', 'edoc-try-queue': 'E-documents: queue of the test provider', 'ms-order': 'Requisitions from the minimum stock',
  'fx-tcmb': 'Exchange rates of the central bank', 'core-jobs-tidy': 'Clearing the old history of this list', 'tm-hourly': 'Tasks: recurring work, due and late', 'tm-todos': 'Reminders you set', 'it-sub-turn': 'Software subscriptions: renewal',
  'dh-daily': 'Data health: daily check', 'fin-cash-keep': 'Weekly cash: keeping the forecast', 'hr-certificates': 'Employee documents that expire', 'rfq-followups': 'Quotation requests: follow-up', 'ct-remind': 'Contracts and claims', 'td-remind': 'Tenders',
  'en-remind': 'Design', 'cm-remind': 'Handover', 'cp-remind': 'Camp and services', 're-remind': 'Property', 'fn-remind': 'Financing', 'fb-remind': 'Fabrication and erection', 'rk-remind': 'Project risks', 'la-remind': 'Land and neighbours', 'jv-remind': 'Joint ventures',
  'acc-money-remind': 'Late clients and money', 'po-material-remind': 'Returned and handed out material', 'hr-people-remind': 'Training, rotation and permits', 'rp-gap-remind': 'Reports, meters and subscriptions', 'st-plan-remind': 'Tomorrow on site', 'approval-morning': 'Decisions that wait: one line in the morning',
  'demo-daily-feed': 'Sample company: work of the day', 'demo-routines': 'Sample company: routines', 'demo-vehicle-signal': 'Sample company: vehicles',
};
export const jobName = (k: string) => (J[k] ? tx(J[k]) : k);
export type Job = { name: string; schedule: string; last_at: string | null; ok: boolean | null; message: string | null; failed: number };
