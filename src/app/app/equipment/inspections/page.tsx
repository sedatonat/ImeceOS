import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { INSP_KIND, INSP_RESULT, addDays, failedPoints, pill, today } from '@/lib/equipment';
import { Empty, Head, NotInstalled, Pill, lookups } from '../ui';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** Inspections: pre-use daily check (operator), statutory periodic check (competent person), pre-dispatch and return checks. */
export default async function Inspections(props: { searchParams: Promise<{ all?: string; k?: string; ok?: string; err?: string; warn?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today();
  const [ins, as] = await Promise.all([
    supabase.from('eq_inspections').select('*').order('insp_date', { ascending: false }).order('created_at', { ascending: false }).limit(400),
    supabase.from('eq_assets').select('id, code, name, class_code, status, project_id').eq('status', 'ASSIGNED').order('code'),
  ]);
  const A = Object.fromEntries((as.data ?? []).map((a: any) => [a.id, a]));
  const { data: all } = await supabase.from('eq_assets').select('id, code, name');
  const AA = Object.fromEntries((all ?? []).map((a: any) => [a.id, a]));
  const k = sp.k ?? 'ALL';
  const rows = (ins.data ?? []).filter((i: any) => k === 'ALL' || i.kind === k || (k === 'FAIL' && i.result === 'FAIL'));
  const needDaily = (as.data ?? []).filter((a: any) => ['HEAVY', 'LIFT', 'TRANSPORT'].includes(L.cls[a.class_code]?.grp) && (L.cls[a.class_code]?.checklist ?? []).length);
  const doneToday = new Set((ins.data ?? []).filter((i: any) => i.kind === 'DAILY' && i.insp_date === t).map((i: any) => i.asset_id));
  const missing = needDaily.filter((a: any) => !doneToday.has(a.id));
  const periodicSoon = (ins.data ?? []).filter((i: any) => i.kind === 'PERIODIC' && i.next_due && i.next_due <= addDays(t, 30));
  return (
    <div className="min-w-0">
      <Head kicker={tx('inspection')} title={tx('Inspections and checks')} sub={tx("In a daily check one failed item means 'passed with notes', more than one means failed; a fail locks the equipment and opens a work order. A statutory periodic inspection report is also saved as a document and releases the lock.")}>
        <Link href="/app/equipment/inspections/new" className="btn-gold">{tx('Enter check')}</Link>
      </Head>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="card p-4"><p className="kicker">{tx('Missing daily check today')}</p><p className={`mt-1 text-2xl font-semibold ${missing.length ? 'text-warn' : 'text-ok'}`}>{missing.length}</p><p className="text-[12px] text-muted">{tx('of {n} on-site items with a checklist', { n: needDaily.length })}</p></div>
          <div className="card p-4"><p className="kicker">{tx('Failed in last 7 days')}</p><p className="mt-1 text-2xl font-semibold text-danger">{(ins.data ?? []).filter((i: any) => i.result === 'FAIL' && i.insp_date >= addDays(t, -7)).length}</p></div>
          <div className="card p-4"><p className="kicker">{tx('Periodic check · 30 days')}</p><p className="mt-1 text-2xl font-semibold">{periodicSoon.length}</p><p className="text-[12px] text-muted">{tx('book a competent person / body')}</p></div>
        </div>
        {missing.length > 0 && <section className="card p-4"><p className="font-semibold">{tx('No check entered today')}</p><div className="mt-2 flex flex-wrap gap-1.5">{missing.map((a: any) => <Link key={a.id} href={`/app/equipment/inspections/new?asset=${a.id}`} className="pill border-warn/60 text-warn hover:bg-surface-2">{a.code} · {L.pj[a.project_id]?.job_no}</Link>)}</div></section>}
        <div className="flex flex-wrap gap-1.5">{[['ALL', tx('All')], ...Object.entries(INSP_KIND), ['FAIL', tx('Failed only')]].map(([x, l]) => <Link key={x} href={`?k=${x}`} className={k === x ? 'btn-gold !py-1.5' : 'btn-ghost !py-1.5'}>{l}</Link>)}</div>
        {rows.length ? <div className="card overflow-x-auto"><table className="w-full min-w-[960px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('No.'), tx('Date'), tx('Equipment'), tx('Type'), tx('Inspector'), tx('Result'), tx('Not conforming'), tx('Report · next'), tx('Work order')].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>{firstRows(rows, sp).map((i: any) => (
            <tr key={i.id} className="border-t border-border/70"><td className="px-3 py-1.5 font-mono">{i.number}</td><td className="whitespace-nowrap px-3 py-1.5">{fmtDay(i.insp_date)}</td><td className="px-3 py-1.5"><Link className="text-gold" href={`/app/equipment/assets/${AA[i.asset_id]?.code}?tab=insp`}>{AA[i.asset_id]?.code}</Link></td>
              <td className="px-3 py-1.5">{INSP_KIND[i.kind]}</td><td className="px-3 py-1.5">{i.inspector}{i.company ? ` · ${i.company}` : ''}</td><td className="px-3 py-1.5"><Pill p={pill(INSP_RESULT, i.result)} /></td>
              <td className="px-3 py-1.5">{failedPoints(i.items) || '—'}</td><td className="px-3 py-1.5">{i.report_no ?? '—'}{i.next_due ? ` · ${fmtDay(i.next_due)}` : ''}</td>
              <td className="px-3 py-1.5">{i.work_order_id ? <span className="text-danger">{tx('opened')}</span> : '—'}</td></tr>))}</tbody></table><MoreRows of={rows.length} /></div> : <Empty t={tx('No records.')} />}
      </div>
    </div>
  );
}
