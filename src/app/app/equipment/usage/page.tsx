import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { addDays, num, today } from '@/lib/equipment';
import { Empty, Field, Head, NotInstalled, lookups, pjName } from '../ui';
import { addUsage, addUsageBulk } from '../actions';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** Daily usage: work / standby / breakdown hours, meter, fuel, operator. Internal rent is calculated from these records. */
export default async function Usage(props: { searchParams: Promise<{ p?: string; d?: string; asset?: string; ok?: string; err?: string; warn?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['eq_usage']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const d = sp.d ?? today();
  const p = sp.p ?? L.projects[0]?.id;
  const [as, us, cp, recent] = await Promise.all([
    supabase.from('eq_assets').select('id, code, name, class_code, hour_meter, project_id, status').eq('project_id', p).in('status', ['ASSIGNED', 'BREAKDOWN', 'SERVICE']).order('code'),
    supabase.from('eq_usage').select('*').eq('project_id', p).eq('work_date', d),
    supabase.from('eq_asset_compliance').select('asset_id, locked'),
    supabase.from('eq_usage').select('*, eq_assets(code, name)').gte('work_date', addDays(today(), -7)).order('work_date', { ascending: false }).order('created_at', { ascending: false }).limit(80),
  ]);
  const machines = (as.data ?? []).filter((a: any) => L.cls[a.class_code]?.grp !== 'TOOL');
  const have = Object.fromEntries((us.data ?? []).map((u: any) => [u.asset_id, u]));
  const locked = new Set((cp.data ?? []).filter((c: any) => c.locked).map((c: any) => c.asset_id));
  const single = sp.asset ? (await supabase.from('eq_assets').select('id, code, name, class_code, hour_meter').eq('id', sp.asset).maybeSingle()).data : null;

  return (
    <div className="min-w-0">
      <Head kicker={tx('daily usage')} title={tx('Daily usage (equipment timesheet)')} sub={tx('Breakdown hours are not charged to the project; they count against the department availability rate. Standby hours (ready on site, no work) are charged at the standby rate. With telematics connected, hours arrive automatically and are corrected here.')}>
        <Link href={`?p=${p}&d=${addDays(d, -1)}`} className="btn-ghost">← {tx('Previous day')}</Link>
        <Link href={`?p=${p}&d=${addDays(d, 1)}`} className="btn-ghost">{tx('Next day')} →</Link>
      </Head>
      <div className="space-y-5 p-4 sm:p-6">
        {single && (
          <May write={may('eq_usage')} hide><form action={addUsage} className="card grid gap-2 p-4 md:grid-cols-4 xl:grid-cols-8">
            <input type="hidden" name="asset_id" value={single.id} />
            <p className="font-semibold md:col-span-4 xl:col-span-8">{single.code} · {single.name}</p>
            <Field l={tx('Date')}><DateField name="work_date" defaultValue={d} className="input" /></Field>
            <Field l={tx('Work h')}><input name="work_hours" className="input" /></Field><Field l={tx('Standby h')}><input name="standby_hours" className="input" /></Field><Field l={tx('Breakdown h')}><input name="breakdown_hours" className="input" /></Field>
            <Field l={tx('Meter')}><input name="meter_end" className="input" placeholder={String(single.hour_meter ?? '')} /></Field><Field l={tx('Fuel lt')}><input name="fuel_lt" className="input" /></Field>
            <Field l={tx('Operator')}><select name="operator_id" className="input"><option value="">—</option>{L.operators.filter((o: any) => (o.classes ?? []).includes(single.class_code)).map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
            <Field l={tx('Cost code (empty: from assignment)')}><input name="cost_code" className="input" /></Field>
            <Field l={tx('Note')} className="md:col-span-3 xl:col-span-6"><input name="note" className="input" /></Field>
            <label className="flex items-end gap-2 pb-2 text-[12px]"><input type="checkbox" name="report_breakdown" /> {tx('Open a work order if broken down')}</label>
            <button className="btn-gold self-end">{tx('Save')}</button>
          </form></May>
        )}

        <form className="flex flex-wrap items-end gap-2">
          <Field l={tx('Project')}><select name="p" defaultValue={p} className="input">{L.projects.map((x: any) => <option key={x.id} value={x.id}>{pjName(x)}</option>)}</select></Field>
          <Field l={tx('Date')}><DateField name="d" defaultValue={d} className="input" /></Field>
          <button className="btn-ghost">{tx('View record')}</button>
        </form>

        <May write={may('eq_usage')} hide><form action={addUsageBulk} className="space-y-2">
          <input type="hidden" name="project_id" value={p} /><input type="hidden" name="work_date" value={d} />
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[1000px] text-[12px]">
              <thead className="bg-surface-2 text-start text-muted"><tr>{[tx('Equipment'), tx('Meter'), tx('Work h'), tx('Standby h'), tx('Breakdown h'), tx('Fuel lt'), tx('End-of-day meter'), tx('Operator'), tx('Status')].map((h, i) => <th key={h} className={`px-3 py-2 font-medium ${[1, 2, 3, 4, 5, 6].includes(i) ? 'text-end' : ''}`}>{h}</th>)}</tr></thead>
              <tbody>{machines.map((a: any) => {
                const u = have[a.id];
                return (
                  <tr key={a.id} className={`border-t border-border/70 ${u ? 'bg-ok/5' : ''}`}>
                    <td className="px-3 py-1.5"><Link className="font-mono text-gold" href={`/app/equipment/assets/${a.code}?tab=usage`}>{a.code}</Link> {a.name} {locked.has(a.id) && <span className="pill border-danger/60 text-danger">{tx('Locked')}</span>}</td>
                    <td className="text-end px-3 py-1.5">{num(a.hour_meter)}</td>
                    {u ? <><td className="text-end px-3 py-1.5">{num(u.work_hours)}</td><td className="text-end px-3 py-1.5">{num(u.standby_hours)}</td><td className="text-end px-3 py-1.5">{num(u.breakdown_hours)}</td><td className="text-end px-3 py-1.5">{num(u.fuel_lt)}</td><td className="text-end px-3 py-1.5">{num(u.meter_end)}</td><td className="px-3 py-1.5">{u.operator_name ?? '—'}</td><td className="px-3 py-1.5 text-ok">{tx('entered')} · {u.source}</td></>
                      : <>
                        <td className="px-2 py-1"><input type="hidden" name="asset" value={a.id} /><input name={`w_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><input name={`s_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><input name={`b_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><input name={`f_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><input name={`m_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><select name={`o_${a.id}`} className="input !py-1"><option value="">—</option>{L.operators.filter((o: any) => (o.classes ?? []).includes(a.class_code)).map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></td>
                        <td className="px-3 py-1.5 text-warn">{tx('none on file')}</td></>}
                  </tr>);
              })}</tbody>
            </table>
          </div>
          {machines.length ? <div className="flex items-center justify-between"><p className="text-[12px] text-muted">{tx('{n} equipment items have no record for {d}.', { n: machines.length - Object.keys(have).length, d: fmtDay(d) })}</p><button className="btn-gold">{tx('Save filled rows')}</button></div> : <Empty t={tx('No equipment on site on this project.')} />}
        </form></May>

        <section className="card p-4">
          <p className="font-semibold">{tx('Last 7 days · all projects')}</p>
          <div className="mt-2 overflow-x-auto"><table className="tbl min-w-[860px] text-[12px]"><thead><tr><th>{tx('Date')}</th><th>{tx('Equipment')}</th><th>{tx('Project')}</th><th className="text-end">{tx('Work')}</th><th className="text-end">{tx('Standby')}</th><th className="text-end">{tx('Breakdown')}</th><th className="text-end">{tx('Fuel used')}</th><th>{tx('Operator')}</th><th>{tx('WPS · cost code')}</th><th>{tx('Source')}</th></tr></thead>
            <tbody>{(recent.data ?? []).map((u: any) => <tr key={u.id}><td className="whitespace-nowrap">{fmtDay(u.work_date)}</td><td className="font-mono">{u.eq_assets?.code}</td><td>{L.pj[u.project_id]?.job_no ?? '—'}</td><td className="text-end">{num(u.work_hours)}</td><td className="text-end">{num(u.standby_hours)}</td><td className={`text-end ${Number(u.breakdown_hours) ? 'text-danger' : ''}`}>{num(u.breakdown_hours)}</td><td className="text-end">{num(u.fuel_lt)}</td><td>{u.operator_name ?? '—'}</td><td>{u.wps_code ?? '—'} · {u.cost_code ?? '—'}</td><td className="text-muted">{u.source}</td></tr>)}</tbody></table></div>
        </section>
      </div>
    </div>
  );
}
