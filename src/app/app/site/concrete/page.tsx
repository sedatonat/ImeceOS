import Link from 'next/link';
import { Droplets, FileQuestion, Receipt, Ruler } from 'lucide-react';
import { Bar, Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { beyond, elementName, gradeText, limitOf, LIMITS, lossBy, lossOf, lossPct, pourState, pourText, POUR_STATE, POUR_TONE, usedOf, WHY, type Pour, type PourState } from '@/lib/concrete-loss';
import { loadConcretePrices, loadPourLimits, loadPours } from '@/lib/concrete-loss-server';
import { loadVendors } from '@/lib/completions-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { sums } from '@/lib/money-sums';
import { numberInput } from '@/lib/number';
import { loadEff } from '@/lib/perms';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { ProjectPick } from '../../contracts/parts';
import { saveLimits, savePour } from './actions';

type SP = { all?: string; p?: string; v?: string; id?: string };
const DAYS = 90, GROUPS: Record<string, PourState[]> = { ask: ['over', 'short', 'bill'], drawing: ['drawing'], done: ['ok', 'told'], ahead: ['ahead'] };
const m3 = (n: number | null) => (n === null ? '—' : `${fmtNum(n, 1)} m³`), pc = (n: number) => pctText(fmtNum(n, 1));

/** Concrete: four figures for each pour, from the drawing to the invoice, and what was lost on the way. */
export default async function ConcretePage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user, profile } = await requireActive(), today = todayIst(), from = addDays(today, -DAYS);
  const [everything, limits, projects, vendors, rights, eff] = await Promise.all([loadPours(supabase, from, addDays(today, 14)), loadPourLimits(supabase), loadProjects(supabase), loadVendors(supabase), loadRights(supabase, 'saha'), loadEff(supabase, user.id, profile.role)]);
  const project = projects.of(sp.p), all = everything.filter((p) => !project || p.project_id === project.id), can = eff.mod('saha/beton').edit, lim = (p: Pour) => limitOf(limits, p.element);
  const prices = await loadConcretePrices(supabase, [...new Set(all.map((p) => p.project_id))]), site = (id: string) => projects.of(id)?.name ?? '—';
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/site/concrete${q ? `?${q}` : ''}`; };
  const list = all.map((p) => ({ p, s: pourState(p, lim(p)) })), of = (k: string) => list.filter((x) => GROUPS[k].includes(x.s)), sel = list.find((x) => x.p.id === sp.id) ?? null;
  const view = GROUPS[sp.v ?? ''] ? sp.v! : (sel && Object.keys(GROUPS).find((k) => GROUPS[k].includes(sel.s))) || Object.keys(GROUPS).find((k) => of(k).length) || 'ask', rows = view === 'ask' ? [...of(view)].sort((a, b) => Math.abs(lossOf(b.p) ?? 0) - Math.abs(lossOf(a.p) ?? 0)) : of(view);
  const known = all.filter((p) => lossOf(p) !== null), [sum] = lossBy(known, () => 'all'), byElement = lossBy(known, (p) => p.element ?? 'diger'), bySite = lossBy(known, (p) => p.project_id), extra = known.map((p) => ({ p, q: beyond(p, lim(p)) })).filter((x) => x.q > 0), bill = all.filter((p) => p.invoiced !== null && p.came !== null && p.invoiced > p.came + 0.01);
  const worth = (l: { p: Pour; q: number }[]) => sums(l.map(({ p, q }) => { const x = prices.get(p.project_id); return { amount: x ? q * x.price : null, cur: x?.cur ?? null }; }), 2);
  return (
    <div>
      <PageTitle title={tx('Concrete, from drawing to invoice')} sub={tx('Four figures for every pour: what the form holds by the drawing, what was ordered, what the tickets say, what was invoiced. The difference is money.')}><ProjectPick list={projects.live} cur={project?.id} /></PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Lost in {n} days', { n: DAYS })} value={sum ? m3(sum.loss) : '—'} icon={Droplets} tone={sum && extra.length ? 'warn' : undefined} sub={sum ? tx('{p} of the drawings, {n} pours measured', { p: pc(sum.pct), n: sum.pours }) : tx('no pour has its drawing volume yet')} />
          <Stat label={tx('Beyond the limits')} value={m3(extra.reduce((a, x) => a + x.q, 0))} icon={Ruler} tone={extra.length ? 'danger' : 'ok'} sub={worth(extra) || tx('every pour is inside its limit')} href={url({ v: 'ask', id: '' })} />
          <Stat label={tx('Drawing volume missing')} value={of('drawing').length} icon={FileQuestion} tone={of('drawing').length ? 'warn' : 'ok'} sub={tx('poured, but nothing to compare with')} href={url({ v: 'drawing', id: '' })} />
          <Stat label={tx('Invoiced above the tickets')} value={m3(bill.reduce((a, p) => a + p.invoiced! - p.came!, 0))} icon={Receipt} tone={bill.length ? 'danger' : 'ok'} sub={bill.length ? tx('{n} pours', { n: bill.length }) : tx('every invoice follows its tickets')} />
        </StatGrid>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="card self-start">
            <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k, id: '' })} tabs={[{ k: 'ask', l: tx('To explain'), n: of('ask').length, tone: 'danger' }, { k: 'drawing', l: tx('Drawing volume missing'), n: of('drawing').length, tone: 'warn' }, { k: 'done', l: tx('In order'), n: of('done').length, tone: 'ok' }, { k: 'ahead', l: tx('No ticket yet'), n: of('ahead').length, tone: 'muted' }]} /></div>
            {!rows.length ? <Empty title={view === 'ask' ? tx('No pour is waiting for an explanation') : tx('Nothing here')} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Pour')}</th><th className="hidden text-end md:table-cell">{tx('Drawing')}</th><th className="hidden text-end lg:table-cell">{tx('Ordered')}</th><th className="hidden text-end md:table-cell">{tx('Tickets')}</th><th className="text-end">{tx('Difference')}</th><th className="hidden sm:table-cell">{tx('State')}</th></tr></thead>
              <tbody>{firstRows(rows, sp).map(({ p, s }) => { const l = lossOf(p); return (
                <tr key={p.id} className={sel?.p.id === p.id ? 'bg-gold/10' : ''}><td><Link href={url({ id: p.id })} scroll={false} className="font-medium hover:underline">{elementName(p.element)}{p.location ? ` · ${p.location}` : ''}</Link><div className="text-[12px] text-muted">{fmtDay(p.pour_date)} · {gradeText(p.grade)}{project ? '' : ` · ${site(p.project_id)}`}</div><div className="mt-1 space-y-1 sm:hidden"><Pill tone={POUR_TONE[s]}>{POUR_STATE[s]}</Pill><p className="text-[12px] text-muted">{pourText(p, lim(p), today)}</p></div></td>
                  <td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{m3(p.drawing)}</td><td className="hidden whitespace-nowrap text-end tabular-nums lg:table-cell">{m3(p.ordered)}</td><td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{m3(p.came)}</td>
                  <td className="whitespace-nowrap text-end tabular-nums">{l === null ? '—' : <span className={s === 'over' ? 'text-danger' : s === 'short' ? 'text-warn' : ''}>{l > 0 ? '+' : ''}{m3(l)}<span className="block text-[12px] text-muted">{pc(lossPct(p)!)}</span></span>}</td>
                  <td className="hidden sm:table-cell"><Pill tone={POUR_TONE[s]}>{POUR_STATE[s]}</Pill><div className="mt-0.5 text-[12px] text-muted">{pourText(p, lim(p), today)}</div></td></tr>); })}</tbody></table></div>}
            <MoreRows of={rows.length} />
          </div>
          <div className="space-y-4">
            <Section title={tx('Lost by element')} sub={tx('Against the limit of each element')}>{!byElement.length ? <Empty compact title={tx('No pour has its drawing volume yet')} /> : <ul className="space-y-3">{byElement.map((g) => { const l = limitOf(limits, g.key); return <li key={g.key}><div className="flex justify-between gap-3 text-[13px]"><span>{elementName(g.key)}<span className="text-muted"> · {tx('{n} pours', { n: g.pours })}</span></span><span className="whitespace-nowrap tabular-nums"><span className={g.pct > l ? 'font-semibold text-danger' : ''}>{pc(g.pct)}</span><span className="text-muted"> / {pc(l)}</span></span></div><Bar value={Math.max(0, g.pct)} max={Math.max(l * 2, g.pct)} tone={g.pct > l ? 'danger' : 'ok'} /></li>; })}</ul>}
              {rights.has('saha.jobs.change') && <details className="mt-4"><summary className="cursor-pointer text-[13px] text-gold">{tx('Change the limits')}</summary><form action={saveLimits} className="mt-3 grid grid-cols-2 items-start gap-3">{Object.keys(LIMITS).map((k) => <Field key={k} label={`${elementName(k)} (%)`}><input name={k} inputMode="decimal" defaultValue={limits.has(k) ? numberInput(limits.get(k)!) : ''} placeholder={fmtNum(LIMITS[k], 0)} className="input text-end" /></Field>)}<div className="col-span-2"><button className="btn-ghost">{tx('Save the limits')}</button></div></form></details>}</Section>
            {!project && bySite.length > 1 && <Section title={tx('Lost by site')} pad={false}><ul className="divide-y divide-border/60">{bySite.map((g) => <li key={g.key} className="flex justify-between gap-3 px-4 py-2 text-[13px]"><Link href={url({ p: g.key, id: '' })} className="min-w-0 truncate hover:text-gold">{site(g.key)}</Link><span className="whitespace-nowrap tabular-nums">{m3(g.loss)}<span className="text-muted"> · {pc(g.pct)}</span></span></li>)}</ul></Section>}
          </div>
        </div>
      </div>
      {sel && <Panel p={sel.p} s={sel.s} />}
    </div>
  );

  function Panel({ p, s }: { p: Pour; s: PourState }) {
    const used = usedOf(p), loss = lossOf(p), price = prices.get(p.project_id), top = Math.max(p.drawing ?? 0, p.ordered, p.came ?? 0, p.invoiced ?? 0), limit = lim(p);
    const four: [string, number | null, 'gold' | 'info' | 'ok' | 'warn'][] = [[tx('By the drawing'), p.drawing, 'gold'], [tx('Ordered'), p.ordered, 'info'], [tx('On the tickets'), p.came, 'ok'], [tx('Invoiced'), p.invoiced, 'warn']];
    return (
      <SidePanel title={`${elementName(p.element)}${p.location ? ` · ${p.location}` : ''}`} sub={`${site(p.project_id)} · ${fmtDay(p.pour_date)}`} close={url({ id: '' })} actions={<Link href={`/app/site/beton?id=${p.id}`} className="btn-ghost">{tx('Concrete order')}</Link>}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={POUR_TONE[s]}>{POUR_STATE[s]}</Pill><span className="text-[13px] text-muted">{pourText(p, limit, today)}</span></div>
          <ul className="space-y-3">{four.map(([l, v, tone]) => <li key={l}><div className="flex justify-between text-[13px]"><span>{l}</span><span className="tabular-nums">{m3(v)}</span></div><Bar value={v ?? 0} max={top || 1} tone={tone} /></li>)}</ul>
          {loss !== null && loss > 0 && <p className="text-[13px]">{price ? tx('{q} more than the form holds: about {a}.', { q: m3(loss), a: `${fmtNum(loss * price.price, 0)} ${price.cur}` }) : tx('{q} more than the form holds.', { q: m3(loss) })}</p>}
          {s !== 'ahead' && can && <Section title={tx('Compare with the drawing')}><form key={p.id} action={savePour} className="space-y-3"><input type="hidden" name="id" value={p.id} />
            <div className="grid grid-cols-2 items-start gap-3"><Field label={`${tx('Volume by the drawing')} (m³)`} required><input name="drawing" required inputMode="decimal" defaultValue={numberInput(p.drawing)} className="input text-end" /></Field><Field label={`${tx('Not poured here')} (m³)`} hint={tx('sent back, or poured elsewhere')}><input name="left" inputMode="decimal" defaultValue={p.left ? numberInput(p.left) : ''} className="input text-end" /></Field></div>
            <Field label={tx('Why is it different?')}><select name="why" defaultValue={p.why ?? ''} className="input"><option value="">{tx('Not explained')}</option>{Object.entries(WHY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tx('Note')}><input name="note" maxLength={300} defaultValue={p.note ?? ''} className="input" /></Field><button className="btn-gold">{tx('Save')}</button></form></Section>}
          <Props rows={[[tx('Order no.'), p.number], [tx('Concrete class'), gradeText(p.grade)], ...(p.crew ? [[tx('Crew'), p.crew] as [string, string]] : []), ...(p.vendor_id ? [[tx('Supplier'), vendors.name(p.vendor_id) ?? '—'] as [string, string]] : []), ...(p.truck_count ? [[tx('Mixer loads'), String(p.truck_count)] as [string, string]] : []), ...(used !== null && p.left ? [[tx('Stands in this form'), m3(used)] as [string, string]] : []), ...(p.note && !can ? [[tx('Note'), p.note] as [string, string]] : [])]} />
        </div>
      </SidePanel>
    );
  }
}
