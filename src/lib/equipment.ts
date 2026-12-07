// Equipment (Makina Ekipman) · sözlük ve hesap yardımcıları. Kod tabanı İngilizce (G-07), ekranda Türkçe karşılık.

export const GROUPS: Record<string, string> = { HEAVY: 'İş makinası', LIFT: 'Kaldırma', POWER: 'Enerji · hava · kaynak', TRANSPORT: 'Taşıma', TOOL: 'Küçük alet · ölçüm' };
export const OWNERSHIP: Record<string, string> = { OWN: 'Özmal', RENT: 'Kiralık', RENT_WET: 'Kiralık (operatörlü)', SUBCON: 'Taşeron' };
export const STATUS: Record<string, { l: string; c: string }> = {
  AVAILABLE: { l: 'Boşta (yard)', c: 'border-ok/50 text-ok' },
  ASSIGNED: { l: 'Projede', c: 'border-gold/50 text-gold' },
  IN_TRANSIT: { l: 'Yolda', c: 'border-sky-400/50 text-sky-400' },
  BREAKDOWN: { l: 'Arızalı', c: 'border-danger/60 text-danger' },
  SERVICE: { l: 'Serviste', c: 'border-warn/60 text-warn' },
  DISPOSED: { l: 'Elden çıktı', c: 'border-border text-muted' },
};
export const BASIS: Record<string, string> = { HOUR: 'Saat', DAY: 'Gün', MONTH: 'Ay', WEEK: 'Hafta' };
export const REQ_STATUS: Record<string, { l: string; c: string }> = {
  REQUESTED: { l: 'Talep', c: 'border-warn/60 text-warn' }, APPROVED: { l: 'Onaylandı', c: 'border-gold/50 text-gold' }, PARTIAL: { l: 'Kısmen', c: 'border-gold/50 text-gold' },
  FULFILLED: { l: 'Karşılandı', c: 'border-ok/50 text-ok' }, REJECTED: { l: 'Ret', c: 'border-danger/60 text-danger' }, CANCELLED: { l: 'İptal', c: 'border-border text-muted' },
};
export const ASG_STATUS: Record<string, { l: string; c: string }> = {
  PLANNED: { l: 'Planlandı', c: 'border-border text-muted' }, MOBILIZING: { l: 'Sevk ediliyor', c: 'border-sky-400/50 text-sky-400' }, ON_SITE: { l: 'Sahada', c: 'border-gold/50 text-gold' },
  DEMOBILIZING: { l: 'Dönüyor', c: 'border-sky-400/50 text-sky-400' }, RETURNED: { l: 'İade', c: 'border-ok/50 text-ok' }, CANCELLED: { l: 'İptal', c: 'border-border text-muted' },
};
export const ASG_NEXT: Record<string, [string, string][]> = {
  PLANNED: [['MOBILIZING', 'Sevke başla'], ['ON_SITE', 'Sahaya ulaştı'], ['CANCELLED', 'İptal']],
  MOBILIZING: [['ON_SITE', 'Sahaya ulaştı'], ['CANCELLED', 'İptal']],
  ON_SITE: [['DEMOBILIZING', 'Dönüşe çıkar'], ['RETURNED', 'İade alındı']],
  DEMOBILIZING: [['RETURNED', 'Yarda ulaştı']],
};
export const PRIORITY: Record<string, { l: string; c: string }> = {
  LOW: { l: 'Düşük', c: 'border-border text-muted' }, NORMAL: { l: 'Normal', c: 'border-border text-ink' }, MED: { l: 'Orta', c: 'border-border text-ink' },
  HIGH: { l: 'Yüksek', c: 'border-warn/60 text-warn' }, URGENT: { l: 'Acil', c: 'border-danger/60 text-danger' }, CRIT: { l: 'Kritik', c: 'border-danger/60 text-danger' },
};
export const WO_KIND: Record<string, string> = { PM: 'Periyodik bakım', CM: 'Düzeltici', BREAKDOWN: 'Arıza', INSPECTION: 'Muayene bulgusu', MODIFICATION: 'Tadilat' };
export const WO_STATUS: Record<string, { l: string; c: string }> = {
  REQUESTED: { l: 'Bildirildi', c: 'border-warn/60 text-warn' }, OPEN: { l: 'Açık', c: 'border-gold/50 text-gold' }, IN_PROGRESS: { l: 'Çalışılıyor', c: 'border-sky-400/50 text-sky-400' },
  WAIT_PARTS: { l: 'Parça bekliyor', c: 'border-danger/60 text-danger' }, DONE: { l: 'Tamamlandı', c: 'border-ok/50 text-ok' }, CANCELLED: { l: 'İptal', c: 'border-border text-muted' },
};
export const WO_OPEN = ['REQUESTED', 'OPEN', 'IN_PROGRESS', 'WAIT_PARTS'];
export const INSP_KIND: Record<string, string> = { DAILY: 'Günlük kullanım öncesi', PERIODIC: 'Yasal periyodik kontrol', MOBILIZATION: 'Sevk öncesi', RETURN: 'İade / dönüş' };
export const INSP_RESULT: Record<string, { l: string; c: string }> = { PASS: { l: 'Uygun', c: 'border-ok/50 text-ok' }, PASS_NOTES: { l: 'Notlu uygun', c: 'border-warn/60 text-warn' }, FAIL: { l: 'RET', c: 'border-danger/60 text-danger' } };
export const DOC_TYPE: Record<string, string> = {
  PERIODIC: 'Periyodik kontrol raporu', INSURANCE: 'Sigorta (İMM / kasko)', TRAFFIC: 'Trafik sigortası', REGISTRATION: 'Ruhsat', VEH_INSPECTION: 'Araç muayenesi', EMISSION: 'Egzoz emisyon',
  CE: 'CE / uygunluk beyanı', LOAD_CHART: 'Yük tablosu', MANUAL: 'Kullanım kılavuzu', CALIBRATION: 'Kalibrasyon sertifikası', WARRANTY: 'Garanti belgesi', OPERATOR_CERT: 'Operatör belgesi', OTHER: 'Diğer',
};
export const DOC_STATE: Record<string, { l: string; c: string }> = {
  VALID: { l: 'Geçerli', c: 'border-ok/50 text-ok' }, EXPIRING: { l: 'Bitiyor', c: 'border-warn/60 text-warn' }, EXPIRED: { l: 'Süresi geçti', c: 'border-danger/60 text-danger' }, MISSING: { l: 'Yok', c: 'border-danger/60 text-danger' },
};
export const CERT: Record<string, string> = { MYK: 'MYK mesleki yeterlilik / operatör belgesi', DRIVER: 'Sürücü belgesi (ilgili sınıf)', OTHER: 'Diğer' };
export const RENTAL_STATUS: Record<string, { l: string; c: string }> = {
  PLANNED: { l: 'Planlandı', c: 'border-border text-muted' }, ON_HIRE: { l: 'Kirada', c: 'border-gold/50 text-gold' }, OFF_HIRE_REQ: { l: 'İade istendi', c: 'border-warn/60 text-warn' },
  OFF_HIRED: { l: 'İade edildi', c: 'border-ok/50 text-ok' }, CANCELLED: { l: 'İptal', c: 'border-border text-muted' },
};
export const TOOL_STATUS: Record<string, { l: string; c: string }> = { OUT: { l: 'Zimmette', c: 'border-gold/50 text-gold' }, RETURNED: { l: 'İade', c: 'border-ok/50 text-ok' }, LOST: { l: 'Kayıp', c: 'border-danger/60 text-danger' }, DAMAGED: { l: 'Hasarlı', c: 'border-warn/60 text-warn' } };

