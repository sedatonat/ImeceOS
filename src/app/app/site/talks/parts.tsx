import { dayDiff } from '@/lib/claims';
import { fmtDay } from '@/lib/format';
import { WEATHER_TAG, type Advice } from '@/lib/site-day';
import { tx } from '@/lib/tx';

/** Why this topic is proposed today, in plain words. */
export const why = (a: Advice, today: string) => [a.permits > 0 && tx('{n} open work permits', { n: a.permits }), a.events > 0 && tx('{n} incidents in two weeks', { n: a.events }), a.weather && WEATHER_TAG[a.weather], !a.permits && !a.events && !a.weather && (!a.last_on ? tx('never told here') : dayDiff(a.last_on, today) > 30 ? tx('not told for a month') : tx('last told on {d}', { d: fmtDay(a.last_on) }))].filter(Boolean).join(' · ');
/** One square per week: filled = the crew heard a talk. */
export const Weeks = ({ list }: { list: number[] }) => (
  <span className="inline-flex gap-1" role="img" aria-label={tx('Talks in the last {n} weeks: {l}', { n: list.length, l: list.join(', ') })}>{list.map((n, i) => <span key={i} title={i === list.length - 1 ? tx('this week: {n}', { n }) : tx('{w} weeks ago: {n}', { w: list.length - 1 - i, n })} className={`h-[18px] w-[18px] rounded-sm text-center text-[10px] leading-[18px] ${n ? 'bg-ok text-canvas' : 'track'}`}>{n > 1 ? n : ''}</span>)}</span>
);
