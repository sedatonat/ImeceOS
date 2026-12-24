// Task Management (Jira logic) · T-01…T-08 · details: claude/task-management-jira.md
// Pure helpers only (shared by client and server). Database work is in lib/tasks-server.ts.

import { tx, L } from './tx';
import { LC } from './tx-labels';
import { istDay } from './day';

export type Cat = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type Status = { code: string; name: string; name_en: string; category: Cat; color: string | null; sort: number };
export type Transition = {
  id: string; workflow_code: string; from_status: string | null; to_status: string; name: string;
  conditions: string[]; validators: string[]; post: string[]; screen: string | null; approval: { label: string; rule: string }[] | null; sort: number;
};
export type WorkType = { code: string; name: string; level: number; workflow_code: string; icon: string | null; sort: number };
export type Workflow = { code: string; name: string; version: number; statuses: string[]; initial: string; note: string | null };
export type Space = {
  id: string; key: string; name: string; category: 'central' | 'project' | 'site' | 'personal'; project_id: string | null; department: string | null;
  team_code: string | null; company_id?: string | null; lead_id: string | null; categories?: string[]; wip: Record<string, number>; cycles: boolean; seq: number; description: string | null; archived_at: string | null;
};
export type Item = {
  id: string; space_id: string; seq: number; key: string; type_code: string; parent_id: string | null; title: string; description: string | null;
  status: string; resolution: string | null; priority: 'highest' | 'high' | 'normal' | 'low' | 'lowest'; assignee_id: string | null; reporter_id: string | null;
  start_date: string | null; due_date: string | null; sent_by?: string | null; estimate_min: number | null; rank: number; confidential: boolean; labels: string[];
  category?: string | null; time_class?: string | null; complexity?: string | null; impact?: string | null; routine_code?: string | null;
  eta_date?: string | null; meeting_date?: string | null; related_ids?: string[];
  recurrence_id: string | null; meeting_id: string | null; source: string | null; source_ref: string | null;
  created_at: string; updated_at: string; resolved_at: string | null; archived_at: string | null;
};

export const PRIORITY: [Item['priority'], string, string][] = LC([
  ['highest', 'Highest', 'text-danger'], ['high', 'High', 'text-warn'], ['normal', 'Normal', 'text-muted'], ['low', 'Low', 'text-muted'], ['lowest', 'Lowest', 'text-muted'],
]);
export const prioRank = (p?: string | null) => { const n = PRIORITY.findIndex((x) => x[0] === p); return n < 0 ? 9 : n; };
export const PRIO_MARK: Record<string, string> = { highest: '▲▲', high: '▲', normal: '=', low: '▼', lowest: '▼▼' };
/** Card fields taken over from Jira (0123). */
export const TIME_CLASS: [string, string][] = LC([['A', 'A · 0–5 min'], ['B', 'B · 5–15 min'], ['C', 'C · 15–30 min'], ['D', 'D · 30–60 min'], ['E', 'E · 1–2 hours'], ['F', 'F · over 2 hours']]);
export const GRADES = ['A', 'B', 'C', 'D', 'E'];
export const prioLabel = (p?: string | null) => PRIORITY.find((x) => x[0] === p)?.[1] ?? '—';
export const prioTone = (p?: string | null) => PRIORITY.find((x) => x[0] === p)?.[2] ?? 'text-muted';

export const CAT_TONE: Record<Cat, string> = { TODO: 'border-border text-muted', IN_PROGRESS: 'border-accent/60 text-accent', DONE: 'border-ok/60 text-ok' };
export const statusTone = (s?: Status | null) =>
  !s ? 'border-border text-muted'
    : s.color === 'warn' ? 'border-warn/60 text-warn'
    : s.color === 'gold' ? 'border-gold/60 text-gold'
    : CAT_TONE[s.category];

