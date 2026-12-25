import { addDays, dayDiff } from './claims';
import { L } from './tx';

// Machines abroad on a temporary import permit (0164): pure calculations, no I/O.

export type Stay = { id: string; project_id: string; number: string; title: string; point: string | null; in_on: string; until_on: string; deposit: number | null; currency: string | null; asked_on: string | null; asked_until: string | null; closed_on: string | null; outcome: 'left' | 'final' | null; consignment_id: string | null; owner_id: string | null; note: string | null };
export type StayItem = { id: string; stay_id: string; asset_id: string | null; what: string | null; out_on: string | null };
export type StayMove = { id: string; stay_id: string; kind: 'asked' | 'extended' | 'refused' | 'out' | 'final' | 'back'; on_day: string; until_on: string | null; ref_no: string | null; note: string | null; by_user: string | null };
export const SMOVE_NAME: Record<StayMove['kind'], string> = L({ asked: 'Extension asked for', extended: 'Extended', refused: 'Extension refused', out: 'Left the country', final: 'Imported for good', back: 'Opened again' });
export type StayState = 'late' | 'soon' | 'near' | 'ok' | 'closed';
/** soon: two weeks are left, too short for most customs offices · near: the time to ask for more days or to book the way back. */
export const stayState = (x: Pick<Stay, 'until_on' | 'closed_on'>, today: string): StayState => (x.closed_on ? 'closed' : x.until_on < today ? 'late' : x.until_on <= addDays(today, 15) ? 'soon' : x.until_on <= addDays(today, 45) ? 'near' : 'ok');
export const STAY_TONE: Record<StayState, 'danger' | 'warn' | 'gold' | 'muted' | 'ok'> = { late: 'danger', soon: 'danger', near: 'warn', ok: 'muted', closed: 'ok' };
export type Machine = { id: string; code: string; name: string; project_id: string | null };
/** Where a permit and the place of its machines do not agree. `moved`: the machine is entered on another site while its permit still says it is here. */
export const movedAway = (x: Stay, items: StayItem[], machines: Map<string, Machine>) => (x.closed_on ? [] : items.filter((i) => i.asset_id && !i.out_on).map((i) => machines.get(i.asset_id!)).filter((m): m is Machine => !!m && m.project_id !== x.project_id));
/** Our own machines on sites abroad that stand on no open permit. */
export function without(machines: Machine[], abroad: Set<string>, stays: Stay[], items: StayItem[]): Machine[] {
  const open = new Set(stays.filter((s) => !s.closed_on).map((s) => s.id)), on = new Set(items.filter((i) => i.asset_id && !i.out_on && open.has(i.stay_id)).map((i) => i.asset_id!)), done = new Set(stays.filter((s) => s.outcome === 'final').map((s) => s.id)), free = new Set(items.filter((i) => i.asset_id && done.has(i.stay_id)).map((i) => i.asset_id!));
  return machines.filter((m) => m.project_id && abroad.has(m.project_id) && !on.has(m.id) && !free.has(m.id)).sort((a, b) => a.code.localeCompare(b.code, 'tr', { numeric: true }));
}
export const daysLeft = (x: Pick<Stay, 'until_on'>, today: string) => dayDiff(today, x.until_on);
