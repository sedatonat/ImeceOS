// SGK (Turkish social security) files: hiring / leaving notices and the monthly premium and service declaration (APHB).
// Pure functions (tests: tests/payroll-calc.test.mjs). The file is generated and uploaded to SGK e-Bildirge by hand.
// The XML element names are Turkish because SGK's format requires them.
//
// IMPORTANT: SGK changes its bulk upload schema from time to time and this repo has no official XSD. Element names
// follow the fields of the e-Bildirge bulk upload and hiring/leaving web services; compare with SGK's current template
// before uploading. If a field differs, only the element names in this file change.

import { tx, L } from './tx';

/** Wrap with tx() where shown: a plain string cannot be translated at module level. */
export const SGK_FORMAT_NOTE = 'The format is close to the SGK e-Bildirge bulk upload fields; it is not the exact schema. Compare with SGK\'s current template before uploading.';

export type Workplace = { sicilNo: string; name: string; taxNo?: string };

export type InsuredPerson = {
  tckn: string;
  firstName: string;
  lastName: string;
  occupationCode?: string | null;
  docType?: string | null;
};

/** Leaving reason codes (the common ones from the SGK list; the full list is in e-Bildirge). */
export const EXIT_REASONS: [string, string][] = L([
  ['03', 'Open-ended contract terminated by the employee (resignation)'],
  ['04', 'Open-ended contract terminated by the employer without stating just cause'],
  ['05', 'End of a fixed-term contract'],
  ['08', 'Retirement (old age) or lump-sum payment'],
  ['09', 'Disability retirement'],
  ['10', 'Death'],
  ['13', 'Change of organisation / transfer'],
  ['22', 'Other reasons'],
  ['25', 'Terminated by the employee for the employer\'s breach of ethics and good faith'],
  ['29', 'Terminated by the employer for the employee\'s breach of ethics and good faith'],
]);

/** Missing day reason codes (the common ones). */
export const MISSING_DAY_REASONS: [string, string][] = L([
  ['01', 'Medical rest'], ['03', 'Disciplinary penalty'], ['05', 'Unpaid leave'], ['06', 'Unpaid leave'], ['07', 'Timesheet records'],
  ['12', 'More than one reason'], ['13', 'Other reasons'], ['15', 'Absence'], ['16', 'Did not work on the termination date'],
]);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const el = (n: string, v: string | number | null | undefined) => `<${n}>${v === null || v === undefined ? '' : esc(String(v))}</${n}>`;
const tr = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const money = (x: number) => (Math.round(x * 100) / 100).toFixed(2);
/** SGK name fields require upper case (Turkish casing rules). */
const up = (s: string) => s.trim().toLocaleUpperCase('tr-TR');

function check(w: Workplace, people: InsuredPerson[]): string[] {
  const e: string[] = [];
  if (!/^[0-9]{20,30}$/.test(w.sicilNo)) e.push(tx('Workplace registration number is missing or wrong (Payroll › Parameters › Employer details).'));
  for (const p of people) {
    if (!/^[1-9][0-9]{10}$/.test(p.tckn ?? '')) e.push(tx('{name}: TCKN is missing or wrong (pay card).', { name: `${p.firstName} ${p.lastName}` }));
    if (!p.occupationCode) e.push(tx('{name}: occupation code is missing (pay card).', { name: `${p.firstName} ${p.lastName}` }));
  }
  return e;
}

export type HireNotice = { person: InsuredPerson; startDate: string; dutyCode?: string; partTime?: boolean };

/** Hiring notice for 4/a insured employees (bulk). */
export function buildHireNoticeXml(w: Workplace, items: HireNotice[]): { xml: string; errors: string[] } {
  const errors = check(w, items.map((i) => i.person));
  const rows = items.map((i) => `<SIGORTALI>${el('TCKIMLIKNO', i.person.tckn)}${el('AD', up(i.person.firstName))}${el('SOYAD', up(i.person.lastName))}`
    + `${el('GIRISTARIHI', tr(i.startDate))}${el('SIGORTALITURU', '0')}${el('GOREVKODU', i.dutyCode ?? '02')}${el('MESLEKKODU', i.person.occupationCode)}`
    + `${el('BELGETURU', i.person.docType ?? '01')}${el('KISMISURELI', i.partTime ? 'E' : 'H')}</SIGORTALI>`).join('');
  return { errors, xml: `<?xml version="1.0" encoding="UTF-8"?>\n<!-- ${tx(SGK_FORMAT_NOTE)} -->\n<SGK4AISEGIRISBILDIRGESI>${el('ISYERISICIL', w.sicilNo)}${el('ISYERIUNVAN', w.name)}<SIGORTALILAR>${rows}</SIGORTALILAR></SGK4AISEGIRISBILDIRGESI>` };
}

export type ExitNotice = { person: InsuredPerson; endDate: string; reasonCode: string; earningsThisMonth: number; daysThisMonth: number; earningsPrevMonth?: number; daysPrevMonth?: number };

