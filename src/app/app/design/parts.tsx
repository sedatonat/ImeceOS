import Link from 'next/link';
import { Pill } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { PLACE_NAME, PLACE_TONE, STEP_NAME, stepsOf, waitingDays, type Doc } from '@/lib/design';
import { fmtDay } from '@/lib/format';
import { tx } from '@/lib/tx';
import { Left } from '../contracts/parts';

/** How far a document is: one mark per step, filled when it is behind us. */
export function Steps({ d }: { d: Pick<Doc, 'stage' | 'last_stage' | 'place'> }) {
  const n = stepsOf(d);
  return <span role="img" aria-label={`${d.stage} / ${n}`} className="flex items-center gap-1">{STEP_NAME.slice(0, n).map((l, i) => <span key={l} title={l} className={`h-1.5 w-6 rounded-full ${i < d.stage ? 'bg-ok' : i === d.stage && d.place !== 'done' ? 'bg-gold' : 'track'}`} />)}</span>;
}
/** One line in words: what the document waits for. */
export const next = (d: Doc) => (d.place === 'done' ? PLACE_NAME.done : STEP_NAME[Math.min(d.stage, stepsOf(d) - 1)]);

export function DocRow({ d, href, today, disc, person, job }: { d: Doc; href: string; today: string; disc: string; person: string; job?: string }) {
  const wait = waitingDays(d, today);
  return (
    <tr className="group">
      <td><Link href={href} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{d.title}</span><span className="block text-[12px] text-muted"><span className="code">{d.number}</span>{d.cur_rev && d.stage > 0 && <> · {tx('Rev {r}', { r: d.cur_rev })}</>}<span className="lg:hidden"> · {disc}</span>{job && <> · {job}</>}</span></Link>
        <span className="mt-1 flex flex-wrap items-center gap-2 md:hidden"><Pill tone={PLACE_TONE[d.place]}>{PLACE_NAME[d.place]}</Pill>{d.place !== 'done' && d.next_on && <Left days={dayDiff(today, d.next_on)} />}</span></td>
      <td className="hidden lg:table-cell">{disc}</td>
      <td className="hidden md:table-cell"><Steps d={d} /><span className={`mt-1 block text-[12px] ${d.place === 'revise' ? 'text-danger' : 'text-muted'}`}>{PLACE_NAME[d.place]}{(d.place === 'review' || d.place === 'revise') && wait > 0 && <> · {tx('{n} days', { n: wait })}</>}</span></td>
      <td className="hidden md:table-cell">{d.place === 'done' ? <span className="text-muted">{fmtDay(d.last_stage === 'site' ? d.site_done : d.approval_done)}</span> : d.next_on ? <><span className="block whitespace-nowrap">{next(d)}</span><span className="mt-1 flex items-center gap-2 whitespace-nowrap text-[12px] text-muted">{fmtDay(d.next_on)}<Left days={dayDiff(today, d.next_on)} /></span></> : <span className="text-muted">{tx('No day yet')}</span>}</td>
      <td className="hidden xl:table-cell">{d.work_on && d.place !== 'done' ? <><span className={`block ${d.work_on <= today ? 'text-danger' : ''}`}>{fmtDay(d.work_on)}</span><span className="block text-[12px] text-muted">{tx('{n} works', { n: d.works })}</span></> : <span className="text-muted">—</span>}</td>
      <td className="hidden lg:table-cell">{person}</td>
    </tr>);
}
export const DocHead = () => <thead><tr><th>{tx('Drawing')}</th><th className="hidden lg:table-cell">{tx('Discipline')}</th><th className="hidden md:table-cell">{tx('Where it is')}</th><th className="hidden md:table-cell">{tx('Next step')}</th><th className="hidden xl:table-cell">{tx('A work needs it on')}</th><th className="hidden lg:table-cell">{tx('In charge')}</th></tr></thead>;
