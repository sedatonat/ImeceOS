import { tx } from './tx';
import { LC } from './tx-labels';
// DCC (Document Control Centre) · constants and view helpers. Modelled on Aconex + Trimble Viewpoint For Projects.
// Codes are English (G-07); the screen shows the label in the user's language.

export const DCC_BASE = '/app/dcc';
export const DCC_MOD = {
  home: 'dcc', mail: 'dcc/mail', docs: 'dcc/documents', reviews: 'dcc/reviews', workflows: 'dcc/reviews', supplier: 'dcc/supplier', settings: 'dcc/settings',
} as const;

/** Correspondence types. reply: suggested type when answering this one. resp/days: default response expectation. */
export type MailType = { code: string; label: string; en: string; desc: string; resp: '' | 'reply' | 'action' | 'approval' | 'info'; days: number; reply: string; docs?: boolean };
export const MAIL_TYPES: MailType[] = LC([
  { code: 'TRN', label: 'Transmittal', en: 'Transmittal', desc: 'Sends documents from the register with their revision; they land in the recipient’s register.', resp: '', days: 10, reply: 'RES', docs: true },
  { code: 'RFI', label: 'Request for information (RFI)', en: 'Request for Information', desc: 'A question awaiting an answer. Shown as overdue once the time passes.', resp: 'reply', days: 7, reply: 'RES' },
  { code: 'TQ', label: 'Technical query (TQ)', en: 'Technical Query', desc: 'Design / specification interpretation; an engineering answer is expected.', resp: 'reply', days: 5, reply: 'RES' },
  { code: 'SI', label: 'Site instruction (SI)', en: 'Site Instruction', desc: 'Instruction from the employer / consultant to the contractor; it is expected to be carried out.', resp: 'action', days: 7, reply: 'RES' },
  { code: 'LET', label: 'Formal letter', en: 'Letter', desc: 'Contractual correspondence; its number and date are evidence.', resp: '', days: 14, reply: 'LET' },
  { code: 'NOT', label: 'Announcement', en: 'Notice', desc: 'Announcement to all companies on the project or to selected recipients; can be pinned to the board.', resp: 'info', days: 0, reply: 'GEN' },
  { code: 'MOM', label: 'Meeting minutes', en: 'Minutes of Meeting', desc: 'Meeting decisions and actions.', resp: 'info', days: 3, reply: 'GEN' },
  { code: 'VOR', label: 'Variation request (VOR)', en: 'Variation Order Request', desc: 'Scope / price change; approval is expected.', resp: 'approval', days: 14, reply: 'RES' },
  { code: 'SUB', label: 'Submittal for approval (material / sample)', en: 'Submittal', desc: 'Material, sample and catalogue approval.', resp: 'approval', days: 10, reply: 'RES', docs: true },
  { code: 'RES', label: 'Reply', en: 'Response', desc: 'Formal answer to a letter; closes the process of the parent letter.', resp: '', days: 0, reply: 'RES' },
  { code: 'GEN', label: 'General mail', en: 'General correspondence', desc: 'Day-to-day communication.', resp: '', days: 0, reply: 'GEN' },
]);
export const mailType = (c?: string | null) => MAIL_TYPES.find((m) => m.code === c);
export const mailTypeLabel = (c?: string | null) => mailType(c)?.label ?? c ?? '—';

export const RESPONSE: [string, string][] = LC([['', 'No response needed'], ['reply', 'Response expected'], ['action', 'Action expected'], ['approval', 'Approval expected'], ['info', 'For information']]);
export const respLabel = (r?: string | null) => RESPONSE.find(([k]) => k === (r ?? ''))?.[1] ?? '—';
export const needsResponse = (r?: string | null) => r === 'reply' || r === 'action' || r === 'approval';

/** Purpose of issue. */
export const PURPOSE: [string, string][] = LC([['IFR', 'For review (IFR)'], ['IFA', 'For approval (IFA)'], ['IFC', 'For construction (IFC)'], ['IFI', 'For information (IFI)'], ['IFT', 'For tender (IFT)'], ['AB', 'As-built']]);
export const purposeLabel = (p?: string | null) => PURPOSE.find(([k]) => k === p)?.[1] ?? p ?? '—';

