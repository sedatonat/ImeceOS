/** QA/QC modülü (Kurul 47) · sabitler ve yardımcılar. Veri modeli: supabase/migrations/0028_qaqc.sql */

export const QC = '/app/qaqc';

export const DISC: [string, string][] = [['CIV', 'İnşaat'], ['STR', 'Betonarme / çelik'], ['ARC', 'Mimari'], ['MEC', 'Mekanik'], ['PIP', 'Borulama'], ['HVAC', 'HVAC'], ['ELE', 'Elektrik'], ['INS', 'Enstrüman'], ['GEN', 'Genel']];
export const discLabel = (d?: string | null) => DISC.find(([k]) => k === d)?.[1] ?? d ?? '—';

export const KIND: Record<string, { l: string; short: string; prefix: string; desc: string }> = {
  WIR: { l: 'İş muayenesi', short: 'WIR', prefix: 'WIR', desc: 'Tamamlanan işin müşavir / Kalite tarafından muayenesi (Work Inspection Request).' },
  MIR: { l: 'Malzeme kabul', short: 'MIR', prefix: 'MIR', desc: 'Sahaya gelen malzemenin onaylı numune ve sertifikaya göre kabulü (Material Inspection Request).' },
  TEST: { l: 'Test talebi', short: 'TEST', prefix: 'TRQ', desc: 'Tanıklı test: basınç, küp, NDT, izolasyon, loop (Test request).' },
  SURV: { l: 'Gözetim', short: 'SURV', prefix: 'SVL', desc: 'Planlı gözetim / kayıt kontrolü (Surveillance).' },
};

export const INSP_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'gold' | 'ok' | 'danger' | 'info' }> = {
  DRAFT: { l: 'Taslak', tone: 'muted' }, HOLD_REQUEST: { l: 'Aşım onayında', tone: 'danger' }, SUBMITTED: { l: 'Gönderildi', tone: 'warn' }, SCHEDULED: { l: 'Planlandı', tone: 'gold' },
  INSPECTED: { l: 'Muayene edildi', tone: 'info' }, AWAIT_WET: { l: 'Islak imza bekleniyor', tone: 'warn' }, CLOSED: { l: 'Kapandı', tone: 'ok' }, CANCELLED: { l: 'İptal', tone: 'muted' },
};
export const INSP_FLOW: [string, string][] = [['DRAFT', 'Taslak'], ['SUBMITTED', 'Gönderildi'], ['SCHEDULED', 'Planlandı'], ['INSPECTED', 'Muayene'], ['CLOSED', 'Kapandı']];
/** Islak imza zorunlu kayıtta akışa "Islak imza" adımı eklenir (Q-23). */
export const inspFlow = (wet: boolean): [string, string][] => (wet ? [...INSP_FLOW.slice(0, 4), ['AWAIT_WET', 'Islak imza'], INSP_FLOW[4]] : INSP_FLOW);
/** Islak imzalı form zorunluluğu seçilebilen kayıt türleri (proje ayarı, Q-23). */
export const WET_KINDS: [string, string][] = [['WIR', 'İş muayenesi (WIR)'], ['MIR', 'Malzeme kabul (MIR)'], ['TEST', 'Tanıklı test'], ['SURV', 'Gözetim'], ['CERT', 'Teslim sertifikası / tutanak']];
/** Davet (Q-22). */
export const INVITE_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'ok' | 'danger' }> = {
  PENDING: { l: 'Kayıt bekleniyor', tone: 'warn' }, ACCEPTED: { l: 'Hesap açıldı', tone: 'ok' }, CANCELLED: { l: 'İptal', tone: 'muted' }, SKIPPED: { l: 'Atlandı', tone: 'danger' },
};
/** DCC firma türü → ekranda ad ve QA/QC tarafı. */
export const ORG_KIND: Record<string, { l: string; party: string }> = {
  consultant: { l: 'Müşavir', party: 'CONSULTANT' }, client: { l: 'İşveren', party: 'CLIENT' }, authority: { l: 'Resmi kurum / 3. taraf / lab', party: 'THIRD' },
  contractor: { l: 'Yüklenici', party: 'CONTRACTOR' }, subcontractor: { l: 'Taşeron', party: 'CONTRACTOR' }, vendor: { l: 'Tedarikçi', party: 'CONTRACTOR' },
  other: { l: 'Diğer', party: 'CONTRACTOR' }, home: { l: 'Ana firma', party: 'QC' },
};

