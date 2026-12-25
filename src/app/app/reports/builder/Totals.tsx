import Link from 'next/link';
import { fmtMoney, fmtNum } from '@/lib/format';
import { tx, uiLocale } from '@/lib/tx';

type Row = { g: string | null; s: string | null; cur: string | null; n: number; v: Record<string, number | null>; label: string; sub: string; href: string | null };
type Conf = { time: boolean; by: string; split: string; currency: boolean; measures: { key: string; label: string; digits: number; money?: boolean }[] };
const show = (v: number, m?: { digits: number; money?: boolean }) => (m?.money ? fmtMoney(v, m.digits) : fmtNum(v, m?.digits ?? 0));
const short = (v: number) => v.toLocaleString(uiLocale(), { notation: 'compact', maximumFractionDigits: 1 });
const TOP = 12;

/** One chart for each currency: months side by side, everything else as bars with the largest first. */
function Chart({ rows, c, cur }: { rows: Row[]; c: Conf; cur: string | null }) {
  const m = c.measures[0], sum = new Map<string, { label: string; v: number }>();
  // With a second grouping the bars show the whole group; the split is in the table below.
  rows.forEach((r) => { const k = String(r.g), x = sum.get(k) ?? { label: r.label, v: 0 }; x.v += m ? Number(r.v[m.key] ?? 0) : r.n; sum.set(k, x); });
  const all = Array.from(sum.values()), bars = c.time ? all.slice(-24) : all.sort((a, b) => b.v - a.v).slice(0, TOP);
  const max = Math.max(...bars.map((b) => Math.abs(b.v)), 0) || 1;
  const title = `${m ? m.label : tx('Number of records')}${cur ? ` · ${cur}` : ''}`;
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 text-[13px] font-semibold">{title}{all.length > bars.length && <span className="font-normal text-muted"> · {c.time ? tx('last {n} periods', { n: bars.length }) : tx('largest {n} of {t}', { n: bars.length, t: all.length })}</span>}</figcaption>
      {c.time ? (
        <ul className="flex h-44 items-end gap-1 overflow-x-auto">
          {bars.map((b) => (
            <li key={b.label} className="flex h-full min-w-[34px] flex-1 flex-col items-center justify-end gap-1" title={`${b.label}: ${show(b.v, m)}`}>
              <span className="text-[10px] tabular-nums text-muted">{short(b.v)}</span>
              <span className={`w-full max-w-10 rounded-t ${b.v < 0 ? 'bg-danger' : 'bg-gold'}`} style={{ height: `${Math.max(1, (Math.abs(b.v) / max) * 74)}%` }} />
              <span className="whitespace-nowrap text-[10px] text-muted">{b.label}</span>
            </li>))}
        </ul>
      ) : (
        <ul className="space-y-1.5">
          {bars.map((b) => (
            <li key={b.label} className="grid grid-cols-[minmax(90px,38%)_1fr_64px] items-center gap-2 text-[12px]" title={`${b.label}: ${show(b.v, m)}`}>
              <span className="truncate">{b.label}</span>
              <span className="track h-3 overflow-hidden rounded-full"><span className={`block h-full rounded-full ${b.v < 0 ? 'bg-danger' : 'bg-gold'}`} style={{ width: `${Math.max(1, (Math.abs(b.v) / max) * 100)}%` }} /></span>
              <span className="text-end tabular-nums">{short(b.v)}</span>
            </li>))}
        </ul>
      )}
    </figure>
  );
}

export default function Totals({ c, rows, totals, cut, chart = true }: { c: Conf; rows: Row[]; totals: { cur: string | null; n: number; v: Record<string, number | null> }[]; cut: boolean; chart?: boolean }) {
  const curs = Array.from(new Set(rows.map((r) => r.cur)));
  return (
    <div>
      {chart && <div className={`grid gap-6 border-b border-border p-4 ${curs.length > 1 ? 'xl:grid-cols-2' : ''}`}>{curs.map((k) => <Chart key={String(k)} c={c} cur={k} rows={rows.filter((r) => r.cur === k)} />)}</div>}
      {cut && <p className="border-b border-border bg-warn/10 px-4 py-2 text-[12px]">{tx('Only the 3,000 largest groups are listed. The totals at the bottom cover every record.')}</p>}
      <div className="overflow-x-auto">
        <table className="tbl min-w-full">
          <thead><tr><th>{c.by}</th>{c.split && <th>{c.split}</th>}<th className="num text-end">{tx('Records')}</th>{c.measures.map((m) => <th key={m.key} className="num text-end">{m.label}</th>)}{c.currency && <th>{tx('Currency')}</th>}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}>
              <td>{r.href ? <Link href={`?${r.href}`} className="text-gold hover:underline" title={tx('Show the records behind it')}>{r.label}</Link> : r.label}</td>
              {c.split && <td>{r.sub}</td>}
              <td className="num">{fmtNum(r.n, 0)}</td>
              {c.measures.map((m) => <td key={m.key} className="num whitespace-nowrap">{r.v[m.key] == null ? '—' : show(Number(r.v[m.key]), m)}</td>)}
              {c.currency && <td>{r.cur ?? '—'}</td>}
            </tr>))}</tbody>
          <tfoot>{totals.map((t) => (
            <tr key={String(t.cur)} className="font-semibold">
              <td colSpan={c.split ? 2 : 1}>{tx('All records')}</td><td className="num">{fmtNum(t.n, 0)}</td>
              {c.measures.map((m) => <td key={m.key} className="num whitespace-nowrap">{t.v[m.key] == null ? '—' : show(Number(t.v[m.key]), m)}</td>)}
              {c.currency && <td>{t.cur ?? '—'}</td>}
            </tr>))}</tfoot>
        </table>
      </div>
    </div>
  );
}
