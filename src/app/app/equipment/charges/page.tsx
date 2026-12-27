import { tx } from '@/lib/tx';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { BASIS, money, num, periodLabel, periodOf, today } from '@/lib/equipment';
import { Empty, Head, NotInstalled, lookups, pjName } from '../ui';
import { postCharges, runCharges } from '../actions';
import { fetchAll } from '@/lib/fetch-all';

export const dynamic = 'force-dynamic';

/**
 * Internal rent (Viewpoint Vista "Equipment Revenue"): the department rents equipment to the project, posted to project cost by WPS + cost code.
 * Calculated as draft, checked, finalised; a finalised period is not recalculated.
 */
export default async function Charges(props: { searchParams: Promise<{ p?: string; pj?: string; by?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const per = sp.p ?? periodOf(today());
  const by = sp.by ?? 'project';
  const [ch, as, ps, dept] = await Promise.all([
    supabase.from('eq_charges').select('*').eq('period', per).limit(5000),
    supabase.from('eq_assets').select('id, code, name, class_code'),
    fetchAll(() => supabase.from('eq_charges').select('period, status, amount')),
    supabase.rpc('eq_is_dept'),
  ]);
  const A = Object.fromEntries((as.data ?? []).map((a: any) => [a.id, a]));
  const rows = (ch.data ?? []).filter((c: any) => !sp.pj || c.project_id === sp.pj);
  const total = rows.reduce((s: number, c: any) => s + Number(c.amount), 0), fuel = rows.reduce((s: number, c: any) => s + Number(c.fuel_amount), 0);
  const draft = rows.filter((c: any) => c.status === 'DRAFT').length, posted = rows.length - draft;
  const periods = Array.from(new Set([per, periodOf(today()), ...(ps.data ?? []).map((x: any) => x.period)])).sort().reverse();
  const sum = (key: (c: any) => string) => {
    const m: Record<string, { k: string; amt: number; fuel: number; work: number; sb: number; n: number }> = {};
    for (const c of rows) { const k = key(c); const x = (m[k] ??= { k, amt: 0, fuel: 0, work: 0, sb: 0, n: 0 }); x.amt += Number(c.amount); x.fuel += Number(c.fuel_amount); x.work += c.basis === 'HOUR' ? Number(c.qty_work) : 0; x.sb += Number(c.qty_standby); x.n++; }
    return Object.values(m).sort((a, b) => b.amt - a.amt);
  };
  const groups = by === 'project' ? sum((c) => pjName(L.pj[c.project_id])) : by === 'wps' ? sum((c) => `${L.pj[c.project_id]?.job_no} · WPS ${c.wps_code ?? '—'}`) : by === 'cost' ? sum((c) => `${L.pj[c.project_id]?.job_no} · ${c.cost_code ?? tx('— no cost code')}`) : sum((c) => L.cls[A[c.asset_id]?.class_code]?.name ?? '—');
  const noCode = rows.filter((c: any) => !c.cost_code).length;

  return (
    <div className="min-w-0">
      <Head kicker={tx('internal charges')} title={tx('Internal rent · {p}', { p: periodLabel(per) })} sub={tx('Hourly basis: work × hourly + standby × standby rate (breakdowns are not charged). Day / month basis: days on site. Fuel litres × set price is added to the same line. For rented equipment rate = rent + markup.')}>
        <a href={`/api/equipment/export?kind=charges&p=${per}`} className="btn-ghost">CSV</a>
        {dept.data && <form action={runCharges}><input type="hidden" name="period" value={per} /><button className="btn-ghost">{tx('Calculate period')}</button></form>}
        {dept.data && draft > 0 && <form action={postCharges}><input type="hidden" name="period" value={per} /><button className="btn-gold">{tx('Finalise {n} lines', { n: draft })}</button></form>}
      </Head>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap gap-1.5">{periods.slice(0, 8).map((x) => <Link key={x} href={`?p=${x}&by=${by}`} className={x === per ? 'btn-gold !py-1.5' : 'btn-ghost !py-1.5'}>{periodLabel(x)}</Link>)}</div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="card p-4"><p className="kicker">{tx('Total')}</p><p className="mt-1 text-2xl font-semibold">{money(total)}</p><p className="text-[12px] text-muted">{tx('{n} lines', { n: rows.length })}</p></div>
          <div className="card p-4"><p className="kicker">{tx('Fuel included')}</p><p className="mt-1 text-2xl font-semibold">{money(fuel)}</p></div>
          <div className="card p-4"><p className="kicker">{tx('Status')}</p><p className="mt-1 text-2xl font-semibold">{posted} / {rows.length}</p><p className="text-[12px] text-muted">{tx('final · {n} draft', { n: draft })}</p></div>
          <div className="card p-4"><p className="kicker">{tx('Missing cost code')}</p><p className={`mt-1 text-2xl font-semibold ${noCode ? 'text-warn' : 'text-ok'}`}>{noCode}</p><p className="text-[12px] text-muted">{tx('enter a cost code on the assignment')}</p></div>
        </div>
        <div className="flex flex-wrap gap-1.5">{[['project', tx('By project')], ['wps', 'WPS'], ['cost', tx('Cost code')], ['class', tx('Equipment class')]].map(([k, l]) => <Link key={k} href={`?p=${per}&by=${k}`} className={by === k ? 'btn-gold !py-1' : 'btn-ghost !py-1'}>{l}</Link>)}</div>
        {groups.length ? (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <section className="card p-4"><div className="overflow-x-auto"><table className="tbl text-[12px]"><thead><tr><th>{tx('Breakdown by')}</th><th className="text-end">{tx('Line count')}</th><th className="text-end">{tx('Work h')}</th><th className="text-end">{tx('Standby h')}</th><th className="text-end">{tx('Amount')}</th></tr></thead>
              <tbody>{groups.map((g) => <tr key={g.k}><td>{g.k}</td><td className="text-end">{g.n}</td><td className="text-end">{num(g.work, 0)}</td><td className="text-end">{num(g.sb, 0)}</td><td className="text-end font-semibold">{money(g.amt)}</td></tr>)}</tbody></table></div></section>
            <section className="card overflow-x-auto p-4"><table className="tbl min-w-[720px] text-[12px]"><thead><tr><th>{tx('Equipment')}</th><th>{tx('Project')}</th><th>{tx('WPS · code')}</th><th>{tx('Charging basis')}</th><th className="text-end">{tx('Qty.')}</th><th className="text-end">{tx('Unit charge')}</th><th className="text-end">{tx('Fuel used')}</th><th className="text-end">{tx('Amount')}</th><th /></tr></thead>
              <tbody>{rows.sort((a: any, b: any) => Number(b.amount) - Number(a.amount)).map((c: any) => (
                <tr key={c.id}><td><Link className="font-mono text-gold" href={`/app/equipment/assets/${A[c.asset_id]?.code}?tab=cost`}>{A[c.asset_id]?.code}</Link></td><td>{L.pj[c.project_id]?.job_no}</td><td>{c.wps_code ?? '—'} · {c.cost_code ?? '—'}</td><td>{BASIS[c.basis]}</td>
                  <td className="text-end">{num(c.qty_work)}{Number(c.qty_standby) ? ` + ${num(c.qty_standby)} ${tx('stby')}` : ''}</td><td className="text-end">{money(c.rate, c.currency)}</td><td className="text-end">{money(c.fuel_amount, c.currency)}</td><td className="text-end font-semibold">{money(c.amount, c.currency)}</td>
                  <td>{c.status === 'POSTED' ? <span className="pill border-ok/50 text-ok">{tx('Final')}</span> : <span className="pill border-warn/60 text-warn">{tx('Draft')}</span>}</td></tr>))}</tbody></table></section>
          </div>) : <Empty t={dept.data ? tx('No lines for this period. Use "Calculate period" to generate them from usage records.') : tx('No internal charge lines for this period.')} />}
      </div>
    </div>
  );
}
