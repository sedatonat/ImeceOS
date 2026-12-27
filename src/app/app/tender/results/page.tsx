import Link from 'next/link';
import { Percent, Ruler, Target, Trophy } from 'lucide-react';
import { Empty, Pill, Section, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { rateFn } from '@/lib/cost';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { gapOf, KIND_NAME, median, REASON, scoreOf, STAGE_NAME, STAGE_TONE, WORK_NAME, winBy, type Tender, type Won } from '@/lib/tender';
import { loadTenders, tenderRights } from '@/lib/tender-server';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, uiLocale } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { short } from '../parts';
import { istDay } from '@/lib/day';

const Rows = ({ list, name, value }: { list: Won[]; name: (k: string) => string; value?: boolean }) => (
  <ul className="space-y-2.5">{list.map((w) => (
    <li key={w.key} className="text-[13px]"><span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate">{name(w.key)}</span><span className="shrink-0 tabular-nums text-muted">{tx('{a} of {b}', { a: w.won, b: w.bids })} · <b className="font-semibold text-ink">{pctText(w.pct)}</b></span></span>
      <span className="track mt-1 block h-2 overflow-hidden rounded-full"><span className={`block h-full rounded-full ${w.pct >= 40 ? 'bg-ok' : w.pct >= 20 ? 'bg-gold' : 'bg-danger'}`} style={{ width: `${Math.max(2, w.pct)}%` }} /></span>
      {value && !!w.value && <span className="mt-0.5 block text-[11px] text-muted">{tx('worth about {v}', { v: short(w.value, 'TRY') })}</span>}</li>))}</ul>
);

