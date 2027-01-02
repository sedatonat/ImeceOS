// The invitation board of an RFQ: what rfq_board() answers (0189), and where each firm stands.
import { lastDay } from './supplier-dates';
import type { Tone } from './supplier';
import { L, tx } from './tx';

export type BoardFirm = {
  vendor: string; name: string; city: string | null; standing: 'approved' | 'candidate'; sample: boolean; source: string; status: 'invited' | 'quoted' | 'declined'; tech: string | null; people: number;
  mail: 'opened' | 'delivered' | 'sent' | 'waiting' | 'bounced' | 'failed' | null; mail_at: string | null; mail_error: string | null;
  sent_at: string | null; opened_at: string | null; entered_at: string | null; seen_at: string | null; inside: boolean; answer: 'yes' | 'no' | null; answered_at: string | null; reason: string | null; note: string | null; terms_at: string | null;
  quoted_at: string | null; quoted_round: number | null; closed: boolean; total: number | null; currency: string | null; owes: boolean; out: boolean; called_at: string | null; reminders: number; reminded_at: string | null; unread: number;
};
export type Board = { now: string; closes_at: string | null; round: number; sealed: boolean; hold: string | null; firms: BoardFirm[] };
/** A firm that sells the items (rfq_firm_list): `lines` are the numbers of the items. */
export type Offer = { vendor_id: string; name: string; city: string | null; standing: 'approved' | 'candidate'; lines: number[]; bought_on: string | null; people: number; has_mail: boolean; sample: boolean; invited: boolean };
export type BoardLine = { id: string; no: number; item: string; qty: number; unit: string; category: string | null };

export const STEPS = L(['Invitation sent', 'Mail arrived', 'Mail opened', 'Signed in to the page', 'Takes part', 'Gave a quote']);
/** Whom "Invite all firms" covers. The choice stays until it is changed (core_choices). */
export type Scope = 'apart' | 'all' | 'approved';
export const SCOPES: [Scope, string][] = L([['apart', 'Approved firms, candidates apart'], ['all', 'Approved firms and candidates'], ['approved', 'Approved firms only']]);
export const scopeOf = (v?: string | null): Scope => (v === 'all' || v === 'approved' ? v : 'apart');
export const NO_BID: [string, string][] = L([['no_capacity', 'No capacity'], ['no_product', 'Does not supply this item'], ['short_time', 'Time too short'], ['not_interested', 'Not interested'], ['no_response', 'No response after calls'], ['other', 'Other']]);
export const noBid = (k?: string | null) => NO_BID.find(([x]) => x === k)?.[1] ?? null;

/** How many of the six steps are done. A later step carries the earlier ones: who quoted has been in. */
export function reached(f: BoardFirm): number {
  return f.status === 'quoted' || f.quoted_at ? 6 : f.answer === 'yes' ? 5 : f.entered_at ? 4 : f.opened_at || f.mail === 'opened' ? 3 : f.mail === 'delivered' ? 2 : f.sent_at ? 1 : 0;
}
export const gone = (f: BoardFirm) => f.out || f.answer === 'no' || f.status === 'declined';
/** Asked for a price in some way: by the button, or on the telephone before this page existed. */
export const asked = (f: BoardFirm) => !!f.sent_at || f.answer !== null || reached(f) >= 5;
export const COUNTS: { key: 'asked' | 'opened' | 'joined' | 'quoted'; label: string; is: (f: BoardFirm) => boolean }[] = [
  { key: 'asked', label: 'Firms invited', is: asked },
  { key: 'opened', label: 'Opened it', is: (f) => asked(f) && reached(f) >= 3 },
  { key: 'joined', label: 'Take part', is: (f) => !gone(f) && reached(f) >= 5 },
  { key: 'quoted', label: 'Have quoted', is: (f) => !gone(f) && reached(f) >= 6 },
];
/** The last day offered when a request has none yet: a week from today, never at a weekend. */
export function lastDayFor(today: string): string {
  const d = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 864e5), week = d.getUTCDay();
  return new Date(d.getTime() + (week === 6 ? 2 : week === 0 ? 1 : 0) * 864e5).toISOString().slice(0, 10);
}
/** Firms that are asked, have not said no and owe the running round a price: the ones to call. */
export const owing = (b: Board) => b.firms.filter((f) => !b.hold && f.sent_at && !gone(f) && f.owes);
/** Firms a reminder would reach: those that owe a price. Nobody twice within an hour. */
export const waiting = (b: Board, now: number) => owing(b).filter((f) => Math.max(Date.parse(f.sent_at!), f.reminded_at ? Date.parse(f.reminded_at) : 0) < now - 36e5);

