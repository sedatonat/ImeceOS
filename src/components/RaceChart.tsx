'use client';
import { useEffect, useRef, useState } from 'react';
import { fmtTime } from '@/lib/format';
import { money as inMoney } from '@/lib/supplier';

export type RaceLine = { key: string; name: string; color: string; points: [number, number][]; bold?: boolean; faint?: boolean };
const steps = (a: number, b: number, n: number) => { const r = Math.max((b - a) / n, 1e-9), m = 10 ** Math.floor(Math.log10(r)), s = [1, 2, 5, 10].find((k) => k * m >= r * (1 - 1e-9))! * m, out: number[] = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s) out.push(v); return out; };
/** A label stays readable where a line runs behind it. */
const HALO = { paintOrder: 'stroke', strokeWidth: 4, strokeLinejoin: 'round' } as const;
const clockAt = (t: number, s = false) => fmtTime(new Date(t * 1000)) + (s ? `:${String(Math.floor(t % 60)).padStart(2, '0')}` : '');

/** Prices over time. A price holds until the next one, so every line goes in steps. Times in seconds. `band`: from here on a bid extends the auction. */
export default function RaceChart({ lines, from, to, now, currency, money = (v) => inMoney(v, currency, 0), refs = [], band, height = 300, pick, picked }: {
  lines: RaceLine[]; from: number; to: number; now: number; /** or `money`, when the labels need more than the currency */ currency?: string; money?: (v: number) => string; refs?: { name: string; value: number }[]; band?: number | null; height?: number; pick?: (key: string) => void; picked?: string | null;
}) {
  const box = useRef<HTMLDivElement>(null), [W, setW] = useState(0), [px, setPx] = useState<number | null>(null);
  useEffect(() => { const el = box.current!, o = new ResizeObserver(() => setW(el.clientWidth)); o.observe(el); setW(el.clientWidth); return () => o.disconnect(); }, []);
  const all = lines.filter((l) => l.points.length), values = [...all.flatMap((l) => l.points.map((p) => p[1])), ...refs.map((r) => r.value)];
  if (!values.length) return <div ref={box} style={{ height }} />;
  let lo = Math.min(...values), hi = Math.max(...values); const air = Math.max((hi - lo) * 0.07, hi * 0.004); lo = Math.max(0, lo - air); hi += air;
  const narrow = W < 560, left = 12 + Math.max(...steps(lo, hi, narrow ? 4 : 5).map((v) => money(v).length)) * 6.3, room = narrow ? 74 : 176, top = 12, low = 24, t1 = Math.max(to, now, from + 1), stop = Math.min(Math.max(now, from), t1);
  const right = Math.min(room, Math.max(16, W - left - (W - left - room) / Math.max(0.05, (stop - from) / (t1 - from)))), x = (t: number) => left + ((Math.min(Math.max(t, from), t1) - from) / (t1 - from)) * Math.max(1, W - left - right), y = (v: number) => top + ((hi - v) / (hi - lo)) * (height - top - low), end = x(stop);
  const ends = all.map((l) => { const v = l.points[l.points.length - 1][1]; return { l, v, y: y(v), at: 0 }; }).sort((a, b) => a.y - b.y || a.l.key.localeCompare(b.l.key)), gap = Math.min(17, (height - top - low) / Math.max(1, ends.length));
  ends.forEach((e, i) => { e.at = Math.max(e.y, i ? ends[i - 1].at + gap : top); }); for (let i = ends.length - 1; i >= 0; i--) ends[i].at = Math.min(ends[i].at, i === ends.length - 1 ? height - low - 2 : ends[i + 1].at - gap);
  const hover = px !== null && px >= left && px <= end ? from + ((px - left) / Math.max(1, W - left - right)) * (t1 - from) : null, at = (l: RaceLine, t: number) => { let v: number | null = null; for (const p of l.points) if (p[0] <= t || v === null) v = p[1]; return v!; };
  // The name of a reference line stands on the side where no price line runs through it
  const runs = (y0: number, y1: number, x1: number) => all.some((l) => l.points.some((p, i) => { const q = l.points[i + 1], a = x(p[0]), b = q ? x(q[0]) : end, h = y(p[1]), k = q ? y(q[1]) : h; return (a < x1 && b > left && h > y0 && h < y1) || (!!q && b > left && b < x1 && Math.max(h, k) > y0 && Math.min(h, k) < y1); }));
  const side = (r: { name: string; value: number }) => { const v = y(r.value), x1 = left + 6 + `${r.name} ${money(r.value)}`.length * 6.5; return v + 18 < height - low && runs(v - 17, v - 2, x1) && !runs(v + 3, v + 18, x1) ? 15 : -6; };
  return (
    <div ref={box} className="relative select-none" style={{ height }}>
      {W > 0 && (
        <svg width={W} height={height} role="img" aria-label={all.map((l) => `${l.name}: ${money(l.points[l.points.length - 1][1])}`).join(', ')} onPointerMove={(e) => setPx(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerLeave={() => setPx(null)} className="block overflow-visible text-[12px] tabular-nums">
          {band != null && band < t1 && <rect x={x(band)} y={top} width={Math.max(0, x(t1) - x(band))} height={height - top - low} className="fill-warn/15" />}
          {steps(lo, hi, narrow ? 4 : 5).map((v) => <g key={v}><line x1={left} x2={W - right} y1={y(v)} y2={y(v)} className="stroke-border/60" /><text x={left - 8} y={y(v) + 4} textAnchor="end" className="fill-muted">{money(v)}</text></g>)}
          {steps(0, t1 - from, narrow ? 3 : 6).filter((s) => from + s <= t1).map((s, _, all) => <text key={s} x={x(from + s)} y={height - 6} textAnchor="middle" className="fill-muted">{clockAt(from + s, all[1] - all[0] < 60)}</text>)}
          {refs.map((r) => <g key={r.name}><line x1={left} x2={W - right} y1={y(r.value)} y2={y(r.value)} strokeWidth={1.5} strokeDasharray="6 4" className="stroke-ink/60" /><text x={left + 6} y={y(r.value) + side(r)} style={HALO} className="fill-ink stroke-surface">{r.name} {money(r.value)}</text></g>)}
          {all.map((l) => <path key={l.key} d={l.points.map(([t, v], i) => (i ? `H${x(t).toFixed(1)}V${y(v).toFixed(1)}` : `M${x(t).toFixed(1)} ${y(v).toFixed(1)}`)).join('') + `H${end.toFixed(1)}`} fill="none" stroke={l.color} strokeWidth={l.bold || picked === l.key ? 3 : 2} strokeLinejoin="round" strokeLinecap="round" opacity={l.faint || (picked && picked !== l.key) ? 0.4 : 1} />)}
          <line x1={end} x2={end} y1={top} y2={height - low} className="stroke-border" />
          {ends.map((e) => <g key={e.l.key} onClick={() => pick?.(e.l.key)} className={pick ? 'cursor-pointer' : ''}><path d={`M${end + 5} ${e.y}L${end + 13} ${e.at}`} fill="none" className="stroke-border" /><circle cx={end} cy={e.y} r={4.5} fill={e.l.color} strokeWidth={2} className="stroke-surface" /><text x={end + 17} y={e.at + 4} style={HALO} className="fill-ink stroke-surface"><tspan className="font-semibold">{money(e.v)}</tspan>{!narrow && <tspan dx={6}>{e.l.name.length > 13 ? `${e.l.name.slice(0, 12)}…` : e.l.name}</tspan>}</text></g>)}
          {hover !== null && <line x1={px!} x2={px!} y1={top} y2={height - low} className="stroke-ink" />}
        </svg>)}
      {hover !== null && (
        <div className="pointer-events-none absolute top-2 z-10 min-w-[170px] rounded-lg bg-surface px-3 py-2 text-[12px] shadow-xl ring-1 ring-border" style={px! > W / 2 ? { right: W - px! + 12 } : { left: px! + 12 }}><b>{clockAt(hover, true)}</b>{all.map((l) => ({ l, v: at(l, hover) })).sort((a, b) => a.v - b.v).map(({ l, v }) => <div key={l.key} className="flex items-center gap-2"><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: l.color }} /><span className="flex-1 truncate">{l.name}</span><span className="tabular-nums">{money(v)}</span></div>)}</div>)}
    </div>
  );
}