export const SPACE_CAT: [Space['category'], string][] = LC([['central', 'Central'], ['project', 'Project team'], ['site', 'Site'], ['personal', 'Personal']]);
/** Department codes (English base, G-07). Space key: <jobno>-<department> (T-06). */
export const DEPTS: [string, string][] = LC([
  ['PRC', 'Procurement'], ['LOG', 'Logistics'], ['WH', 'Warehouse'], ['QC', 'Quality'], ['HSE', 'Health and safety'], ['DSN', 'Design'], ['PLN', 'Planning'],
  ['SITE', 'Site'], ['CTR', 'Contract management'], ['FIN', 'Cost · finance'], ['BID', 'Bidding'], ['EQP', 'Plant and equipment'], ['DCC', 'Controlled document'], ['PM', 'Project management'], ['SCM', 'SCM · general'],
]);
export const deptLabel = (d?: string | null) => DEPTS.find((x) => x[0] === d)?.[1] ?? d ?? '—';

export const SPACE_ROLES: [string, string, string][] = LC([
  ['admin', 'Administrator', 'Space settings, members, archive, reopen'],
  ['lead', 'Space lead', 'Assigns, edits, cancels'],
  ['member', 'Member', 'Creates, edits and progresses tasks'],
  ['contributor', 'Contributor', 'Progresses only tasks assigned to them'],
  ['viewer', 'Viewer', 'View only'],
  ['external', 'External party', 'Subcontractor / vendor / employer: only tasks linked to them (T-07)'],
]);

export const LINK_TYPES: [string, string, string][] = LC([
  ['blocks', 'blocks', 'is blocked by'], ['relates', 'relates to', 'relates to'], ['duplicates', 'duplicates', 'is duplicated by'], ['clones', 'clones', 'is cloned by'],
]);
export const RECORD_TYPES: [string, string][] = LC([
  ['WPS', 'WPS'], ['CC', 'Cost code'], ['ITM', 'Item code'], ['MR', 'Requisition (MR)'], ['RFQ', 'Request for quotation'], ['PO', 'Order'], ['SHP', 'Shipment'],
  ['TRP', 'Trip'], ['NCR', 'NCR'], ['MRR', 'Receiving report'], ['VAR', 'Variation'], ['DOC', 'Controlled document'], ['ACTV', 'Plan activity'], ['EQ', 'Equipment'], ['PRJ', 'Project'],
]);
/** ERP page of a record link (if any). */
export function recordHref(t: string, ref: string): string | null {
  const q = encodeURIComponent(ref);
  switch (t) {
    case 'MR': return `/app/requisitions?q=${q}`;
    case 'RFQ': return `/app/rfq?q=${q}`;
    case 'PO': return `/app/orders?q=${q}`;
    case 'SHP': return `/app/shipments?q=${q}`;
    case 'NCR': return `/app/site/ncr?q=${q}`;
    case 'WPS': case 'CC': return `/app/wps?q=${q}`;
    case 'EQ': return `/app/equipment/assets/${q}`;
    case 'DOC': return `/app/dcc/documents?q=${q}`;
    default: return null;
  }
}

