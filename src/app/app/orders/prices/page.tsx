import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum, fmtMoney, pctText } from '@/lib/format';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { priceTrends } from '@/lib/pricetrend';
import { findWords } from '@/lib/find-words';

/** From whom and at what price we bought a material before: read from issued order items, no extra data entry. */
export default async function PriceHistory(props: { searchParams: Promise<{ all?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const q = (searchParams.q ?? '').trim();
  const { data: sees } = await supabase.rpc('can_see_price');
  let rows: any[] = [];
  if (sees !== false) {
    let query = supabase.from('v_po_lines').select('id, po_id, po_number, po_status, vendor_name, description, stock_code, qty, unit, unit_price, currency, date:po_created_at')
      .eq('deleted', false).not('po_status', 'in', '(draft,waiting,cancelled,declined)').gt('unit_price', 0);
    query = findWords(query, q, ['description', 'stock_code', 'vendor_name']);
    const { data } = await query.order('po_created_at', { ascending: false }).order('id').limit(500);
    rows = data ?? [];
  }
  // Comparison only makes sense in the same unit and currency; the summary is shown when the search narrows to one group.
  const groups = new Set(rows.map((r) => `${r.unit}|${r.currency}`));
  const low = q && groups.size === 1 ? rows.reduce((a, b) => (Number(b.unit_price) < Number(a.unit_price) ? b : a)) : null;
  // Trend per material (same unit and currency): last / average / lowest and the last 3 purchases against the 3 before.
  const trends = priceTrends(rows);
  const one = low ? trends[0]?.trend : null;
  const pct = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${pctText(fmtNum(Math.abs(v), 1))}`);
  const price = (r: any) => `${fmtMoney(r.unit_price)} ${r.currency} / ${r.unit}`;

  return (
    <div>
      <PageHead title={tx('Price history')} kicker={tx('Procurement')} />
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex gap-2"><input name="q" defaultValue={q} placeholder={tx('Search material, stock code or vendor')} className="input max-w-sm" /><button className="btn-ghost">{tx('Search')}</button></form>
        {sees === false ? <Empty title={tx('This page requires price permission')} /> : (
          <>
            {low && (
              <StatGrid cols={3}>
                <Stat label={tx('Last purchase · {a}', { a: rows[0].vendor_name ?? '—' })} value={price(rows[0])} />
                <Stat label={tx('Lowest · {a}', { a: low.vendor_name ?? '—' })} value={price(low)} />
                {one && <Stat label={tx('Average · trend (last 3 vs previous 3)')} value={`${fmtMoney(one.avg)} ${rows[0].currency}`} sub={pct(one.changePct)} tone={one.changePct === null ? undefined : one.changePct > 5 ? 'danger' : one.changePct < -5 ? 'ok' : undefined} />}
              </StatGrid>)}
            {trends.length > 0 && (
              <details className="card p-4" open={!!q}>
                <summary className="cursor-pointer font-semibold">{tx('Price trend by material ({n})', { n: trends.length })}</summary>
                <div className="mt-2 overflow-x-auto"><table className="tbl">
                  <thead><tr><th>{tx('Material')}</th><th className="num">{tx('Purchases')}</th><th className="num">{tx('Last')}</th><th className="num">{tx('Average')}</th><th className="num">{tx('Lowest')}</th><th className="num" title={tx('Average of the last 3 purchases against the 3 before')}>{tx('Trend')}</th></tr></thead>
                  <tbody>{trends.slice(0, 100).map(({ key, sample: r, trend: t }) => (
                    <tr key={key}>
                      <td><Link href={`?q=${encodeURIComponent(r.stock_code || r.description)}`} className="hover:text-gold">{r.description}</Link>{r.stock_code && <span className="ms-1 code text-[11px] text-muted">{r.stock_code}</span>}</td>
                      <td className="num">{t.n}</td><td className="num">{fmtMoney(t.last)} {r.currency}/{r.unit}</td><td className="num">{fmtMoney(t.avg)}</td><td className="num">{fmtMoney(t.min)}</td>
                      <td className={`num ${t.changePct === null ? 'text-muted' : t.changePct > 5 ? 'text-danger' : t.changePct < -5 ? 'text-ok' : ''}`}>{pct(t.changePct)}</td>
                    </tr>))}</tbody></table></div>
                <p className="mt-2 text-[11px] text-muted">{tx('Grouped by stock code (or description), unit and currency; no currency conversion. Trend needs at least 4 purchases.')}</p>
              </details>)}
            <div className="card overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>{tx('Material')}</th><th>{tx('Vendor')}</th><th>{tx('Order')}</th><th>{tx('Date')}</th><th className="num">{tx('Qty')}</th><th className="num">{tx('Unit price')}</th></tr></thead>
                <tbody>{firstRows(rows, searchParams).map((r) => (
                  <tr key={r.id}>
                    <td>{r.description}</td><td>{r.vendor_name ?? '—'}</td>
                    <td><Link href={`/app/orders/${r.po_id}`} className="code text-gold hover:underline">{r.po_number}</Link></td>
                    <td>{fmtDate(r.date)}</td><td className="num">{fmtNum(r.qty)} {r.unit}</td><td className="num">{fmtMoney(r.unit_price)} {r.currency}</td>
                  </tr>))}</tbody>
              </table><MoreRows of={rows.length} />
              {!rows.length && <Empty compact title={tx('No matching purchases')} text={tx('Only items of approved orders are listed.')} />}
            </div>
          </>)}
      </div>
    </div>
  );
}
