import type { ReactNode } from 'react';
import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Facts, MoreFields, StatusPill, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum, amountInput } from '@/lib/format';
import { saveDaily, addDailyLine, delDailyLine, setDailyStatus } from '../../actions';
import ConfirmButton from '@/components/ConfirmButton';
import { withOk } from '@/lib/fail';
import { REASON } from '@/lib/lookahead';
import { RESULT } from '@/lib/qaqc';
import { tradeNames } from '@/lib/people-plan-server';
import { numberInput } from '@/lib/number';

// Record actions are in site/actions.ts; wrapped here for the common success banner (src/lib/fail.ts · withOk).
async function saveOk(f: FormData) { 'use server'; await withOk(() => saveDaily(f), tx('Report saved.')); }
async function addLineOk(f: FormData) { 'use server'; await withOk(() => addDailyLine(f), tx('Item added.')); }
async function delLineOk(f: FormData) { 'use server'; await withOk(() => delDailyLine(f), tx('Item deleted.')); }

const CAT: Record<string, string> = L({ progress: 'Work done (production)', material: 'Material received', concrete: 'Concrete pour', equipment_in: 'Equipment in / out of site', instruction: 'Instruction / site correspondence', delay: 'Delay / obstacle', other: 'Other' });

export default async function GunlukDetay(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, user } = await requireActive();
  const { data: r } = await supabase.from('daily_reports').select('*, projects(job_no, name)').eq('id', params.id).maybeSingle();
  if (!r) notFound();
  // The author does not sign their own report; an administrator may, as somebody has to where nobody else is there.
  // A signed-off report is read, not filled in; only an administrator opens it again.
  const done = r.status === 'approved', leads = r.status !== 'draft' && !!(await supabase.rpc('core_leads')).data, own = r.status === 'submitted' && r.created_by === user.id && !leads;
  const Step = ({ to, gold, children }: { to: string; gold?: boolean; children: ReactNode }) => <form action={setDailyStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={to} /><button className={gold ? 'btn-gold' : 'btn-ghost'}>{children}</button></form>;
  const d = r.report_date;
  const [{ data: lines }, { data: ts }, { data: eq }, { data: hse }, { data: ir }, { data: permits }] = await Promise.all([
    supabase.from('daily_report_lines').select('*').eq('report_id', r.id).order('category'),
    supabase.from('timesheets').select('crew, trade, headcount, hours, overtime_hours, wps_code, vendors(name)').eq('project_id', r.project_id).eq('work_date', d),
    supabase.from('eq_usage').select('work_hours, standby_hours, breakdown_hours, fuel_lt, operator_name, eq_assets(code, name)').eq('project_id', r.project_id).eq('work_date', d).limit(300),
    supabase.from('hse_events').select('number, event_type, description').eq('project_id', r.project_id).eq('event_date', d),
    supabase.from('qc_inspections').select('id, number, title, result').eq('project_id', r.project_id).gte('inspected_at', d + 'T00:00').lte('inspected_at', d + 'T23:59:59').order('number').limit(100),
    supabase.from('work_permits').select('number, permit_type, location, status').eq('project_id', r.project_id).lte('valid_from', d + 'T23:59').gte('valid_to', d + 'T00:00'),
  ]);
  const trade = tradeNames();
  const mh = (ts ?? []).reduce((a, t) => a + t.headcount * (Number(t.hours) + Number(t.overtime_hours)), 0);
  const day: [ReactNode, ReactNode][] = [
    [tx('Weather'), [r.weather, [r.temp_min, r.temp_max].filter((x) => x !== null).map((x) => `${fmtNum(x)}°`).join(' / ')].filter(Boolean).join(' · ')], [tx('Wind'), r.wind],
    [tx('Summary of work done'), r.work_done], [tx('Planned for tomorrow'), r.planned_tomorrow],
    [tx('Stoppage (hours)'), Number(r.work_stopped_hours) ? fmtNum(r.work_stopped_hours, 1) : null], [tx('Delays / obstacles / pending information'), r.delays], [tx('Incidents'), r.incidents], [tx('Visitors / inspections'), r.visitors],
  ];
  const A = ({ n, l, half }: { n: string; l: string; half?: boolean }) => <label className={`block text-[12px] text-muted ${half ? '' : 'sm:col-span-2'}`}>{l}<textarea name={n} defaultValue={(r as any)[n] ?? ''} rows={3} className="input mt-1" /></label>;
  return (
    <div>
      <PageHead title={tx('Daily report · {v0}', { v0: fmtDate(d) })} back={{ href: '/app/site/daily', label: tx('Daily reports') }} status={<StatusMark s={r.status} label={({ draft: tx('Draft'), submitted: tx('Sent off'), approved: tx('Signed off') } as any)[r.status] ?? r.status} />}
        meta={<><span>{(r as any).projects?.job_no} · {(r as any).projects?.name}</span></>}>
        <a href={`/api/print?t=gunluk&id=${r.id}`} className="btn-ghost hidden">{tx('Print')}</a>
        {r.status === 'draft' && <Step to="submitted" gold>{tx('Send')}</Step>}
        {r.status === 'submitted' && (own ? <span className="self-center text-[13px] text-muted">{tx('You wrote this report, so somebody else signs it off.')}</span> : <Step to="approved" gold>{tx('Sign off')}</Step>)}
        {(r.status === 'submitted' || (done && leads)) && <Step to="draft">{tx('Back to draft')}</Step>}
      </PageHead>
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-2">
        {done ? <section className="card self-start p-4">{day.some((x) => x[1]) ? <Facts rows={day} /> : <p className="text-[12px] text-muted">{tx('No records.')}</p>}</section> : <form action={saveOk} className="card grid content-start gap-3 p-4 sm:grid-cols-4">
          <input type="hidden" name="_id" value={r.id} /><input type="hidden" name="project_id" value={r.project_id} /><input type="hidden" name="report_date" value={d} />
          <label className="text-[12px] text-muted sm:col-span-2">{tx('Weather')}<input name="weather" defaultValue={r.weather ?? ''} className="input mt-1" /></label>
          <label className="text-[12px] text-muted">{tx('Min °C')}<input inputMode="numeric" name="temp_min" defaultValue={numberInput(r.temp_min)} className="input mt-1" /></label>
          <label className="text-[12px] text-muted">{tx('Max °C')}<input inputMode="numeric" name="temp_max" defaultValue={numberInput(r.temp_max)} className="input mt-1" /></label>
          <A n="work_done" l={tx('Summary of work done')} /><A n="planned_tomorrow" l={tx('Planned for tomorrow')} />
          <MoreFields what={tx('Wind, stoppage, delays, incidents, visitors')} open={!!(r.wind || Number(r.work_stopped_hours) || r.delays || r.incidents || r.visitors)}>
          <label className="text-[12px] text-muted">{tx('Wind')}<input name="wind" defaultValue={r.wind ?? ''} className="input mt-1" /></label>
          <label className="text-[12px] text-muted">{tx('Stoppage (hours)')}<input inputMode="decimal" name="work_stopped_hours" defaultValue={amountInput(r.work_stopped_hours ?? 0, 6)} className="input mt-1" /></label>
            <A half n="delays" l={tx('Delays / obstacles / pending information')} /><A half n="incidents" l={tx('Incidents')} /><A half n="visitors" l={tx('Visitors / inspections')} />
          </MoreFields>
          <div className="sm:col-span-4"><button className="btn-gold">{tx('Save')}</button></div>
        </form>}
        <div className="space-y-4">
          <section className="card p-4">
            <p className="mb-2 font-semibold">{tx('Manpower ·')}{' '}{(ts ?? []).reduce((a, t) => a + t.headcount, 0)}{' '}{tx('people ·')}{' '}{fmtNum(mh)}{' '}{tx('man-hours')}{' '}<Link href={`/app/site/puantaj?yeni=1&p=${r.project_id}`} className="ms-2 text-[12px] text-gold">{tx('+ timesheet')}</Link><Link href={`/app/site/result?p=${r.project_id}&d=${d}`} className="ms-3 text-[12px] text-gold">{tx('Result of the crews')}</Link></p>
            {!ts?.length ? <p className="text-[12px] text-muted">{tx('Nobody is written down for this day yet.')}</p> : <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Crew')}</th><th>{tx('Trade')}</th><th>{tx('Company')}</th><th>{tx('WPS')}</th><th className="text-end">{tx('Headcount')}</th><th className="text-end">{tx('Hours')}</th></tr></thead>
              <tbody>{(ts ?? []).map((t: any, i) => <tr key={i}><td>{t.crew}</td><td>{trade(t.trade)}</td><td>{t.vendors?.name ?? tx('Own')}</td><td>{t.wps_code}</td><td className="text-end">{t.headcount}</td><td className="text-end">{fmtNum(Number(t.hours) + Number(t.overtime_hours), 1)}</td></tr>)}</tbody></table></div>}
          </section>
          <section className="card p-4">
            <p className="mb-2 font-semibold">{tx('Equipment')}</p>
            <div className="overflow-x-auto"><table className="tbl">{!!eq?.length && <thead><tr><th>{tx('Machine')}</th><th className="text-end">{tx('Worked')}</th><th className="text-end">{tx('Waited')}</th><th className="text-end">{tx('Broken')}</th><th className="hidden text-end sm:table-cell">{tx('Fuel, l')}</th></tr></thead>}<tbody>{(eq ?? []).map((e: any, i) => <tr key={i}><td>{e.eq_assets?.name}<span className="block text-[11px] text-muted">{[e.eq_assets?.code, e.operator_name].filter(Boolean).join(' · ')}</span></td><td className="text-end">{fmtNum(e.work_hours, 1)}</td><td className="text-end">{fmtNum(e.standby_hours, 1)}</td><td className={`text-end ${Number(e.breakdown_hours) > 0 ? 'text-danger' : ''}`}>{fmtNum(e.breakdown_hours, 1)}</td><td className="hidden text-end sm:table-cell">{fmtNum(e.fuel_lt)}</td></tr>)}</tbody></table></div>
            {!eq?.length && <p className="text-[12px] text-muted">{tx('No equipment records on this date.')}</p>}
          </section>
          <section className="card p-4 text-[13px]">
            <p className="mb-1 font-semibold">{tx('Quality and HSE')}</p>
            {(ir ?? []).map((x) => <p key={x.id}>{tx('Inspection')}{' '}<Link href={`/app/qaqc/inspections/${x.number}`} className="hover:text-gold">{x.number}</Link>: {x.title} · {RESULT[x.result]?.l ?? tx('Pending')}</p>)}
            {(hse ?? []).map((x) => <p key={x.number} className="text-warn">{tx('Health and safety')}{' '}{x.number}: {x.event_type} · {x.description}</p>)}
            {(permits ?? []).map((x) => <p key={x.number} className="text-muted">{tx('Permit')}{' '}{x.number}: {x.permit_type} · {x.location} · {({ draft: tx('Draft'), open: tx('Still open'), approved: tx('Approved'), suspended: tx('Suspended'), closed: tx('Permit closed'), cancelled: tx('Cancelled') } as Record<string, string>)[x.status] ?? x.status}</p>)}
            {!ir?.length && !hse?.length && !permits?.length && <p className="text-[12px] text-muted">{tx('No records.')}</p>}
          </section>
        </div>
        {(!done || !!lines?.length) && <section className="card p-4 xl:col-span-2">
          <p className="mb-2 font-semibold">{tx('Report items')}</p>
          {!done && <form action={addLineOk} data-reset className="grid gap-2 sm:grid-cols-8 sm:items-end">
            <input type="hidden" name="report_id" value={r.id} />
            <label className="block sm:col-span-2"><span className="label">{tx('Type / kind')}</span><select name="category" className="input">{Object.entries(CAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="block sm:col-span-2"><span className="label">{tx('Work description *')}</span><input name="description" required placeholder={tx('e.g. Block B 3rd floor slab concrete')} className="input" /></label>
            <label className="block"><span className="label">{tx('Qty')}</span><input name="qty" inputMode="decimal" className="input" /></label>
            <label className="block"><span className="label">{tx('Unit')}</span><input name="unit" className="input" /></label>
            <label className="block"><span className="label">{tx('WPS')}</span><input name="wps_code" className="input font-mono" /></label>
            <button className="btn-gold">{tx('Add')}</button>
          </form>}
          {Object.entries(CAT).map(([k, l]) => { const L = (lines ?? []).filter((x) => x.category === k); return L.length ? (
            <div key={k} className="mt-3"><p className="kicker">{l}</p>
              <div className="overflow-x-auto"><table className="tbl"><tbody>{L.map((x) => <tr key={x.id}><td>{x.description}{(x.crew || x.reason) && <span className="block text-[11px] text-muted">{[x.reason && REASON[x.reason as keyof typeof REASON], x.crew !== x.description && x.crew].filter(Boolean).join(' · ')}</span>}</td><td className="text-end">{x.qty !== null ? `${fmtNum(x.qty, 2)} ${x.unit ?? ''}` : ''}</td><td>{x.wps_code}</td><td className="w-10">{!done && <form action={delLineOk}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="report_id" value={r.id} /><ConfirmButton className="rounded p-1 text-danger" title={tx('Delete the item?')} message={<>“{x.description}{tx('” is removed from the report; this cannot be undone.')}</>} confirmLabel={tx('Delete')}><span aria-hidden>✕</span><span className="sr-only">{tx('Delete item')}</span></ConfirmButton></form>}</td></tr>)}</tbody></table></div></div>) : null; })}
        </section>}
      </div>
    </div>
  );
}
