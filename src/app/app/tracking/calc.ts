// İstemci tarafı hesaplar: anlık konum (demo simülasyonu), biçimler, etiketler.
import type { LgTrip } from '@/lib/lojistik';

/** Demo verisinin üretildiği an. Konumlar bu andan itibaren GERÇEK saatle ilerler (hız çarpanı 1×). */
export const SEED_NOW = new Date('2026-11-24T12:00:00+03:00').getTime();

// Gerçek hayat sürüş kuralları (AB 561/2006 ve AETR'ye göre sadeleştirilmiş):
// tek şoför: 4,5 sa sürüş → 45 dk mola → 4,5 sa sürüş → 11 sa günlük dinlenme (döngü 20,75 sa)
// çift şoför: 4,5 sa sürüş → 45 dk mola (şoför değişimi) ×3 → 9 sa dinlenme (döngü 24 sa, günde 13,5 sa sürüş)
type Stint = { kind: 'drive' | 'break' | 'rest'; h: number };
const SOLO: Stint[] = [{ kind: 'drive', h: 4.5 }, { kind: 'break', h: 0.75 }, { kind: 'drive', h: 4.5 }, { kind: 'rest', h: 11 }];
const TEAM: Stint[] = [{ kind: 'drive', h: 4.5 }, { kind: 'break', h: 0.75 }, { kind: 'drive', h: 4.5 }, { kind: 'break', h: 0.75 }, { kind: 'drive', h: 4.5 }, { kind: 'rest', h: 9 }];
/** Seyir hızı (km/sa, sürüş anında ortalama): tır 72, kamyon 68, gabari konvoyu 32. */
export const cruise = (t: LgTrip) => (t.load_type === 'OOG' ? 32 : t.vehicle.type === 'TRUCK' ? 68 : 72);
const cyc = (st: Stint[]) => st.reduce((a, x) => a + x.h, 0);
const drivePer = (st: Stint[]) => st.filter((x) => x.kind === 'drive').reduce((a, x) => a + x.h, 0);
/** x saat sonunda döngü içinde toplam sürüş saati */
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
/** Her araca sabit bir döngü kayması: hepsi aynı anda mola vermesin. */
function offset(code: string, C: number) { let h = 0; for (const ch of code) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return (h % 1000) / 1000 * C; }

export const STL: Record<string, string> = { IN_TRANSIT: 'Yolda', DELAYED: 'Gecikmede', BORDER: 'Sınırda', CUSTOMS: 'Gümrükte', ON_FERRY: 'Feribotta', LOADING: 'Yükleniyor', ARRIVED: 'Şantiyede', PLANNED: 'Planlandı', UNLOADED: 'Boşaltıldı' };
export const STC: Record<string, string> = { IN_TRANSIT: '#0F766E', DELAYED: '#C2410C', BORDER: '#7C3AED', CUSTOMS: '#7C3AED', ON_FERRY: '#1D4ED8', LOADING: '#64748B', ARRIVED: '#15803D', PLANNED: '#64748B', UNLOADED: '#15803D' };
export const VTL: Record<string, string> = { TRUCK: 'Kamyon', TIR: 'Tır', TRAILER: 'Trailer' };
export const LTL: Record<string, string> = { FTL: 'Tam yük (blok)', OOG: 'Gabari dışı', LTL: 'Parsiyel' };
export const LTC: Record<string, string> = { FTL: '#2563EB', OOG: '#C2410C', LTL: '#0F766E' };
export const TRL: Record<string, string> = { CURTAIN: 'Tenteli', REEFER: 'Frigo', CONTAINER: 'Konteyner şasisi', FLATBED: 'Açık kasa', LOWBED: 'Lowbed', EXT_LOWBED: 'Uzayabilir lowbed', MODULAR: 'Modüler (çok akslı)', NONE: 'Dorsesiz (kamyon)' };
export const SRC: Record<string, string> = { TEL: 'telematik', DRV: 'şoför uygulaması', OPS: 'lojistik (elle)', SIM: 'demo' };
export const TRK: Record<string, string> = { TELEMATICS: 'Araç telematiği', GPS_TRACKER: 'GPS tracker', PHONE: 'Şoför telefonu', AIRTAG: 'AirTag' };
export const RK: Record<string, string> = { STATUS: 'Durum', PHOTO: 'Fotoğraf', FUEL: 'Yakıt', REST: 'Mola', BORDER: 'Sınır', DELAY: 'Gecikme', DAMAGE: 'Hasar' };

