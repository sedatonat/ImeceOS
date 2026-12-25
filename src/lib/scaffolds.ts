import { dayDiff } from './claims';
import { L } from './tx';

/*
 * Scaffolds and temporary works: may anybody go up today?
 * Checked before the first use, at least every seven days, after a change and after a storm. A shoring also before it is taken down.
 */
export const SKINDS = ['scaffold', 'mobile', 'shoring', 'excavation', 'platform'] as const;
export type SKind = (typeof SKINDS)[number];
export const SKIND_NAME: Record<SKind, string> = L({ scaffold: 'Scaffold', mobile: 'Mobile scaffold', shoring: 'Shoring and props', excavation: 'Edge of an excavation', platform: 'Loading platform' });
export type CheckKind = 'release' | 'weekly' | 'weather' | 'changed' | 'strike';
export const CHECK_NAME: Record<CheckKind, string> = L({ release: 'Handover', weekly: 'Weekly check', weather: 'After a storm or an earthquake', changed: 'After a change', strike: 'Before taking down' });

export type Scaffold = {
  id: string; project_id: string; number: string; kind: SKind; title: string; location_id: string | null; vendor_id: string | null; height_m: number | null; max_kg: number | null; drawn: boolean; drawn_by: string | null; drawn_on: string | null;
  every_days: number; contact: string | null; status: 'building' | 'in_use' | 'closed' | 'gone'; handed_on: string | null; next_on: string | null; strike_on: string | null; gone_on: string | null; token: string; note: string | null;
};
export type Check = { id: string; scaffold_id: string; kind: CheckKind; on_day: string; ok: boolean; failed: string[]; remark: string | null; person: string; created_at: string };

/** What is looked at. The last point is always there: it asks for words. */
const POINTS: Record<SKind | 'strike', Record<string, string>> = {
  scaffold: L({ base: 'It stands on base plates, on firm and level ground', ties: 'It is tied to the building as drawn', brace: 'The braces are in place', deck: 'The platforms are fully boarded, without gaps', rail: 'Guard rails, mid rails and toe boards run all round', way: 'There is a safe ladder or stair to every level', sign: 'The load sign hangs at the way up', loose: 'Nothing loose lies on the platforms', net: 'Nets and sheets are fixed', power: 'Power lines are far enough away' }),
  mobile: L({ wheels: 'The wheels are locked and stand on level ground', out: 'The outriggers are out', height: 'It is not higher than the maker allows', deck: 'The platforms are fully boarded, without gaps', rail: 'Guard rails, mid rails and toe boards run all round', way: 'There is a safe ladder or stair to every level', sign: 'The load sign hangs at the way up' }),
  shoring: L({ props: 'The props stand upright on a firm base', gap: 'The props stand as close as drawn', brace: 'It is braced in both directions', head: 'The beams lie in the middle of the heads', pins: 'Pins and couplers are the right ones and tight', load: 'Nothing is stacked on it that was not calculated', below: 'Nobody works underneath' }),
  excavation: L({ slope: 'The sides are sloped or supported as drawn', crack: 'There is no crack, water or loose ground', edge: 'Soil and vehicles keep away from the edge', fence: 'The edge is fenced off and marked', way: 'There is a safe way in and out', lines: 'Cables and pipes are marked' }),
  platform: L({ fix: 'It is fixed to the floor as drawn', rail: 'Guard rails, mid rails and toe boards run all round', gate: 'The gate closes by itself or is locked', sign: 'The load sign hangs where it is loaded', loose: 'Nothing loose lies on the platforms', below: 'The area underneath is closed off' }),
  strike: L({ strong: 'The concrete has reached the strength the engineer asks for', above: 'Nothing is stacked on the slab above', back: 'The props that stay are marked', below: 'The area underneath is closed off' }),
};
export const OTHER = 'other';
export const pointsOf = (kind: SKind, check: CheckKind): [string, string][] => Object.entries(POINTS[check === 'strike' ? 'strike' : kind]);
export const pointName = (kind: SKind, check: CheckKind, code: string) => (check === 'strike' ? POINTS.strike : POINTS[kind])[code] ?? null;

/** Which checks can be entered now. */
export const checksFor = (x: Pick<Scaffold, 'status' | 'kind' | 'strike_on'>): CheckKind[] => (x.status === 'gone' ? [] : x.status === 'building' ? ['release'] : ['weekly', 'weather', 'changed', ...(x.kind === 'shoring' && !x.strike_on ? ['strike' as const] : [])]);

export type Tag = 'open' | 'today' | 'late' | 'closed' | 'building' | 'gone';
export const TAG_NAME: Record<Tag, string> = L({ open: 'May be used', today: 'Check today', late: 'Check is late', closed: 'Closed', building: 'Being built', gone: 'Taken down' });
export const TAG_TONE: Record<Tag, 'ok' | 'warn' | 'danger' | 'muted'> = { open: 'ok', today: 'warn', late: 'danger', closed: 'danger', building: 'muted', gone: 'muted' };
/** What hangs on it today. A check that is late closes it by itself. */
export function tagOf(x: Pick<Scaffold, 'status' | 'next_on'>, today: string): Tag {
  if (x.status !== 'in_use') return x.status;
  return !x.next_on || x.next_on > today ? 'open' : x.next_on === today ? 'today' : 'late';
}
const RANK: Record<Tag, number> = { late: 0, closed: 1, today: 2, building: 3, open: 4, gone: 5 };
export const byNeed = (today: string) => (a: Scaffold, b: Scaffold) => RANK[tagOf(a, today)] - RANK[tagOf(b, today)] || (a.next_on ?? '9').localeCompare(b.next_on ?? '9') || a.number.localeCompare(b.number, 'tr', { numeric: true });

/** How many of the checks of the last weeks came in time: each one no later than the agreed days after the one before. */
export function inTime(list: Scaffold[], checks: Check[], from: string, today: string): { n: number; good: number } {
  let n = 0, good = 0;
  for (const x of list) {
    const own = checks.filter((c) => c.scaffold_id === x.id && c.kind !== 'strike').sort((a, b) => a.on_day.localeCompare(b.on_day) || a.created_at.localeCompare(b.created_at));
    for (let i = 0; i < own.length; i++) {
      if (!own[i].ok) continue; // closed on that day: nobody had to look again until it was put right
      const due = dayDiff(own[i].on_day, own[i + 1]?.on_day ?? x.gone_on ?? today) <= x.every_days, end = own[i + 1]?.on_day ?? null;
      if ((end ?? today) < from || (!end && due)) continue; // before the time we look at, or not due yet
      n++; if (due) good++;
    }
  }
  return { n, good };
}
