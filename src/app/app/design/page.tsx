import Link from 'next/link';
import { CircleAlert, Hourglass, PencilRuler, TrafficCone } from 'lucide-react';
import { Bar, Empty, More, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { dayDiff } from '@/lib/claims';
import { curve, forecast, isLate, isReady, noDate, PLACE_NAME, progress, REVIEW_LONG, waitingDays, type Doc } from '@/lib/design';
import { loadDocs, loadNames, loadProjects, loadWorks } from '@/lib/design-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { Left, ProjectPick } from '../contracts/parts';
import { SCurve } from '../planning/charts';
import { PageTitle } from '../supply-chain/PageTitle';

const pct = (n: number) => tx('{n}%', { n: Math.round(n) });

/** Where design stands: is it on time, and which work on site waits for a drawing. */
export default async function Design(props: { searchParams: Promise<{ p?: string; w?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), projects = await loadProjects(supabase), cur = projects.of(searchParams.p), ids = cur ? [cur.id] : projects.live.map((p) => p.id);
  const [docs, names, rights] = await Promise.all([loadDocs(supabase, ids), loadNames(supabase), loadRights(supabase, 'design')]);
  const works = await loadWorks(supabase, ids, docs, today), q = cur ? `p=${cur.id}&` : '';
  const late = docs.filter((d) => isLate(d, today)), review = docs.filter((d) => d.place === 'review'), long = review.filter((d) => waitingDays(d, today) > REVIEW_LONG), undated = docs.filter(noDate);
  const waits = works.filter((w) => w.docs.length && w.ready < w.docs.length), unknown = works.filter((w) => !w.known && w.progress === 0), stopped = waits.filter((w) => w.start <= today);
  const plan = progress(docs, today, 'plan'), done = progress(docs, today, 'done'), gap = Math.round(done) - Math.round(plan), end = forecast(docs, today), last = docs.map((d) => d.site_on ?? d.approval_on).filter(Boolean).sort().pop();
  const by = new Map<string, Doc[]>(); for (const d of docs) { const k = cur ? d.discipline ?? 'GEN' : d.project_id; by.set(k, [...(by.get(k) ?? []), d]); }
  const groups = [...by].map(([k, xs]) => ({ k, xs, name: cur ? names.disc(k) : `${projects.of(k)?.job_no} · ${projects.of(k)?.name}`, plan: progress(xs, today, 'plan'), done: progress(xs, today, 'done'), late: xs.filter((d) => isLate(d, today)).length, review: xs.filter((d) => d.place === 'review').length, todo: xs.filter((d) => d.place === 'start').length }))
    .sort((a, b) => a.done - a.plan - (b.done - b.plan) || a.name.localeCompare(b.name, 'tr'));
  const shown = searchParams.w === 'all' ? waits : waits.slice(0, 8);
  return (
    <div>
      <PageTitle title={tx('Design')} sub={tx('Are the drawings on time, and what does the site wait for')}>
        <ProjectPick list={projects.list} cur={cur?.id} />
        <Link href={`/app/design/list?${q}`} className="btn-gold">{tx('Drawing list')}</Link>
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!docs.length ? <div className="card"><Empty title={tx('No document in this project yet')} text={tx('Paste the drawing list from Excel; each drawing gets a number and waits for its file.')} action={rights.has('design.plan.change') && <Link href={`/app/design/list?${q}paste=1`} className="btn-gold">{tx('Paste a list')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Design done')} value={pct(done)} icon={PencilRuler} tone={gap <= -5 ? 'danger' : gap < 0 ? 'warn' : 'ok'} sub={gap < 0 ? tx('plan {p}, {n} points behind', { p: pct(plan), n: -gap }) : tx('plan {p}', { p: pct(plan) })} bar={{ v: done, max: 100 }} />
            <Stat label={tx('Late documents')} value={late.length} icon={CircleAlert} tone={late.length ? 'danger' : undefined} sub={undated.length ? tx('{n} more have no day', { n: undated.length }) : tx('of {n} documents', { n: docs.length })} href={`/app/design/list?${q}t=late`} />
            <Stat label={tx('Works waiting for a drawing')} value={waits.length} icon={TrafficCone} tone={stopped.length ? 'danger' : waits.length ? 'warn' : undefined} sub={stopped.length ? tx('{n} of them should have started', { n: stopped.length }) : tx('starting within 8 weeks')} href="#waits" />
            <Stat label={tx('With the reviewer')} value={review.length} icon={Hourglass} tone={long.length ? 'warn' : undefined} sub={tx('{n} for more than a month', { n: long.length })} href={`/app/design/list?${q}t=review`} />
          </StatGrid>

          <div id="waits" className="scroll-mt-4">
            <Section title={tx('Works waiting for a drawing')} sub={tx('Works that start within 8 weeks and whose drawings are not finished')} pad={false}
              action={waits.length > 8 ? <More href={searchParams.w === 'all' ? `/app/design?${q}` : `/app/design?${q}w=all`}>{searchParams.w === 'all' ? tx('Show less') : tx('All {n}', { n: waits.length })}</More> : undefined}>
              {shown.length ? <ul className="divide-y divide-border/60">{shown.map((w) => (
                <li key={w.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link href={`/app/design/list?p=${w.project_id}&activity=${w.id}`} className="min-w-0 flex-1 basis-56 text-[14px] font-medium hover:text-gold">{w.name}<span className="block text-[12px] font-normal text-muted">{!cur && <>{projects.of(w.project_id)?.job_no} · </>}<span className="code">{w.code}</span> · {tx('{a} of {b} drawings ready', { a: w.ready, b: w.docs.length })}</span></Link>
                    <span className="flex items-center gap-2 text-[12px] text-muted">{w.start < today ? <Pill tone="danger">{tx('should have started {n} days ago', { n: dayDiff(w.start, today) })}</Pill> : <>{fmtDay(w.start)} <Left days={dayDiff(today, w.start)} /></>}</span>
                  </div>
                  <ul className="mt-2 grid grid-cols-1 gap-1">{w.docs.filter((d) => !isReady(d)).map((d) => <li key={d.id}><Link href={`/app/design/list?p=${d.project_id}&t=all&id=${d.id}`} className="flex flex-wrap items-baseline gap-x-2 text-[13px] hover:text-gold"><span className="code text-[12px] text-muted">{d.number}</span><span className="min-w-0">{d.title}</span><span className={`text-[12px] ${isLate(d, today) ? 'text-danger' : 'text-muted'}`}>{PLACE_NAME[d.place]}{d.next_on && <>, {fmtDay(d.next_on)}</>}</span></Link></li>)}</ul>
                </li>))}</ul> : <Empty compact title={tx('No work waits for a drawing')} text={works.some((w) => w.docs.length) ? tx('Every drawing chosen for the works of the next 8 weeks is finished.') : tx('Nobody has said yet which drawings the works need.')} />}
              {!!unknown.length && <details className="border-t border-border/60 px-4 py-3 text-[13px]"><summary className="cursor-pointer text-muted hover:text-ink">{tx('For {n} works nobody has said which drawings they need', { n: unknown.length })}</summary>
                <ul className="mt-2 grid grid-cols-1 gap-x-6 sm:grid-cols-2">{unknown.slice(0, 40).map((w) => <li key={w.id}><Link href={`/app/design/list?p=${w.project_id}&activity=${w.id}`} className="flex min-h-[36px] items-center justify-between gap-3 hover:text-gold"><span className="min-w-0 truncate">{!cur && <span className="text-muted">{projects.of(w.project_id)?.job_no} · </span>}{w.name}</span><span className="shrink-0 text-[12px] text-muted">{fmtDay(w.start)}</span></Link></li>)}</ul></details>}
            </Section>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <Section title={tx('Plan and reality')} sub={last ? end ? tx('Last drawing planned for {a}; at the speed of the last 90 days it leaves on {b}', { a: fmtDay(last), b: fmtDay(end) }) : tx('Last drawing planned for {a}', { a: fmtDay(last) }) : undefined}>
              <SCurve pts={curve(docs, today).map((p) => ({ date: p.day, planned: p.plan, actual: p.done }))} today={today} label={tx('Design progress: planned and actual')} />
              <p className="mt-2 text-[11px] text-muted">{tx('The first issue counts 60 of 100 points, the approval 25, the release for the site 15. A calculation is finished with its approval.')}</p>
            </Section>
            <Section title={cur ? tx('By discipline') : tx('By project')} sub={tx('The most behind first')} pad={false}>
              <div className="overflow-x-auto"><table className="tbl">
                <thead><tr><th>{cur ? tx('Discipline') : tx('Project')}</th><th className="w-[30%]">{tx('Done and plan')}</th><th className="text-end">{tx('Late')}</th><th className="hidden text-end sm:table-cell">{tx('With the reviewer')}</th><th className="hidden text-end sm:table-cell">{tx('Not issued')}</th></tr></thead>
                <tbody>{groups.map((g) => { const to = cur ? `/app/design/list?p=${cur.id}&disc=${g.k}` : `/app/design?p=${g.k}`; return (
                  <tr key={g.k}><td><Link href={cur ? `${to}&t=all` : to} className="font-medium hover:text-gold">{g.name}</Link></td>
                    <td><span className="relative block"><Bar value={g.done} tone={g.done < g.plan - 5 ? 'danger' : g.done < g.plan - 0.5 ? 'warn' : 'ok'} h={8} ticks={false} /><span aria-hidden title={tx('plan {p}', { p: pct(g.plan) })} className="absolute -inset-y-1 w-0.5 bg-ink" style={{ insetInlineStart: `calc(${Math.min(100, g.plan)}% - 1px)` }} /></span><span className="mt-1 block text-[12px] tabular-nums text-muted">{tx('{a}, plan {b}', { a: pct(g.done), b: pct(g.plan) })}</span></td>
                    <td className="text-end tabular-nums">{g.late ? <Link href={cur ? `${to}&t=late` : `/app/design/list?p=${g.k}&t=late`} className="font-semibold text-danger hover:underline">{g.late}</Link> : '0'}</td><td className="hidden text-end tabular-nums sm:table-cell">{g.review}</td><td className="hidden text-end tabular-nums sm:table-cell">{g.todo}</td></tr>); })}</tbody>
              </table></div>
            </Section>
          </div>
        </>}
      </div>
    </div>
  );
}
