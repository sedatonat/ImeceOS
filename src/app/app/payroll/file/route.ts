import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { buildAphbXml, buildExitNoticeXml, buildHireNoticeXml, type Workplace } from '@/lib/sgk';
import { periodEnd } from '@/lib/payroll';
import { tx } from '@/lib/tx';
import { fetchAll } from '@/lib/fetch-all';

/**
 * Payroll files (row rules apply):
 *   ?tur=aphb&run=ID       monthly premium and service document (XML)
 *   ?tur=csv&run=ID        payroll breakdown (CSV)
 *   ?tur=giris&emp=ID      employment entry notification (XML)
 *   ?tur=cikis&emp=ID&neden=04  exit notification (XML)
 */
export async function GET(req: Request) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse(tx('Sign-in required'), { status: 401 });
  const u = new URL(req.url).searchParams;
  const tur = u.get('tur');
  const { data: set } = await s.from('pr_settings').select('*').maybeSingle();
  const w: Workplace = { sicilNo: set?.sgk_workplace_no ?? '', name: set?.employer_name ?? '', taxNo: set?.tax_no ?? undefined };
  const file = (body: string, name: string, type = 'application/xml; charset=utf-8') =>
    new NextResponse(body, { headers: { 'content-type': type, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });
  const bad = (m: string) => new NextResponse(m, { status: 422, headers: { 'content-type': 'text/plain; charset=utf-8' } });

  const person = (e: any, c: any) => ({ tckn: c?.tckn ?? '', firstName: e.first_name, lastName: e.last_name, occupationCode: c?.occupation_code, docType: c?.sgk_doc_type });

  if (tur === 'aphb' || tur === 'csv') {
    const run = u.get('run') ?? '';
    const [{ data: r }, { data: lines }, { data: emps }, { data: cards }] = await Promise.all([
      s.from('pr_runs').select('period, status').eq('id', run).maybeSingle(),
      fetchAll(() => s.from('pr_lines').select('*').eq('run_id', run)),
      fetchAll(() => s.from('hr_employees').select('id, reg_no, first_name, last_name')),
      fetchAll(() => s.from('hr_employee_pay').select('employee_id, valid_from, tckn, occupation_code, sgk_doc_type').order('valid_from', { ascending: false })),
    ]);
    if (!r || !lines?.length) return new NextResponse(tx('No period or lines (or you do not have permission).'), { status: 404 });
    const emp = (id: string) => (emps ?? []).find((e) => e.id === id) ?? { first_name: '?', last_name: '?', reg_no: '' };
    const card = (id: string) => (cards ?? []).find((c) => c.employee_id === id && c.valid_from <= periodEnd(r.period));
    if (tur === 'csv') {
      const cols = ['reg_no', 'ad', 'soyad', 'days', 'total_gross', 'overtime_pay', 'additions', 'sgk_employee', 'unemp_employee', 'tax_base', 'cum_tax_base', 'income_tax', 'income_tax_exempt', 'stamp_tax', 'stamp_exempt', 'net_pay', 'deductions', 'advances', 'payout', 'sgk_employer', 'unemp_employer', 'employer_cost'];
      // Text starting with =, +, -, @ is quoted so it is not taken as a cell formula.
      const cell = (v: unknown) => { const t = String(v ?? ''); return /^[=+\-@]/.test(t) && isNaN(Number(t)) ? `"'${t.replace(/"/g, '""')}"` : /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
      const body = [cols.join(';'), ...lines.map((l: any) => { const e: any = emp(l.employee_id); return [e.reg_no, e.first_name, e.last_name, ...cols.slice(3).map((k) => String(l[k]).replace('.', ','))].map(cell).join(';'); })].join('\r\n');
      return file('﻿' + body, `bordro-${r.period}.csv`, 'text/csv; charset=utf-8');
    }
    if (r.status !== 'approved' && u.get('taslak') !== '1') return bad(tx('APHB is produced only from an approved period. For a check draft: &taslak=1'));
    const out = buildAphbXml(w, r.period, lines.map((l: any) => ({
      person: person(emp(l.employee_id), card(l.employee_id)), days: l.days, earnings: Number(l.sgk_base), bonus: 0,
      startDay: l.detail?.start_day ?? null, endDay: l.detail?.end_day ?? null, missingReason: l.missing_days_reason,
    })));
    if (out.errors.length) return bad(tx('Could not produce APHB:\n') + out.errors.join('\n'));
    return file(out.xml, `aphb-${r.period}${r.status === 'approved' ? '' : '-TASLAK'}.xml`);
  }

  if (tur === 'giris' || tur === 'cikis') {
    const id = u.get('emp') ?? '';
    const [{ data: e }, { data: cs }] = await Promise.all([
      s.from('hr_employees').select('id, first_name, last_name, start_date, end_date').eq('id', id).maybeSingle(),
      s.from('hr_employee_pay').select('*').eq('employee_id', id).order('valid_from', { ascending: false }).limit(1),
    ]);
    const c = cs?.[0];
    if (!e || !c) return new NextResponse(tx('No employee or salary card (or you do not have permission).'), { status: 404 });
    if (tur === 'giris') {
      const out = buildHireNoticeXml(w, [{ person: person(e, c), startDate: e.start_date }]);
      return out.errors.length ? bad(out.errors.join('\n')) : file(out.xml, `ise-giris-${e.start_date}.xml`);
    }
    if (!e.end_date) return bad(tx('The employee has no termination date (Human Resources card).'));
    const p = e.end_date.slice(0, 7);
    const prevP = new Date(Date.UTC(Number(p.slice(0, 4)), Number(p.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
    const { data: ls } = await s.from('pr_lines').select('days, sgk_base, pr_runs!inner(period)').eq('employee_id', id).in('pr_runs.period', [p, prevP]);
    const at = (per: string) => (ls ?? []).find((l: any) => l.pr_runs?.period === per);
    const out = buildExitNoticeXml(w, [{ person: person(e, c), endDate: e.end_date, reasonCode: u.get('neden') ?? '04',
      earningsThisMonth: Number(at(p)?.sgk_base ?? 0), daysThisMonth: Number(at(p)?.days ?? 0), earningsPrevMonth: Number(at(prevP)?.sgk_base ?? 0), daysPrevMonth: Number(at(prevP)?.days ?? 0) }]);
    return out.errors.length ? bad(out.errors.join('\n')) : file(out.xml, `isten-cikis-${e.end_date}.xml`);
  }
  return bad(tx('Unknown file type.'));
}