export const CONDITION_TEXT: Record<string, string> = LC({
  can_act: 'Assignee, reporter or a member of the space',
  lead: 'Space lead / administrator only',
  sender: 'Only the person who sent it, until the chief sends it on',
  chief: "The sender's manager (or deputy)",
  manager: 'The manager above that manager (or deputy)',
  approver: 'Whoever gave the last approval, or the space administrator',
  no_approval_needed: 'If this type has no approval step',
});
export const VALIDATOR_TEXT: Record<string, string> = LC({
  comment_required: 'Reason / note required',
  subtasks_done: 'All subtasks must be finished',
  checklist_done: 'Checklist must be completed',
  wps_cc: 'WPS and cost code must be linked',
});
export const POST_TEXT: Record<string, string> = LC({
  set_start: 'Today if the start date is empty',
  start_approvals: 'Start approval steps, notify approvers',
  void_approvals: 'Close the open approval step',
  approve_step: 'Record the approval',
  reject_step: 'Record the rejection, tell the sender',
  back_step: 'Return to the chief step, tell the sender',
  revoke_step: 'Ask the manager step again',
  archive: 'Take the card off the board',
  unarchive: 'Bring the card back to the board',
  resolution_done: 'Resolution = Completed · if recurring, open the next one',
  resolution_cancelled: 'Resolution = Cancelled',
  resolution_skipped: 'Resolution = Not done',
  clear_resolution: 'Clear resolution',
  notify_lead: 'Notify space lead',
  notify_reporter: 'Notify requester',
  assign_me: 'Assign the person making the transition',
});
export const SCREEN_TEXT: Record<string, string> = LC({ hold: 'Reason for hold', reject: 'Reason', resolve: 'Resolution note' });
export const RESOLUTION: Record<string, string> = LC({ done: 'Fully complete', cancelled: 'Cancelled', skipped: 'Not done', duplicate: 'Duplicate' });
export const FREQ: [string, string][] = LC([['daily', 'Daily'], ['nightly', 'Every night'], ['weekly', 'Weekly'], ['biweekly', 'Every two weeks'], ['monthly', 'Monthly'], ['last_workday', 'Last working day of the month'], ['yearly', 'Yearly']]);
export const WEEKDAYS: [string, string][] = LC([['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat'], ['7', 'Sun']]);

// ───────── Date ─────────
export const todayTR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const isLate = (i: Pick<Item, 'due_date' | 'resolved_at'>, t = todayTR()) => !i.resolved_at && !!i.due_date && i.due_date < t;
export const staleDays = (i: Pick<Item, 'updated_at'>) => Math.floor((Date.now() - Date.parse(i.updated_at)) / 864e5);

export const freqText = (r: { freq: string; weekdays: string; at_time: string }) => {
  const days = r.weekdays.split('').map((c) => WEEKDAYS.find((w) => w[0] === c)?.[1]).filter(Boolean).join(' ');
  const f = FREQ.find((x) => x[0] === r.freq)?.[1] ?? r.freq;
  return ['daily', 'nightly', 'weekly', 'biweekly'].includes(r.freq) ? `${f} · ${days} · ${r.at_time}` : `${f} · ${r.at_time}`;
};

// ───────── TQL (a simple version of Jira JQL) ─────────
// Example: space = IST01-PRC AND statusCategory != Done AND assignee = currentUser() AND due < endOfWeek() ORDER BY due
// Fields: space, type, status, statusCategory, assignee, reporter, priority, due, created, updated, label, wps, cc, record, text, parent, resolution,
//         category, timeclass, complexity, impact, routine, related, eta, meeting
// Operators: = != IN NOT IN ~ > < >= <= IS EMPTY IS NOT EMPTY
// Functions: currentUser() now() startOfWeek() endOfWeek() startOfMonth() endOfMonth() and relative days such as -7d / +3d
export type Clause = { f: string; op: string; v: string[] };
export type Tql = { clauses: Clause[]; order?: { f: string; desc: boolean }; error?: string };
export const TQL_FIELDS = ['space', 'type', 'status', 'statuscategory', 'assignee', 'reporter', 'priority', 'due', 'created', 'updated', 'label', 'wps', 'cc', 'record', 'text', 'parent', 'resolution', 'key', 'category', 'timeclass', 'complexity', 'impact', 'routine', 'related', 'eta', 'meeting'];

