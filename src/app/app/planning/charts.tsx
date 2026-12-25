import { tx, uiLocale } from '@/lib/tx';
import { addDays, diffDays } from '@/lib/schedule';
import { fmtDate, pctText } from '@/lib/format';

type GRow = { id: string; code: string; name: string; start: string | null; finish: string | null; bl_start: string | null; bl_finish: string | null; progress: number; critical: boolean; milestone: boolean; late: boolean };

/** Simple Gantt (server rendered, no client JS): code / name on the left, bars on the right; same pattern as the task timeline. */
export function Gantt({ rows, today }: { rows: GRow[]; today: string }) {
  const ds = rows.flatMap((r) => [r.start, r.finish, r.bl_start, r.bl_finish]).filter(Boolean) as string[];
  if (!ds.length) return <p className="px-4 py-6 text-center text-[12px] text-muted">{tx('No dated activities.')}</p>;
  const sorted = [...ds, today].sort();
  const from = addDays(sorted[0], -3), to = addDays(sorted[sorted.length - 1], 4);
  const span = Math.max(14, diffDays(to, from));
  const px = Math.max(2, Math.min(24, Math.round(1100 / span)));
  const x = (d: string) => diffDays(d, from) * px;
  const width = span * px;
  const months: string[] = [];
  for (let d = from.slice(0, 8) + '01'; d <= to; d = addDays(d.slice(0, 8) + '01', 32).slice(0, 8) + '01') months.push(d);
  const H = 30;
  return (
    <div className="flex overflow-hidden">
      <div className="w-[300px] shrink-0 border-e border-border">
        <div className="flex h-8 items-center border-b border-border bg-surface px-3 text-[11px] font-semibold text-muted">{tx('Schedule activity')}</div>
        {rows.map((r) => (
          <div key={r.id} style={{ height: H }} className="flex items-center gap-2 border-b border-border/60 px-3 text-[12px]">
            <span className={`code shrink-0 text-[11px] ${r.critical ? 'text-danger' : 'text-muted'}`}>{r.code}</span><span className="truncate" title={r.name}>{r.name}</span>
          </div>))}
      </div>
      <div className="min-w-0 flex-1 overflow-x-auto">
        <div style={{ width }} className="relative">
          <div className="relative h-8 border-b border-border bg-surface">
            {months.map((mo, i) => {
              const left = Math.max(0, x(mo)), room = (i + 1 < months.length ? x(months[i + 1]) : width) - left; // a month that only begins or ends here has no room for its name
              return <div key={mo} className="absolute top-0 h-8 border-s border-border px-1.5 py-2 text-[11px] font-semibold text-muted" style={{ left }}>{room >= 46 && new Date(mo + 'T00:00:00Z').toLocaleDateString(uiLocale(), { month: 'short', year: '2-digit', timeZone: 'UTC' })}</div>;
            })}
          </div>
          <div className="absolute bottom-0 top-8 z-10 w-0.5 bg-gold" style={{ left: x(today) }} title={tx('Today {date}', { date: fmtDate(today) })} />
          {rows.map((r) => {
            const s = r.start ?? r.finish, f = r.finish ?? r.start;
            const tone = r.critical ? 'bg-danger/70' : 'bg-accent/60';
            return (
              <div key={r.id} style={{ height: H }} className="relative border-b border-border/60">
                {r.bl_start && r.bl_finish && <div className="absolute h-1 rounded bg-muted/60" style={{ top: H - 7, left: x(r.bl_start), width: Math.max(px, (diffDays(r.bl_finish, r.bl_start) + 1) * px) }} title={tx('Baseline {from} – {to}', { from: fmtDate(r.bl_start), to: fmtDate(r.bl_finish) })} />}
                {s && f && (r.milestone
                  ? <div className={`absolute h-3 w-3 rotate-45 ${r.critical ? 'bg-danger' : 'bg-ink'}`} style={{ top: 8, left: x(s) - 6 }} title={`${r.code} · ${fmtDate(s)}`} />
                  : <div className={`absolute overflow-hidden rounded ${tone} ${r.late ? 'ring-1 ring-danger' : ''}`} style={{ top: 6, height: 14, left: x(s), width: Math.max(px, (diffDays(f, s) + 1) * px) }} title={`${r.code} · ${fmtDate(s)} – ${fmtDate(f)} · %${Math.round(r.progress)}`}>
                    <div className="h-full bg-ink/40" style={{ width: `${Math.min(100, Math.max(0, r.progress))}%` }} />
                  </div>)}
              </div>);
          })}
        </div>
      </div>
    </div>
  );
}

/** S-curve: planned (thin) and actual (thick) cumulative %; today line. */
export function SCurve({ pts, today, label }: { pts: { date: string; planned: number; actual: number | null }[]; today: string; label?: string }) {
  const W = 720, Hh = 240, pad = { l: 36, r: 12, t: 10, b: 26 };
  const n = Math.max(1, pts.length - 1);
  const X = (i: number) => pad.l + (i / n) * (W - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - v / 100) * (Hh - pad.t - pad.b);
  const path = (vals: (number | null)[]) => vals.map((v, i) => (v === null ? '' : `${i && vals[i - 1] !== null ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).join(' ');
  const ti = pts.findIndex((p) => p.date >= today);
  const lastA = [...pts].reverse().find((p) => p.actual !== null);
  const step = Math.max(1, Math.ceil(pts.length / 8));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${Hh}`} className="h-auto w-full" role="img" aria-label={label ?? tx('Schedule S-curve: planned and actual progress')}>
        {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={pad.l} x2={W - pad.r} y1={Y(v)} y2={Y(v)} className="stroke-border" strokeWidth={1} /><text x={pad.l - 6} y={Y(v) + 4} textAnchor="end" className="fill-muted text-[10px]">{v}</text></g>)}
        {pts.map((p, i) => (i % step === 0 ? <text key={p.date} x={X(i)} y={Hh - 8} textAnchor="middle" className="fill-muted text-[10px]">{fmtDate(p.date).slice(0, 5)}</text> : null))}
        {ti >= 0 && <line x1={X(ti)} x2={X(ti)} y1={pad.t} y2={Hh - pad.b} className="stroke-gold" strokeWidth={1} strokeDasharray="3 3" />}
        <path d={path(pts.map((p) => p.planned))} fill="none" className="stroke-accent" strokeWidth={1.5} />
        <path d={path(pts.map((p) => p.actual))} fill="none" className="stroke-gold" strokeWidth={2.5} />
      </svg>
      <div className="mt-1 flex flex-wrap gap-4 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5 bg-accent" />{tx('Planned')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-1 w-5 bg-gold" />{tx('Actual')}{lastA ? ` · ${pctText(Math.round(lastA.actual!))}` : ''}</span>
      </div>
    </div>
  );
}