export const stKey = (t: LgTrip) => (t.status === 'CUSTOMS' ? 'BORDER' : t.status);
const M = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const p2 = (n: number) => String(n).padStart(2, '0');
/** 'YYYY-MM-DDTHH:MM' (İstanbul) ya da 'YYYY-MM-DD' → "24 Kas 14:30" */
export function fmt(s?: string | number | null, time = false) {
  if (s == null || s === '') return '—';
  let y: number, mo: number, d: number, h = 0, mi = 0;
  if (typeof s === 'number') { const t = new Date(s + 3 * 3600000); y = t.getUTCFullYear(); mo = t.getUTCMonth(); d = t.getUTCDate(); h = t.getUTCHours(); mi = t.getUTCMinutes(); }
  else { y = +s.slice(0, 4); mo = +s.slice(5, 7) - 1; d = +s.slice(8, 10); if (s.length > 10) { h = +s.slice(11, 13); mi = +s.slice(14, 16); } }
  void y;
  return `${d} ${M[mo]}${time ? ` ${p2(h)}:${p2(mi)}` : ''}`;
}
export const fmtY = (s?: string | null) => (s ? `${fmt(s)} ${s.slice(0, 4)}` : '—');
/** İstanbul yerel 'YYYY-MM-DDTHH:MM' → epoch ms */
export const ms = (s: string) => (s.length > 10 ? Date.parse(s + ':00+03:00') : Date.parse(s + 'T12:00:00+03:00'));
export const money = (n: number) => `${Math.round(n || 0).toLocaleString('tr-TR')} €`;
export const kg = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} t` : `${Math.round(n)} kg`);
export const ago = (s: string, now: number) => { const m = Math.max(1, Math.round((now - ms(s)) / 60000)); return m < 60 ? `${m} dk önce` : m < 2880 ? `${Math.round(m / 60)} sa önce` : `${Math.round(m / 1440)} gün önce`; };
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
  // Gabari konvoyunda izin ve eskort saatleri sınırlı: çift şoför olsa da tek şoför döngüsü uygulanır.
  const st = t.co_driver && t.load_type !== 'OOG' ? TEAM : SOLO;
  return { cum, k: t.route_km / (cum[cum.length - 1] || 1), st, off: offset(t.code, cyc(st)), spd: cruise(t) };
}
export type Phase = { kind: 'drive' | 'break' | 'rest' | 'stop'; label: string; left?: string };
export type Pos = { lat: number; lng: number; km: number; prev?: string; next?: string; seg: number; phase: Phase; speed: number };
const hm = (h: number) => (h >= 1 ? `${Math.floor(h)} sa ${Math.round((h % 1) * 60)} dk` : `${Math.max(1, Math.round(h * 60))} dk`);
/**
 * Anlık konum: yolda/gecikmedeki araçlar SEED_NOW'dan bu yana gerçek saatle, sürüş–mola–dinlenme döngüsüne göre ilerler.
 * Gecikmedeki araç yarı hızla gider. Sınır, gümrük, feribot, yükleme ve varmış araçlar yerinde durur.
 */
export function pos(t: LgTrip, g: Geo, now: number): Pos {
  const seg0 = Math.max(1, g.cum.findIndex((c) => c * g.k >= t.km_done));
  const moving = t.status === 'IN_TRANSIT' || t.status === 'DELAYED';
  if (!moving) {
    const label = ({ BORDER: 'Sınır kapısında bekliyor', CUSTOMS: 'Gümrük işleminde', ON_FERRY: 'Feribotta', LOADING: 'Yükleme rampasında', ARRIVED: 'Şantiyede, boşaltma bekliyor' } as Record<string, string>)[t.status] ?? 'Duruyor';
    return { lat: t.lat, lng: t.lng, km: t.km_done, prev: t.route[seg0 - 1]?.n, next: t.route[seg0]?.n, seg: seg0, phase: { kind: 'stop', label }, speed: 0 };
  }
  const h = Math.max(0, (now - SEED_NOW) / 3600000);
  const factor = t.status === 'DELAYED' ? 0.5 : 1;
  const driven = drivenUntil(g.st, g.off + h) - drivenUntil(g.st, g.off);
  const maxKm = t.route_km - 3;
  const km = Math.min(maxKm, t.km_done + driven * g.spd * factor);
  const ph = phaseAt(g.st, g.off + h);
  const phase: Phase = km >= maxKm ? { kind: 'stop', label: 'Şantiye kapısına vardı' }
    : ph.kind === 'drive' ? { kind: 'drive', label: t.status === 'DELAYED' ? 'Sürüşte (yavaş: gecikme)' : 'Sürüşte', left: `${hm(ph.left)} sonra mola` }
    : ph.kind === 'break' ? { kind: 'break', label: isTeam(t) ? 'Mola · şoför değişimi' : 'Zorunlu mola (45 dk)', left: `${hm(ph.left)} kaldı` }
    : { kind: 'rest', label: isTeam(t) ? 'Dinlenme (9 sa)' : 'Günlük dinlenme (11 sa)', left: `${hm(ph.left)} kaldı` };
  const speed = phase.kind === 'drive' ? Math.round(g.spd * factor) : 0;
  const raw = km / g.k, c = g.cum;
  for (let i = 1; i < c.length; i++) if (raw <= c[i]) {
    const f = (raw - c[i - 1]) / (c[i] - c[i - 1] || 1), a = t.route[i - 1], b = t.route[i];
    return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, km, prev: a.n, next: b.n, seg: i, phase, speed };
  }
  return { lat: t.lat, lng: t.lng, km, seg: c.length - 1, phase, speed };
}
export const isExc = (t: LgTrip, now: number) => t.risk || t.status === 'DELAYED' || t.status === 'BORDER' || t.status === 'CUSTOMS' || (now - ms(t.last_ping)) / 3600000 > 4;
