import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { csvResponse } from '@/lib/csv';
import { tx } from '@/lib/tx';
import { istDay } from '@/lib/day';
import { SITE_TZ, utcToZoned } from '@/lib/tz';

/** Date and time on the site's clock; sorts as text in the sheet. */
const at = (v: string | null) => utcToZoned(v, SITE_TZ).replace('T', ' ');

/** QA/QC CSV: kind=inspections | punch | tests | instruments (separator ";", Excel TR). */
export async function GET(req: NextRequest) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse(tx('Sign-in required'), { status: 401 });
  const kind = req.nextUrl.searchParams.get('kind') ?? 'inspections';
  if (kind === 'punch') {
    const { data } = await s.from('qc_punch').select('number, category, title, discipline, location_text, status, due_date, closed_at, root_cause, cost_est, currency, backcharge, projects(job_no), vendors:vendor_id(name)').order('number');
    return csvResponse([['No', tx('Category'), tx('Title'), tx('Discipline'), tx('Location'), tx('Status'), tx('Due'), tx('Closure date'), tx('Root cause'), tx('Cost'), tx('Curr.'), 'Back-charge', tx('Project'), tx('Company')],
      ...(data ?? []).map((p: any) => [p.number, p.category, p.title, p.discipline, p.location_text, p.status, p.due_date, istDay(p.closed_at), p.root_cause, p.cost_est, p.currency, p.backcharge ? 'E' : '', p.projects?.job_no, p.vendors?.name])], 'punch');
  }
  if (kind === 'tests') {
    const { data } = await s.from('qc_tests').select('number, test_type, title, sample_ref, sampled_on, due_on, tested_on, spec_min, spec_max, unit, result_value, result, report_no, location_text, projects(job_no)').order('number');
    return csvResponse([['No', tx('Type'), tx('Title'), tx('Sample'), tx('Taken'), tx('Result day'), tx('Test date'), tx('Lower limit'), tx('Upper limit'), tx('Unit'), tx('Value'), tx('Result'), tx('Report'), tx('Location'), tx('Project')],
      ...(data ?? []).map((t: any) => [t.number, t.test_type, t.title, t.sample_ref, t.sampled_on, t.due_on, t.tested_on, t.spec_min, t.spec_max, t.unit, t.result_value, t.result, t.report_no, t.location_text, t.projects?.job_no])], tx('tests'));
  }
  if (kind === 'instruments') {
    const { data } = await s.from('qc_instrument_status').select('code, name, kind, make, model, serial_no, holder, interval_months, last_cal, cal_due, cert_no, cal_state, status').order('code');
    return csvResponse([[tx('Code'), tx('Instrument'), tx('Type'), tx('Make'), 'Model', tx('Serial'), tx('Custody'), tx('Interval in months'), tx('Last cal.'), tx('Next'), tx('Certificate'), tx('Cal. status'), tx('Status')],
      ...(data ?? []).map((i: any) => [i.code, i.name, i.kind, i.make, i.model, i.serial_no, i.holder, i.interval_months, i.last_cal, i.cal_due, i.cert_no, i.cal_state, i.status])], tx('calibration'));
  }
  const { data } = await s.from('qc_inspections').select('number, kind, title, discipline, location_text, wps_code, status, result, attempt, planned_at, inspected_at, short_notice, items_total, items_failed, inspector_name, consultant_name, hold_override, projects(job_no), vendors:vendor_id(name)').order('number');
  return csvResponse([['No', tx('Type'), tx('Title'), tx('Discipline'), tx('Location'), 'WPS', tx('Status'), tx('Result'), tx('Attempt'), tx('Planned'), tx('Inspection'), tx('Short notice'), tx('Clause'), tx('Non-conforming'), 'QC', tx('Consultant'), tx('H overrun'), tx('Project'), tx('Company')],
    ...(data ?? []).map((i: any) => [i.number, i.kind, i.title, i.discipline, i.location_text, i.wps_code, i.status, i.result, i.attempt, at(i.planned_at), at(i.inspected_at), i.short_notice ? 'E' : '', i.items_total, i.items_failed, i.inspector_name, i.consultant_name, i.hold_override, i.projects?.job_no, i.vendors?.name])], tx('inspections'));
}
