import { tx } from './tx';

/** Notification topics: name and what they are about. Keys are notifications.topic (0125). */
const T: Record<string, [string, string]> = {
  task_overdue: ['Late tasks', 'A task that stays late keeps one line; no new notification is opened every day.'],
  task_due: ['Tasks due tomorrow', 'Only those assigned to you.'],
  todo_reminder: ['Reminders you set', 'From your own to-do list, at the time you chose.'],
  task_stale: ['Tasks nobody touched', 'Work that was not updated for 7 or 14 days.'],
  task_assigned: ['Tasks assigned to you', 'New work given to you.'],
  task_approval: ['Task approvals', 'Cards waiting for your approval.'],
  task_status: ['Task status changes', 'Your cards that were approved, rejected or moved.'],
  task_follow: ['Tasks you follow', 'Changes on cards you follow or opened.'],
  task_comment: ['Task comments', 'New comments on your cards.'], task_mention: ['Mentions in tasks', 'Someone wrote your name on a card.'], task_delegation: ['Delegated tasks', 'Work handed over to you or by you.'],
  due: ['Coming due dates', 'Quality records whose date is near.'], overdue: ['Overdue quality records', 'NCRs whose date has passed.'],
  documents: ['Employee documents', 'Documents that expired or expire within 30 days.'], permit_training: ['Expired training on a work permit', 'Someone in your team was put on a permit with expired safety training.'],
  assigned: ['NCRs assigned to you', 'Opened or assigned to you or your team.'], pending: ['Work waiting for you', 'A step that cannot go on without you.'], approval: ['Approvals waiting for you', 'Leave, expenses and closures you decide on.'],
  mention: ['Your name was mentioned', 'Someone wrote your name.'], entry: ['New entries', 'New messages on records you follow.'], stage: ['Stage changes', 'Records that moved to another stage.'], closed: ['Closed and decided', 'Records closed and requests answered.'],
  dc_mail: ['Letters to you', 'Correspondence in document control.'], dc_response: ['Replies to your letters', 'Correspondence in document control.'], dc_due: ['Replies and reviews due', 'Document control dates near or passed.'], dc_transmittal: ['Documents sent to you', 'Transmittals in document control.'],
  dc_review: ['Reviews assigned to you', 'Documents to review.'], dc_review_done: ['Finished reviews', 'Reviews you started.'], dc_notice: ['Announcements', 'Notices for everyone in the project.'], dc_sd_request: ['Documents requested', 'Supplier documents.'], dc_sd_submit: ['Documents submitted', 'Supplier documents.'],
  risk: ['Risks you look after', 'A new one, or the day to look at it again has come.'], board: ['Board decisions', 'Topics, meetings and decisions that concern you.'], project_closing: ['Project closing', 'Your steps when a project is closed.'],
  rfq_firm: ['Firms in your RFQs', 'A firm accepted or declined an invitation, or sent a quote.'], rfq_firm_message: ['Messages from firms', 'Questions and messages of the firms in your RFQs.'], rfq_auction: ['E-auctions', 'A start that waits for you, a round or an auction that is over, a bid to take back.'],
  permission: ['Permission requests', 'Someone asks you for a permission, or yours was answered.'],
};
export const topicName = (k: string) => (T[k] ? tx(T[k][0]) : tx('Other notifications'));
export const topicText = (k: string) => (T[k] ? tx(T[k][1]) : '');

export const TIMINGS = ['now', 'daily', 'weekly', 'off'] as const;
export type Timing = (typeof TIMINGS)[number];
const W: Record<Timing, [string, string]> = {
  now: ['At once', 'When it happens.'], daily: ['Morning summary', 'Every day at 08:00.'], weekly: ['Weekly summary', 'Monday at 08:00.'], off: ['Switched off', 'Kept in the list as read; critical ones still come.'],
};
export const timingName = (t: Timing) => tx(W[t][0]);
export const timingText = (t: Timing) => tx(W[t][1]);

/** The newest line per task; the days of the older ones are added up. Other notifications each keep their own line. */
export function foldLines<R extends { id: string; subject: string | null; times: number; read_at: string | null }>(rows: R[]): R[] {
  const seen = new Map<string, R>(), out: R[] = [];
  for (const r of rows) {
    const first = r.subject ? seen.get(r.subject) : undefined;
    if (first) { first.times += r.times; if (!r.read_at) first.read_at = null; continue; }
    const copy = { ...r }; out.push(copy); if (r.subject) seen.set(r.subject, copy);
  }
  return out;
}