/** Müşavir kodu (Körfez / Saudi uygulaması: A Approved · B Approved as noted · C Rejected / revise & re-inspect). */
export const RESULT: Record<string, { l: string; tone: 'ok' | 'warn' | 'danger'; desc: string }> = {
  A: { l: 'A · Onay', tone: 'ok', desc: 'Kabul; sonraki faaliyete geçilir.' },
  B: { l: 'B · Notlu onay', tone: 'warn', desc: 'Kabul; notlar punch olarak takip edilir.' },
  C: { l: 'C · Ret', tone: 'danger', desc: 'Düzeltme ve yeniden muayene gerekir; bekleme noktası kapanmaz.' },
};

/** ITP müdahale kodları (taraf başına). */
export const POINT: Record<string, { l: string; c: string; desc: string }> = {
  H: { l: 'H', c: 'bg-danger/15 text-danger border-danger/40', desc: 'Hold · bekleme: onaysız devam edilmez' },
  W: { l: 'W', c: 'bg-warn/15 text-warn border-warn/40', desc: 'Witness · tanıklık: davet edilir, gelmezse devam' },
  R: { l: 'R', c: 'bg-accent/15 text-accent border-accent/40', desc: 'Review · kayıt incelemesi' },
  S: { l: 'S', c: 'bg-surface-2 text-muted border-border', desc: 'Surveillance · gözetim (rastgele)' },
  P: { l: 'P', c: 'bg-gold/15 text-gold border-gold/40', desc: 'Perform · işi yapar / kaydı hazırlar' },
  '-': { l: '·', c: 'border-transparent text-muted/50', desc: 'Müdahale yok' },
};
/** Taraflar (Q-17): kullanıcının tarafı DCC firma üyeliğinden gelir (qc_party). */
export const PARTY: Record<string, string> = { QC: 'Kalite (QC)', CONSULTANT: 'Müşavir', CLIENT: 'İşveren', THIRD: '3. taraf / resmi kurum', CONTRACTOR: 'Yüklenici / taşeron' };
export const DECISION: Record<string, { l: string; tone: 'ok' | 'warn' | 'danger' | 'muted' }> = { A: { l: 'A · Onay', tone: 'ok' }, B: { l: 'B · Notlu onay', tone: 'warn' }, C: { l: 'C · Ret', tone: 'danger' }, NOSHOW: { l: 'Gelmedi (W)', tone: 'muted' } };
export const PARTIES: [string, string][] = [['p_contractor', 'Yüklenici / taşeron'], ['p_qc', 'Kalite (QC)'], ['p_consultant', 'Müşavir'], ['p_client', 'İşveren'], ['p_third', '3. taraf / lab']];
export const isHold = (a: any) => ['p_qc', 'p_consultant', 'p_client', 'p_third'].some((k) => a?.[k] === 'H');
export const PHASE: Record<string, string> = { BEFORE: 'Başlamadan önce', DURING: 'Uygulama sırasında', AFTER: 'Tamamlandıktan sonra' };

export const ITP_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'ok' | 'danger' }> = {
  DRAFT: { l: 'Taslak', tone: 'muted' }, SUBMITTED: { l: 'Müşavir onayında', tone: 'warn' }, APPROVED: { l: 'Onaylı (A)', tone: 'ok' },
  APPROVED_NOTES: { l: 'Notlu onay (B)', tone: 'ok' }, REJECTED: { l: 'Reddedildi (C)', tone: 'danger' }, SUPERSEDED: { l: 'Yerine geçti', tone: 'muted' },
};

export const FORM_TYPE: Record<string, string> = { WIR: 'İş muayenesi', MIR: 'Malzeme kabul', TEST: 'Test', SURV: 'Gözetim', ITR_A: 'ITR-A (yapım kontrolü)', ITR_B: 'ITR-B (ön devreye alma)', PUNCHWALK: 'Teslim turu (punch walk)' };
export const ITEM_KIND: Record<string, string> = { check: 'Uygun / değil', number: 'Ölçüm', text: 'Metin', photo: 'Fotoğraf' };
export type CItem = { t: string; k: 'check' | 'number' | 'text' | 'photo'; min?: number | null; max?: number | null; u?: string | null; crit?: boolean };
export type Answer = { i: number; v: string; note?: string };

