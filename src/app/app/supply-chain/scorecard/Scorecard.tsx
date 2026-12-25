'use client';
import Link from 'next/link';
import { useState } from 'react';
import { PageTitle } from '../PageTitle';
import { useUrlState } from '../parts';
import { saveScoreTarget } from './actions';
import { Empty, Pill, Section, type Tone } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { health, monthName, percent, type Direction, type Health } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';

export type Worst = { label: string; value: string; href?: string };
export type Metric = { code: string; group: 'Procurement' | 'Logistics' | 'WMS'; name: string; period: string; value: number | null; unit: '%' | 'd'; dir: Direction; scale: number; target: number; alarm: number; worst: Worst[] };
type Month = { month: string; n: number; otif: number };

const TONE: Record<Health, Tone> = { good: 'ok', near: 'warn', alarm: 'danger', none: 'muted' };
const show = (m: Pick<Metric, 'unit'>, v: number | null) => (v === null ? '—' : m.unit === '%' ? percent(v, Math.abs(v) < 10 && v % 1 ? 1 : 0) : tx('{n} days', { n: fmtNum(v, 0) }));

/** Bullet bar: today's value, the target line and the alarm zone on one scale. */
function Bullet({ m }: { m: Metric }) {
  const x = (v: number) => Math.min(100, Math.max(0, (v / m.scale) * 100));
  return (
    <span aria-hidden className="track relative block h-[26px] overflow-hidden rounded-md">
      <span className="absolute inset-y-0 bg-danger/20" style={m.dir === 'higher' ? { insetInlineStart: 0, width: `${x(m.alarm)}%` } : { insetInlineStart: `${x(m.alarm)}%`, insetInlineEnd: 0 }} />
      {m.value !== null && <span className="absolute start-0 top-2 h-2.5 rounded-e-sm bg-ink" style={{ width: `${x(m.value)}%` }} />}
      <span className="absolute inset-y-[3px] w-[3px] bg-ok" style={{ insetInlineStart: `calc(${x(m.target)}% - 2px)` }} />
    </span>
  );
}

