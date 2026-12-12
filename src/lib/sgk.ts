// SGK dosyaları: sigortalı işe giriş / işten çıkış bildirgesi ve aylık prim hizmet belgesi (APHB).
// Saf fonksiyonlar (testler: tests/payroll-calc.test.mjs). Dosya üretilir, SGK e-Bildirge'ye elle yüklenir.
//
// ÖNEMLİ: SGK'nın toplu yükleme şeması zaman zaman değişir ve bu depoda resmî XSD yok. Alan adları e-Bildirge
// toplu yükleme ve işe giriş/çıkış web servisi alanlarına yakın tutuldu; yüklemeden önce SGK'nın güncel şablonuyla
// karşılaştırın. Uyuşmayan alan olursa yalnız bu dosyadaki etiket adları değişir.

export const SGK_FORMAT_NOTE = 'Biçim SGK e-Bildirge toplu yükleme alanlarına yakındır; kesin şema değildir. Yüklemeden önce SGK\'nın güncel şablonuyla karşılaştırın.';

export type Workplace = { sicilNo: string; name: string; taxNo?: string };

export type InsuredPerson = {
  tckn: string;
  firstName: string;
  lastName: string;
  occupationCode?: string | null;
  docType?: string | null;
};

/** İşten çıkış nedeni kodları (SGK listesinden sık kullanılanlar; tam liste e-Bildirge'de). */
export const EXIT_REASONS: [string, string][] = [
  ['03', 'Belirsiz süreli iş sözleşmesinin işçi tarafından feshi (istifa)'],
  ['04', 'Belirsiz süreli iş sözleşmesinin işveren tarafından haklı sebep bildirilmeden feshi'],
  ['05', 'Belirli süreli iş sözleşmesinin sona ermesi'],
  ['08', 'Emeklilik (yaşlılık) ya da toptan ödeme nedeniyle'],
  ['09', 'Malulen emeklilik nedeniyle'],
  ['10', 'Ölüm'],
  ['13', 'Kurum değişikliği / nakil'],
  ['22', 'Diğer nedenler'],
  ['25', 'İşçi tarafından işverenin ahlak ve iyi niyet kurallarına aykırı davranışı nedeniyle fesih'],
  ['29', 'İşveren tarafından işçinin ahlak ve iyi niyet kurallarına aykırı davranışı nedeniyle fesih'],
];

