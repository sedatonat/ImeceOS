// Rutin görevler: sıklık → dönem anahtarı. İş takip arşivinde ~23 bin kartın %95'i "her gün aynı işi yeniden aç" kartıydı;
// burada kart açılmaz, şablon + dönem kaydı tutulur. Yapılmadıysa gerekçe zorunludur.
export const FREQ: [string, string][] = [['instant', 'Anında'], ['daily', 'Günlük'], ['weekly', 'Haftalık'], ['biweekly', 'İki haftalık'], ['monthly', 'Aylık'], ['yearly', 'Yıllık']];
export const SLOT: [string, string][] = [['sabah', 'Sabah'], ['gun', 'Gün içinde'], ['aksam', 'Akşam'], ['gece', 'Gece vardiyası']];
export const AREA: [string, string][] = [['satinalma', 'Satın alma'], ['ambar', 'Ambar'], ['lojistik', 'Lojistik'], ['kalite', 'Kalite · İSG'], ['genel', 'SCM · genel']];
export const RUN_ST: Record<string, string> = { done: 'Yapıldı', skipped: 'Yapılmadı', na: 'Uygulanmaz' };
export const lab = (L: [string, string][], k?: string | null) => L.find(([x]) => x === k)?.[1] ?? k ?? '—';

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** ISO hafta numarası */
export function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { y: t.getUTCFullYear(), w: Math.ceil(((t.getTime() - y0.getTime()) / 864e5 + 1) / 7) };
}
/** Şablonun verilen gündeki dönem anahtarı. "Anında" rutinler günlük sayılır (gün içinde en az bir kez). */
export function periodOf(freq: string, d: Date) {
  if (freq === 'daily' || freq === 'instant') return iso(d);
  if (freq === 'weekly') { const { y, w } = isoWeek(d); return `${y}-W${String(w).padStart(2, '0')}`; }
  if (freq === 'biweekly') { const { y, w } = isoWeek(d); return `${y}-B${String(Math.ceil(w / 2)).padStart(2, '0')}`; }
  if (freq === 'monthly') return iso(d).slice(0, 7);
  return String(d.getFullYear());
}
/** Son n günde kaç dönem vardı (uyum oranı paydası) */
export function periodsIn(freq: string, days: number, end = new Date()) {
  const s = new Set<string>();
  for (let i = 0; i < days; i++) { const d = new Date(end.getTime() - i * 864e5); if ((freq === 'daily' || freq === 'instant') && d.getDay() === 0) continue; s.add(periodOf(freq, d)); }
  return Array.from(s);
}
export const today = () => iso(new Date());
export const LEVEL: [string, string][] = [['A', 'A · en düşük'], ['B', 'B · düşük'], ['C', 'C · orta'], ['D', 'D · yüksek'], ['E', 'E · en yüksek']];
export const VERIFY: Record<string, string> = { ok: 'Kontrol edildi', returned: 'Geri gönderildi' };
/** Haftanın günü şablonda kapalıysa (örn. pazar) o gün beklenmez. weekdays: "123456" (Pzt=1 … Paz=7) */
export const dueOn = (t: { freq: string; weekdays?: string | null }, d: Date) => {
  if (!['daily', 'instant'].includes(t.freq)) return true;
  const wd = String(((d.getDay() + 6) % 7) + 1);
  return t.weekdays ? t.weekdays.includes(wd) : d.getDay() !== 0;
};
export const checklistOf = (t: { checklist?: string | null }) => (t.checklist ?? '').split('\n').map((x) => x.replace(/^[-•·☐\s]+/, '').trim()).filter(Boolean);
