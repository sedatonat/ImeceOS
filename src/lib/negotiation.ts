// Negotiating a change (0133): where the talks stand. PCO = our request to the client, CCO = the subcontractor's request to us.
export type Kind = 'pco' | 'cco';
export type Side = 'us' | 'them';
export type Round = { id: string; round_no: number; side: Side; offered_on: string; amount: number; schedule_days: number | null; valid_until: string | null; note: string | null; created_by?: string | null };
export type Decision = 'accept' | 'reject' | 'later';
export type Choice = { id: string; decision: Decision; amount: number | null };

export const OPEN = ['draft', 'submitted', 'pending'];
/** The request itself is the first number on the table: ours to the client, the other side's to us. */
export const opener = (k: Kind): Side => (k === 'pco' ? 'us' : 'them');
const dayGap = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

/** Last number of each side, the distance between them, whose turn it is and for how long. */
export function standing(kind: Kind, asked: number, askedOn: string, rounds: Round[], today: string) {
  const list = [...rounds].sort((a, b) => a.round_no - b.round_no), last = list[list.length - 1];
  const of = (s: Side) => { const r = list.filter((x) => x.side === s).pop(); return r ? Number(r.amount) : opener(kind) === s ? asked : null; };
  const us = of('us'), them = of('them'), lastSide = last?.side ?? opener(kind);
  return {
    us, them, gap: us === null || them === null ? null : Math.abs(us - them), turn: (lastSide === 'us' ? 'them' : 'us') as Side,
    waiting: Math.max(0, dayGap((last?.offered_on ?? askedOn).slice(0, 10), today)), expired: !!last?.valid_until && last.valid_until < today, last,
  };
}
export type Line = { id: string; asked: number; now: number };
/** What the choices come to. `bad` = a line whose amount cannot be read. */
export function settleSum(lines: Line[], choices: Record<string, { decision: Decision; amount: number | null }>) {
  let agreed = 0, later = 0, bad = false, accepted = 0;
  for (const l of lines) {
    const c = choices[l.id];
    if (!c) { bad = true; continue; }
    if (c.decision === 'later') later += l.now;
    else if (c.decision === 'accept') { accepted++; if (c.amount === null || !Number.isFinite(c.amount)) bad = true; else agreed += c.amount; }
  }
  return { asked: lines.reduce((a, l) => a + l.asked, 0), agreed, later, bad, none: accepted === 0 };
}
