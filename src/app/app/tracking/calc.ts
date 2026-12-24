// Client-side calculations: current position (demo simulation), formatting, labels.
import { tx, L, uiLocale } from '@/lib/tx';
import type { LgTrip } from '@/lib/lojistik';

/** The moment the demo data was generated. From then on positions advance in REAL time (speed factor 1×). */
export const SEED_NOW = new Date('2026-11-24T12:00:00+03:00').getTime();

// Real-life driving rules (simplified from EU 561/2006 and AETR):
// single driver: 4.5 h driving → 45 min break → 4.5 h driving → 11 h daily rest (cycle 20.75 h)
// two drivers: 4.5 h driving → 45 min break (driver swap) ×3 → 9 h rest (cycle 24 h, 13.5 h driving per day)
type Stint = { kind: 'drive' | 'break' | 'rest'; h: number };
const SOLO: Stint[] = [{ kind: 'drive', h: 4.5 }, { kind: 'break', h: 0.75 }, { kind: 'drive', h: 4.5 }, { kind: 'rest', h: 11 }];
const TEAM: Stint[] = [{ kind: 'drive', h: 4.5 }, { kind: 'break', h: 0.75 }, { kind: 'drive', h: 4.5 }, { kind: 'break', h: 0.75 }, { kind: 'drive', h: 4.5 }, { kind: 'rest', h: 9 }];
/** Cruise speed (km/h, average while driving): semi 72, truck 68, oversize convoy 32. */
export const cruise = (t: LgTrip) => (t.load_type === 'OOG' ? 32 : t.vehicle.type === 'TRUCK' ? 68 : 72);
const cyc = (st: Stint[]) => st.reduce((a, x) => a + x.h, 0);
const drivePer = (st: Stint[]) => st.filter((x) => x.kind === 'drive').reduce((a, x) => a + x.h, 0);
/** total driving hours within the cycle after x hours */
function drivenUntil(st: Stint[], x: number) {
  const C = cyc(st), full = Math.floor(x / C); let r = x - full * C, d = full * drivePer(st);
  for (const s of st) { const u = Math.min(r, s.h); if (s.kind === 'drive') d += u; r -= u; if (r <= 0) break; }
  return d;
}
function phaseAt(st: Stint[], x: number) {
  const C = cyc(st); let r = ((x % C) + C) % C;
  for (const s of st) { if (r < s.h) return { kind: s.kind, left: s.h - r }; r -= s.h; }
  return { kind: 'drive' as const, left: 0 };
}
/** A fixed cycle offset per vehicle so they do not all take a break at once. */
function offset(code: string, C: number) { let h = 0; for (const ch of code) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return (h % 1000) / 1000 * C; }

export const STL: Record<string, string> = L({ IN_TRANSIT: 'On the way', DELAYED: 'Behind schedule', BORDER: 'At the border', CUSTOMS: 'In customs', ON_FERRY: 'On the ferry', LOADING: 'Loading', ARRIVED: 'At site', PLANNED: 'Planned trip', UNLOADED: 'Unloaded' });
export const STC: Record<string, string> = { IN_TRANSIT: '#0F766E', DELAYED: '#C2410C', BORDER: '#7C3AED', CUSTOMS: '#7C3AED', ON_FERRY: '#1D4ED8', LOADING: '#64748B', ARRIVED: '#15803D', PLANNED: '#64748B', UNLOADED: '#15803D' };
export const VTL: Record<string, string> = L({ TRUCK: 'Truck', TIR: 'Semi-truck', TRAILER: 'Trailer' });
export const LTL: Record<string, string> = L({ FTL: 'Full load (block)', OOG: 'Out of gauge', LTL: 'Part load' });
export const LTC: Record<string, string> = { FTL: '#2563EB', OOG: '#C2410C', LTL: '#0F766E' };
export const TRL: Record<string, string> = L({ CURTAIN: 'Curtain-sider', REEFER: 'Reefer', CONTAINER: 'Container chassis', FLATBED: 'Flatbed', LOWBED: 'Lowbed', EXT_LOWBED: 'Extendable lowbed', MODULAR: 'Modular (multi-axle)', NONE: 'No trailer (truck)' });
export const SRC: Record<string, string> = L({ TEL: 'telematics', DRV: 'driver app', OPS: 'logistics (manual)', SIM: 'demo' }, true);
export const TRK: Record<string, string> = L({ TELEMATICS: 'Vehicle telematics', GPS_TRACKER: 'GPS tracker', PHONE: 'Driver phone', AIRTAG: 'AirTag' });
export const RK: Record<string, string> = L({ STATUS: 'Status', PHOTO: 'Photo', FUEL: 'Refuelling', REST: 'Break', BORDER: 'Border', DELAY: 'Delay', DAMAGE: 'Damage' });

