import { Bar, Empty } from '@/components/ui';
import { tx, uiLocale } from '@/lib/tx';
import { pctText } from '@/lib/format';

type Count = { name: string; n: number };
export type HourCell = { dow: number; hour: number; n: number };

export const num = (n: number) => n.toLocaleString(uiLocale());
export const share = (n: number, total: number) => pctText(num(Math.round((n / Math.max(1, total)) * 1000) / 10));
export const time = (s: number | null) => (s === null ? '—' : s < 60 ? tx('{n} s', { n: Math.round(s) }) : tx('{m} min {s} s', { m: Math.floor(s / 60), s: Math.round(s % 60) }));

/** Named counts with a proportion bar. */
export function Rows({ rows }: { rows: { label: string; n: number; note?: string }[] }) {
  if (!rows.length) return <Empty compact title={tx('No visits yet')} />;
  const max = Math.max(...rows.map((r) => r.n));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="text-[13px]">
          <p className="mb-1 flex justify-between gap-3"><span className="min-w-0 truncate" title={r.label}>{r.label}</span><span className="shrink-0 tabular-nums">{r.note && <span className="me-2 text-muted">{r.note}</span>}<b>{num(r.n)}</b></span></p>
          <Bar value={r.n} max={max} h={4} />
        </li>
      ))}
    </ul>
  );
}

/** One column per day. */
export function Days({ rows }: { rows: { day: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
  return (
    <div>
      <div className="flex h-32 items-end gap-px">
        {rows.map((r) => <span key={r.day} title={`${label(r.day)}: ${num(r.n)}`} className="min-w-0 flex-1 rounded-sm bg-gold" style={{ height: `${r.n ? Math.max(3, (r.n / max) * 100) : 1}%` }} />)}
      </div>
      {rows.length > 1 && <p className="mt-1 flex justify-between text-[11px] text-muted"><span>{label(rows[0].day)}</span><span>{label(rows[rows.length - 1].day)}</span></p>}
    </div>
  );
}

/** Views by weekday and hour (Istanbul time). */
export function HourMap({ cells }: { cells: HourCell[] }) {
  if (!cells.length) return <Empty compact title={tx('No visits yet')} />;
  const max = Math.max(...cells.map((c) => c.n));
  const at = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c.n]));
  // 1 January 2024 was a Monday.
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i, 12)).toLocaleDateString(uiLocale(), { weekday: 'short' }));
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px] space-y-1 text-[10px] text-muted">
        {days.map((d, i) => (
          <div key={d} className="grid grid-cols-[36px_repeat(24,minmax(0,1fr))] items-center gap-1">
            <span>{d}</span>
            {Array.from({ length: 24 }, (_, h) => {
              const n = at.get(`${i + 1}-${h}`) ?? 0;
              return <span key={h} title={`${d} ${h}:00 · ${num(n)}`} className={`h-4 rounded-sm ${n ? 'bg-gold' : 'bg-surface-2'}`} style={n ? { opacity: 0.25 + (0.75 * n) / max } : undefined} />;
            })}
          </div>
        ))}
        <div className="grid grid-cols-[36px_repeat(24,minmax(0,1fr))] gap-1"><span />{Array.from({ length: 24 }, (_, h) => <span key={h}>{h % 3 === 0 ? h : ''}</span>)}</div>
      </div>
    </div>
  );
}

