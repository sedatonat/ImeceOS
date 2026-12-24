'use client';
import { useState } from 'react';
import { fmtDay, fmtNum } from '@/lib/format';
import { restDays, saysDelay } from '@/lib/claims';
import { tx, uiLocale } from '@/lib/tx';

export type SiteDay = { day: string; report_id: string | null; weather: string | null; stopped: number | null; delays: string | null; work: string | null; people: number | null; standby: number | null; letters: number };
const shade = (h: number) => (h >= 8 ? 'bg-danger' : h >= 4 ? 'bg-danger/70' : h > 0 ? 'bg-warn' : 'bg-surface-2');
const month = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(uiLocale(), { month: 'short', year: '2-digit', timeZone: 'UTC' });
/** What a day puts into the file: the words of the daily report, not a new text. */
const label = (d: SiteDay) => [tx('Daily report'), d.stopped ? tx('{n} hours stopped', { n: fmtNum(d.stopped, 1) }) : '', d.weather, saysDelay(d.delays) ? d.delays : ''].filter(Boolean).join(' · ');

/** The site record of the event, month by month; days with a trace can be ticked into the claim file. */
export default function DayPicker({ id, days, have, can, action }: { id: string; days: SiteDay[]; have: string[]; can: boolean; action: (f: FormData) => void }) {
  const [on, setOn] = useState<Set<string>>(new Set()), kept = new Set(have);
  const trace = days.filter((d) => d.report_id && (Number(d.stopped) > 0 || saysDelay(d.delays))), free = trace.filter((d) => !kept.has(d.report_id!));
  const rest = restDays(days), off = (d: SiteDay) => !d.report_id && rest.has(new Date(`${d.day}T12:00:00Z`).getUTCDay());
  const months = Array.from(new Set(days.map((d) => d.day.slice(0, 7)))), by = new Map(days.map((d) => [d.day, d]));
  const flip = (r: string) => setOn((s) => { const n = new Set(s); if (!n.delete(r)) n.add(r); return n; });
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto"><div className="min-w-[620px] space-y-1 p-0.5">
        {months.map((m) => (
          <div key={m} className="grid grid-cols-[56px_repeat(31,minmax(0,1fr))] items-center gap-[3px]">
            <span className="text-[11px] text-muted">{month(m)}</span>
            {Array.from({ length: 31 }, (_, i) => {
              const d = by.get(`${m}-${String(i + 1).padStart(2, '0')}`), h = Number(d?.stopped ?? 0), mark = !!d?.report_id && (kept.has(d.report_id) || on.has(d.report_id));
              return <span key={i} title={d ? `${fmtDay(d.day)}${d.report_id ? ` · ${label(d)}` : ` · ${off(d) ? tx('weekly rest day') : tx('no daily report')}`}` : undefined} className={`h-4 rounded-[3px] ${!d ? 'opacity-0' : off(d) ? '' : !d.report_id ? 'border border-dashed border-border' : shade(h)} ${mark ? 'outline outline-2 outline-ink' : ''}`} />;
            })}
          </div>))}
      </div></div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
        {([['bg-surface-2', tx('worked')], ['bg-warn', tx('short stop')], ['bg-danger', tx('stopped most of the day')]] as const).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-[3px] ${c}`} />{l}</span>)}
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-border" />{tx('no daily report')}</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] outline outline-2 outline-ink" />{tx('in the file')}</span>
      </p>
      {trace.length > 0 && (
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          {free.filter((d) => on.has(d.report_id!)).map((d) => <input key={d.report_id} type="hidden" name="day" value={`${d.report_id}|${d.day}|${label(d)}`} />)}
          <div className="max-h-[340px] overflow-auto rounded-lg border border-border"><table className="tbl min-w-full">
            <thead className="sticky top-0 bg-surface"><tr><th /><th>{tx('Day')}</th><th>{tx('What the daily report says')}</th><th className="num">{tx('Stopped')}</th><th className="num">{tx('People on site')}</th><th className="num">{tx('Machines waiting (hours)')}</th></tr></thead>
            <tbody>{trace.map((d) => { const r = d.report_id!, inFile = kept.has(r); return (
              <tr key={r} onClick={() => can && !inFile && flip(r)} className={can && !inFile ? 'cursor-pointer' : ''}>
                <td>{inFile ? <span className="text-ok" title={tx('in the file')}>✓</span> : can && <input type="checkbox" checked={on.has(r)} onChange={() => flip(r)} onClick={(e) => e.stopPropagation()} aria-label={fmtDay(d.day)} />}</td>
                <td className="whitespace-nowrap">{fmtDay(d.day)}</td><td className="text-[13px]">{[d.weather, d.delays].filter(Boolean).join(' · ') || '—'}</td>
                <td className="num">{d.stopped ? tx('{n} h', { n: fmtNum(d.stopped, 1) }) : '—'}</td><td className="num">{fmtNum(d.people, 0)}</td><td className="num">{fmtNum(d.standby, 1)}</td>
              </tr>); })}</tbody>
          </table></div>
          {can && free.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className="btn-ghost" onClick={() => setOn(new Set(free.filter((d) => Number(d.stopped) > 0).map((d) => d.report_id!)))}>{tx('Tick all days with a stop')}</button>
              <button className="btn-gold" disabled={!on.size}>{tx('Put {n} days into the file', { n: on.size })}</button>
            </div>)}
        </form>)}
    </div>
  );
}