/** Bir cevap maddeyi karşılıyor mu? null = değerlendirilemez (boş / NA / metin). */
export function itemFails(it: CItem, a?: Answer): boolean | null {
  if (!a || a.v === '' || a.v === 'na') return null;
  if (it.k === 'check') return a.v === 'nok';
  if (it.k === 'number') {
    const v = Number(String(a.v).replace(',', '.'));
    if (!isFinite(v)) return null;
    return (it.min != null && v < it.min) || (it.max != null && v > it.max);
  }
  return null;
}
export const limits = (it: CItem) => [it.min != null ? `≥ ${it.min}` : '', it.max != null ? `≤ ${it.max}` : ''].filter(Boolean).join(' · ') + (it.u ? ` ${it.u}` : '');

/** "metin | tip | min | max | birim | !" satır sözdizimi (şablon düzenleyici). */
export function parseItems(src: string): CItem[] {
  return src.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [t, k, min, max, u, c] = l.split('|').map((x) => x.trim());
    const kind = (['check', 'number', 'text', 'photo'].includes(k) ? k : k === 'ölçüm' ? 'number' : k === 'foto' ? 'photo' : 'check') as CItem['k'];
    const n = (x?: string) => (x && isFinite(Number(x.replace(',', '.'))) ? Number(x.replace(',', '.')) : null);
    return { t: t.replace(/^!\s*/, ''), k: kind, min: n(min), max: n(max), u: u || null, crit: c === '!' || c === 'kritik' || t.startsWith('!') };
  });
}
export const itemsToText = (items: CItem[]) => items.map((it) => [it.crit ? `! ${it.t}` : it.t, it.k, it.min ?? '', it.max ?? '', it.u ?? ''].join(' | ').replace(/( \| )+$/, '')).join('\n');

// ── Punch ────────────────────────────────────────────────────────────────────
export const PUNCH_CAT: Record<string, { l: string; c: string; desc: string }> = {
  A: { l: 'A', c: 'border-danger/60 text-danger', desc: 'Teslim / mekanik tamamlama öncesi kapanmalı (güvenlik, fonksiyon, test)' },
  B: { l: 'B', c: 'border-warn/60 text-warn', desc: 'Devreye alma / geçici kabul öncesi kapanmalı' },
  C: { l: 'C', c: 'border-border text-muted', desc: 'Kozmetik; teslimden sonra da kapanabilir' },
};
export const PUNCH_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'gold' | 'ok' | 'danger' }> = {
  DRAFT: { l: 'Taslak', tone: 'muted' }, OPEN: { l: 'İş bekleniyor', tone: 'gold' }, DISPUTED: { l: 'İtiraz', tone: 'danger' },
  READY: { l: 'Kontrol bekliyor', tone: 'warn' }, NOT_ACCEPTED: { l: 'Kabul edilmedi', tone: 'danger' }, CLOSED: { l: 'Kapandı', tone: 'ok' }, VOID: { l: 'İptal', tone: 'muted' },
};
export const PUNCH_OPEN = ['DRAFT', 'OPEN', 'DISPUTED', 'READY', 'NOT_ACCEPTED'];
/** Top kimde (Procore "ball in court"). */
export const ballInCourt = (p: any) => (['OPEN', 'NOT_ACCEPTED'].includes(p.status) ? 'firma' : p.status === 'READY' ? 'onaylayıcı' : p.status === 'DISPUTED' ? 'punch yöneticisi' : p.status === 'DRAFT' ? 'açan' : '—');
export const PUNCH_NEXT: Record<string, [string, string, string][]> = {
  DRAFT: [['OPEN', 'Firmaya gönder', 'btn-gold']],
  OPEN: [['READY', 'Düzeltildi · kontrole hazır', 'btn-gold'], ['DISPUTED', 'İtiraz et', 'btn-ghost']],
  NOT_ACCEPTED: [['READY', 'Yeniden kontrole hazır', 'btn-gold'], ['DISPUTED', 'İtiraz et', 'btn-ghost']],
  DISPUTED: [['OPEN', 'İtirazı reddet · firmaya geri', 'btn-ghost'], ['VOID', 'Kabul et · iptal', 'btn-danger']],
  READY: [['CLOSED', 'Kabul · kapat', 'btn-gold'], ['NOT_ACCEPTED', 'Kabul etme', 'btn-danger']],
  CLOSED: [['OPEN', 'Yeniden aç', 'btn-ghost']],
};

