import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { CalendarClock, CalendarDays, MessageSquareQuote, TriangleAlert } from 'lucide-react';
import { Empty, More, Section, Stat, StatGrid, StatusTabs, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { addDays, deadlineLink, deadlineTask, groupDeadlines, KIND_NAME, KINDS, lossOf, type Bucket, type Kind } from '@/lib/claims';
import { loadDeadlines, loadPeople, loadProjectNames, loadTerms } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { tx, uiLocale } from '@/lib/tx';
import { PageTitle } from '../supply-chain/PageTitle';
import { KIND_ICON, Left, ProjectPick } from './parts';

const SHOW = 12, SPAN = 90;
const DOT: Record<Bucket, string> = { late: 'bg-danger', week: 'bg-danger', month: 'bg-warn', later: 'bg-gold' };

/** Every date that costs a right, money or a permission when it is missed: a 90 day view and the list with what is lost. */
export default async function Desk(props: { searchParams: Promise<{ p?: string; kind?: string; all?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['contracts.instructions.change']);
  const today = todayIst();
  const [rows, projects, people, terms] = await Promise.all([loadDeadlines(supabase), loadProjectNames(supabase), loadPeople(supabase), loadTerms(supabase)]);
  const kind = KINDS.find((k) => k === searchParams.kind), mine = rows.filter((r) => !searchParams.p || r.project_id === searchParams.p);
  const every = groupDeadlines(mine, today), g = kind ? groupDeadlines(mine.filter((r) => r.kind === kind), today) : every;
  const qs = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); Object.entries({ p: searchParams.p, kind: searchParams.kind, ...o }).forEach(([k, v]) => v && u.set(k, v)); return `/app/contracts?${u}`; };
  const n = (k: Kind) => mine.filter((r) => r.kind === k).length, unwritten = mine.filter((r) => r.kind === 'instruction' && r.step === 'confirm').length;
  const months: { at: number; label: string }[] = [];
  for (let i = 1; i <= SPAN; i++) { const d = addDays(today, i); if (d.endsWith('-01')) months.push({ at: (i / SPAN) * 100, label: new Date(`${d}T12:00:00Z`).toLocaleDateString(uiLocale(), { month: 'long' }) }); }
  const HEAD: Record<Bucket, string> = { late: tx('Passed'), week: tx('Within 7 days'), month: tx('Within 30 days'), later: tx('Later') };
  return (
    <div>
      <PageTitle title={tx('Time limits')} sub={tx('What is lost, by when, and who has to act')}>
        <ProjectPick list={projects.list} cur={searchParams.p} keep={{ kind: searchParams.kind }} />
        <May write={may('contracts.instructions.change')} hide><Link href="/app/contracts/instructions?new=1" className="btn-gold">{tx('Record a verbal instruction')}</Link></May>
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Passed')} value={every.late.length} tone={every.late.length ? 'danger' : 'ok'} icon={TriangleAlert} sub={tx('{n} of them are claims or instructions', { n: every.late.filter((d) => d.kind === 'claim' || d.kind === 'instruction').length })} />
          <Stat label={tx('Within 7 days')} value={every.week.length} tone={every.week.length ? 'warn' : undefined} icon={CalendarClock} sub={every.week[0] ? `${fmtDay(every.week[0].due)} · ${every.week[0].title}` : tx('Nothing this week')} />
          <Stat label={tx('Within 30 days')} value={every.month.length} icon={CalendarDays} sub={every.month[0] ? `${fmtDay(every.month[0].due)} · ${every.month[0].title}` : tx('Nothing this month')} />
          <Stat label={tx('Instructions not in writing')} value={unwritten} tone={unwritten ? 'warn' : 'ok'} icon={MessageSquareQuote} href="/app/contracts/instructions" sub={tx('Work done without a written order')} />
        </StatGrid>

        <Section title={tx('Next 90 days')} sub={tx('One dot is one date. Red: within a week. The first column counts what has already passed.')}>
          <div className="overflow-x-auto"><div className="min-w-[640px]">
            <div className="grid grid-cols-[150px_56px_minmax(0,1fr)] items-end gap-x-3 text-[11px] text-muted"><span /><span className="text-center">{tx('Passed')}</span>
              <span className="relative block h-4">{months.map((m) => <span key={m.at} className="absolute -translate-x-1/2 capitalize" style={{ left: `${m.at}%` }}>{m.label}</span>)}</span></div>
            {KINDS.filter((k) => n(k)).map((k) => {
              const Icon = KIND_ICON[k], own = mine.filter((r) => r.kind === k), late = every.late.filter((d) => d.kind === k).length, soon = [...every.week, ...every.month, ...every.later].filter((d) => d.kind === k && d.left <= SPAN);
              return (
                <div key={k} className="grid grid-cols-[150px_56px_minmax(0,1fr)] items-center gap-x-3 border-t border-border/60 py-1.5">
                  <Link href={qs({ kind: k === kind ? undefined : k })} scroll={false} className={`flex items-center gap-2 text-[13px] hover:text-gold ${kind && kind !== k ? 'opacity-50' : ''}`}><Icon size={15} className="shrink-0 text-muted" /><span className="truncate">{KIND_NAME[k]}</span></Link>
                  <span className={`text-center text-[13px] font-semibold tabular-nums ${late ? 'text-danger' : 'text-muted'}`}>{late || '·'}</span>
                  <span className="relative block h-6 rounded-md bg-surface-2/70" aria-label={tx('{n} dates', { n: own.length })}>
                    {months.map((m) => <span key={m.at} aria-hidden className="absolute inset-y-0 w-px bg-border" style={{ left: `${m.at}%` }} />)}
                    {soon.map((d) => <Link key={`${d.id}${d.step}`} href={deadlineLink(d)} title={`${fmtDay(d.due)} · ${d.title}`} className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface shadow transition hover:scale-150 ${DOT[d.left <= 7 ? 'week' : d.left <= 30 ? 'month' : 'later']}`} style={{ left: `${Math.min(99, Math.max(1, (d.left / SPAN) * 100))}%` }} />)}
                  </span>
                </div>);
            })}
          </div></div>
        </Section>

        <StatusTabs cur={kind ?? ''} href={(k) => qs({ kind: k || undefined, all: undefined })} tabs={[{ k: '', l: tx('Everything'), n: mine.length }, ...KINDS.filter((k) => n(k)).map((k) => ({ k: k as string, l: KIND_NAME[k], n: n(k) }))]} />
        {(['late', 'week', 'month', 'later'] as const).filter((b) => g[b].length).map((b) => {
          const list = searchParams.all === b ? g[b] : g[b].slice(0, SHOW);
          return (
            <Section key={b} title={`${HEAD[b]} · ${g[b].length}`} pad={false} action={g[b].length > list.length ? <More href={qs({ all: b })}>{tx('Show all')}</More> : undefined}>
              <div className="overflow-x-auto"><table className="tbl min-w-full">
                <thead><tr><th>{tx('Time')}</th><th>{tx('Record')}</th><th>{tx('What to do')}</th><th>{tx('If it is missed')}</th><th>{tx('In charge')}</th></tr></thead>
                <tbody>{list.map((d) => {
                  const Icon = KIND_ICON[d.kind], p = projects.of(d.project_id), t = terms.of(d.project_id);
                  return (
                    <tr key={`${d.kind}${d.id}`}>
                      <td className="whitespace-nowrap"><Left days={d.left} /><span className="mt-0.5 block text-[11px] text-muted">{fmtDay(d.due)}</span></td>
                      <td className="min-w-[220px]"><Link href={deadlineLink(d)} className="flex items-start gap-2 hover:text-gold"><Icon size={15} className="mt-0.5 shrink-0 text-muted" /><span className="min-w-0"><span className="line-clamp-2 font-medium">{d.title}</span><span className="block text-[11px] text-muted">{[d.number, p ? `${p.job_no} · ${p.name}` : tx('Whole company')].filter(Boolean).join(' · ')}</span></span></Link></td>
                      <td className="text-[13px]">{deadlineTask(d)}</td>
                      <td className="max-w-[320px] text-[13px] text-muted">{lossOf(d, t?.form, t?.silence_means)}</td>
                      <td className="whitespace-nowrap text-[13px]">{people.name(d.owner_id)}</td>
                    </tr>);
                })}</tbody>
              </table></div>
            </Section>);
        })}
        {!mine.length && <div className="card"><Empty title={tx('No dates to watch')} text={tx('Enter the contract terms, record verbal instructions and add papers that expire; their dates appear here by themselves.')} action={<Link href="/app/contracts/terms" className="btn-gold">{tx('Contract terms')}</Link>} /></div>}
      </div>
    </div>
  );
}
