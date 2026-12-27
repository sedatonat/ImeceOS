import Link from 'next/link';
import { ClipboardCheck, Factory, History, PackageCheck, TriangleAlert } from 'lucide-react';
import { Empty, Section, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { loadVendors } from '@/lib/completions-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { KIND_NAME, lotState, lotSum, WAIT_NAME, WAITS, type Wait } from '@/lib/fabrication';
import { loadBoard, loadLots, loadPace } from '@/lib/fabrication-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { ProjectPick } from '../contracts/parts';
import { PageTitle } from '../supply-chain/PageTitle';
import { JobPanel } from './JobPanel';
import { kilos, NoSight, StatePill, WAIT_BG, WayBar } from './parts';

export type SP = { p?: string; v?: string; job?: string; new?: string; edit?: string; paste?: string };

/** Every shop job against the steps its pieces go through: what waits, what stands still, and which shop will not keep its day. */
export default async function Shop(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'fabrication');
  if (!rights.has('fabrication.records.view')) return <div><PageTitle title={tx('Shop board')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), can = rights.has('fabrication.plan.change'), [lots, rows, pace, projects, vendors] = await Promise.all([loadLots(supabase), loadBoard(supabase), loadPace(supabase), loadProjects(supabase), loadVendors(supabase)]);
  const all = lots.map((l) => { const s = lotSum(l, rows); return { l, s, ...lotState(l, s, pace.get(l.id), today) }; }), here = all.filter((x) => !sp.p || x.l.project_id === sp.p), old = sp.v === 'closed', open = here.filter((x) => !x.l.closed_on), list = old ? here.filter((x) => x.l.closed_on) : open;
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/fabrication${q ? `?${q}` : ''}`; };
  const pieces = (o: Record<string, string | undefined>) => `/app/fabrication/pieces?${new URLSearchParams(Object.entries({ p: sp.p, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const sum = (w: Wait) => open.reduce((a, x) => ({ n: a.n + (x.s.at[w]?.n ?? 0), kg: a.kg + (x.s.at[w]?.kg ?? 0), since: [a.since, x.s.at[w]?.since].filter(Boolean).sort()[0] ?? null }), { n: 0, kg: 0, since: null as string | null });
  const look = sum('inspect'), ready = sum('ready'), fixes = open.reduce((a, x) => a + x.s.fixes, 0), olds = open.reduce((a, x) => a + x.s.olds, 0), chosen = all.find((x) => x.l.id === sp.job), used = [...new Set(lots.map((l) => l.project_id))];
  const cols = WAITS.filter((w) => list.some((x) => x.s.at[w])), who = (l: (typeof lots)[0]) => (l.vendor_id ? vendors.name(l.vendor_id) : tx('Our own shop'));
  return (
    <div>
      <PageTitle title={tx('Shop board')} sub={tx('Steel, precast and pipe spools by what every piece waits for, and which shop will not keep its day')}>
        {used.length > 1 && <ProjectPick list={projects.list.filter((p) => used.includes(p.id))} cur={sp.p} keep={{ v: sp.v }} />}
        {can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('New shop job')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!lots.length ? <div className="card"><Empty icon={Factory} title={tx('No shop job yet')} text={can ? tx('A shop job is what one maker produces: the steel of a hall, the girders of a bridge, the spools of a line. Open one and paste its parts list from Excel.') : tx('Nobody has entered one. That needs the permission “Fabrication: enter work, pieces and erection zones”.')} action={can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('New shop job')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Wait for inspection')} value={fmtNum(look.n, 0)} icon={ClipboardCheck} tone={look.n ? 'warn' : 'ok'} href={pieces({ at: 'inspect' })} sub={look.since ? tx('the oldest since {d}', { d: fmtDay(look.since) }) : tx('nothing waits')} />
            <Stat label={tx('Need a correction')} value={fmtNum(fixes, 0)} icon={TriangleAlert} tone={fixes ? 'danger' : 'ok'} href={pieces({ f: 'fix' })} sub={tx('they stand still until somebody releases them')} />
            <Stat label={tx('Ready to ship')} value={fmtNum(ready.n, 0)} icon={PackageCheck} href={pieces({ at: 'ready' })} sub={ready.n ? tx('{w} in the yard of the shops', { w: kilos(ready.kg) }) : tx('the yard is empty')} />
            <Stat label={tx('Made to an older revision')} value={fmtNum(olds, 0)} icon={History} tone={olds ? 'danger' : 'ok'} href={pieces({ f: 'old' })} sub={tx('the drawing changed after the work had begun')} />
          </StatGrid>
          <section className="card overflow-hidden">
            <StatusTabs tabs={[{ k: '', l: tx('Open'), n: open.length }, { k: 'closed', l: tx('Closed'), n: here.length - open.length }]} cur={old ? 'closed' : ''} href={(k) => url({ v: k || undefined })} />
            {!list.length ? <Empty compact title={old ? tx('No job is closed') : tx('No shop job here')} /> : <>
              <div className="hidden overflow-x-auto xl:block"><table className="tbl min-w-[980px]">
                <thead><tr><th>{tx('Shop job')}</th>{cols.map((w) => <th key={w} className="text-end">{WAIT_NAME[w]}</th>)}<th>{tx('Last day of the shop')}</th></tr></thead>
                <tbody>{list.map(({ l, s, state, days, ends }) => (
                  <tr key={l.id} className="group align-top"><td className="max-w-[340px]"><Link href={url({ job: l.id })} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{l.title}</span><span className="block text-[12px] text-muted">{[l.number, who(l), !sp.p && projects.of(l.project_id)?.name].filter(Boolean).join(' · ')}</span></Link></td>
                    {cols.map((w) => { const c = s.at[w]; return <td key={w} className="w-[104px] text-end tabular-nums">{c ? <Link href={pieces({ p: l.project_id, job: l.id, at: w })} className="block hover:text-gold"><span className="block text-[15px] font-medium">{fmtNum(c.n, 0)}</span><span className="block text-[12px] text-muted">{kilos(c.kg)}</span><span className="mt-1 block h-[4px] overflow-hidden rounded-full track"><span className={`ms-auto block h-full ${WAIT_BG[w] || 'bg-muted/40'}`} style={{ width: `${(c.n / s.n) * 100}%` }} /></span></Link> : <span className="text-muted/60">–</span>}</td>; })}
                    <td className="w-[190px]"><span className="flex flex-col items-start gap-1">{l.due_on && <span className="tabular-nums">{fmtDay(l.due_on)}</span>}<StatePill state={state} days={days} />{(state === 'slow' || state === 'late') && ends && <span className="text-[12px] text-muted">{tx('the last piece on {d}', { d: fmtDay(ends) })}</span>}</span></td></tr>))}</tbody></table></div>
              <ul className="divide-y divide-border/60 xl:hidden">{list.map(({ l, s, state, days }) => (
                <li key={l.id} className="px-4 py-3 text-[13px]"><Link href={url({ job: l.id })} scroll={false} className="block"><span className="flex items-start justify-between gap-3"><span className="min-w-0 text-[14px] font-medium">{l.title}</span><StatePill state={state} days={days} /></span><span className="block text-[12px] text-muted">{[l.number, who(l), !sp.p && projects.of(l.project_id)?.name].filter(Boolean).join(' · ')}</span></Link>
                  <div className="mt-2"><WayBar sum={s} /></div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">{WAITS.filter((w) => s.at[w]).map((w) => <Link key={w} href={pieces({ p: l.project_id, job: l.id, at: w })} className="hover:text-gold"><span className="text-muted">{WAIT_NAME[w]}</span> <b className="tabular-nums">{fmtNum(s.at[w]!.n, 0)}</b></Link>)}</div></li>))}</ul>
              <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The last day is measured against the pieces that passed the inspection in the last four weeks.')}</p></>}
          </section>
        </>}
      </div>
      {(chosen || (sp.new && can)) && <JobPanel sp={sp} job={chosen} pace={chosen ? pace.get(chosen.l.id) : undefined} can={can} today={today} projects={projects} vendors={vendors} close={url({})} url={url} pieces={pieces} supabase={supabase} />}
    </div>);
}