/** Leaving notice for 4/a insured employees: with earnings and days of the leaving month and the month before. */
export function buildExitNoticeXml(w: Workplace, items: ExitNotice[]): { xml: string; errors: string[] } {
  const errors = check(w, items.map((i) => i.person));
  for (const i of items) if (!EXIT_REASONS.some(([c]) => c === i.reasonCode) && !/^[0-9]{2}$/.test(i.reasonCode)) errors.push(tx('{name}: leaving reason code is wrong.', { name: `${i.person.firstName} ${i.person.lastName}` }));
  const rows = items.map((i) => `<SIGORTALI>${el('TCKIMLIKNO', i.person.tckn)}${el('AD', up(i.person.firstName))}${el('SOYAD', up(i.person.lastName))}`
    + `${el('CIKISTARIHI', tr(i.endDate))}${el('ISTENCIKISNEDENI', i.reasonCode)}${el('MESLEKKODU', i.person.occupationCode)}`
    + `<BULUNDUGUMUZDONEM>${el('BELGETURU', i.person.docType ?? '01')}${el('HAKEDILENUCRET', money(i.earningsThisMonth))}${el('PRIMIKRAMIYE', '0.00')}${el('PRIMGUN', i.daysThisMonth)}</BULUNDUGUMUZDONEM>`
    + `<ONCEKIDONEM>${el('BELGETURU', i.person.docType ?? '01')}${el('HAKEDILENUCRET', money(i.earningsPrevMonth ?? 0))}${el('PRIMIKRAMIYE', '0.00')}${el('PRIMGUN', i.daysPrevMonth ?? 0)}</ONCEKIDONEM></SIGORTALI>`).join('');
  return { errors, xml: `<?xml version="1.0" encoding="UTF-8"?>\n<!-- ${tx(SGK_FORMAT_NOTE)} -->\n<SGK4AISTENCIKISBILDIRGESI>${el('ISYERISICIL', w.sicilNo)}${el('ISYERIUNVAN', w.name)}<SIGORTALILAR>${rows}</SIGORTALILAR></SGK4AISTENCIKISBILDIRGESI>` };
}

export type AphbLine = {
  person: InsuredPerson;
  days: number;
  /** Premium-bearing earnings (between floor and ceiling). */
  earnings: number;
  /** Premium-bearing extra payment (bonus, premium), as a share of the earnings. */
  bonus?: number;
  startDay?: number | null;
  endDay?: number | null;
  missingDays?: number;
  missingReason?: string | null;
  exitReason?: string | null;
};

/** Monthly premium and service declaration: period (YYYY-MM), document type, law no; one insured person per row. */
export function buildAphbXml(w: Workplace, period: string, lines: AphbLine[], opts: { law?: string; kind?: 'A' | 'E' | 'I' } = {}): { xml: string; errors: string[]; totals: { people: number; days: number; earnings: number } } {
  const errors = check(w, lines.map((l) => l.person));
  if (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(period)) errors.push(tx('The period must be YYYY-MM.'));
  for (const l of lines) {
    if (l.days < 30 && l.days >= 0 && !l.missingReason && !l.startDay && !l.endDay) errors.push(tx('{name}: fewer than 30 days; a missing day reason is required.', { name: `${l.person.firstName} ${l.person.lastName}` }));
  }
  const totals = { people: lines.length, days: lines.reduce((a, l) => a + l.days, 0), earnings: Math.round(lines.reduce((a, l) => a + l.earnings, 0) * 100) / 100 };
  const rows = lines.map((l, i) => `<SIGORTALI>${el('SIRA', i + 1)}${el('TCKIMLIKNO', l.person.tckn)}${el('AD', up(l.person.firstName))}${el('SOYAD', up(l.person.lastName))}`
    + `${el('BELGETURU', l.person.docType ?? '01')}${el('PRIMGUN', l.days)}${el('HAKEDILENUCRET', money(l.earnings - (l.bonus ?? 0)))}${el('PRIMIKRAMIYE', money(l.bonus ?? 0))}`
    + `${el('GIRISGUN', l.startDay ? String(l.startDay).padStart(2, '0') : '')}${el('CIKISGUN', l.endDay ? String(l.endDay).padStart(2, '0') : '')}`
    + `${el('EKSIKGUNSAYISI', l.missingDays ?? Math.max(0, 30 - l.days))}${el('EKSIKGUNNEDENI', l.missingReason ?? '')}${el('ISTENCIKISNEDENI', l.exitReason ?? '')}${el('MESLEKKOD', l.person.occupationCode)}</SIGORTALI>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- ${tx(SGK_FORMAT_NOTE)} -->\n<AYLIKPRIMHIZMETBELGESI>`
    + `<ISYERI>${el('ISYERISICIL', w.sicilNo)}${el('ISYERIUNVAN', w.name)}${el('VERGINO', w.taxNo ?? '')}</ISYERI>`
    + `<BELGE>${el('YIL', period.slice(0, 4))}${el('AY', period.slice(5, 7))}${el('BELGEMAHIYETI', opts.kind ?? 'A')}${el('KANUNNO', opts.law ?? '00000')}</BELGE>`
    + `<SIGORTALILAR>${rows}</SIGORTALILAR>`
    + `<TOPLAM>${el('SIGORTALISAYISI', totals.people)}${el('PRIMGUNTOPLAM', totals.days)}${el('PEKTOPLAM', money(totals.earnings))}</TOPLAM></AYLIKPRIMHIZMETBELGESI>`;
  return { xml, errors, totals };
}