// ── Test ─────────────────────────────────────────────────────────────────────
export const TEST_TYPE: Record<string, { l: string; days?: number; spec?: string; unit?: string; min?: number }> = {
  SLUMP: { l: 'Slump (taze beton)', unit: 'mm' },
  CUBE7: { l: 'Küp basınç · 7 gün', days: 7, unit: 'MPa' },
  CUBE28: { l: 'Küp basınç · 28 gün', days: 28, unit: 'MPa', min: 37, spec: 'C30/37 · fck,küp ≥ 37 MPa' },
  CORE: { l: 'Karot', unit: 'MPa' },
  COMPACTION: { l: 'Dolgu sıkışma', unit: '%', min: 95, spec: '≥ %95 Proctor' },
  NDT_RT: { l: 'NDT · radyografi (RT)' }, NDT_UT: { l: 'NDT · ultrasonik (UT)' }, NDT_MT: { l: 'NDT · manyetik parçacık (MT)' }, NDT_PT: { l: 'NDT · penetrant (PT)' },
  HYDRO: { l: 'Hidrostatik test', unit: 'bar' }, PNEU: { l: 'Pnömatik test', unit: 'bar' },
  IR_TEST: { l: 'İzolasyon direnci', unit: 'MΩ', min: 100, spec: '≥ 100 MΩ @1000 V' }, LOOP: { l: 'Loop / fonksiyon testi' },
  PULL: { l: 'Çekme (ankraj)', unit: 'kN' }, OTHER: { l: 'Diğer' },
};
export const TEST_RESULT: Record<string, { l: string; tone: 'muted' | 'ok' | 'danger' }> = { PENDING: { l: 'Bekliyor', tone: 'muted' }, PASS: { l: 'Uygun', tone: 'ok' }, FAIL: { l: 'Uygun değil', tone: 'danger' } };

// ── Kalibrasyon ──────────────────────────────────────────────────────────────
export const CAL_STATE: Record<string, { l: string; tone: 'ok' | 'warn' | 'danger' | 'muted' }> = {
  VALID: { l: 'Geçerli', tone: 'ok' }, EXPIRING: { l: 'Bitiyor', tone: 'warn' }, EXPIRED: { l: 'Süresi geçti · kilitli', tone: 'danger' }, MISSING: { l: 'Kalibrasyon yok', tone: 'danger' }, OUT: { l: 'Kullanım dışı', tone: 'muted' },
};
export const INSTR_STATUS: Record<string, string> = { IN_USE: 'Kullanımda', STORE: 'Depoda', AT_CAL: 'Kalibrasyonda', LOST: 'Kayıp', SCRAPPED: 'Hurda' };

// ── Denetim / CAR ────────────────────────────────────────────────────────────
export const AUDIT_KIND: Record<string, string> = { INTERNAL: 'İç denetim', SUBCON: 'Taşeron denetimi', SUPPLIER: 'Tedarikçi denetimi', CLIENT: 'İşveren denetimi', CERT: 'Belgelendirme denetimi' };
export const AUDIT_STATUS: Record<string, { l: string; tone: 'muted' | 'gold' | 'warn' | 'ok' }> = { PLANNED: { l: 'Planlandı', tone: 'gold' }, DONE: { l: 'Yapıldı', tone: 'warn' }, REPORTED: { l: 'Raporlandı', tone: 'warn' }, CLOSED: { l: 'Kapandı', tone: 'ok' }, CANCELLED: { l: 'İptal', tone: 'muted' } };
export const GRADE: Record<string, { l: string; c: string }> = { MAJOR: { l: 'Majör', c: 'border-danger/60 text-danger' }, MINOR: { l: 'Minör', c: 'border-warn/60 text-warn' }, OBS: { l: 'Gözlem', c: 'border-border text-muted' }, OFI: { l: 'İyileştirme fırsatı', c: 'border-accent/50 text-accent' } };
export const CAR_STATUS: Record<string, { l: string; tone: 'gold' | 'warn' | 'ok' }> = { OPEN: { l: 'Açık', tone: 'gold' }, ACTION: { l: 'Faaliyet', tone: 'warn' }, VERIFY: { l: 'Etkinlik doğrulama', tone: 'warn' }, CLOSED: { l: 'Kapandı', tone: 'ok' } };
export const CAR_NEXT: Record<string, string> = { OPEN: 'ACTION', ACTION: 'VERIFY', VERIFY: 'CLOSED' };