export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00Z').getTime() - new Date(a + 'T12:00:00Z').getTime()) / 86400000);
export const money = (v: number | string | null | undefined, cur = 'EUR') =>
  v === null || v === undefined || v === '' ? '—' : `${Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} ${cur === 'EUR' ? '€' : cur === 'USD' ? '$' : cur === 'TRY' ? '₺' : cur}`;
export const num = (v: number | string | null | undefined, d = 1) => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('tr-TR', { maximumFractionDigits: d }));
export const pct = (v: number | null | undefined) => (v === null || v === undefined || !isFinite(v) ? '—' : `${Math.round(v * 100)}%`);
export const pill = (m: Record<string, { l: string; c: string }>, k?: string | null) => (k && m[k]) || { l: k ?? '—', c: 'border-border text-muted' };

/** Asset ücreti: ekipmana özel oran yoksa sınıfınki. */
export function rates(a: any, c: any) {
  return {
    basis: (c?.charge_basis ?? 'HOUR') as string,
    hour: a?.rate_hour ?? c?.rate_hour ?? null, standby: a?.rate_standby_hour ?? c?.rate_standby_hour ?? null,
    day: a?.rate_day ?? c?.rate_day ?? null, month: a?.rate_month ?? c?.rate_month ?? null, currency: a?.currency ?? c?.currency ?? 'EUR',
  };
}
export const rateLabel = (r: { basis: string; hour: any; day: any; month: any; currency: string }) =>
  r.basis === 'HOUR' ? `${money(r.hour, r.currency)} / sa` : r.basis === 'DAY' ? `${money(r.day, r.currency)} / gün` : `${money(r.month, r.currency)} / ay`;