/** Review code. */
export const CODES: { code: 'A' | 'B' | 'C' | 'D'; label: string; long: string; cls: string }[] = LC([
  { code: 'A', label: 'A · approved', long: 'Approved, can be applied as is', cls: 'border-ok/60 text-ok' },
  { code: 'B', label: 'B · approved with notes', long: 'Can be applied with the comments incorporated; corrected in the next revision', cls: 'border-gold/60 text-gold' },
  { code: 'C', label: 'C · revise', long: 'Rejected; revise and resubmit, not to be applied on site', cls: 'border-danger/60 text-danger' },
  { code: 'D', label: 'D · for information', long: 'Not reviewed / received for information', cls: 'border-border text-muted' },
]);
export const codeOf = (c?: string | null) => CODES.find((x) => x.code === c);
/** Result of several decisions: worst code wins (C > B > A); D if all are D. */
export const worstCode = (cs: (string | null | undefined)[]) => {
  const v = cs.filter(Boolean) as string[];
  if (!v.length) return null;
  if (v.includes('C')) return 'C';
  if (v.includes('B')) return 'B';
  if (v.includes('A')) return 'A';
  return 'D';
};

export const STATE: Record<string, { label: string; cls: string }> = LC({
  wip: { label: 'Work in progress (WIP)', cls: 'border-border text-muted' },
  current: { label: 'Current', cls: 'border-ok/50 text-ok' },
  superseded: { label: 'Superseded', cls: 'border-border text-muted line-through' },
  void: { label: 'Cancelled', cls: 'border-danger/50 text-danger' },
});

export const DISC: [string, string][] = LC([['CIV', 'Civil works'], ['STR', 'Steel / structural'], ['ARC', 'Architectural'], ['MEC', 'Mechanical'], ['PIP', 'Piping'], ['ELE', 'Electrical'], ['INS', 'Instrumentation'], ['HVAC', 'HVAC'], ['FPR', 'Fire protection'], ['GEN', 'General']]);
export const discLabel = (d?: string | null) => DISC.find(([k]) => k === d)?.[1] ?? d ?? '—';
export const DOC_TYPES: [string, string][] = LC([['DWG', 'Drawing'], ['SPC', 'Specification'], ['CAL', 'Calculation'], ['MS', 'Work method statement'], ['ITP', 'Inspection and test plan'], ['RPT', 'Report'], ['LST', 'List'], ['DS', 'Data sheet (DS)'], ['CAT', 'Catalogue'], ['MAN', 'Operation / maintenance manual'], ['CRT', 'Certificate'], ['PRC', 'Procedure'], ['SCH', 'Work schedule'], ['MOD', 'Model (IFC / RVT)'], ['COR', 'Correspondence attachment']]);
export const typeLabel = (t?: string | null) => DOC_TYPES.find(([k]) => k === t)?.[1] ?? t ?? '—';

export const ORG_KINDS: [string, string][] = LC([['home', 'Home company (us)'], ['client', 'Client (employer)'], ['consultant', 'Consultant / supervision'], ['contractor', 'Contractor'], ['subcontractor', 'Subcontractor'], ['vendor', 'Vendor'], ['authority', 'Public authority'], ['other', 'Other']]);
export const orgKindLabel = (k?: string | null) => ORG_KINDS.find(([x]) => x === k)?.[1] ?? k ?? '—';
export const ORG_ROLES: [string, string][] = LC([['member', 'Member'], ['controller', 'Document controller'], ['admin', 'Company admin']]);

/** VDRL item status. */
export const VDR_STATUS: Record<string, { label: string; cls: string }> = LC({
  expected: { label: 'Expected', cls: 'border-border text-muted' },
  submitted: { label: 'Submitted by vendor', cls: 'border-accent/60 text-accent' },
  in_review: { label: 'In review', cls: 'border-warn/60 text-warn' },
  returned: { label: 'Revision requested (C)', cls: 'border-danger/60 text-danger' },
  accepted: { label: 'Accepted (A/B)', cls: 'border-ok/60 text-ok' },
  info: { label: 'For information (D)', cls: 'border-border text-muted' },
  cancelled: { label: 'Cancelled', cls: 'border-border text-muted line-through' },
});
/** Standard vendor document list for a PO (added in one click). */
export const VDRL_TEMPLATE: { code: string; title: string; doc_type: string; required_for: 'IFA' | 'IFI'; weeks: number }[] = LC([
  { code: 'V01', title: 'General arrangement drawing (GA)', doc_type: 'DWG', required_for: 'IFA', weeks: 2 },
  { code: 'V02', title: 'Technical datasheet', doc_type: 'DS', required_for: 'IFA', weeks: 2 },
  { code: 'V03', title: 'Inspection and test plan (ITP)', doc_type: 'ITP', required_for: 'IFA', weeks: 3 },
  { code: 'V04', title: 'Fabrication schedule', doc_type: 'SCH', required_for: 'IFI', weeks: 2 },
  { code: 'V05', title: 'Material certificates (EN 10204 3.1)', doc_type: 'CRT', required_for: 'IFA', weeks: 8 },
  { code: 'V06', title: 'Operation and maintenance manual (O&M)', doc_type: 'MAN', required_for: 'IFA', weeks: 12 },
  { code: 'V07', title: 'Manufacturing data record (MDR)', doc_type: 'RPT', required_for: 'IFA', weeks: 14 },
]);