// ── Completions ──────────────────────────────────────────────────────────────
export const CERT: Record<string, { l: string; desc: string }> = {
  MC: { l: 'MC · Mekanik tamamlama', desc: 'Açık A punch, sonuçlanmamış muayene ve açık majör/kritik NCR yok.' },
  RFC: { l: 'RFC · Devreye almaya hazır', desc: 'MC imzalı; açık A/B punch yok.' },
  RFSU: { l: 'RFSU · İşletmeye almaya hazır', desc: 'RFC imzalı; açık A/B punch yok.' },
  PHO: { l: 'Kısmi teslim', desc: 'Bina bölümü: açık A/B punch, muayene ve NCR yok.' },
  PAC: { l: 'Geçici kabul', desc: 'Açık A/B punch yok; C listesi tutanağa eklenir.' },
  FAC: { l: 'Kesin kabul', desc: 'Geçici kabul imzalı; hiç açık punch yok.' },
};
export const CERT_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'ok' | 'danger' }> = { DRAFT: { l: 'Taslak', tone: 'muted' }, SUBMITTED: { l: 'İşveren imzasında', tone: 'warn' }, SIGNED: { l: 'İmzalı', tone: 'ok' }, REJECTED: { l: 'Reddedildi', tone: 'danger' }, VOID: { l: 'İptal', tone: 'muted' } };
/** Teslim birimi (Q-21): proje bazında seçilir; seçilen lokasyon türündeki her düğüm bir alt sistem olur. */
export const HANDOVER_UNIT: Record<string, { l: string; kind?: string }> = { BLOCK: { l: 'Blok', kind: 'block' }, FLOOR: { l: 'Kat', kind: 'floor' }, UNIT: { l: 'Daire / bağımsız bölüm', kind: 'unit' }, ZONE: { l: 'Bölge / aks', kind: 'zone' }, SYSTEM: { l: 'Sistem (elle tanımlı)' } };
export const SYS_KIND: Record<string, string> = { BUILDING: 'Bina', PROCESS: 'Proses', UTILITY: 'Yardımcı tesis', INFRA: 'Altyapı' };
export const CERT_ORDER: Record<string, string[]> = { BUILDING: ['PHO', 'PAC', 'FAC'], INFRA: ['PHO', 'PAC', 'FAC'], PROCESS: ['MC', 'RFC', 'RFSU', 'PAC', 'FAC'], UTILITY: ['MC', 'RFC', 'RFSU', 'PAC', 'FAC'] };

// ── Ortak ────────────────────────────────────────────────────────────────────
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const dayOf = (ts?: string | null) => (ts ? new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }) : '');
export const hm = (ts?: string | null) => (ts ? new Date(ts).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }) : '');
export const dt = (ts?: string | null) => (ts ? new Date(ts).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
export const pjName = (p?: any) => (p ? `${p.job_no} · ${String(p.name).replace(/\s*\(demo\)$/, '')}` : '—');

/** İlk seferde geçme oranı (Procore Inspection Item Pass Rate): 1. muayenede A/B alanlar ÷ sonuçlanan 1. muayeneler. */
export function ftr(rows: { attempt: number; result: string | null }[]) {
  const first = rows.filter((r) => r.attempt === 1 && r.result);
  const pass = first.filter((r) => r.result === 'A' || r.result === 'B').length;
  return { n: first.length, pass, rate: pct(pass, first.length) };
}
