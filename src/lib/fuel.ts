// Fuel: litres per working hour against the norm, and the tank against the stick (0167). Plain functions, no database.
import { dayDiff } from './claims';
import { fmtDay, fmtNum } from './format';
import { L, tx } from './tx';

export type Machine = { asset_id: string; code: string; name: string; class_code: string | null; class: string | null; project_id: string | null; litres: number; work_hours: number; idle_hours: number; days: number; norm: number | null; own_norm: boolean; tank_lt: number | null; idle_days: number; idle_litres: number; over_tank: number; biggest: number };
export type Tank = { id: string; name: string; project_id: string | null; location_id: string; capacity: number; min_level: number; level: number; dip_id: string | null; dip_on: string | null; dip: number | null; dip_book: number | null; dip_note: string | null; prev_on: string | null; prev_dip: number | null; came: number; went: number; machines: number };

/** So much above the norm is the ground, the driver and the weather. */
export const TOLERANCE = 15;
/** Below this many hours the figure says nothing. */
const FEW_HOURS = 8;
export const perHour = (m: Machine) => (m.work_hours >= FEW_HOURS ? m.litres / m.work_hours : null);
/** Litres above what its hours needed; nothing inside the tolerance. */
export function overNorm(m: Machine): number {
  if (m.norm === null || m.work_hours < FEW_HOURS) return 0;
  const should = m.norm * m.work_hours;
  return m.litres > should * (1 + TOLERANCE / 100) + 1 ? Math.round(m.litres - should) : 0;
}
export type MachineState = 'over' | 'idle' | 'full' | 'blank' | 'norm' | 'ok';
export const MACHINE_STATE = L({ over: 'Burns too much', idle: 'Fuel without work', full: 'More than its tank holds', blank: 'No fuel written', norm: 'No norm yet', ok: 'In order' }) as Record<MachineState, string>;
export const MACHINE_TONE: Record<MachineState, 'danger' | 'warn' | 'gold' | 'ok' | 'muted'> = { over: 'danger', idle: 'danger', full: 'warn', blank: 'gold', norm: 'muted', ok: 'ok' };
export function machineState(m: Machine): MachineState {
  if (m.idle_days > 0) return 'idle';
  if (overNorm(m) > 0) return 'over';
  if (m.over_tank > 0) return 'full';
  if (m.norm === null) return 'norm';
  return m.norm > 0 && m.litres === 0 && m.work_hours >= 40 ? 'blank' : 'ok';
}
const lt = (n: number) => `${fmtNum(n, 0)} l`;
export function machineText(m: Machine): string {
  const s = machineState(m), rate = perHour(m);
  if (s === 'idle') return tx('{q} on {n} days without a working hour', { q: lt(m.idle_litres), n: m.idle_days });
  if (s === 'over') return tx('{q} above the norm', { q: lt(overNorm(m)) });
  if (s === 'full') return tx('filled with {q}, its tank holds {t}', { q: lt(m.biggest), t: lt(m.tank_lt ?? 0) });
  if (s === 'blank') return tx('worked {n} hours, nobody wrote fuel', { n: fmtNum(m.work_hours, 0) });
  if (s === 'norm') return tx('nothing to compare with');
  return rate === null ? tx('too few hours to judge') : tx('inside the norm');
}
export type TankState = 'missing' | 'never' | 'due' | 'more' | 'ok';
export const TANK_STATE = L({ missing: 'Fuel is missing', never: 'Never measured', due: 'Measure again', more: 'More than the book', ok: 'Book and tank agree' }) as Record<TankState, string>;
export const TANK_TONE: Record<TankState, 'danger' | 'warn' | 'gold' | 'ok' | 'muted' | 'info'> = { missing: 'danger', never: 'warn', due: 'gold', more: 'info', ok: 'ok' };
export const DIP_DAYS = 8;
/** What the stick can be wrong by: one percent of the tank. */
export const blur = (t: Tank) => Math.max(20, t.capacity / 100);
export const dipGap = (t: Pick<Tank, 'dip' | 'dip_book'>) => (t.dip === null || t.dip_book === null ? null : Math.round(t.dip - t.dip_book));
export function tankState(t: Tank, today: string): TankState {
  const gap = dipGap(t);
  if (gap === null) return 'never';
  if (gap < -blur(t)) return 'missing';
  if (dayDiff(t.dip_on!, today) > DIP_DAYS) return 'due';
  return gap > blur(t) ? 'more' : 'ok';
}
export function tankText(t: Tank, today: string): string {
  const s = tankState(t, today), gap = dipGap(t) ?? 0;
  if (s === 'never') return tx('nobody has put the stick in');
  if (s === 'missing') return tx('{q} less than the book on {d}', { q: lt(-gap), d: fmtDay(t.dip_on) });
  if (s === 'more') return tx('{q} more than the book on {d}: a slip is missing', { q: lt(gap), d: fmtDay(t.dip_on) });
  return s === 'due' ? tx('last measured {n} days ago', { n: dayDiff(t.dip_on!, today) }) : tx('measured on {d}', { d: fmtDay(t.dip_on) });
}
/** More left the tank than the machines of the site got: nobody can say where it went. The other way round they were filled elsewhere as well. */
export const unknownFuel = (t: Tank) => (t.went > t.machines * 1.02 + 20 ? Math.round(t.went - t.machines) : 0);
