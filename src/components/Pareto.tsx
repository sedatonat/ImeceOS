import Link from 'next/link';
import { pareto, type ParetoIn } from '@/lib/pareto';
import { tx, uiLocale } from '@/lib/tx';
import { fmtNum, pctText } from '@/lib/format';

/**
 * Pareto chart (M63): bars by size, cumulative share line and a threshold line (default 80 %). Server component, SVG,
 * palette tokens only. Under the chart a table repeats the numbers, so the chart is never the only source.
 * `prev` on an item adds a comparison column (for example last quarter).
 */
export function Pareto({ items, unit, top = 10, threshold = 80, valueText, prevLabel, empty }: {
  items: ParetoIn[]; unit?: string; top?: number; threshold?: number; valueText?: (v: number) => string; prevLabel?: string; empty?: string;
}) {
  const p = pareto(items, { top, threshold, otherLabel: tx('Other') });
  const fmt = valueText ?? ((v: number) => v.toLocaleString(uiLocale(), { maximumFractionDigits: 0 }));
  if (!p.rows.length) return <p className="p-6 text-center text-sm text-muted">{empty ?? tx('No data in this period.')}</p>;
  const W = 640, H = 240, L = 44, R = 44, T = 14, B = 26, iw = W - L - R, ih = H - T - B;
  const max = Math.max(...p.rows.map((r) => r.value));
  const bw = iw / p.rows.length;
  const x = (i: number) => L + i * bw + bw / 2;
  const yv = (v: number) => T + ih - (v / max) * ih;
  const yc = (c: number) => T + ih - (c / 100) * ih;
  const line = p.rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${yc(r.cum).toFixed(1)}`).join(' ');
  const hasPrev = p.rows.some((r) => r.prev !== undefined);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tx('Pareto chart: {n} causes, {v} cover {t}%', { n: p.rows.length, v: p.vitalCount, t: p.threshold })} className="w-full max-w-3xl">
        {[0, 25, 50, 75, 100].map((c) => <g key={c}><line x1={L} x2={W - R} y1={yc(c)} y2={yc(c)} className="stroke-border" strokeWidth="1" /><text x={W - R + 6} y={yc(c) + 4} className="fill-muted" fontSize="10">{pctText(c)}</text></g>)}
        <text x={L - 6} y={T + 4} textAnchor="end" className="fill-muted" fontSize="10">{fmt(max)}</text>
        <line x1={L} x2={W - R} y1={yc(p.threshold)} y2={yc(p.threshold)} className="stroke-warn" strokeWidth="1.5" strokeDasharray="5 4" />
        {p.rows.map((r, i) => <rect key={r.key} x={x(i) - bw * 0.36} y={yv(r.value)} width={bw * 0.72} height={Math.max(1, T + ih - yv(r.value))} rx="3" className={r.vital ? 'fill-gold' : 'fill-muted'} opacity={r.vital ? 1 : 0.5}><title>{`${r.label}: ${fmt(r.value)} (${pctText(fmtNum(r.share, 1))})`}</title></rect>)}
        <path d={line} fill="none" className="stroke-accent" strokeWidth="2" />
        {p.rows.map((r, i) => <circle key={r.key} cx={x(i)} cy={yc(r.cum)} r="3" className="fill-accent" />)}
        {p.rows.map((r, i) => <text key={r.key} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted" fontSize="10">{i + 1}</text>)}
      </svg>
      <p className="mt-1 text-[12px] text-muted">{tx('{v} of {n} causes make up {t}% of the total ({total}). The dashed line is the {t}% mark.', { v: p.vitalCount, n: p.rows.filter((r) => !r.other).length, t: p.threshold, total: fmt(p.total) })}</p>
      <div className="mt-2 overflow-x-auto">
        <table className="tbl min-w-full"><thead><tr><th className="w-8">#</th><th>{tx('Cause')}</th><th className="text-end">{tx('Count')}</th><th className="text-end">{tx('Share')}</th><th className="text-end">{tx('Cumulative')}</th>{hasPrev && <th className="text-end">{prevLabel ?? tx('Previous')}</th>}</tr></thead>
          <tbody>{p.rows.map((r, i) => (
            <tr key={r.key} className={r.vital ? '' : 'text-muted'}>
              <td className="font-mono text-[12px]">{r.other ? '' : i + 1}</td>
              <td className="text-[13px]">{r.href ? <Link href={r.href} className="text-gold hover:underline">{r.label}</Link> : r.label}</td>
              <td className="text-end font-mono">{fmt(r.value)}</td><td className="text-end font-mono">{pctText(fmtNum(r.share, 1))}</td><td className="text-end font-mono">{pctText(fmtNum(r.cum, 1))}</td>
              {hasPrev && <td className="text-end font-mono">{r.prev === undefined ? '—' : fmt(r.prev)}</td>}
            </tr>))}</tbody></table>
      </div>
      {unit && <p className="mt-1 text-[11px] text-muted">{unit}</p>}
    </div>
  );
}
