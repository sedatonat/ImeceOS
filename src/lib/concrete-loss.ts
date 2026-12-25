// Concrete from the drawing to the invoice: how much more came than the form holds (0167). Plain functions, no database.
import { fmtDay, fmtNum, pctText } from './format';
import { L, tx } from './tx';

export type Pour = {
  id: string; project_id: string; number: string; pour_date: string; element: string | null; location: string | null; grade: string; crew: string | null; vendor_id: string | null; truck_count: number | null; ticket_nos: string | null; po_ref: string | null; status: string;
  ordered: number; came: number | null; invoiced: number | null; drawing: number | null; left: number; why: Why | null; note: string | null;
};
export type Why = 'form' | 'level' | 'spill' | 'pump' | 'soil' | 'ticket' | 'measure' | 'other';
export const WHY = L({ form: 'The form gave way or was too big', level: 'Slab poured too thick', spill: 'Spilled or washed out', pump: 'Left in the pump and its line', soil: 'Uneven ground under it', ticket: 'The ticket says more than came', measure: 'The drawing volume was wrong', other: 'Other' }) as Record<Why, string>;
export const ELEMENT = L({ kolon: 'Column', perde: 'Shear wall', doseme: 'Slab', temel: 'Foundation / raft', kiris: 'Beam', grobeton: 'Lean concrete', peyzaj: 'Landscaping / road', diger: 'Other' }) as Record<string, string>;
export const elementName = (e: string | null) => ELEMENT[e ?? 'diger'] ?? e ?? ELEMENT.diger;
/** Loss that is normal, in percent of the drawing, until the company sets its own: little in a form, more on the ground. */
/** "C16/20 grobeton" is how the class was typed. */
export const gradeText = (g: string | null) => (g ?? '').replace(/grobeton$/i, () => ELEMENT.grobeton.toLowerCase());
export const LIMITS: Record<string, number> = { kolon: 3, perde: 3, doseme: 3, kiris: 3, temel: 5, grobeton: 10, peyzaj: 8, diger: 5 };
export const limitOf = (own: Map<string, number>, e: string | null) => own.get(e ?? 'diger') ?? LIMITS[e ?? 'diger'] ?? 5;

const r2 = (n: number) => Math.round(n * 100) / 100;
/** What stands in this form: the tickets, less what was sent back or poured elsewhere. */
export const usedOf = (p: Pour) => (p.came === null ? null : r2(p.came - p.left));
export const lossOf = (p: Pour) => { const u = usedOf(p); return u === null || p.drawing === null ? null : r2(u - p.drawing); };
export const lossPct = (p: Pour) => { const l = lossOf(p); return l === null ? null : (l / p.drawing!) * 100; };

export type PourState = 'over' | 'short' | 'bill' | 'drawing' | 'told' | 'ok' | 'ahead';
export const POUR_STATE = L({ over: 'More than the limit', short: 'Less than the drawing', bill: 'Invoice above the tickets', drawing: 'Drawing volume missing', told: 'Explained', ok: 'In order', ahead: 'No ticket yet' }) as Record<PourState, string>;
export const POUR_TONE: Record<PourState, 'danger' | 'warn' | 'gold' | 'ok' | 'muted' | 'info'> = { over: 'danger', short: 'warn', bill: 'danger', drawing: 'gold', told: 'info', ok: 'ok', ahead: 'muted' };
/** A cubic metre more or less is the last bucket of the truck, not a loss. */
const SMALL = 0.5;
export function pourState(p: Pour, limit: number): PourState {
  if (p.came === null || p.came <= 0) return 'ahead';
  if (p.invoiced !== null && p.invoiced > p.came + 0.01) return 'bill';
  const loss = lossOf(p);
  if (loss === null) return 'drawing';
  const over = loss > SMALL && lossPct(p)! > limit, short = loss < -SMALL && lossPct(p)! < -1;
  return !over && !short ? 'ok' : p.why ? 'told' : over ? 'over' : 'short';
}
const m3 = (n: number) => `${fmtNum(n, 1)} m³`;
export function pourText(p: Pour, limit: number, today: string): string {
  const s = pourState(p, limit), loss = lossOf(p) ?? 0, pc = pctText(fmtNum(Math.abs(lossPct(p) ?? 0), 1));
  if (s === 'ahead') return p.pour_date < today ? tx('the day has passed, where are the tickets?') : tx('to be poured on {d}', { d: fmtDay(p.pour_date) });
  if (s === 'bill') return tx('{q} more on the invoice than on the tickets', { q: m3(p.invoiced! - p.came!) });
  if (s === 'drawing') return tx('what does the form hold by the drawing?');
  if (s === 'short') return tx('{q} less than the drawing: is the form full?', { q: m3(-loss) });
  if (s === 'told') return WHY[p.why!];
  return loss > 0 ? tx('{q} lost, {p} (limit {l})', { q: m3(loss), p: pc, l: pctText(fmtNum(limit, 1)) }) : tx('nothing lost');
}
export type Group = { key: string; pours: number; drawing: number; used: number; loss: number; pct: number };
/** Pours that have both figures, added up by element or by site. */
export function lossBy(list: Pour[], key: (p: Pour) => string): Group[] {
  const by = new Map<string, Group>();
  for (const p of list) {
    const u = usedOf(p);
    if (u === null || p.drawing === null) continue;
    const k = key(p), g = by.get(k) ?? { key: k, pours: 0, drawing: 0, used: 0, loss: 0, pct: 0 };
    g.pours++; g.drawing = r2(g.drawing + p.drawing); g.used = r2(g.used + u); g.loss = r2(g.used - g.drawing); g.pct = (g.loss / g.drawing) * 100;
    by.set(k, g);
  }
  return [...by.values()].sort((a, b) => b.pct - a.pct || a.key.localeCompare(b.key));
}
/** What was lost beyond the limit: the part somebody can still save next time. */
export const beyond = (p: Pour, limit: number) => { const l = lossOf(p); return l === null ? 0 : Math.max(0, r2(l - (p.drawing! * limit) / 100)); };
