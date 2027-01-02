import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { PRIORITY, WO_KIND, WO_OPEN, WO_STATUS, money, num, pill, pmDue } from '@/lib/equipment';
import { Empty, Field, Head, NotInstalled, Pill, lookups } from '../ui';
import { createWorkOrder } from '../actions';
import { todayIst } from '@/lib/day';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** Maintenance (HCSS Equipment360): site report → work order, PM alert → work order, mechanic plan (who is busy with what). */
export default async function Maintenance(props: { searchParams: Promise<{ tab?: string; new?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['eq_work_orders:create']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const tab = sp.tab ?? 'open';
  const [wo, as, pm, done] = await Promise.all([
    supabase.from('eq_work_orders').select('*').order('opened_at', { ascending: false }).limit(500),
    supabase.from('eq_assets').select('id, code, name, class_code, hour_meter, project_id, status').neq('status', 'DISPOSED').order('code'),
    supabase.from('eq_pm_plans').select('*').eq('is_active', true),
    supabase.from('eq_work_orders').select('asset_id, pm_plan_id, meter_at, done_at').eq('kind', 'PM').eq('status', 'DONE'),
  ]);
  const A = Object.fromEntries((as.data ?? []).map((a: any) => [a.id, a]));
  const wos = wo.data ?? [];
  const open = wos.filter((w: any) => WO_OPEN.includes(w.status));
  const dues = (as.data ?? []).flatMap((a: any) => pmDue(a, (pm.data ?? []).filter((p: any) => p.asset_id === a.id || (!p.asset_id && p.class_code === a.class_code)), (done.data ?? []).filter((w: any) => w.asset_id === a.id)).filter((d) => d.state !== 'ok').map((d) => ({ a, d }))).sort((x, y) => x.d.left - y.d.left);
  const mechs = Array.from(new Set(open.map((w: any) => w.mechanic ?? tx('Unassigned'))));
  const month = todayIst().slice(0, 7);
  const mtdCost = wos.filter((w: any) => String(w.done_at ?? '').startsWith(month)).reduce((s: number, w: any) => s + Number(w.labor_cost) + Number(w.parts_cost) + Number(w.external_cost), 0);
  const Row = ({ w }: { w: any }) => (
    <tr className="border-t border-border/70"><td className="px-3 py-2 font-mono"><Link className="text-gold" href={`/app/equipment/maintenance/${w.number}`}>{w.number}</Link></td>
      <td className="px-3 py-2"><Link className="hover:text-gold" href={`/app/equipment/assets/${A[w.asset_id]?.code}?tab=maint`}>{A[w.asset_id]?.code}</Link> <span className="text-muted">{A[w.asset_id]?.name}</span></td>
      <td className="px-3 py-2">{w.title}<span className="block text-muted">{WO_KIND[w.kind]}</span></td><td className="px-3 py-2"><span className="flex flex-wrap gap-1"><Pill p={pill(WO_STATUS, w.status)} /><Pill p={pill(PRIORITY, w.priority)} /></span></td>
      <td className="px-3 py-2">{w.mechanic ?? '—'}<span className="block text-muted">{L.pj[w.project_id]?.job_no ?? tx('yard')}</span></td><td className="whitespace-nowrap px-3 py-2">{fmtDay(w.opened_at)}</td></tr>
  );
  return (
    <div className="min-w-0">
      <Head kicker={tx('maintenance')} title={tx('Maintenance and work orders')} sub={tx("Breakdown reports from site and failed daily checks automatically become work orders. An open breakdown work order marks the equipment 'Broken down'; on closing it returns to the project. PM is tracked by meter (hours) or calendar.")}>
        <Link href="?tab=open" className={tab === 'open' ? 'btn-gold' : 'btn-ghost'}>{tx('Open (status)')} · {open.length}</Link>
        <Link href="?tab=pm" className={tab === 'pm' ? 'btn-gold' : 'btn-ghost'}>PM · {dues.length}</Link>
        <Link href="?tab=board" className={tab === 'board' ? 'btn-gold' : 'btn-ghost'}>{tx('Mechanic plan')}</Link>
        <Link href="?tab=all" className={tab === 'all' ? 'btn-gold' : 'btn-ghost'}>{tx('All')}</Link>
        {!sp.new && <Link href={`?tab=${tab}&new=1`} className="btn-gold">{tx('Report breakdown / open work order')}</Link>}
      </Head>
      <div className={`grid grid-cols-1 gap-6 p-4 sm:p-6 ${sp.new ? 'xl:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
        <section className="min-w-0 space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="card p-4"><p className="kicker">{tx('Site reports')}</p><p className="mt-1 text-2xl font-semibold text-warn">{open.filter((w: any) => w.status === 'REQUESTED').length}</p></div>
            <div className="card p-4"><p className="kicker">{tx('Broken-down equipment')}</p><p className="mt-1 text-2xl font-semibold text-danger">{(as.data ?? []).filter((a: any) => a.status === 'BREAKDOWN').length}</p></div>
            <div className="card p-4"><p className="kicker">{tx('Awaiting parts')}</p><p className="mt-1 text-2xl font-semibold">{open.filter((w: any) => w.status === 'WAIT_PARTS').length}</p></div>
            <div className="card p-4"><p className="kicker">{tx('Maintenance cost this month')}</p><p className="mt-1 text-2xl font-semibold">{money(mtdCost)}</p></div>
          </div>
          {tab === 'pm' ? (dues.length ? <div className="card overflow-x-auto"><table className="w-full text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('Equipment'), 'Plan', tx('Meter'), tx('Next due'), tx('Remaining'), tx('Where'), ''].map((h, i) => <th key={h} className={`px-3 py-2 font-medium ${[2, 3, 4].includes(i) ? 'text-end' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>{dues.map(({ a, d }, i) => (
              <tr key={i} className="border-t border-border/70"><td className="px-3 py-2"><Link className="font-mono text-gold" href={`/app/equipment/assets/${a.code}?tab=maint`}>{a.code}</Link> {a.name}</td><td className="px-3 py-2">{d.plan}</td><td className="text-end px-3 py-2">{num(a.hour_meter)}</td>
                <td className="text-end px-3 py-2">{d.unit === 'h' ? `${num(d.next)} ${tx('h')}` : d.next}</td><td className={`text-end px-3 py-2 ${d.state === 'over' ? 'text-danger' : 'text-warn'}`}>{d.left < 0 ? tx('{n} {u} overdue', { n: -d.left, u: d.unit === 'h' ? tx('h') : tx('days') }) : `${d.left} ${d.unit === 'h' ? tx('h') : tx('days')}`}</td>
                <td className="px-3 py-2">{L.pj[a.project_id]?.job_no ?? tx('yard')}</td>
                <td className="px-3 py-2"><May write={may('eq_work_orders:create')} hide><form action={createWorkOrder}><input type="hidden" name="asset_id" value={a.id} /><input type="hidden" name="kind" value="PM" /><input type="hidden" name="pm_plan_id" value={d.planId} /><input type="hidden" name="title" value={d.plan} /><input type="hidden" name="back" value="/app/equipment/maintenance?tab=pm" /><button className="text-[12px] text-gold">{tx('Open work order')}</button></form></May></td></tr>))}</tbody></table></div> : <Empty t={tx('No upcoming or overdue PM.')} />)
          : tab === 'board' ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{mechs.map((m) => (
              <div key={m} className="card p-3"><p className="font-semibold">{m} <span className="text-muted">{open.filter((w: any) => (w.mechanic ?? tx('Unassigned')) === m).length}</span></p>
                <ul className="mt-2 space-y-1.5 text-[12px]">{open.filter((w: any) => (w.mechanic ?? tx('Unassigned')) === m).map((w: any) => (
                  <li key={w.id} className="rounded-lg border border-border px-2 py-1.5"><Link href={`/app/equipment/maintenance/${w.number}`} className="hover:text-gold"><b>{A[w.asset_id]?.code}</b> · {w.title}</Link><div className="mt-1 flex gap-1"><Pill p={pill(WO_STATUS, w.status)} /><Pill p={pill(PRIORITY, w.priority)} /></div></li>))}</ul></div>))}</div>)
          : (() => { const list = tab === 'all' ? wos : open; return list.length ? <div className="card overflow-x-auto"><table className="w-full text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('No.'), tx('Equipment'), tx('Title'), tx('Status'), tx('Mechanic'), tx('Opened on')].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead><tbody>{list.map((w: any) => <Row key={w.id} w={w} />)}</tbody></table></div> : <Empty t={tx('No open work orders.')} />; })()}
        </section>
        {sp.new && <May write={may('eq_work_orders:create')} hide><form action={createWorkOrder} className="card h-fit space-y-2 p-4 max-xl:-order-1">
          <p className="flex justify-between gap-2 font-semibold">{tx('Report breakdown / open work order')}<Link href={`?tab=${tab}`} className="text-[12px] font-normal text-gold">{tx('Close')}</Link></p>
          <Field l={tx('Equipment')}><select name="asset_id" required className="input">{(as.data ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select></Field>
          <Field l={tx('Type')}><select name="kind" className="input" defaultValue="BREAKDOWN">{Object.entries(WO_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field l={tx('Title')}><input name="title" required className="input" /></Field>
          <Field l={tx('Description')}><textarea name="description" rows={3} className="input" /></Field>
          <div className="grid grid-cols-2 gap-2"><Field l={tx('Priority')}><select name="priority" defaultValue="HIGH" className="input">{['LOW', 'MED', 'HIGH', 'CRIT'].map((k) => <option key={k} value={k}>{PRIORITY[k].l}</option>)}</select></Field><Field l={tx('Mechanic')}><input name="mechanic" className="input" /></Field></div>
          <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="field" defaultChecked /> {tx('Report from site (becomes a work order once the department approves)')}</label>
          <button className="btn-gold w-full">{tx('Send')}</button>
        </form></May>}
      </div>
    </div>
  );
}