export const stKey = (t: LgTrip) => (t.status === 'CUSTOMS' ? 'BORDER' : t.status);
// en-US gives three-letter month names ('Sep', not 'Sept').
const month = (mo: number) => new Date(2000, mo, 1).toLocaleDateString(uiLocale() === 'tr-TR' ? 'tr-TR' : 'en-US', { month: 'short' });
const p2 = (n: number) => String(n).padStart(2, '0');
/** 'YYYY-MM-DDTHH:MM' (Istanbul) or 'YYYY-MM-DD' → "24 Nov 14:30" */
export function fmt(s?: string | number | null, time = false) {
  if (s == null || s === '') return '—';
  let y: number, mo: number, d: number, h = 0, mi = 0;
  if (typeof s === 'number') { const t = new Date(s + 3 * 3600000); y = t.getUTCFullYear(); mo = t.getUTCMonth(); d = t.getUTCDate(); h = t.getUTCHours(); mi = t.getUTCMinutes(); }
  else { y = +s.slice(0, 4); mo = +s.slice(5, 7) - 1; d = +s.slice(8, 10); if (s.length > 10) { h = +s.slice(11, 13); mi = +s.slice(14, 16); } }
  void y;
  return `${d} ${month(mo)}${time ? ` ${p2(h)}:${p2(mi)}` : ''}`;
}
export const fmtY = (s?: string | null) => (s ? `${fmt(s)} ${s.slice(0, 4)}` : '—');
/** Istanbul local 'YYYY-MM-DDTHH:MM' → epoch ms */
export const ms = (s: string) => (s.length > 10 ? Date.parse(s + ':00+03:00') : Date.parse(s + 'T12:00:00+03:00'));
export const money = (n: number) => `${Math.round(n || 0).toLocaleString(uiLocale())} €`;
export const kg = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString(uiLocale(),  { maximumFractionDigits: 1 })} t` : `${Math.round(n)} kg`);
export const ago = (s: string, now: number) => { const m = Math.max(1, Math.round((now - ms(s)) / 60000)); return m < 60 ? tx('{n} min ago', { n: m }) : m < 2880 ? tx('{n} h ago', { n: Math.round(m / 60) }) : tx('{n} days ago', { n: Math.round(m / 1440) }); };
export const days = (a: string, b: string) => Math.round((ms(a) - ms(b)) / 86400000);

function hav(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const isTeam = (t: LgTrip) => !!t.co_driver && t.load_type !== 'OOG';
export type Geo = { cum: number[]; k: number; st: Stint[]; off: number; spd: number };
export function geo(t: LgTrip): Geo {
  const cum = [0];
  for (let i = 1; i < t.route.length; i++) cum.push(cum[i - 1] + hav(t.route[i - 1], t.route[i]) * 1.18);
  // An oversize convoy has limited permit and escort hours: the single-driver cycle applies even with two drivers.
  const st = t.co_driver && t.load_type !== 'OOG' ? TEAM : SOLO;
  return { cum, k: t.route_km / (cum[cum.length - 1] || 1), st, off: offset(t.code, cyc(st)), spd: cruise(t) };
}
export type Phase = { kind: 'drive' | 'break' | 'rest' | 'stop'; label: string; left?: string };
export type Pos = { lat: number; lng: number; km: number; prev?: string; next?: string; seg: number; phase: Phase; speed: number };
const hm = (h: number) => (h >= 1 ? tx('{h} h {m} min', { h: Math.floor(h), m: Math.round((h % 1) * 60) }) : tx('{n} min', { n: Math.max(1, Math.round(h * 60)) }));
/**
 * Current position: vehicles on the way or delayed advance in real time since their last signal, following the drive–break–rest cycle.
 * A delayed vehicle moves at half speed. Vehicles at the border, in customs, on a ferry, loading or arrived stay put; so does a delayed one whose driver's last word was the reason of the delay.
 */
export function pos(t: LgTrip, g: Geo, now: number): Pos {
  const seg0 = Math.max(1, g.cum.findIndex((c) => c * g.k >= t.km_done));
  const moving = t.status === 'IN_TRANSIT' || (t.status === 'DELAYED' && t.reports.at(-1)?.kind !== 'DELAY');
  if (!moving) {
    const label = ({ BORDER: tx('Waiting at the border crossing'), CUSTOMS: tx('Customs processing'), ON_FERRY: tx('On the ferry'), LOADING: tx('At the loading ramp'), ARRIVED: tx('On site, waiting to unload') } as Record<string, string>)[t.status] ?? tx('Stopped');
    return { lat: t.lat, lng: t.lng, km: t.km_done, prev: t.route[seg0 - 1]?.n, next: t.route[seg0]?.n, seg: seg0, phase: { kind: 'stop', label }, speed: 0 };
  }
  const h = Math.max(0, (now - SEED_NOW) / 3600000), h0 = Math.min(h, Math.max(0, (ms(t.last_ping) - SEED_NOW) / 3600000));
  const factor = t.status === 'DELAYED' ? 0.5 : 1;
  const driven = drivenUntil(g.st, g.off + h) - drivenUntil(g.st, g.off + h0);
  const maxKm = t.route_km - 3;
  const km = Math.min(maxKm, t.km_done + driven * g.spd * factor);
  const ph = phaseAt(g.st, g.off + h);
  const phase: Phase = km >= maxKm ? { kind: 'stop', label: tx('Arrived at the site gate') }
    : ph.kind === 'drive' ? { kind: 'drive', label: t.status === 'DELAYED' ? tx('Driving (slow: delay)') : tx('Driving'), left: tx('break in {t}', { t: hm(ph.left) }) }
    : ph.kind === 'break' ? { kind: 'break', label: isTeam(t) ? tx('Break · driver swap') : tx('Mandatory break (45 min)'), left: tx('{t} left', { t: hm(ph.left) }) }
    : { kind: 'rest', label: isTeam(t) ? tx('Rest (9 h)') : tx('Daily rest (11 h)'), left: tx('{t} left', { t: hm(ph.left) }) };
  const speed = phase.kind === 'drive' ? Math.round(g.spd * factor) : 0;
  const raw = km / g.k, c = g.cum;
  for (let i = 1; i < c.length; i++) if (raw <= c[i]) {
    const f = (raw - c[i - 1]) / (c[i] - c[i - 1] || 1), a = t.route[i - 1], b = t.route[i];
    return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, km, prev: a.n, next: b.n, seg: i, phase, speed };
  }
  return { lat: t.lat, lng: t.lng, km, seg: c.length - 1, phase, speed };
}
export const isExc = (t: LgTrip, now: number) => t.risk || t.status === 'DELAYED' || t.status === 'BORDER' || t.status === 'CUSTOMS' || (now - ms(t.last_ping)) / 3600000 > 4;