export type Act = 'quote' | 'remind' | 'write' | 'address' | 'reason' | 'invite' | 'back' | null;
export type Standing = { text: string; tone: Tone | 'dark'; sub?: string | null; act: Act };
/** The word in the table and the one thing to do about it. `open`: the RFQ still takes quotes. */
export function standingOf(f: BoardFirm, b: Pick<Board, 'round' | 'sealed' | 'hold'>, open: boolean): Standing {
  const can = (a: Act): Act => (open && !(b.hold && a === 'remind') ? a : null);
  if (f.out) return { text: tx('Taken off the list'), tone: 'muted', act: can('back') };
  if (gone(f)) return { text: tx('Does not take part'), tone: 'muted', sub: noBid(f.reason), act: 'reason' };
  if (reached(f) === 6) {
    if (f.owes && b.round > 1 && open && !b.hold) return { text: tx('Round {n} awaited', { n: b.round }), tone: 'warn', act: can('remind') };
    return { text: tx('Gave a quote'), tone: 'dark', sub: f.closed ? tx('Closed envelope') : f.quoted_at ? null : tx('Typed in by the buyer'), act: f.closed || b.sealed ? null : 'quote' };
  }
  if (!f.sent_at) return { text: tx('Not invited yet'), tone: 'muted', act: can('invite') };
  if (f.answer === 'yes') return { text: tx('Takes part'), tone: 'ok', act: can('remind') };
  if (f.entered_at) return { text: tx('Signed in, no answer'), tone: 'warn', act: can('write') };
  if (reached(f) === 3) return { text: tx('Opened, not signed in'), tone: 'warn', act: can('remind') };
  if (f.sample) return { text: tx('Invited'), tone: 'muted', sub: tx('Sample record, no e-mail'), act: null };
  if (!f.people) return { text: tx('No e-mail address'), tone: 'danger', act: can('address') };
  if (f.mail === 'bounced') return { text: tx('The e-mail came back'), tone: 'danger', act: can('address') };
  if (f.mail === 'failed') return f.mail_error === 'off' ? { text: tx('Invited'), tone: 'muted', sub: tx('No e-mail was sent'), act: can('write') } : { text: tx('E-mail could not be sent'), tone: 'danger', act: can('address') };
  if (f.mail === 'delivered') return { text: tx('Not opened yet'), tone: 'warn', act: can('remind') };
  return { text: tx('E-mail on its way'), tone: 'muted', act: can('remind') };
}
export const ACTS: Record<Exclude<Act, null>, string> = L({ quote: 'See the quote', remind: 'Remind', write: 'Write a message', address: 'Correct the address', reason: 'See the reason', invite: 'Invite', back: 'Put back' });

/** The last thing that happened with the firm. */
export function lastMove(f: BoardFirm): string | null {
  const all = [f.quoted_at, f.answered_at, f.seen_at, f.entered_at, f.opened_at, f.mail_at, f.sent_at, f.called_at].filter((x): x is string => !!x);
  return all.length ? all.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a)) : null;
}

/** Items that the same firms sell stand together: one card for each group on the board by item. */
export function groups(lines: BoardLine[], offers: Map<string, number[]>): { key: string; lines: BoardLine[]; firms: string[] }[] {
  const out = new Map<string, { key: string; lines: BoardLine[]; firms: string[] }>();
  for (const l of lines) {
    const firms = [...offers].filter(([, n]) => n.includes(l.no)).map(([v]) => v).sort(), key = `${l.category ?? ''}|${firms.join()}`;
    const g = out.get(key) ?? { key, lines: [], firms };
    g.lines.push(l); out.set(key, g);
  }
  return [...out.values()];
}
export { lastDay };
