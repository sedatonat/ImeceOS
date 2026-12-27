import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, BadgeCheck, Banknote, Boxes, Building2, CircleSlash, Coins, FolderKanban, Hourglass, TrendingDown, Users } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import { Empty, Pill, SDot, Section, SidePanel, Stat, StatGrid, type Tone } from '@/components/ui';
import { fmtDay } from '@/lib/format';
import { CHECK_FIX, CHECK_TITLE, CHECK_WHY, WEIGHT, checkList, findingText, type Area, type Weight } from '@/lib/health';
import { loadHealth } from '@/lib/oversight-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { leaveOut } from './actions';

const ICON: Record<Area, any> = { people: Users, vendors: Building2, materials: Boxes, projects: FolderKanban, books: Coins }, TONE: Record<Weight, Tone> = { stop: 'danger', money: 'warn', slow: 'muted' };
const HOME = '/app/master-data/health';

/** Data health: the holes in the master data that stop work without a word, with the place where each is closed. */
export default async function DataHealth(props: { searchParams: Promise<{ k?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), [rights, state] = await Promise.all([loadRights(supabase, 'anaveri'), loadHealth(supabase)]), sees = rights.has('anaveri.health.view'), manage = rights.has('anaveri.health.change');
  if (!sees) return <div><PageTitle title={tx('Data health')} sub={tx('Holes in the master data that stop work without a word')} /><div className="p-4 sm:p-6"><Empty title={tx('This page is for the people who keep the master data.')} /></div></div>;
  const list = checkList(state), open = list.filter((c) => c.n > 0), clean = list.filter((c) => c.n === 0), of = (w: Weight) => open.filter((c) => c.weight === w), sum = (w: Weight) => of(w).reduce((a, c) => a + c.n, 0), sel = list.find((c) => c.key === sp.k) ?? null;
  const now = list.reduce((a, c) => a + c.n, 0), before = state.since ? list.reduce((a, c) => a + c.n - (c.change ?? 0), 0) : null, fewer = before === null ? null : before - now;
  const kinds = (w: Weight) => (of(w).length ? tx('checks with a finding: {n}', { n: of(w).length }) : tx('nothing found'));
  return (
    <div>
      <PageTitle title={tx('Data health')} sub={tx('Holes in the master data that stop work without a word. Each line says what it costs and leads to the place where it is repaired.')}><Link href="/app/master-data/bulk" className="btn-ghost">{tx('Repair many at once from Excel')}</Link></PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={WEIGHT.stop} value={sum('stop')} icon={CircleSlash} tone={sum('stop') ? 'danger' : 'ok'} sub={kinds('stop')} />
          <Stat label={WEIGHT.money} value={sum('money')} icon={Banknote} tone={sum('money') ? 'warn' : 'ok'} sub={kinds('money')} />
          <Stat label={WEIGHT.slow} value={sum('slow')} icon={Hourglass} sub={kinds('slow')} />
          <Stat label={tx('Repaired in a month')} value={fewer === null ? '—' : fewer > 0 ? fewer : 0} icon={TrendingDown} tone={fewer !== null && fewer < 0 ? 'warn' : undefined} sub={fewer === null ? tx('the first count is made tonight') : fewer < 0 ? tx('{n} more than on {d}', { n: -fewer, d: fmtDay(state.since) }) : tx('fewer than on {d}', { d: fmtDay(state.since) })} />
        </StatGrid>

        <Section title={tx('What to repair')} n={open.length} sub={tx('Most damaging first')} pad={false}>
          {!open.length ? <Empty title={tx('No hole found')} text={tx('The list is counted again every night.')} /> : <ul className="divide-y divide-border/60">{open.map((c) => { const Icon = ICON[c.area]; return (
            <li key={c.key}><Link href={`${HOME}?k=${c.key}`} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 sm:grid-cols-[minmax(0,1fr)_170px_90px_64px] ${sel?.key === c.key ? 'bg-gold/10' : ''}`}>
              <span className="flex min-w-0 items-center gap-3"><Icon size={16} className="shrink-0 text-muted" aria-hidden /><span className="min-w-0"><b className="block truncate font-medium">{CHECK_TITLE[c.key]}</b><span className="block text-[12px] text-muted sm:truncate">{CHECK_WHY[c.key]}</span></span></span>
              <span className="hidden sm:block"><Pill tone={TONE[c.weight]}>{WEIGHT[c.weight]}</Pill></span>
              <span className="hidden text-end text-[12px] sm:block">{!c.change ? <span className="text-muted">{c.change === null ? '' : tx('no change')}</span> : <span className={`inline-flex items-center gap-1 ${c.change > 0 ? 'text-danger' : 'text-ok'}`} title={tx('against {d}', { d: fmtDay(state.since) })}>{c.change > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{Math.abs(c.change)}</span>}</span>
              <span className="text-end text-lg font-semibold tabular-nums">{c.n}</span></Link></li>); })}</ul>}
          {clean.length > 0 && <details className="border-t border-border/60"><summary className="cursor-pointer px-4 py-2.5 text-[13px] font-medium">{tx('{n} checks found nothing', { n: clean.length })}</summary>
            <ul className="grid grid-cols-1 gap-x-6 border-t border-border/60 px-4 py-2 sm:grid-cols-2">{clean.map((c) => <li key={c.key} className="flex items-center gap-2 py-1 text-[13px]"><BadgeCheck size={14} className="shrink-0 text-ok" />{c.out.length ? <Link href={`${HOME}?k=${c.key}`} scroll={false} className="hover:underline">{CHECK_TITLE[c.key]} · {tx('{n} left out', { n: c.out.length })}</Link> : CHECK_TITLE[c.key]}</li>)}</ul></details>}
        </Section>
      </div>

      {sel && <SidePanel wide title={CHECK_TITLE[sel.key]} sub={CHECK_WHY[sel.key]} close={HOME}>
        <div className="space-y-5">
          <p className="rounded-lg border border-border bg-surface-2/50 px-3 py-2 text-[13px]">{CHECK_FIX[sel.key]}</p>
          <Section title={tx('Found')} n={sel.n} pad={false}>
            {!sel.rows.length ? <Empty title={tx('Nothing left to repair here')} /> : <ul className="divide-y divide-border/60">{sel.rows.map((r) => <li key={r.ref} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[13px]">
              <span className="min-w-0 flex-1 basis-48"><span className="block truncate font-medium">{r.label}</span><span className="block text-[12px] text-muted">{findingText(sel.key, r.a)}</span></span>
              <span className="flex items-center gap-2"><Link href={r.href} className="btn-ghost !px-3 !py-1.5 text-[12px]">{tx('Repair')}</Link>
                {manage && <form action={leaveOut}><input type="hidden" name="key" value={sel.key} /><input type="hidden" name="ref" value={r.ref} /><input type="hidden" name="back" value={`${HOME}?k=${sel.key}`} /><ConfirmButton className="px-1 text-[12px] text-muted hover:text-ink" title={tx('Is it right as it is?')} message={r.label} confirmLabel={tx('Take it off the list')} reason={{ name: 'note', label: tx('Why is it right?'), required: true }}>{tx('Right as it is')}</ConfirmButton></form>}</span></li>)}</ul>}
            {sel.n > sel.rows.length && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The first {n} are shown.', { n: sel.rows.length })}</p>}
          </Section>
          {sel.out.length > 0 && <Section title={tx('Right as it is')} n={sel.out.length} pad={false}><ul className="divide-y divide-border/60">{sel.out.map((r) => <li key={r.ref} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[13px]"><SDot tone="muted" /><span className="min-w-0 flex-1 basis-48"><span className="block truncate">{r.label}</span><span className="block text-[12px] text-muted">{r.note}</span></span>
            {manage && <form action={leaveOut}><input type="hidden" name="key" value={sel.key} /><input type="hidden" name="ref" value={r.ref} /><input type="hidden" name="step" value="back" /><input type="hidden" name="back" value={`${HOME}?k=${sel.key}`} /><button className="px-1 text-[12px] text-muted hover:text-ink">{tx('Back on the list')}</button></form>}</li>)}</ul></Section>}
        </div></SidePanel>}
    </div>
  );
}
