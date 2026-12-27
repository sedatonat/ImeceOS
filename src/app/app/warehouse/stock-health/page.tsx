import { tx } from '@/lib/tx';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Stat, StatGrid, StatusTabs, FilterChips } from '@/components/ui';
import { AbcBadge } from '@/components/AbcBadge';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { stockHealth } from '@/lib/minstock';
import { expiryBucket } from '@/lib/expiry';

/**
 * Stock health: days of cover, annual turns and dead stock (no true consumption for N days, default 180).
 * Consumption = issues to site / work order only; transfers, returns, custody and count adjustments are not consumption.
 * Lines reserved for a project or MR (permanent material) are left out of the free stock and never reported as dead.
 */
export default async function StockHealth(props: { searchParams: Promise<{ t?: string; q?: string; abc?: string; g?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const [{ data: rows }, { data: cfg }, { data: expRows }] = await Promise.all([
    supabase.from('v_wh_stock_health').select('*').order('stock_value', { ascending: false }).limit(5000),
    supabase.from('wh_stock_settings').select('dead_days').maybeSingle(),
    // W3-11: lots with a use-by date within 90 days or already past it (FEFO estimate of what is still in stock).
    supabase.from('v_wh_expiring').select('*').lte('days_left', 90).order('expiry_date').limit(2000),
  ]);
  const win = ['30', '60', '90'].includes(searchParams.g ?? '') ? Number(searchParams.g) : 30;
  const exp = (expRows ?? []) as any[];
  const expShown = exp.filter((x) => Number(x.days_left) <= win && (!searchParams.q || String(x.description ?? '').toLowerCase().includes(searchParams.q.toLowerCase())));
  const deadDays = Number(cfg?.dead_days ?? 180);
  const all = (rows ?? []).map((r: any) => ({ r, h: stockHealth({ onHand: Number(r.on_hand), cons90: Number(r.cons90), cons365: Number(r.cons365), daysSinceIssue: r.days_since_issue, daysSinceReceipt: r.days_since_receipt, deadDays }) }));
  const t = searchParams.t ?? 'all', q = (searchParams.q ?? '').toLowerCase(), abc = searchParams.abc;
  const inTab = (x: (typeof all)[number]) => t === 'dead' ? x.h.dead : t === 'slow' ? !x.h.dead && x.h.cover > 180 : true;
  const L = all.filter((x) => inTab(x) && (!q || String(x.r.description ?? x.r.item_key).toLowerCase().includes(q)) && (!abc || x.r.abc_class === abc));
  const dead = all.filter((x) => x.h.dead);
  const heldTotal = all.filter((x) => Number(x.r.held_qty) > 0).length;
  const deadValue = dead.reduce((s, x) => s + Number(x.r.stock_value || 0), 0), totalValue = all.reduce((s, x) => s + Number(x.r.stock_value || 0), 0);
  const href = (p: Record<string, string | undefined>) => '?' + new URLSearchParams(Object.entries({ t, q: searchParams.q, abc, g: searchParams.g, ...p }).filter(([, v]) => v) as [string, string][]);
  return (
    <div>
      <PageHead title={tx('Stock health')} back={{ href: '/app/warehouse', label: tx('Warehouse') }} kicker={tx('Days of cover · annual turns · dead stock (no consumption in {n} days) · project-reserved lines excluded', { n: deadDays })} />
      <div className="px-4 pt-4 sm:px-6 sm:pt-6"><StatGrid>
        <Stat label={tx('Materials in free stock')} value={fmtNum(all.length, 0)} href={href({ t: 'all' })} />
        <Stat label={tx('Dead stock')} value={fmtNum(dead.length, 0)} tone={dead.length ? 'danger' : undefined} href={href({ t: 'dead' })} sub={totalValue > 0 ? tx('{p}% of stock value', { p: fmtNum((deadValue / totalValue) * 100, 0) }) : undefined} />
        <Stat label={`${tx('Dead stock value')} (TRY)`} value={fmtNum(deadValue, 0)} tone={deadValue ? 'warn' : undefined} />
        <Stat label={`${tx('Free stock value')} (TRY)`} value={fmtNum(totalValue, 0)} sub={heldTotal ? tx('{n} materials partly on QC hold', { n: heldTotal }) : undefined} href={heldTotal ? '/app/warehouse/qc-hold' : undefined} />
      </StatGrid></div>
      <section className="card m-4 overflow-x-auto p-4 sm:m-6">
        <StatusTabs cur={t} href={(k) => href({ t: k })} tabs={[{ k: 'all', l: tx('All'), n: all.length }, { k: 'slow', l: tx('Slow (cover > 180 days)'), n: all.filter((x) => !x.h.dead && x.h.cover > 180).length, tone: 'warn' }, { k: 'dead', l: tx('Dead'), n: dead.length, tone: 'danger' }, { k: 'exp', l: tx('Due to expire'), n: exp.filter((x) => Number(x.days_left) <= win).length, tone: 'warn' }]} />
        <form className="mt-3 flex flex-wrap items-center gap-2"><input type="hidden" name="t" value={t} />{abc && <input type="hidden" name="abc" value={abc} />}
          <span className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm"><Search size={15} className="text-muted" /><input name="q" defaultValue={searchParams.q} placeholder={tx('Search descriptions')} className="w-full bg-transparent py-2 text-sm outline-none" /></span>
          {['A', 'B', 'C'].map((k) => <Link key={k} href={href({ abc: abc === k ? undefined : k })} className={`pill ${abc === k ? 'border-gold text-gold' : ''}`}>{k}</Link>)}
          <button className="btn-ghost !py-2">{tx('Apply')}</button></form>
        <div className="mt-2"><FilterChips chips={[...(q ? [{ label: `“${searchParams.q}”`, href: href({ q: undefined }) }] : []), ...(abc ? [{ label: `ABC ${abc}`, href: href({ abc: undefined }) }] : [])]} clear={href({ q: undefined, abc: undefined })} /></div>
        {t === 'exp' ? (<>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px]"><span className="text-muted">{tx('Within')}</span>
            {[30, 60, 90].map((d) => <Link key={d} href={href({ g: String(d) })} className={`pill ${win === d ? 'border-gold text-gold' : ''}`}>{tx('{n} days', { n: d })}</Link>)}
            <span className="ms-auto text-muted">{tx('First expired, first out (FEFO)')}</span></div>
          {expShown.length ? (
            <table className="tbl mt-3"><thead><tr><th>{tx('Material')}</th><th>{tx('Warehouse')}</th><th>{tx('Location')}</th><th>{tx('Use-by date')}</th><th className="text-end">{tx('Days left')}</th><th className="text-end">{tx('In stock')}</th><th className="text-end">{tx('Free stock')}</th></tr></thead>
              <tbody>{expShown.map((x) => { const b = expiryBucket(x.days_left); return (
                <tr key={`${x.inventory_item_id}-${x.warehouse_id}-${x.expiry_date}`} className={b === 'expired' ? 'text-danger' : ''}>
                  <td><Link href={`/app/warehouse/envanter/${x.inventory_item_id}`} className="hover:text-gold"><span className="font-mono text-muted">{x.inv_no}</span> {x.description}</Link></td>
                  <td>{x.warehouse_code}</td><td>{x.location_code ?? '—'}</td><td>{fmtDate(x.expiry_date)}</td>
                  <td className={`text-end font-mono ${b === 'expired' ? 'font-semibold' : b === '30' ? 'text-warn' : ''}`}>{b === 'expired' ? tx('past expiry') : fmtNum(x.days_left, 0)}</td>
                  <td className="text-end font-mono">{fmtNum(x.qty, 0)} {x.unit}</td><td className="text-end font-mono">{fmtNum(x.free_qty, 0)}</td>
                </tr>); })}</tbody></table>
          ) : <Empty compact text={tx('Nothing expires within {n} days.', { n: win })} />}
          <p className="mt-3 text-[11px] text-muted">{tx('Remaining quantity per use-by date is estimated first expired, first out: what is still in stock is taken to be the latest-expiring lots. Issuing expired stock needs the expired-issue right.')}</p>
        </>) : L.length ? (
          <table className="tbl mt-3"><thead><tr><th>ABC</th><th>{tx('Material')}</th><th className="text-end">{tx('Free stock')}</th><th className="text-end" title={tx('Reserved for a project / MR, not counted')}>{tx('Reserved')}</th><th className="text-end" title={tx('Received, waiting for quality acceptance; not counted')}>{tx('On QC hold')}</th><th className="text-end">{tx('Value')}</th><th className="text-end">{tx('Consumed 365 d')}</th><th className="text-end">{tx('Days of cover')}</th><th className="text-end">{tx('Turns / year')}</th><th>{tx('Last issue')}</th><th>{tx('Last receipt')}</th></tr></thead>
            <tbody>{L.map(({ r, h }) => (
              <tr key={r.item_key} className={h.dead ? 'text-danger' : ''}>
                <td><AbcBadge cls={r.abc_class} /></td>
                <td><Link href={`/app/warehouse/envanter?q=${encodeURIComponent(r.description ?? '')}`} className="hover:text-gold">{r.description ?? r.item_key}</Link>{h.dead && <span className="ms-1 pill border-danger text-danger">{tx('dead')}</span>}</td>
                <td className="text-end font-mono">{fmtNum(r.on_hand, 0)} {r.unit}</td>
                <td className="text-end font-mono text-muted">{Number(r.reserved_qty) ? fmtNum(r.reserved_qty, 0) : '—'}</td>
                <td className="text-end font-mono">{Number(r.held_qty) ? <Link href={`/app/warehouse/qc-hold?q=${encodeURIComponent(r.description ?? '')}`} className="text-warn hover:underline">{fmtNum(r.held_qty, 0)}</Link> : <span className="text-muted">—</span>}</td>
                <td className="text-end font-mono">{fmtNum(r.stock_value, 0)}</td>
                <td className="text-end font-mono">{fmtNum(r.cons365, 0)}</td>
                <td className="text-end font-mono">{Number.isFinite(h.cover) ? fmtNum(h.cover, 0) : '∞'}</td>
                <td className="text-end font-mono">{h.turns === null ? '—' : fmtNum(h.turns, 1)}</td>
                <td className="text-[12px]">{r.last_issue ? fmtDate(r.last_issue) : '—'}</td>
                <td className="text-[12px]">{r.last_receipt ? fmtDate(r.last_receipt) : '—'}</td>
              </tr>))}</tbody></table>
        ) : <Empty compact text={tx('No materials match.')} />}
        <p className="mt-3 text-[11px] text-muted">{tx('Days of cover = free stock ÷ average daily consumption of the last 90 days. Turns = 365-day consumption ÷ free stock. Values use the line unit price, without currency conversion.')}</p>
      </section>
    </div>
  );
}