export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export const addDays = (d: string, n: number) => new Date(new Date(d + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
export const daysLate = (due?: string | null) => (due ? Math.round((new Date(today() + 'T12:00:00Z').getTime() - new Date(due + 'T12:00:00Z').getTime()) / 86400000) : 0);
export const pad = (n: number, w = 6) => String(n).padStart(w, '0');
export const like = (s: string) => `%${s.replace(/[%_,()*]/g, ' ').trim()}%`;
export const fileSize = (b?: number | null) => (!b ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

// ───────── Aconex statuses ─────────
export type Tone = 'ok' | 'warn' | 'danger' | 'gold' | 'info' | 'muted';
export const TONE: Record<string, string> = {
  ok: 'border-ok/60 text-ok', warn: 'border-warn/60 text-warn', danger: 'border-danger/60 text-danger', gold: 'border-gold/60 text-gold', info: 'border-accent/60 text-accent', muted: 'border-border text-muted',
};
export const toneCls = (t?: string | null) => TONE[t ?? 'muted'] ?? TONE.muted;

/** Aconex mail statuses (per recipient): Outstanding · Overdue · Partial · N/A · Responded · Closed-Out. */
export const MAIL_ST: Record<string, { label: string; en: string; tone: Tone }> = LC({
  outstanding: { label: 'Response pending', en: 'Outstanding', tone: 'warn' },
  overdue: { label: 'Gone overdue', en: 'Gone overdue', tone: 'danger' },
  partial: { label: 'Partially answered', en: 'Partial', tone: 'warn' },
  na: { label: 'Not needed here', en: 'N/A', tone: 'muted' },
  responded: { label: 'Answered', en: 'Responded', tone: 'ok' },
  closed: { label: 'Marked closed', en: 'Closed-Out', tone: 'muted' },
  draft: { label: 'Draft', en: 'Draft', tone: 'muted' },
});
/** A recipient's status on this mail: To + response date gives Outstanding/Overdue/Responded; Cc or no date gives N/A. */
export function aconexRcp(r: { kind: string; responded_at?: string | null }, m: { due_date?: string | null; closed_at?: string | null; response_type?: string | null }) {
  if (m.closed_at) return 'closed';
  if (r.kind !== 'to' || !m.due_date || !needsResponse(m.response_type)) return 'na';
  if (r.responded_at) return 'responded';
  return m.due_date < today() ? 'overdue' : 'outstanding';
}
/** Overall status of the mail (sender side). */
export function aconexMail(m: { status?: string; due_date?: string | null; closed_at?: string | null; response_type?: string | null }, rcps: { kind: string; responded_at?: string | null }[]) {
  if (m.status === 'draft') return 'draft';
  if (m.closed_at) return 'closed';
  if (!m.due_date || !needsResponse(m.response_type)) return 'na';
  const to = rcps.filter((r) => r.kind === 'to');
  const done = to.filter((r) => r.responded_at).length;
  if (to.length && done === to.length) return 'responded';
  if (m.due_date < today()) return 'overdue';
  return done ? 'partial' : 'outstanding';
}

/** Aconex Workflows: workflow, step and document-step statuses. */
export const WF_ST: Record<string, { label: string; tone: Tone }> = LC({
  active: { label: 'Ongoing', tone: 'warn' }, completed: { label: 'Fully complete', tone: 'ok' }, terminated: { label: 'Terminated', tone: 'muted' },
});
export const STEP_ST: Record<string, { label: string; tone: Tone }> = LC({
  not_started: { label: 'Not started', tone: 'muted' }, in_progress: { label: 'In review', tone: 'warn' }, overdue: { label: 'Gone overdue', tone: 'danger' },
  completed: { label: 'Fully complete', tone: 'ok' }, skipped: { label: 'Skipped', tone: 'muted' }, terminated: { label: 'Terminated', tone: 'muted' },
});
export const stepSt = (x: { status: string; date_due?: string | null }) => (x.status === 'in_progress' && x.date_due && x.date_due < today() ? 'overdue' : x.status);

/** Vendor document submission status (Aconex Supplier Documents). */
export const SD_ST: Record<string, { label: string; en: string; tone: Tone; bar: string }> = LC({
  not_started: { label: 'Not started', en: 'Not Started', tone: 'muted', bar: 'bg-muted/50' },
  submission_required: { label: 'Submission expected', en: 'Submission Required', tone: 'warn', bar: 'bg-warn' },
  submitted: { label: 'Submitted · in review', en: 'Submitted', tone: 'info', bar: 'bg-accent' },
  canceled: { label: 'Cancelled', en: 'Canceled', tone: 'muted', bar: 'bg-border' },
  completed: { label: 'Fully complete', en: 'Completed', tone: 'ok', bar: 'bg-ok' },
});
export const SD_PKG: Record<string, { label: string; tone: Tone }> = LC({ draft: { label: 'Draft', tone: 'muted' }, active: { label: 'Active', tone: 'ok' }, closed: { label: 'Closed (package)', tone: 'muted' } });

/** Register upload row status (Aconex enhanced upload). */
export const UP_ST: Record<string, { label: string; tone: Tone }> = LC({
  new: { label: 'New', tone: 'info' }, update: { label: 'New revision', tone: 'gold' }, missing: { label: 'Missing information', tone: 'danger' }, ready: { label: 'Ready to register', tone: 'ok' }, placeholder: { label: 'Placeholder', tone: 'muted' },
});

/** Document events (Event Log). */
export const EVENT: Record<string, string> = LC({
  registered: 'Logged in register', superseded: 'New revision', edited: 'Details edited', viewed: 'Document viewed', downloaded: 'Downloaded', transmitted: 'Sent by transmittal',
  received: 'Came in by transmittal', workflow: 'Entered a workflow', reviewed: 'Review outcome', locked: 'Lock applied', unlocked: 'Unlocked', no_longer_in_use: 'Taken out of use', restored: 'Back in use', placeholder: 'Placeholder created', version_restored: 'Old version made current',
});

/** Status of a recipient row (Aconex logic): if a response is needed outstanding / overdue / responded; otherwise read / unread. */
export function rcpStatus(r: { kind: string; read_at?: string | null; responded_at?: string | null }, m: { response_type?: string | null; due_date?: string | null; closed_at?: string | null }) {
  if (r.kind === 'to' && needsResponse(m.response_type)) {
    if (r.responded_at) return { key: 'responded', label: tx('Answered'), cls: 'border-ok/60 text-ok' };
    if (m.closed_at) return { key: 'closed', label: tx('Marked closed'), cls: 'border-border text-muted' };
    if (m.due_date && m.due_date < today()) return { key: 'overdue', label: tx('Overdue {n} d', { n: daysLate(m.due_date) }), cls: 'border-danger/60 text-danger' };
    return { key: 'outstanding', label: tx('Response pending'), cls: 'border-warn/60 text-warn' };
  }
  return r.read_at ? { key: 'read', label: tx('Read'), cls: 'border-border text-muted' } : { key: 'unread', label: tx('Not read'), cls: 'border-gold/60 text-gold' };
}
/** Overall mail status: outstanding while any recipient is pending; done when all have answered. */
export function mailStatus(m: { response_type?: string | null; due_date?: string | null; closed_at?: string | null; status?: string }, rcps: { kind: string; responded_at?: string | null }[]) {
  if (m.status === 'draft') return { key: 'draft', label: tx('Draft'), cls: 'border-border text-muted' };
  if (!needsResponse(m.response_type)) return { key: 'na', label: respLabel(m.response_type), cls: 'border-border text-muted' };
  if (m.closed_at) return { key: 'closed', label: tx('Marked closed'), cls: 'border-border text-muted' };
  const to = rcps.filter((r) => r.kind === 'to');
  const open = to.filter((r) => !r.responded_at).length;
  if (to.length && !open) return { key: 'responded', label: tx('Answered'), cls: 'border-ok/60 text-ok' };
  if (m.due_date && m.due_date < today()) return { key: 'overdue', label: tx('Overdue {n} d', { n: daysLate(m.due_date) }), cls: 'border-danger/60 text-danger' };
  return { key: 'outstanding', label: open < to.length ? tx('Partially answered ({done}/{total})', { done: to.length - open, total: to.length }) : tx('Response pending'), cls: 'border-warn/60 text-warn' };
}
