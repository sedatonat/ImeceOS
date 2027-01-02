import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { FileText, FileQuestion, ShoppingCart, Clock } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Stat, StatGrid, Section, StatusPill, Bar, Empty, More } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { boardAccess } from '@/lib/board-access';
import { money } from '@/lib/portfolio';
import { fmtDateS, STATUS } from '@/lib/format';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

/** Department manager board (level 3) · Procurement: a project's MR, quote and order status and the team workload. */
export default async function SatinalmaPanosu(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, user, profile } = await requireActive();
  const access = await boardAccess(supabase, user.id, profile.role === 'admin');
  if (!access.procurement(params.id)) redirect('/app');
  const today = todayIst();
  const [projects, mr, rfq, po, people] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('mr').select('id, number, title, status, originator, created_at, urgency').eq('project_id', params.id).in('status', ['draft', 'waiting', 'approved']),
    supabase.from('rfq').select('id, number, title, due_date, buyer, created_by').eq('project_id', params.id).eq('status', 'open').order('due_date'),
    supabase.from('po').select('id, number, title, status, currency, delivery_date, originator, created_by, created_at, vendors(name), po_lines(qty, unit_price, deleted)').eq('project_id', params.id).neq('status', 'closed').order('created_at', { ascending: false }),
    supabase.from('profiles').select('id, first_name, last_name, email'),
  ]);
  const { data: p } = await supabase.from('projects').select('id, job_no, name').eq('id', params.id).maybeSingle();
  if (!p) notFound();
  const mrs = (mr.data ?? []) as any[];
  const rfqs = (rfq.data ?? []) as any[];
  const pos = (po.data ?? []) as any[];
  const mrOpen = mrs.filter((m) => m.status !== 'approved');
  const late = pos.filter((o) => o.status === 'approved' && o.delivery_date && o.delivery_date < today);
  const total = (o: any) => (o.po_lines ?? []).filter((l: any) => !l.deleted).reduce((a: number, l: any) => a + (Number(l.qty) || 0) * (Number(l.unit_price) || 0), 0);

  // Workload: open records per person (MR + RFQ + open order).
  const load = new Map<string, number>();
  for (const id of [...mrOpen.map((m) => m.originator), ...rfqs.map((r) => r.buyer ?? r.created_by), ...pos.map((o) => o.originator ?? o.created_by)]) if (id) load.set(id, (load.get(id) ?? 0) + 1);
  const who = new Map((people.data ?? []).map((u: any) => [u.id, displayName(u)]));
  const team = [...load.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

  const waiting = [
    ...mrs.filter((m) => m.status === 'waiting').map((m) => ({ key: m.id, kind: 'MR', label: m.number, sub: m.title, href: `/app/requisitions/${m.id}`, when: m.created_at })),
    ...pos.filter((o) => o.status === 'waiting').map((o) => ({ key: o.id, kind: 'PO', label: o.number, sub: o.title, href: `/app/orders/${o.id}`, when: o.created_at })),
  ].sort((a, b) => String(a.when).localeCompare(String(b.when)));

  return (
    <div>
      <PageHead title={tx('Procurement')} kicker={`${tx('Department')} · ${p.job_no} ${p.name}`} sub={tx('Requisitions, quotes, orders and team workload.')}>
        {access.project(p.id) && <Link href={`/app/management/${p.id}`} className="btn-ghost">{tx('← Project board')}</Link>}
        <Link href="/app/mod/procurement" className="btn-ghost">{tx('Procurement')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {(projects.data ?? []).filter((x) => access.procurement(x.id)).length > 1 && (
          <nav aria-label={tx('Choose project')} className="flex flex-wrap gap-2">
            {(projects.data ?? []).filter((x) => access.procurement(x.id)).map((x) => (
              <Link key={x.id} href={`/app/management/${x.id}/purchasing`} aria-current={x.id === p.id ? 'page' : undefined}
                className={`rounded-lg border px-3 py-1 text-[12px] ${x.id === p.id ? 'border-gold text-gold' : 'border-border text-muted hover:text-ink'}`}>{x.job_no} · {x.name}</Link>))}
          </nav>)}
        <StatGrid>
          <Stat icon={FileText} label={tx('Open MRs')} value={mrOpen.length} sub={tx('{n} in approval', { n: mrs.filter((m) => m.status === 'waiting').length })} href="/app/requisitions" />
          <Stat icon={FileQuestion} label={tx('Open quote requests')} value={rfqs.length} sub={rfqs.filter((r) => r.due_date && r.due_date < today).length ? tx('{n} expired', { n: rfqs.filter((r) => r.due_date && r.due_date < today).length }) : tx('None expired')} href="/app/rfq" />
          <Stat icon={ShoppingCart} label={tx('Open orders')} value={pos.length} sub={tx('{n} in approval', { n: pos.filter((o) => o.status === 'waiting').length })} href="/app/orders" />
          <Stat icon={Clock} label={tx('Late deliveries')} value={late.length} sub={late.length ? tx('Delivery date passed') : tx('None late')} tone={late.length ? 'danger' : 'ok'} href="/app/expediting" />
        </StatGrid>
        <Section title={tx('Orders')} sub={tx('{n} open orders', { n: pos.length })} pad={false} action={<More href="/app/orders">{tx('All')}</More>}>
          {pos.length === 0 ? <Empty title={tx('No open orders')} text={tx('There are no unclosed orders in this project.')} /> : (
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{tx('Order')}</th><th>{tx('Vendor')}</th><th className="text-end">{tx('Amount')}</th><th>{tx('Delivery')}</th><th>{tx('Status')}</th></tr></thead>
              <tbody>{pos.slice(0, 10).map((o) => (
                <tr key={o.id}>
                  <td><Link href={`/app/orders/${o.id}`} className="hover:underline"><span className="font-mono text-[11px] text-muted">{o.number}</span><div className="font-medium">{o.title}</div></Link></td>
                  <td>{o.vendors?.name ?? '—'}</td>
                  <td className="num">{total(o) ? money(total(o), o.currency) : '—'}</td>
                  <td className={o.status === 'approved' && o.delivery_date && o.delivery_date < today ? 'text-danger' : ''}>{o.delivery_date ? fmtDateS(o.delivery_date) : '—'}</td>
                  <td><StatusPill s={o.status} label={STATUS[o.status]?.label} /></td>
                </tr>))}</tbody>
            </table></div>)}
        </Section>
        <div className="grid gap-4 xl:grid-cols-2">
          <Section title={tx('Awaiting approval list')} sub={tx('{n} records', { n: waiting.length })} pad={false}>
            {waiting.length === 0 ? <Empty compact title={tx('No pending approvals')} /> : (
              <ul className="divide-y divide-border/70">{waiting.slice(0, 8).map((w) => (
                <li key={w.key}><Link href={w.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                  <span className="rounded border border-border px-1.5 font-mono text-[10px] text-muted">{w.kind}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{w.label}</span><span className="block truncate text-[12px] text-muted">{w.sub}</span></span>
                  <span className="shrink-0 text-[11px] text-muted">{fmtDateS(w.when)}</span>
                </Link></li>))}</ul>)}
          </Section>
          <Section title={tx('Team workload')} sub={tx('Open MRs, quotes and orders per person')}>
            {team.length === 0 ? <Empty compact title={tx('No open work')} /> : (
              <ul className="space-y-2.5">{team.map(([id, n]) => (
                <li key={id} className="grid grid-cols-[150px_1fr_30px] items-center gap-3">
                  <span className="truncate text-[13px]">{who.get(id) ?? tx('Unknown')}</span>
                  <Bar value={n} max={team[0][1]} />
                  <span className="num text-end text-[12px]">{n}</span>
                </li>))}</ul>)}
          </Section>
        </div>
      </div>
    </div>
  );
}