function Trend({ months, target, month }: { months: Month[]; target: number; month: string }) {
  const [at, setAt] = useState(months.length - 1);
  if (months.length < 2) return <Empty compact />;
  const W = 420, H = 170, L = 34, B = 26, x = (i: number) => L + 8 + (i * (W - L - 20)) / (months.length - 1), y = (v: number) => 8 + (1 - v / 100) * (H - B - 8), sel = months[Math.min(at, months.length - 1)];
  return (
    <>
      <p className="text-[13px]"><b className="font-semibold">{percent(sel.otif, 1)}</b> <span className="text-muted">{monthName(sel.month, 'long')} {sel.month.slice(0, 4)}, {tx('{n} deliveries', { n: fmtNum(sel.n) })}{sel.month === month && ` · ${tx('month not finished')}`}</span></p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-[560px]" role="img" aria-label={tx('Delivered in full and on time, by month')} onPointerLeave={() => setAt(months.length - 1)}>
        {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} className="stroke-border" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" className="fill-muted">{v}</text></g>)}
        <line x1={L} x2={W} y1={y(target)} y2={y(target)} className="stroke-ok" strokeWidth="2" />
        <polyline fill="none" className="stroke-gold" strokeWidth="2.5" strokeLinejoin="round" points={months.map((m, i) => `${x(i)},${y(m.otif)}`).join(' ')} />
        {months.map((m, i) => (
          <g key={m.month} onPointerEnter={() => setAt(i)}>
            <rect x={x(i) - 14} y={0} width={28} height={H} fill="transparent" />
            {i === at && <circle cx={x(i)} cy={y(m.otif)} r="4.5" className="fill-gold stroke-surface" strokeWidth="2" />}
            {i % 2 === 0 && <text x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" className="fill-muted">{monthName(m.month)}</text>}
          </g>))}
      </svg>
    </>
  );
}

export default function Scorecard({ metrics, months, month, canEdit }: { metrics: Metric[]; months: Month[]; month: string; canEdit: boolean }) {
  const [code, setCode] = useUrlState('kpi', 'OTIF');
  const sel = metrics.find((m) => m.code === code) ?? metrics[0];
  const state = (m: Metric) => health(m.value, m.target, m.alarm, m.dir);
  const label: Record<Health, string> = { good: tx('on target'), near: tx('near target'), alarm: tx('alarm'), none: tx('no data') };
  const alarms = metrics.filter((m) => state(m) === 'alarm').length;
  return (
    <div>
      <PageTitle title={tx('Scorecard')} sub={tx('{n} of {m} measures are in the alarm zone', { n: alarms, m: metrics.length })} />
      <div className="grid items-start gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(320px,1fr)]">
        <section className="card overflow-hidden pb-3" aria-label={tx('Measures')}>
          {(['Procurement', 'Logistics', 'WMS'] as const).map((g) => (
            <div key={g}>
              <h2 className="px-4 pb-1 pt-4 text-[15px] font-semibold">{g === 'WMS' ? g : tx(g)}</h2>
              {metrics.filter((m) => m.group === g).map((m) => (
                <button key={m.code} type="button" onClick={() => setCode(m.code)} aria-pressed={m === sel} className={`grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-2 px-4 py-2.5 text-start text-[13px] md:grid-cols-[minmax(170px,250px)_minmax(0,1fr)_74px_92px] ${m === sel ? 'pressed' : 'hover:bg-surface-2/60'}`}>
                  <span><span className="block font-medium leading-snug">{m.name}</span><span className="block text-[12px] text-muted">{m.period}</span></span>
                  <span className="order-last col-span-3 md:order-none md:col-span-1"><Bullet m={m} /></span>
                  <span className="text-end text-[16px] font-semibold tabular-nums">{show(m, m.value)}</span>
                  <span className="text-end"><Pill tone={TONE[state(m)]}>{label[state(m)]}</Pill></span>
                </button>))}
            </div>))}
          <p className="flex flex-wrap gap-x-5 gap-y-1 px-4 pt-4 text-[12px] text-muted">
            <span className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-4 rounded-sm bg-ink" />{tx('Now')}</span>
            <span className="flex items-center gap-1.5"><span aria-hidden className="h-3.5 w-[3px] bg-ok" />{tx('Target')}</span>
            <span className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-4 rounded-sm bg-danger/20" />{tx('Alarm zone')}</span>
          </p>
        </section>

        <div className="min-w-0 space-y-5">
          <Section title={sel.name} sub={tx('What pulls it down the most')} pad={false}>
            <ul className="divide-y divide-border/60">
              {sel.worst.map((w, i) => {
                const row = <><span className="min-w-0 flex-1">{w.label}</span><span className="shrink-0 font-medium tabular-nums">{w.value}</span></>;
                return <li key={i}>{w.href ? <Link href={w.href} className="flex gap-4 px-4 py-2.5 text-[13px] hover:bg-surface-2/60">{row}</Link> : <div className="flex gap-4 px-4 py-2.5 text-[13px]">{row}</div>}</li>;
              })}
            </ul>
            {!sel.worst.length && <Empty compact title={tx('Nothing to show')} />}
          </Section>
          <Section title={tx('Target')} sub={sel.dir === 'higher' ? tx('Higher is better') : tx('Lower is better')}>
            {canEdit ? (
              <form key={`${sel.code}${sel.target}${sel.alarm}`} action={saveScoreTarget} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="code" value={sel.code} /><input type="hidden" name="direction" value={sel.dir} />
                <label className="w-28 text-[12px] text-muted">{tx('Target')}<input name="target" inputMode="decimal" defaultValue={numberInput(sel.target)} required className="input mt-1" /></label>
                <label className="w-28 text-[12px] text-muted">{tx('Alarm value')}<input name="alarm" inputMode="decimal" defaultValue={numberInput(sel.alarm)} required className="input mt-1" /></label>
                <button className="btn-gold">{tx('Save')}</button>
              </form>
            ) : <p className="text-[13px]">{tx('Target {t}, alarm {a}', { t: show(sel, sel.target), a: show(sel, sel.alarm) })}</p>}
          </Section>
          <Section title={tx('Delivered in full and on time, by month')}><Trend months={months} month={month} target={metrics.find((m) => m.code === 'OTIF')!.target} /></Section>
        </div>
      </div>
    </div>
  );
}
