import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Bar, Empty, Pill, Section, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum, pctText } from '@/lib/format';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { loadPackageFloats } from '@/lib/proc-float-load';
import { loadExpediting } from '@/lib/po-progress';
import { todayIst } from '@/lib/day';

/** Expediting board: approved but not fully received orders; ROS risk, last contact, next follow-up, VDR delay. */
export default async function Takip(props: { searchParams: Promise<{ all?: string; risk?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst();
  const [board, floats] = await Promise.all([loadExpediting(supabase), loadPackageFloats(supabase, today)]);
  // Procurement float (0075): the worst package linked to the order.
  const pf = new Map<string, number>();
  for (const f of floats) if (f.po_id && f.float !== null && (!pf.has(f.po_id) || f.float < pf.get(f.po_id)!)) pf.set(f.po_id, f.float);
  const rows = board.map((p) => {
    const risk = (p.ros && p.ros < today) || p.last?.risk === 'high' ? 'high' : p.last?.risk === 'medium' || p.v_late ? 'medium' : 'low';
    return { ...p, vLate: p.v_late, vTotal: p.v_total, risk, due: !!p.last?.next_action_date && p.last.next_action_date <= today };
  });
  const all = rows;
  const shown = all.filter((r) => !searchParams.risk || r.risk === searchParams.risk).sort((a, b) => ({ high: 0, medium: 1, low: 2 } as any)[a.risk] - ({ high: 0, medium: 1, low: 2 } as any)[b.risk] || String(a.ros ?? '9').localeCompare(String(b.ros ?? '9')));
  const dd = (d?: string | null) => (d ? Math.round((new Date(d).getTime() - new Date(today).getTime()) / 864e5) : null);
  const W0 = -30, W1 = 90, xp = (n: number) => `${((Math.max(W0, Math.min(W1, n)) - W0) / (W1 - W0)) * 100}%`;
  const T = { high: 'danger', medium: 'warn', low: 'ok' } as const;
  const RL = { high: tx('High'), medium: tx('Medium'), low: tx('Low') } as const;
  return (
    <div>
      <PageHead title={tx('Expediting')} kicker={tx('Approved and not fully received orders · ROS risk · vendor contacts · VDR')}>
        <Link href="/app/expediting/calendar" className="btn-ghost">{tx('Procurement schedule')}</Link>
        <Link href="/app/tracking" className="btn-ghost">{tx('Vehicle tracking')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={searchParams.risk ?? ''} href={(k) => (k ? `?risk=${k}` : '?')}
          tabs={[{ k: '', l: tx('All'), n: all.length }, ...(['high', 'medium', 'low'] as const).map((k) => ({ k, l: tx('{level} risk', { level: RL[k] }), n: all.filter((r) => r.risk === k).length, tone: T[k] }))]} />

        <Section title={tx('ROS timeline')} sub={tx('Each dot is an order\'s earliest required-on-site (ROS) date · 30 days back, 90 days ahead')} pad={false}>
          <div className="px-4 py-3">
            <div className="relative ms-[180px] h-5 text-[10px] text-muted">{[-30, 0, 30, 60, 90].map((d) => <span key={d} className={`absolute whitespace-nowrap ${d === 90 ? '-translate-x-full' : d === 0 ? '-translate-x-1/2' : '-translate-x-1/2 max-sm:hidden'}`} style={{ left: xp(d) }}>{d === 0 ? tx('Today') : tx('{n} days', { n: `${d > 0 ? '+' : ''}${d}` })}</span>)}</div>
            <div className="space-y-1.5">{shown.slice(0, 14).map((r) => { const d = dd(r.ros); return (
              <Link key={r.id} href={`/app/orders/${r.id}?sekme=takip`} className="group flex items-center gap-3">
                <span className="w-[168px] shrink-0 truncate text-[12px]"><span className="code text-gold group-hover:underline">{r.number}</span> <span className="text-muted">{r.vendor_name}</span></span>
                <span className="relative h-6 flex-1 rounded bg-surface-2/50">
                  <span className="absolute inset-y-0 w-px bg-ink/60" style={{ left: xp(0) }} />
                  {d !== null && <span className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface ${r.risk === 'high' ? 'bg-danger' : r.risk === 'medium' ? 'bg-warn' : 'bg-ok'}`} style={{ left: xp(d) }} title={`ROS ${fmtDate(r.ros)} · ${d < 0 ? tx('{a} days past', { a: -d }) : tx('{d} days left', { d })}`} />}
                  <span className="absolute inset-y-1 start-0 rounded-s bg-gold/25" style={{ width: `${r.pct * 100 * 0.25}%` }} title={tx('{pct}% delivered', { pct: Math.round(r.pct * 100) })} />
                </span>
              </Link>); })}
              {!shown.length && <Empty compact icon={CheckCircle2} title={tx('No orders to follow up')} />}
            </div>
          </div>
        </Section>

        <div className="card overflow-hidden"><div className="overflow-x-auto">
          <table className="tbl min-w-full"><thead><tr><th>{tx('PO · vendor')}</th><th>{tx('Delivery')}</th><th>ROS</th><th className="text-end" title={tx('Days between ROS and expected delivery (procurement schedule); negative = late')}>{tx('Float (d)')}</th><th>{tx('VDR late')}</th><th>{tx('Last contact')}</th><th>{tx('Next follow-up')}</th><th>Risk</th></tr></thead>
            <tbody>{firstRows(shown, searchParams).map((r) => { const d = dd(r.ros); return (
              <tr key={r.id}>
                <td><Link href={`/app/orders/${r.id}?sekme=takip`} className="code font-medium text-gold hover:underline">{r.number}</Link><span className="block max-w-[260px] truncate text-[12px] text-muted">{r.vendor_name} · {r.title}</span></td>
                <td className="min-w-[120px]"><Bar value={r.pct * 100} tone={r.pct > 0.8 ? 'ok' : 'gold'} h={5} /><span className="mt-1 block text-[11px] text-muted tabular-nums">{pctText(fmtNum(r.pct * 100))}</span></td>
                <td className="whitespace-nowrap">{fmtDate(r.ros)}{d !== null && <span className={`block text-[11px] ${d < 0 ? 'font-semibold text-danger' : d < 14 ? 'text-warn' : 'text-muted'}`}>{d < 0 ? tx('{a} days past', { a: -d }) : tx('{d} days left', { d })}</span>}</td>
                <td className={`text-end tabular-nums ${!pf.has(r.id) ? 'text-muted' : pf.get(r.id)! < 0 ? 'font-semibold text-danger' : pf.get(r.id)! < 14 ? 'text-warn' : 'text-ok'}`}>{pf.get(r.id) ?? '—'}</td>
                <td>{r.vLate ? <Pill tone="danger">{r.vLate}/{r.vTotal}</Pill> : r.vTotal ? <span className="text-[12px] text-muted">0/{r.vTotal}</span> : '—'}</td>
                <td className="max-w-xs text-[12px]" title={r.last?.body ?? undefined}>{r.last ? <><span className="block text-muted">{fmtDate(r.last.created_at)}</span><span className="block truncate">{r.last.body}</span></> : <Pill tone="warn" dot={false}>{tx('No contact')}</Pill>}</td>
                <td className={`whitespace-nowrap ${r.due ? 'font-semibold text-warn' : ''}`}>{fmtDate(r.last?.next_action_date)}</td>
                <td><Pill tone={T[r.risk as keyof typeof T]}>{RL[r.risk as keyof typeof RL]}</Pill></td></tr>); })}</tbody></table><MoreRows of={shown.length} />
          {!shown.length && <Empty title={tx('No orders to follow up')} text={tx('There are no approved, not fully received orders.')} />}
        </div></div>
      </div>
    </div>
  );
}
