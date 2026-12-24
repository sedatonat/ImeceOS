import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addDays, dayDiff } from './claims';
import { vendorNames } from './completions-server';
import { addMonths, monthLabel } from './finance';
import { fmtNum } from './format';
import { declareBy, firmState, FIRM_STATE, siteState, TROUBLE } from './labour';
import { loadDeclarations, loadDeclareDay, loadFirmMonths, loadLabour, loadLabourSites } from './labour-server';
import { loadRights } from './rights';
import { tx } from './tx';

/** Alert center: rental invoices whose days to object run out, sites with too little declared labour, subcontractors that did not declare or pay (0148). */
export async function rentLabourAlerts(s: SupabaseClient, today: string, want: (key: string) => boolean): Promise<Alert[]> {
  const [{ data: rent }, rights] = await Promise.all([want('kira-itiraz') ? s.rpc('eq_rental_can') : { data: false }, loadRights(s, 'payroll')]), see = rights.has('payroll.declarations.view'), from = addMonths(today.slice(0, 7), -4);
  const [bills, rows, sites, seen, decl, { day }, projects] = await Promise.all([
    rent ? s.from('eq_rental_bills').select('id, vendor_id, period, invoice_no, object_by, amount, currency').eq('status', 'open').lte('object_by', addDays(today, 3)).order('object_by').limit(200).then((r) => r.data ?? []) : [],
    see && want('asgari-iscilik') ? loadLabour(s).catch(() => []) : [], see && want('asgari-iscilik') ? loadLabourSites(s).catch(() => []) : [],
    see && want('taseron-sgk') ? loadFirmMonths(s, from).catch(() => []) : [], see && want('taseron-sgk') ? loadDeclarations(s, { from }).catch(() => []) : [], loadDeclareDay(s), s.from('projects').select('id, name').then((r) => new Map((r.data ?? []).map((p) => [p.id as string, p.name as string]))),
  ]);
  const site = new Map(sites.map((x) => [x.project_id, x])), labour = rows.map((r) => ({ r, x: site.get(r.project_id), ...siteState(r, site.get(r.project_id), today) })).filter((v) => v.state === 'short' || (v.state === 'letter' && dayDiff(v.x!.finished_on!, today) > 60)).sort((a, b) => b.gap - a.gap);
  const D = new Map(decl.filter((d) => d.vendor_id).map((d) => [`${d.project_id}${d.vendor_id}${d.period}`, d])), firms = seen.map((v) => ({ v, d: D.get(`${v.project_id}${v.vendor_id}${v.period}`) })).map((v) => ({ ...v, st: firmState(v.v, v.d, today, day) })).filter((v) => TROUBLE.includes(v.st)).sort((a, b) => a.v.period.localeCompare(b.v.period));
  const firm = await vendorNames(s, [...bills.map((b) => b.vendor_id), ...firms.map((f) => f.v.vendor_id)]);
  return [
    { key: 'kira-itiraz', group: tx('Equipment'), level: 'r', title: tx('Rental invoice: the days to object are running out'), owner: tx('Equipment department'), why: tx('What is not objected to in time counts as accepted.'), rows: bills.map((b) => ({ label: `${firm(b.vendor_id) ?? ''} · ${b.invoice_no}`, sub: `${monthLabel(b.period)} · ${fmtNum(b.amount, 0)} ${b.currency}`, href: `/app/equipment/rental-invoices?m=${b.period}&id=${b.id}`, when: b.object_by })) },
    { key: 'asgari-iscilik', group: tx('Payroll'), level: 'a', title: tx('Minimum labour: a site needs attention'), owner: tx('Payroll'), why: tx('Without the clearance letter the last retention is not paid; missing labour is charged with premium and penalty.'), rows: labour.map((v) => ({ label: projects.get(v.r.project_id) ?? '', sub: v.state === 'short' ? tx('{a} TRY of labour is missing', { a: fmtNum(v.gap, 0) }) : tx('finished, the clearance letter is not here'), href: `/app/payroll/min-labour?id=${v.r.project_id}`, when: v.state === 'letter' ? v.x!.finished_on! : undefined })) },
    { key: 'taseron-sgk', group: tx('Payroll'), level: 'a', title: tx('A subcontractor did not declare or pay its people'), owner: tx('Payroll'), why: tx('The main contractor answers for these premiums together with the subcontractor.'), rows: firms.map((v) => ({ label: `${firm(v.v.vendor_id) ?? ''} · ${projects.get(v.v.project_id) ?? ''}`, sub: `${monthLabel(v.v.period)} · ${FIRM_STATE[v.st]}`, href: `/app/payroll/firms?p=${v.v.project_id}&v=${v.v.vendor_id}&m=${v.v.period}`, when: declareBy(v.v.period, day) })) },
  ];
}