/** Closed tenders: where we win, why we lose, how far the price was, and what was learned. */
export default async function Results(props: { searchParams: Promise<{ all?: string; y?: string; f?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const [all, can, rate] = await Promise.all([loadTenders(supabase), tenderRights(supabase), rateFn(supabase)]);
  if (!can.sees) return <div><PageTitle title={tx('Results')} /><div className="p-4 sm:p-6"><div className="card"><Empty title={tx('This page requires price permission')} text={tx('Because it contains bid amounts, it is closed to those without the “See prices and amounts” permission.')} /></div></div></div>;
  const day = (t: Tender) => t.result_on ?? t.decided_on ?? t.due_date ?? istDay(t.created_at), closed = all.filter((t) => ['won', 'lost', 'declined'].includes(t.stage)).sort((a, b) => day(b).localeCompare(day(a)));
  const years = [...new Set(closed.map((t) => day(t).slice(0, 4)))].sort().reverse(), y = years.includes(searchParams.y ?? '') ? searchParams.y! : '';
  const list = closed.filter((t) => !y || day(t).startsWith(y)), won = list.filter((t) => t.stage === 'won'), lost = list.filter((t) => t.stage === 'lost'), left = list.filter((t) => t.stage === 'declined'), bids = won.length + lost.length;
  const inTry = (t: Tender) => Number(t.amount ?? 0) * rate(t.currency), valueWon = won.reduce((a, t) => a + inTry(t), 0), valueAll = valueWon + lost.reduce((a, t) => a + inTry(t), 0);
  const gaps = lost.filter((t) => t.reason === 'price' || !t.reason).map(gapOf).filter((g): g is number => g !== null && g > 0), gap = median(gaps), near = gaps.filter((g) => g <= 5).length;
  const avg = (xs: Tender[]) => { const v = xs.map((t) => scoreOf(t.scores).value).filter((x): x is number => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const size = (t: Tender) => { const v = inTry(t); return v < 1e9 ? '1' : v < 4e9 ? '2' : v < 1e10 ? '3' : '4'; }, SIZE: Record<string, string> = { 1: tx('Below 1 billion TRY'), 2: tx('1 to 4 billion TRY'), 3: tx('4 to 10 billion TRY'), 4: tx('Above 10 billion TRY') };
  const countries = new Intl.DisplayNames([uiLocale()], { type: 'region' }), country = (c: string) => (/^[A-Z]{2}$/.test(c) ? countries.of(c) ?? c : c);
  const reasons = Object.keys(REASON).map((k) => ({ k, n: lost.filter((t) => (t.reason ?? 'other') === k).length })).filter((r) => r.n).sort((a, b) => b.n - a.n), lessons = list.filter((t) => t.lesson);
  const f = searchParams.f === 'won' || searchParams.f === 'lost' || searchParams.f === 'declined' ? searchParams.f : '', shown = f ? list.filter((t) => t.stage === f) : list, href = (o: Record<string, string>) => { const u = new URLSearchParams({ ...(y ? { y } : {}), ...(f ? { f } : {}), ...o }); [...u].forEach(([k, v]) => !v && u.delete(k)); return `/app/tender/results?${u}`; };
  const scoreWon = avg(won), scoreLost = avg(lost);
  return (
    <div>
      <PageTitle title={tx('Results')} sub={tx('Where we win, why we lose, and how far the price was')}>
        <div className="flex flex-wrap gap-1.5">{['', ...years].map((k) => <Link key={k} href={href({ y: k })} scroll={false} className={k === y ? 'btn-gold' : 'btn-ghost'}>{k || tx('All years')}</Link>)}</div>
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Bids won')} value={bids ? tx('{n}%', { n: Math.round((won.length / bids) * 100) }) : '—'} icon={Trophy} sub={tx('{a} of {b} bids', { a: won.length, b: bids })} />
          <Stat label={tx('Won by value')} value={valueAll ? tx('{n}%', { n: Math.round((valueWon / valueAll) * 100) }) : '—'} icon={Percent} sub={tx('about {v}', { v: short(valueWon, 'TRY') })} />
          <Stat label={tx('Above the winner')} value={gap === null ? '—' : tx('{n}%', { n: fmtNum(gap, 1) })} icon={Ruler} sub={gap === null ? tx('The winning price is not entered') : tx('middle value of bids lost on price; {n} of them within 5%', { n: near })} />
          <Stat label={tx('Score of won and lost bids')} value={scoreWon === null ? '—' : `${fmtNum(scoreWon, 0)} / ${scoreLost === null ? '—' : fmtNum(scoreLost, 0)}`} icon={Target} sub={scoreWon !== null && scoreLost !== null ? (scoreWon - scoreLost >= 8 ? tx('The eight questions tell them apart') : tx('The questions do not tell them apart yet')) : tx('Score the leads before deciding')} />
        </StatGrid>
        {!bids ? <div className="card"><Empty title={tx('No result yet')} text={tx('When a bid is won or lost, enter the result on its page; the pictures here draw themselves.')} /></div> : <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4">
            <Section title={tx('By kind of work')}><Rows list={winBy(list, (t) => t.work_type, inTry)} name={(k) => WORK_NAME[k] ?? tx('Not entered')} value /></Section>
            <Section title={tx('By the way it came')}><Rows list={winBy(list, (t) => t.kind, inTry)} name={(k) => KIND_NAME[k] ?? tx('Not entered')} /></Section>
            <Section title={tx('By country')}><Rows list={winBy(list, (t) => t.country, inTry).slice(0, 8)} name={(k) => (k === '—' ? tx('Not entered') : country(k))} /></Section>
            <Section title={tx('By size')}><Rows list={winBy(list, size, inTry).sort((a, b) => a.key.localeCompare(b.key))} name={(k) => SIZE[k]} /></Section>
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <Section title={tx('Why we lost')} n={lost.length}>
              <ul className="space-y-2.5">{reasons.map((r) => <li key={r.k} className="grid grid-cols-[150px_1fr_32px] items-center gap-3 text-[13px]"><span className="truncate">{REASON[r.k]}</span><span className="track block h-3 overflow-hidden rounded-full"><span className="block h-full rounded-full bg-danger/80" style={{ width: `${(r.n / reasons[0].n) * 100}%` }} /></span><span className="text-end tabular-nums">{r.n}</span></li>)}</ul>
              {!reasons.length && <p className="text-[13px] text-muted">{tx('No lost bid in this period.')}</p>}
              {!!left.length && <p className="mt-4 border-t border-border pt-3 text-[12px] text-muted">{tx('We looked at {n} more and did not bid; they are not counted as lost.', { n: left.length })}</p>}
            </Section>
            <Section title={tx('What we learned')} n={lessons.length} pad={false}>
              {lessons.length ? <ul className="max-h-[320px] divide-y divide-border/60 overflow-auto">{lessons.map((t) => <li key={t.id} className="px-4 py-2.5 text-[13px]"><Link href={`/app/tender/${t.id}`} className="font-medium hover:text-gold">{t.title}</Link><span className="ms-2 text-[11px] text-muted">{STAGE_NAME[t.stage]} · {fmtDay(day(t))}</span><p className="mt-0.5 text-muted">{t.lesson}</p></li>)}</ul>
                : <Empty compact title={tx('Nothing written yet')} text={tx('One sentence after each result is enough.')} />}
            </Section>
          </div>
        </>}
        <StatusTabs cur={f} href={(k) => href({ f: k })} tabs={[{ k: '', l: tx('All'), n: list.length }, { k: 'won', l: STAGE_NAME.won, n: won.length }, { k: 'lost', l: STAGE_NAME.lost, n: lost.length }, { k: 'declined', l: STAGE_NAME.declined, n: left.length }]} />
        <section className="card overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('Date')}</th><th>{tx('Tender')}</th><th>{tx('State')}</th><th className="num">{tx('Our offer')}</th><th className="num">{tx('Winner')}</th><th className="num">{tx('Difference')}</th><th className="num">{tx('Our place')}</th><th>{tx('Reason')}</th></tr></thead>
          <tbody>{firstRows(shown, searchParams).map((t) => { const g = gapOf(t); return (
            <tr key={t.id}><td className="whitespace-nowrap">{fmtDay(day(t))}</td><td className="min-w-[220px]"><Link href={`/app/tender/${t.id}`} className="font-medium hover:text-gold">{t.title}</Link><span className="block text-[11px] text-muted">{t.client}</span></td><td><Pill tone={STAGE_TONE[t.stage]}>{STAGE_NAME[t.stage]}</Pill></td>
              <td className="num whitespace-nowrap">{short(t.amount, t.currency)}</td><td className="num whitespace-nowrap">{t.winner_amount ? short(t.winner_amount, t.currency) : '—'}</td><td className="num">{g === null ? '—' : tx('{n}%', { n: fmtNum(g, 1) })}</td><td className="num">{t.our_rank ? `${t.our_rank}/${t.bidders ?? '?'}` : '—'}</td><td className="text-[12px] text-muted">{t.stage === 'lost' ? t.lost_reason : t.stage === 'declined' ? t.decision_note : ''}</td></tr>); })}</tbody></table><MoreRows of={shown.length} /></section>
      </div>
    </div>
  );
}