export function parseTql(q: string): Tql {
  const src = q.trim();
  if (!src) return { clauses: [] };
  let body = src, order: Tql['order'];
  const om = src.match(/\s*ORDER\s+BY\s+([a-zA-Z]+)(\s+(ASC|DESC))?\s*$/i);
  if (om) { body = src.slice(0, om.index); order = { f: om[1].toLowerCase(), desc: (om[3] ?? '').toUpperCase() === 'DESC' }; }
  if (/\bOR\b/i.test(body)) return { clauses: [], order, error: tx('OR is not supported yet; use IN (a, b).') };
  const parts = body.split(/\s+AND\s+/i).map((s) => s.trim()).filter(Boolean);
  const clauses: Clause[] = [];
  for (const p of parts) {
    const m = p.match(/^([a-zA-Z]+)\s*(!=|>=|<=|=|>|<|~|\bNOT\s+IN\b|\bIN\b|\bIS\s+NOT\b|\bIS\b)\s*(.+)$/i);
    if (!m) return { clauses: [], order, error: tx('Not understood: “{part}”', { part: p }) };
    const f = m[1].toLowerCase();
    if (!TQL_FIELDS.includes(f)) return { clauses: [], order, error: tx('Unknown field: {field}. Fields: {list}', { field: m[1], list: TQL_FIELDS.join(', ') }) };
    const op = m[2].toUpperCase().replace(/\s+/g, ' ');
    let raw = m[3].trim();
    let v: string[];
    if (op === 'IN' || op === 'NOT IN') { raw = raw.replace(/^\(|\)$/g, ''); v = raw.split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean); }
    else v = [raw.replace(/^["']|["']$/g, '')];
    clauses.push({ f, op, v });
  }
  return { clauses, order };
}

/** Resolves relative dates and functions. */
export function resolveDate(v: string, t = todayTR()): string {
  const s = v.toLowerCase();
  const day = (new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7; // Mon=0
  if (s === 'now()' || s === 'today()') return t;
  if (s === 'startofweek()') return addDays(t, -day);
  if (s === 'endofweek()') return addDays(t, 6 - day);
  if (s === 'startofmonth()') return t.slice(0, 8) + '01';
  if (s === 'endofmonth()') return addDays(addDays(t.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1);
  const m = s.match(/^([+-]?\d+)d$/);
  if (m) return addDays(t, Number(m[1]));
  return v;
}

export type Ctx = {
  me: string; spaces: Record<string, Space>; statuses: Record<string, Status>; people: Record<string, string>;
  records: Record<string, { record_type: string; record_ref: string }[]>; keyOf: Record<string, string>;
};
const norm = (s: string) => s.toLocaleLowerCase('tr-TR');
/** In-memory filter (enough until tasks reach tens of thousands; then translate to SQL). */
export function runTql(items: Item[], q: Tql, c: Ctx): Item[] {
  const t = todayTR();
  const val = (i: Item, f: string): string[] => {
    switch (f) {
      case 'space': return [c.spaces[i.space_id]?.key ?? ''];
      case 'type': return [i.type_code];
      case 'status': return [i.status, c.statuses[i.status]?.name ?? '', c.statuses[i.status]?.name_en ?? ''];
      case 'statuscategory': return [c.statuses[i.status]?.category ?? ''];
      case 'assignee': return [i.assignee_id ?? '', c.people[i.assignee_id ?? ''] ?? ''];
      case 'reporter': return [i.reporter_id ?? '', c.people[i.reporter_id ?? ''] ?? ''];
      case 'priority': return [i.priority];
      case 'due': return [i.due_date ?? ''];
      case 'created': return [istDay(i.created_at)];
      case 'updated': return [istDay(i.updated_at)];
      case 'label': return i.labels;
      case 'wps': return (c.records[i.id] ?? []).filter((r) => r.record_type === 'WPS').map((r) => r.record_ref);
      case 'cc': return (c.records[i.id] ?? []).filter((r) => r.record_type === 'CC').map((r) => r.record_ref);
      case 'record': return (c.records[i.id] ?? []).map((r) => r.record_ref);
      case 'text': return [i.title, i.description ?? '', i.key];
      case 'parent': return [i.parent_id ? c.keyOf[i.parent_id] ?? '' : ''];
      case 'resolution': return [i.resolution ?? ''];
      case 'key': return [i.key];
      case 'category': return [i.category ?? ''];
      case 'timeclass': return [i.time_class ?? ''];
      case 'complexity': return [i.complexity ?? ''];
      case 'impact': return [i.impact ?? ''];
      case 'routine': return [i.routine_code ?? ''];
      case 'related': return (i.related_ids ?? []).flatMap((x) => [x, c.people[x] ?? '']);
      case 'eta': return [i.eta_date ?? ''];
      case 'meeting': return [i.meeting_date ?? ''];
    }
    return [];
  };
  const want = (v: string, f: string) => {
    if (v.toLowerCase() === 'currentuser()') return c.me;
    if (['due', 'created', 'updated', 'eta', 'meeting'].includes(f)) return resolveDate(v, t);
    if (f === 'statuscategory') { const x = v.toLowerCase().replace(/\s/g, ''); return x === 'todo' ? 'TODO' : x === 'inprogress' ? 'IN_PROGRESS' : x === 'done' ? 'DONE' : v; }
    return v;
  };
  const eq = (a: string, b: string, f: string) => (f === 'wps' ? a === b || a.startsWith(b + '.') : norm(a) === norm(b));
  const out = items.filter((i) => q.clauses.every(({ f, op, v }) => {
    const have = val(i, f).filter((x) => x !== undefined);
    const W = v.map((x) => want(x, f));
    switch (op) {
      case '=': return have.some((h) => eq(h, W[0], f));
      case '!=': return !have.some((h) => eq(h, W[0], f));
      case 'IN': return have.some((h) => W.some((w) => eq(h, w, f)));
      case 'NOT IN': return !have.some((h) => W.some((w) => eq(h, w, f)));
      case '~': return have.some((h) => norm(h).includes(norm(W[0])));
      case '>': return have.some((h) => !!h && h > W[0]);
      case '<': return have.some((h) => !!h && h < W[0]);
      case '>=': return have.some((h) => !!h && h >= W[0]);
      case '<=': return have.some((h) => !!h && h <= W[0]);
      case 'IS': return W[0].toUpperCase() === 'EMPTY' ? have.every((h) => !h) : false;
      case 'IS NOT': return W[0].toUpperCase() === 'EMPTY' ? have.some((h) => !!h) : false;
    }
    return true;
  }));
  if (q.order) {
    const f = q.order.f, d = q.order.desc ? -1 : 1;
    const k = (i: Item) => f === 'rank' ? String(i.rank).padStart(20, '0') : f === 'priority' ? String(prioRank(i.priority)) : f === 'key' ? `${c.spaces[i.space_id]?.key}-${String(i.seq).padStart(8, '0')}` : (val(i, f)[0] ?? '');
    out.sort((a, b) => (k(a) < k(b) ? -d : k(a) > k(b) ? d : 0));
  }
  return out;
}

export const TQL_EXAMPLES: [string, string][] = L([
  ['My open tasks', 'assignee = currentUser() AND statusCategory != Done ORDER BY due'],
  ['Due this week', 'statusCategory != Done AND due <= endOfWeek() ORDER BY due'],
  ['Overdue tasks', 'statusCategory != Done AND due < now() ORDER BY due'],
  ['Waiting for approval', 'status IN (APPROVAL_CHIEF, APPROVAL_MANAGER)'],
  ['HVAC work package (including sub-WPS)', 'wps = 03.02.04 AND statusCategory != Done'],
  ['Tasks linked to an order', 'record = PO-2026-0418'],
  ['Meeting actions', 'type = ACT AND statusCategory != Done ORDER BY due'],
]);

// ───────── Board (Jira) · 0027 ─────────
export type BoardCol = { name: string; statuses: string[]; min: number | null; max: number | null };
export type Board = {
  id: string; space_id: string | null; name: string; filter: string; admins: string[]; columns: BoardCol[];
  constraint_type: 'none' | 'count' | 'count_nosub'; swimlane: 'none' | 'query' | 'story' | 'assignee' | 'epic' | 'space';
  swimlane_queries: { name: string; tql: string }[]; card_color: 'none' | 'type' | 'priority' | 'assignee' | 'query';
  card_colors: { tql: string; color: string }[]; card_fields: string[]; days_in_column: boolean;
  quick_filters: { name: string; tql: string; description?: string }[];
  working_days: { tz: string; days: number[]; off: string[] }; hide_done_days: number; estimation: string;
};
/** Board settings left menu (same order as Jira). */
export const BOARD_TABS: [string, string][] = LC([
  ['details', 'Board details'], ['working-days', 'Working day setup'], ['estimation', 'Estimation'], ['columns', 'Table columns'],
  ['swimlanes', 'Swimlanes'], ['card-colors', 'Card colours'], ['card-layout', 'Card layout'], ['quick-filters', 'Quick filters'],
]);
export const CONSTRAINTS: [Board['constraint_type'], string][] = LC([['none', 'None'], ['count', 'Issue count'], ['count_nosub', 'Issue count (excluding subtasks)']]);
export const SWIMLANES: [Board['swimlane'], string, string][] = LC([
  ['query', 'Query', 'Each swimlane is a TQL query; items matching none go to the “Other” lane.'],
  ['story', 'Parent task', 'Subtasks under their parent; tasks without subtasks in their own lane.'],
  ['assignee', 'Assignee', 'One lane per person; unassigned at the bottom.'],
  ['epic', 'Epic', 'One lane per epic; items without an epic at the bottom.'],
  ['space', 'Space', 'If the board shows several spaces, one lane per space.'],
  ['none', 'None', 'No swimlanes.'],
]);
export const CARD_COLORS: [Board['card_color'], string][] = LC([['type', 'Work type'], ['priority', 'Priority'], ['assignee', 'Assignee'], ['query', 'Query'], ['none', 'None']]);
/** Extra fields that can be shown on a card (Card layout: at most 3). */
export const CARD_FIELDS: [string, string][] = LC([['due', 'Final date'], ['priority', 'Priority'], ['labels', 'Labels'], ['wps', 'WPS'], ['record', 'Linked record'], ['reporter', 'Reporter'], ['created', 'Creation date'], ['start', 'Start'], ['estimate', 'Estimation'], ['category', 'Category'], ['eta', 'Expected finish'], ['timeclass', 'Time class']]);
export const GROUP_BY: [string, string][] = LC([['none', 'None'], ['assignee', 'Assignee'], ['epic', 'Epic'], ['priority', 'Priority'], ['label', 'Label'], ['category', 'Category'], ['type', 'Work type'], ['subtask', 'Subtask']]);
export const HIDE_DONE: [number, string][] = LC([[0, 'Never'], [1, '1 day'], [7, '1 week'], [14, '2 weeks'], [30, '4 weeks'], [60, '8 weeks']]);
export const TYPE_COLOR: Record<string, string> = { INI: '#9d7cd8', EPC: '#bb9af7', TSK: '#7aa2f7', ACT: '#2ac3de', REQ: '#e0af68', APR: '#ff9e64', EXP: '#f7768e', WDN: '#73daca', ISS: '#db4b4b', MLS: '#c0caf5', SUB: '#565f89' };
export const PRIO_COLOR: Record<string, string> = { highest: '#db4b4b', high: '#ff9e64', normal: '#7aa2f7', low: '#9ece6a', lowest: '#c0caf5' };
export const hueOf = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 50% 50%)`; };
/** Column category: as in Jira the first column is "new", the last "done", the rest "in progress". */
export const colTone = (i: number, n: number) => (i === 0 ? 'TODO' : i === n - 1 ? 'DONE' : 'IN_PROGRESS');
