import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Wallet, ShoppingCart, ShieldAlert, ClipboardCheck } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Stat, StatGrid, Section, Pill, Bar, Empty, More } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { boardAccess } from '@/lib/board-access';
import { portfolioData, money, LEVEL } from '@/lib/portfolio';
import { fmtDateS } from '@/lib/format';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

/** Project manager board (level 2): one project's budget, department status, upcoming deliveries, pending decisions. */
export default async function ProjePanosu(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, user, profile } = await requireActive();
  const access = await boardAccess(supabase, user.id, profile.role === 'admin');
  if (!access.project(params.id)) redirect('/app');
  const d = await portfolioData(supabase);
  const p = d.rows.find((r) => r.id === params.id);
  if (!p) notFound();
  const today = todayIst();
  const [bl, po, rfq, shp, inv] = await Promise.all([
    supabase.from('budget_lines').select('wps_code, original_amount, approved_changes, currency').eq('project_id', p.id),
    supabase.from('po').select('id, number, title, delivery_date, vendors(name)').eq('project_id', p.id).eq('status', 'approved').not('delivery_date', 'is', null).order('delivery_date').limit(8),
    supabase.from('rfq').select('id', { count: 'exact', head: true }).eq('project_id', p.id).eq('status', 'open'),
    supabase.from('shipments').select('status').eq('project_id', p.id),
    supabase.from('invoices').select('status').eq('project_id', p.id).in('status', ['received', 'matched', 'exception']),
  ]);
  const byWps = new Map<string, number>();
  for (const b of (bl.data ?? []) as any[]) {
    if ((b.currency ?? '—') !== d.cur) continue;
    byWps.set(b.wps_code, (byWps.get(b.wps_code) ?? 0) + (Number(b.original_amount) || 0) + (Number(b.approved_changes) || 0));
  }
  const wps = [...byWps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxWps = wps[0]?.[1] ?? 0;
  const ships = (shp.data ?? []) as { status: string }[];
  const onWay = ships.filter((s) => s.status === 'on_way' || s.status === 'at_port').length;
  const invWait = (inv.data ?? []) as { status: string }[];
  const invEx = invWait.filter((i) => i.status === 'exception').length;
  const waiting = d.waiting.filter((w) => w.project === p.job_no);
  const depts = [
    { name: tx('Procurement'), href: `/app/management/${p.id}/purchasing`, main: tx('{n} open MRs', { n: p.mrOpen }), sub: tx('{r} open RFQs · {p} POs in approval', { r: rfq.count ?? 0, p: p.poWait }), tone: p.poWait ? 'warn' : 'ok' },
    { name: tx('Logistics'), href: '/app/mod/logistics', main: tx('{n} shipments on the way', { n: onWay }), sub: tx('{n} shipment records', { n: ships.length }), tone: 'ok' },
    { name: tx('Cost'), href: '/app/cost', main: p.usedPct != null ? tx('{p}% of budget', { p: p.usedPct }) : tx('No budget entered'), sub: `${tx('{n} invoices awaiting action', { n: invWait.length })}${invEx ? ` · ${tx('{n} mismatched', { n: invEx })}` : ''}`, tone: (p.usedPct ?? 0) > 100 || invEx ? 'danger' : (p.usedPct ?? 0) > 90 ? 'warn' : 'ok' },
    { name: tx('Quality'), href: '/app/site/ncr', main: tx('{n} open NCRs', { n: p.ncrOpen }), sub: p.ncrLate ? tx('{n} past due', { n: p.ncrLate }) : tx('None past due'), tone: p.ncrLate ? 'danger' : 'ok' },
  ] as const;
  return (
    <div>
      <PageHead title={p.name} kicker={`${tx('Project manager')} · ${p.job_no}`} sub={tx('Project budget, department status and pending decisions.')}>
        {access.top && <Link href="/app/management" className="btn-ghost">{tx('← All projects')}</Link>}
        <Link href="/app?modul=1" className="btn-ghost">{tx('Modules')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat icon={Wallet} label={tx('Budget use')} value={p.usedPct != null ? tx('{p}%', { p: p.usedPct }) : '—'} sub={p.budget ? `${money(p.spent, d.cur)} / ${money(p.budget, d.cur)}` : tx('No budget lines entered')} bar={p.usedPct != null ? { v: Math.min(p.usedPct, 100), max: 100 } : undefined} tone={LEVEL[p.level].tone} />
          <Stat icon={ShoppingCart} label={tx('Open MRs')} value={p.mrOpen} sub={tx('Draft and in-approval requisitions')} href={`/app/management/${p.id}/purchasing`} />
          <Stat icon={ClipboardCheck} label={tx('Awaiting approval')} value={p.poWait + p.hkWait} sub={tx('{p} orders · {h} progress payments', { p: p.poWait, h: p.hkWait })} tone={p.poWait + p.hkWait ? 'warn' : undefined} />
          <Stat icon={ShieldAlert} label={tx('NCRs still open')} value={p.ncrOpen} sub={p.ncrLate ? tx('{n} past due', { n: p.ncrLate }) : tx('None past due')} tone={p.ncrLate ? 'danger' : undefined} href="/app/site/ncr" />
        </StatGrid>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {depts.map((x) => (
            <Link key={x.name} href={x.href} className="card block p-4 transition hover:-translate-y-0.5 hover:border-layer/60">
              <div className="flex items-center justify-between gap-2"><h2 className="text-[13px] font-semibold">{x.name}</h2><Pill tone={x.tone}>{x.tone === 'ok' ? tx('On track') : x.tone === 'warn' ? tx('Watch') : tx('Attention')}</Pill></div>
              <p className="mt-2 text-[18px] font-semibold tabular-nums">{x.main}</p>
              <p className="mt-1 truncate text-[12px] text-muted">{x.sub}</p>
            </Link>))}
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] [&>*]:min-w-0">
          <Section title={tx('Upcoming deliveries')} sub={tx('Approved orders, by delivery date')} pad={false} action={<More href="/app/expediting/calendar">{tx('Calendar')}</More>}>
            {(po.data ?? []).length === 0 ? <Empty compact title={tx('No orders with a delivery date')} text={tx('Appears here once a delivery date is entered on the order.')} /> : (
              <ul className="divide-y divide-border/70">{(po.data as any[]).map((o) => (
                <li key={o.id}><Link href={`/app/orders/${o.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{o.title}</span><span className="block truncate text-[12px] text-muted">{o.number}{o.vendors?.name ? ` · ${o.vendors.name}` : ''}</span></span>
                  {o.delivery_date < today && <Pill tone="danger">{tx('Past delivery')}</Pill>}
                  <span className="shrink-0 text-[12px] text-muted">{fmtDateS(o.delivery_date)}</span>
                </Link></li>))}</ul>)}
          </Section>
          <Section title={tx('Pending decisions')} sub={tx('{n} records', { n: waiting.length })} pad={false}>
            {waiting.length === 0 ? <Empty compact title={tx('No pending decisions')} text={tx('No MR, PO or progress payment awaiting approval in this project.')} /> : (
              <ul className="divide-y divide-border/70">{waiting.slice(0, 8).map((w) => (
                <li key={w.key}><Link href={w.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                  <span className="rounded border border-border px-1.5 font-mono text-[10px] text-muted">{w.kind}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{w.label}</span><span className="block truncate text-[12px] text-muted">{w.sub}</span></span>
                  <span className="shrink-0 text-[11px] text-muted">{w.when ? fmtDateS(w.when) : ''}</span>
                </Link></li>))}</ul>)}
          </Section>
        </div>
        <Section title={tx('Budget breakdown')} sub={tx('Largest items by WPS code')} action={<More href="/app/cost/budget">{tx('Budget')}</More>}>
          {wps.length === 0 ? <Empty compact title={tx('No budget lines')} text={tx('Entered under Cost › Budget.')} /> : (
            <ul className="space-y-2.5">{wps.map(([code, amount]) => (
              <li key={code} className="grid grid-cols-[110px_1fr_110px] items-center gap-3">
                <span className="truncate font-mono text-[12px] text-muted">{code}</span>
                <Bar value={amount} max={maxWps} />
                <span className="num text-end text-[12px]">{money(amount, d.cur)}</span>
              </li>))}</ul>)}
        </Section>
      </div>
    </div>
  );
}