/**
 * Kullanım oranı (utilization) = çalışma saati ÷ (sahada geçen iş günü × vardiya saati).
 * Kullanılabilirlik (availability) = 1 − arıza saati ÷ (iş günü × vardiya saati).
 */
export function utilization(rows: { work_hours: any; standby_hours: any; breakdown_hours: any }[], shift: number) {
  const days = rows.length;
  if (!days) return { util: null as number | null, avail: null as number | null, work: 0, standby: 0, down: 0, days };
  const work = rows.reduce((s, r) => s + Number(r.work_hours ?? 0), 0);
  const standby = rows.reduce((s, r) => s + Number(r.standby_hours ?? 0), 0);
  const down = rows.reduce((s, r) => s + Number(r.breakdown_hours ?? 0), 0);
  const cap = days * (shift || 10);
  return { util: work / cap, avail: 1 - down / cap, work, standby, down, days };
}

export type PmDue = { plan: string; planId: string; next: number | string; left: number; unit: 'h' | 'd'; state: 'ok' | 'due' | 'over' };
/** Sayaç (saat) ya da takvim esaslı PM: son tamamlanan PM iş emrinden itibaren. 25 saat / 7 gün kala "yaklaştı". */
export function pmDue(asset: { hour_meter: any }, plans: any[], doneWos: any[]): PmDue[] {
  const out: PmDue[] = [];
  const meter = Number(asset.hour_meter ?? 0);
  for (const p of plans) {
    const last = doneWos.filter((w) => w.pm_plan_id === p.id).sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)))[0];
    if (p.every_hours && asset.hour_meter !== null && asset.hour_meter !== undefined) {
      const base = last?.meter_at !== null && last?.meter_at !== undefined ? Number(last.meter_at) : Math.floor(meter / p.every_hours) * p.every_hours;
      const next = base + p.every_hours, left = Math.round(next - meter);
      out.push({ plan: p.name, planId: p.id, next, left, unit: 'h', state: left < 0 ? 'over' : left <= 25 ? 'due' : 'ok' });
    } else if (p.every_days) {
      const base = (last?.done_at ?? '').slice(0, 10) || addDays(today(), -Math.floor(p.every_days / 2));
      const next = addDays(base, p.every_days), left = daysBetween(today(), next);
      out.push({ plan: p.name, planId: p.id, next, left, unit: 'd', state: left < 0 ? 'over' : left <= 7 ? 'due' : 'ok' });
    }
  }
  return out;
}

/** Atıl ekipman: son N günde ortalama çalışma saati eşiğin altında (kiralıksa iade önerisi). */
export function isIdle(rows: { work_date: string; work_hours: any }[], days = 7, avg = 2) {
  const from = addDays(today(), -days);
  const r = rows.filter((x) => x.work_date >= from);
  if (r.length < 3) return false;
  return r.reduce((s, x) => s + Number(x.work_hours ?? 0), 0) / r.length < avg;
}

export const periodOf = (d: string) => d.slice(0, 7);
export const periodLabel = (p: string) => new Date(p + '-15T12:00:00Z').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
