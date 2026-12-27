import Link from 'next/link';
import { BadgeCheck, CircleDollarSign, Factory, GitCompareArrows, Printer } from 'lucide-react';
import { Empty, Field, Pill, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { loadNames, loadProjects } from '@/lib/design-server';
import { fetchAll } from '@/lib/fetch-all';
import { fmtDay } from '@/lib/format';
import { byWeight, EFFECT_NAME, EFFECT_TONE, EFFECTS, pending, touched, TRACE_NAME, traces, type Impact, type Trace } from '@/lib/impact';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { saveEffect } from '../actions';

type SP = { all?: string; p?: string; d?: string; t?: string; id?: string };
const SPANS = [30, 60, 180];

/** A drawing got a new revision: who still builds, orders, makes or inspects by the older one? */
export default async function ImpactPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), span = SPANS.find((n) => String(n) === sp.d) ?? 60, [projects, names, rights, { data: rows, error }] = await Promise.all([loadProjects(supabase), loadNames(supabase), loadRights(supabase, 'design'), fetchAll<Impact>(() => supabase.rpc('en_impact', { p_from: addDays(todayIst(), -span), p_project: sp.p ?? null }), 'document_id')]);
  if (error) throw new Error(error.message);
  const can = rights.has('design.plan.change'), list = [...rows].sort(byWeight), url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, d: sp.d, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/design/impact${q ? `?${q}` : ''}`; };
  const TABS = [{ k: 'open', l: tx('To look at'), tone: 'danger' as const, xs: list.filter(pending) }, { k: 'free', l: tx('Nobody holds the old one'), xs: list.filter((x) => !x.effect && !touched(x)) }, { k: 'seen', l: tx('Looked at'), xs: list.filter((x) => x.effect) }], tab = TABS.find((t) => t.k === sp.t) ?? TABS[0];
  const sum = (k: 'prints' | 'pieces' | 'orders' | 'requests') => list.reduce((a, x) => a + (x.effect ? 0 : x[k]), 0), cost = list.filter((x) => x.effect === 'price'), sel = list.find((x) => x.document_id === sp.id) ?? null, made = sum('pieces') + sum('orders') + sum('requests');
  const Valid = ({ x }: { x: Impact }) => (x.released ? <Pill tone="ok">{tx('valid')}</Pill> : <Pill>{tx('still with the reviewer')}</Pill>);
  return (
    <div>
      <PageTitle title={tx('Who works from an old revision?')} sub={tx('Drawings that were revised lately, and who still builds, orders, makes or inspects by the older one')}>
        <ProjectPick list={projects.live} cur={sp.p} />
        <nav className="flex gap-1" aria-label={tx('Period')}>{SPANS.map((n) => <Link key={n} href={url({ d: n === 60 ? undefined : String(n) })} aria-current={n === span ? 'true' : undefined} className={n === span ? 'btn-gold' : 'btn-ghost'}>{tx('{n} days', { n })}</Link>)}</nav>
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('To look at')} value={TABS[0].xs.length} icon={GitCompareArrows} tone={TABS[0].xs.length ? 'danger' : 'ok'} sub={tx('of {n} revised drawings', { n: list.length })} />
          <Stat label={tx('Old paper copies on site')} value={sum('prints')} icon={Printer} tone={sum('prints') ? 'warn' : 'ok'} href="/app/dcc/prints" sub={tx('collect them and hand out the new ones')} />
          <Stat label={tx('Ordered or made by the old one')} value={made} icon={Factory} tone={made ? 'warn' : 'ok'} sub={tx('orders, purchase requests and pieces')} />
          <Stat label={EFFECT_NAME.price} value={cost.length} icon={CircleDollarSign} sub={cost.length ? tx('each needs a change event') : tx('none so far')} />
        </StatGrid>
        <section className="card overflow-hidden">
          <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k === 'open' ? undefined : k })} />
          {tab.xs.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Drawing')}</th><th className="hidden sm:table-cell">{tx('New revision')}</th><th className="hidden md:table-cell">{tab.k === 'seen' ? tx('What it means') : tx('Still follows the old one')}</th><th className="hidden lg:table-cell">{tx('Discipline')}</th></tr></thead>
            <tbody>{firstRows(tab.xs, sp).map((x) => <tr key={x.document_id} className={`group ${sel?.document_id === x.document_id ? 'bg-gold/10' : ''}`}>
              <td><Link href={url({ id: x.document_id })} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{x.title}</span><span className="block text-[12px] text-muted"><span className="code">{x.number}</span>{!sp.p && <> · {projects.of(x.project_id)?.name}</>}</span><span className="block text-[12px] sm:hidden">{x.before} → {x.rev} · {fmtDay(x.on_day)}</span><span className="block text-[12px] text-muted md:hidden">{x.effect ? EFFECT_NAME[x.effect] : traces(x).join(' · ')}</span></Link></td>
              <td className="hidden whitespace-nowrap sm:table-cell"><span className="block tabular-nums">{x.before} → <b>{x.rev}</b></span><span className="flex items-center gap-2 text-[12px] text-muted">{fmtDay(x.on_day)}<Valid x={x} /></span></td>
              <td className="hidden md:table-cell">{x.effect ? <><Pill tone={EFFECT_TONE[x.effect]}>{EFFECT_NAME[x.effect]}</Pill>{x.note && <span className="mt-1 block text-[12px] text-muted">{x.note}</span>}</> : <span className="flex flex-wrap gap-1.5">{traces(x).map((t) => <Pill key={t} tone={x.released ? 'warn' : 'muted'}>{t}</Pill>)}{!touched(x) && <span className="text-muted">—</span>}</span>}</td>
              <td className="hidden lg:table-cell">{names.disc(x.discipline ?? '')}</td></tr>)}</tbody></table><MoreRows of={tab.xs.length} /></div>
            : <Empty icon={BadgeCheck} title={tab.k === 'open' ? tx('Nobody works from an old revision') : tx('Nothing here')} text={tab.k === 'open' ? tx('Every drawing that was revised in the last {n} days has been looked at, or nobody holds the older one.', { n: span }) : undefined} />}
        </section>
      </div>
      {sel && <Panel x={sel} />}
    </div>);

  async function Panel({ x }: { x: Impact }) {
    const { data } = await supabase.rpc('en_impact_of', { p_document: x.document_id }).order('on_day', { ascending: false }).order('id').limit(500), all = (data ?? []) as Trace[], kinds = (['print', 'piece', 'order', 'request', 'check', 'firm', 'work'] as const).filter((k) => all.some((t) => t.kind === k));
    const link = (t: Trace): string | null => t.kind === 'print' ? `/app/dcc/prints?p=${x.project_id}&t=old` : t.kind === 'piece' ? `/app/fabrication/pieces?p=${x.project_id}&id=${t.id}` : t.kind === 'order' ? `/app/orders/${t.id}` : t.kind === 'request' ? `/app/requisitions/${t.id}` : t.kind === 'check' ? `/app/qaqc/inspections/${t.title}` : t.kind === 'work' ? '/app/planning/lookahead' : null;
    return (
      <SidePanel wide title={x.title} sub={<><span className="code">{x.number}</span> · {projects.of(x.project_id)?.name}</>} close={url({})} actions={<Link href={`/app/dcc/documents/${x.document_id}`} className="btn-ghost">{tx('Open the drawing')}</Link>}>
        <div className="space-y-5">
          <p className="text-[14px]">{x.released ? tx('Revision {b} replaced {a} on {d}.', { a: x.before, b: x.rev, d: fmtDay(x.on_day) }) : tx('Revision {b} came on {d} and is still with the reviewer. Until it is released, {a} is the valid one: ask before you order or cut.', { a: x.before, b: x.rev, d: fmtDay(x.on_day) })}</p>
          {x.effect && <div className="rounded-xl border border-border px-4 py-3 text-[13px]"><p className="flex flex-wrap items-center gap-2"><Pill tone={EFFECT_TONE[x.effect]}>{EFFECT_NAME[x.effect]}</Pill><span className="text-muted">{fmtDay(x.checked_on)}</span></p>{x.note && <p className="mt-1.5">{x.note}</p>}{x.effect === 'price' && <Link href={`/app/cost/changes?p=${x.project_id}&yeni=1&ref=${encodeURIComponent(x.number)}&title=${encodeURIComponent(`${x.title} · ${x.rev}`)}`} className="btn-gold mt-3 inline-flex">{tx('Write a change event')}</Link>}</div>}
          {kinds.length ? kinds.map((k) => <div key={k}><p className="mb-1 text-[12px] font-semibold text-muted">{TRACE_NAME[k]}</p><ul className="divide-y divide-border/60">{all.filter((t) => t.kind === k).slice(0, 60).map((t) => { const to = link(t), body = <><span className="min-w-0"><span className="block font-medium">{t.title ?? '—'}</span>{t.sub && <span className="block text-[12px] text-muted">{t.sub}</span>}</span><span className="shrink-0 text-end text-[12px] text-muted">{[k === 'print' && tx('{n} copies', { n: t.n }), t.by_rev && tx('Rev {r}', { r: t.by_rev }), fmtDay(t.on_day)].filter(Boolean).join(' · ')}</span></>; return <li key={`${t.id}${t.by_rev ?? ''}`} className="text-[13px]">{to ? <Link href={to} className="flex items-start justify-between gap-3 py-2 hover:text-gold">{body}</Link> : <span className="flex items-start justify-between gap-3 py-2">{body}</span>}</li>; })}</ul></div>)
            : <Empty compact title={tx('Nobody holds the old one')} text={tx('No paper copy, order, piece, inspection or letter follows the older revision.')} />}
          {x.waiting > 0 && <p className="text-[12px] text-muted">{tx('{n} pieces of this drawing are not begun yet; they will follow the revision that is valid on that day.', { n: x.waiting })}</p>}
          {can && <form action={saveEffect} className={`space-y-3 border-t border-border pt-4`}><input type="hidden" name="revision_id" value={x.revision_id} /><input type="hidden" name="document_id" value={x.document_id} /><input type="hidden" name="back" value={url({ t: 'seen', id: x.document_id })} />
            <fieldset className="space-y-1.5"><legend className="mb-1 text-[13px] font-semibold">{x.effect ? tx('Correct what it means') : tx('What does the change mean for them?')}</legend>{EFFECTS.map((e) => <label key={e} className="flex cursor-pointer items-center gap-2 text-[14px]"><input type="radio" name="effect" value={e} required defaultChecked={x.effect === e} />{EFFECT_NAME[e]}</label>)}</fieldset>
            <Field label={tx('What was done')} hint={tx('Whom you told, or why it changes nothing')} required><textarea name="note" rows={2} required maxLength={1000} defaultValue={x.note ?? ''} className="input" /></Field><button className={x.effect === 'price' ? 'btn-ghost' : 'btn-gold'}>{tx('Save')}</button></form>}
        </div>
      </SidePanel>);
  }
}