/** Eksik gün nedeni kodları (sık kullanılanlar). */
export const MISSING_DAY_REASONS: [string, string][] = [
  ['01', 'İstirahat'], ['03', 'Disiplin cezası'], ['05', 'Ücretsiz izin'], ['06', 'Ücretsiz izin'], ['07', 'Puantaj kayıtları'],
  ['12', 'Birden fazla neden'], ['13', 'Diğer nedenler'], ['15', 'Devamsızlık'], ['16', 'Fesih tarihinde çalışmamış'],
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const el = (n: string, v: string | number | null | undefined) => `<${n}>${v === null || v === undefined ? '' : esc(String(v))}</${n}>`;
const tr = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const money = (x: number) => (Math.round(x * 100) / 100).toFixed(2);
/** SGK ad/soyad alanları büyük harf ister (Türkçe büyük harf). */
const up = (s: string) => s.trim().toLocaleUpperCase('tr-TR');

function check(w: Workplace, people: InsuredPerson[]): string[] {
  const e: string[] = [];
  if (!/^[0-9]{20,30}$/.test(w.sicilNo)) e.push('İşyeri sicil numarası eksik ya da hatalı (Bordro › Parametreler › İşveren bilgisi).');
  for (const p of people) {
    if (!/^[1-9][0-9]{10}$/.test(p.tckn ?? '')) e.push(`${p.firstName} ${p.lastName}: TCKN eksik ya da hatalı (ücret kartı).`);
    if (!p.occupationCode) e.push(`${p.firstName} ${p.lastName}: meslek kodu eksik (ücret kartı).`);
  }
  return e;
}

export type HireNotice = { person: InsuredPerson; startDate: string; dutyCode?: string; partTime?: boolean };

/** 4/a sigortalı işe giriş bildirgesi (toplu). */
export function buildHireNoticeXml(w: Workplace, items: HireNotice[]): { xml: string; errors: string[] } {
  const errors = check(w, items.map((i) => i.person));
  const rows = items.map((i) => `<SIGORTALI>${el('TCKIMLIKNO', i.person.tckn)}${el('AD', up(i.person.firstName))}${el('SOYAD', up(i.person.lastName))}`
    + `${el('GIRISTARIHI', tr(i.startDate))}${el('SIGORTALITURU', '0')}${el('GOREVKODU', i.dutyCode ?? '02')}${el('MESLEKKODU', i.person.occupationCode)}`
    + `${el('BELGETURU', i.person.docType ?? '01')}${el('KISMISURELI', i.partTime ? 'E' : 'H')}</SIGORTALI>`).join('');
  return { errors, xml: `<?xml version="1.0" encoding="UTF-8"?>\n<!-- ${SGK_FORMAT_NOTE} -->\n<SGK4AISEGIRISBILDIRGESI>${el('ISYERISICIL', w.sicilNo)}${el('ISYERIUNVAN', w.name)}<SIGORTALILAR>${rows}</SIGORTALILAR></SGK4AISEGIRISBILDIRGESI>` };
}

export type ExitNotice = { person: InsuredPerson; endDate: string; reasonCode: string; earningsThisMonth: number; daysThisMonth: number; earningsPrevMonth?: number; daysPrevMonth?: number };

/** 4/a sigortalı işten çıkış bildirgesi: çıkış ayı ve bir önceki ayın kazanç ve günleri ile. */
export function buildExitNoticeXml(w: Workplace, items: ExitNotice[]): { xml: string; errors: string[] } {
  const errors = check(w, items.map((i) => i.person));
  for (const i of items) if (!EXIT_REASONS.some(([c]) => c === i.reasonCode) && !/^[0-9]{2}$/.test(i.reasonCode)) errors.push(`${i.person.firstName} ${i.person.lastName}: çıkış nedeni kodu hatalı.`);
  const rows = items.map((i) => `<SIGORTALI>${el('TCKIMLIKNO', i.person.tckn)}${el('AD', up(i.person.firstName))}${el('SOYAD', up(i.person.lastName))}`
    + `${el('CIKISTARIHI', tr(i.endDate))}${el('ISTENCIKISNEDENI', i.reasonCode)}${el('MESLEKKODU', i.person.occupationCode)}`
    + `<BULUNDUGUMUZDONEM>${el('BELGETURU', i.person.docType ?? '01')}${el('HAKEDILENUCRET', money(i.earningsThisMonth))}${el('PRIMIKRAMIYE', '0.00')}${el('PRIMGUN', i.daysThisMonth)}</BULUNDUGUMUZDONEM>`
    + `<ONCEKIDONEM>${el('BELGETURU', i.person.docType ?? '01')}${el('HAKEDILENUCRET', money(i.earningsPrevMonth ?? 0))}${el('PRIMIKRAMIYE', '0.00')}${el('PRIMGUN', i.daysPrevMonth ?? 0)}</ONCEKIDONEM></SIGORTALI>`).join('');
  return { errors, xml: `<?xml version="1.0" encoding="UTF-8"?>\n<!-- ${SGK_FORMAT_NOTE} -->\n<SGK4AISTENCIKISBILDIRGESI>${el('ISYERISICIL', w.sicilNo)}${el('ISYERIUNVAN', w.name)}<SIGORTALILAR>${rows}</SIGORTALILAR></SGK4AISTENCIKISBILDIRGESI>` };
}

export type AphbLine = {
  person: InsuredPerson;
  days: number;
  /** Prime esas kazanç (taban–tavan arası). */
  earnings: number;
  /** Prime esas ek ödeme (ikramiye, prim) — kazancın içindeki pay. */
  bonus?: number;
  startDay?: number | null;
  endDay?: number | null;
  missingDays?: number;
  missingReason?: string | null;
  exitReason?: string | null;
};

/** Aylık prim hizmet belgesi: dönem (YYYY-AA), belge türü, kanun no; satır başına sigortalı. */
export function buildAphbXml(w: Workplace, period: string, lines: AphbLine[], opts: { law?: string; kind?: 'A' | 'E' | 'I' } = {}): { xml: string; errors: string[]; totals: { people: number; days: number; earnings: number } } {
  const errors = check(w, lines.map((l) => l.person));
  if (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(period)) errors.push('Dönem YYYY-AA olmalı.');
  for (const l of lines) {
    if (l.days < 30 && l.days >= 0 && !l.missingReason && !l.startDay && !l.endDay) errors.push(`${l.person.firstName} ${l.person.lastName}: 30 günden az; eksik gün nedeni gerekli.`);
  }
  const totals = { people: lines.length, days: lines.reduce((a, l) => a + l.days, 0), earnings: Math.round(lines.reduce((a, l) => a + l.earnings, 0) * 100) / 100 };
  const rows = lines.map((l, i) => `<SIGORTALI>${el('SIRA', i + 1)}${el('TCKIMLIKNO', l.person.tckn)}${el('AD', up(l.person.firstName))}${el('SOYAD', up(l.person.lastName))}`
    + `${el('BELGETURU', l.person.docType ?? '01')}${el('PRIMGUN', l.days)}${el('HAKEDILENUCRET', money(l.earnings - (l.bonus ?? 0)))}${el('PRIMIKRAMIYE', money(l.bonus ?? 0))}`
    + `${el('GIRISGUN', l.startDay ? String(l.startDay).padStart(2, '0') : '')}${el('CIKISGUN', l.endDay ? String(l.endDay).padStart(2, '0') : '')}`
    + `${el('EKSIKGUNSAYISI', l.missingDays ?? Math.max(0, 30 - l.days))}${el('EKSIKGUNNEDENI', l.missingReason ?? '')}${el('ISTENCIKISNEDENI', l.exitReason ?? '')}${el('MESLEKKOD', l.person.occupationCode)}</SIGORTALI>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- ${SGK_FORMAT_NOTE} -->\n<AYLIKPRIMHIZMETBELGESI>`
    + `<ISYERI>${el('ISYERISICIL', w.sicilNo)}${el('ISYERIUNVAN', w.name)}${el('VERGINO', w.taxNo ?? '')}</ISYERI>`
    + `<BELGE>${el('YIL', period.slice(0, 4))}${el('AY', period.slice(5, 7))}${el('BELGEMAHIYETI', opts.kind ?? 'A')}${el('KANUNNO', opts.law ?? '00000')}</BELGE>`
    + `<SIGORTALILAR>${rows}</SIGORTALILAR>`
    + `<TOPLAM>${el('SIGORTALISAYISI', totals.people)}${el('PRIMGUNTOPLAM', totals.days)}${el('PEKTOPLAM', money(totals.earnings))}</TOPLAM></AYLIKPRIMHIZMETBELGESI>`;
  return { xml, errors, totals };
}
