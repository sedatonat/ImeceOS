import Link from 'next/link';
import { ClipboardCheck, Scale, TrendingDown } from 'lucide-react';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import { Empty, Field, Pill, Section, SidePanel, Stat, StatGrid, type Tone } from '@/components/ui';
import { ACTUAL_SOURCE, bidMargin, heldRows, margin, type Actual, type HeldRow } from '@/lib/bid-held';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { monthLabel } from '@/lib/finance';
import { amountInput, fmtDay, fmtMoney, fmtNum, pctText } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { requireActive } from '@/lib/session';
import { searchWords, type Item } from '@/lib/tender';
import { loadItems, loadTenders, tenderRights } from '@/lib/tender-server';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { dropActual, saveActual } from '../actions';
import { short } from '../parts';

type SP = { all?: string; t?: string; line?: string };
const P1 = (v: number | null) => (v === null ? '—' : pctText(fmtNum(v, 1))), signed = (v: number, s: string) => `${v > 0 ? '+' : ''}${s}`;
const TONE: Record<HeldRow['state'], Tone> = { dearer: 'danger', cheaper: 'ok', held: 'muted', open: 'muted' };

/** Won bids against what the work really costs: margin by margin, then line by line. The next bid reads it. */
export default async function Held(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), can = await tenderRights(supabase);
  if (!can.sees) return <div><PageTitle title={tx('Did our bid hold?')} /><div className="p-4 sm:p-6"><div className="card"><Empty title={tx('This page requires price permission')} text={tx('Because it contains bid amounts, it is closed to those without the “See prices and amounts” permission.')} /></div></div></div>;
  const [all, projects, { data: snaps }] = await Promise.all([loadTenders(supabase), loadProjects(supabase), supabase.from('fin_forecast_snapshots').select('project_id, period, revised_budget, eac, revenue').order('period', { ascending: false }).order('id').limit(1000)]);
  const won = all.filter((t) => t.stage === 'won' && t.project_id), last = new Map<string, any>();
  for (const s of snaps ?? []) if (!last.has(s.project_id)) last.set(s.project_id, s);
  const priced = won.filter((t) => t.items > 0), bills = new Map(await Promise.all(priced.map(async (t) => [t.id, await loadItems(supabase, t.id)] as [string, Item[]]))), t = priced.find((x) => x.id === sp.t) ?? priced[0], items = t ? bills.get(t.id)! : [];
  const rows = won.map((w) => { const s = last.get(w.project_id!), own = bills.has(w.id) ? bidMargin(bills.get(w.id)!, w) : null, was = own ?? margin(s?.revenue, s?.revised_budget), now = margin(s?.revenue, s?.eac); return { w, s, own: own !== null, was, now, moved: was === null || now === null ? null : now - was }; }).sort((a, b) => (a.moved ?? 99) - (b.moved ?? 99) || a.w.title.localeCompare(b.w.title, 'tr'));
  const { data: acts } = items.length ? await supabase.from('td_actuals').select('item_id, unit_cost, qty, source, note, on_day').in('item_id', items.map((i) => i.id)).order('item_id').limit(1000) : { data: [] as any[] };
  const H = t ? heldRows(items, (acts ?? []) as Actual[], t) : null, sel = H?.rows.find((r) => r.item.id === sp.line), act = (acts ?? []).find((a) => a.item_id === sel?.item.id) as Actual | undefined;
  // What we bought for the open lines in this project, to spare looking it up
  const ask = H ? H.rows.filter((r) => r.real === null || r.item.id === sel?.item.id) : [], { data: bought } = t && ask.length ? await supabase.rpc('td_bought', { p_project: t.project_id, p_words: ask.map((r) => searchWords(r.item.description)), p_units: ask.map((r) => r.item.unit ?? '') }) : { data: [] as any[] };
  const got = (id: string) => ((bought ?? []) as any[]).filter((b) => ask[b.i - 1]?.item.id === id && b.currency === t!.currency)[0] as { n: number; qty: number; unit_price: number; unit: string } | undefined;
  const to = (q: Partial<SP>) => { const u = new URLSearchParams(Object.entries({ t: sp.t, ...q }).filter(([, v]) => v) as [string, string][]); return `/app/tender/held${u.size ? `?${u}` : ''}`; };
  const worse = rows.filter((r) => (r.moved ?? 0) < -1), most = H?.rows.find((r) => (r.effect ?? 0) > 0);
  return (
    <div>
      <PageTitle title={tx('Did our bid hold?')} sub={tx('What we promised ourselves on the bid day, and what the work costs us today. The next bid shows these figures beside its lines.')} />
      <div className="space-y-4 p-4 sm:p-6">
        {!won.length ? <div className="card"><Empty title={tx('No won tender with a project yet')} text={tx('A tender appears here once it is won and handed over to its project.')} action={<Link href="/app/tender" className="btn-ghost">{tx('Tenders')}</Link>} /></div> : <>
          <StatGrid cols={3}>
            <Stat label={tx('Projects that earn less than planned')} value={tx('{a} of {b}', { a: worse.length, b: rows.length })} tone={worse.length ? 'warn' : 'ok'} icon={TrendingDown} sub={worse[0] ? tx('most: {n}, {p} points', { n: worse[0].w.title, p: fmtNum(worse[0].moved, 1) }) : tx('no margin fell by more than a point')} />
            {H && <Stat label={tx('Difference on the lines we know')} value={signed(H.effect, short(H.effect, t!.currency))} tone={H.effect > 0 ? 'danger' : 'ok'} icon={Scale} sub={most ? tx('most: {n}', { n: most.item.description }) : tx('nothing is dearer than in the bid')} />}
            {H && <Stat label={tx('Lines with a real cost')} value={tx('{a} of {b}', { a: H.known, b: H.rows.length })} icon={ClipboardCheck} sub={tx('{p} of the bid’s cost', { p: pctText(fmtNum(H.covered, 0)) })} bar={{ v: H.covered, max: 100, tone: 'gold' }} />}
          </StatGrid>
          <Section title={tx('Margin: planned and today')} sub={tx('Today: contract with its approved changes, less the cost expected at the end, at the last month end.')} pad={false}>
            <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Tender')}</th><th className="num">{tx('Planned')}</th><th className="num">{tx('Today')}</th><th className="num hidden sm:table-cell">{tx('Moved')}</th><th className="num hidden md:table-cell">{tx('In money')}</th></tr></thead>
              <tbody>{firstRows(rows, sp).map(({ w, s, own, was, now, moved }) => <tr key={w.id} className={t?.id === w.id ? 'bg-gold/5' : ''}><td>{w.items > 0 ? <Link href={to({ t: w.id })} scroll={false} className="font-medium hover:underline">{w.title}</Link> : <Link href={`/app/cost?p=${w.project_id}`} className="font-medium hover:underline">{w.title}</Link>}<div className="text-[12px] text-muted">{projects.of(w.project_id)?.job_no}{s && ` · ${tx('month end {m}', { m: monthLabel(s.period) })}`}</div></td>
                <td className="num whitespace-nowrap">{P1(was)}<div className="text-[11px] text-muted">{was === null ? '' : own ? tx('from our bid') : tx('from the budget')}</div></td><td className={`num whitespace-nowrap ${(now ?? 0) < 0 ? 'font-semibold text-danger' : ''}`}>{P1(now)}</td>
                <td className={`num hidden whitespace-nowrap sm:table-cell ${(moved ?? 0) < -1 ? 'text-danger' : (moved ?? 0) > 1 ? 'text-ok' : ''}`}>{moved === null ? '—' : tx('{n} points', { n: signed(moved, fmtNum(moved, 1)) })}</td><td className="num hidden whitespace-nowrap md:table-cell">{moved === null || !s ? '—' : signed(moved, short((Number(s.revenue) * moved) / 100, 'TRY'))}</td></tr>)}</tbody></table><MoreRows of={rows.length} /></div>
          </Section>
          {t && H && <Section title={tx('Line by line: {n}', { n: t.title })} sub={tx('Our cost of one unit, before general costs and profit. The line that moves the most money stands first.')} pad={false} action={priced.length > 1 ? <span className="flex flex-wrap gap-1.5">{priced.map((x) => <Link key={x.id} href={to({ t: x.id })} scroll={false} className={x.id === t.id ? 'btn-gold' : 'btn-ghost'}>{projects.of(x.project_id)?.job_no}</Link>)}</span> : undefined}>
            <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Description')}</th><th className="num hidden sm:table-cell">{tx('In the bid')}</th><th className="num">{tx('Today')}</th><th className="num">{tx('Difference')}</th><th className="num hidden md:table-cell">{tx('In money')}</th><th className="hidden lg:table-cell">{tx('Where it comes from')}</th></tr></thead>
              <tbody>{H.rows.map((r) => { const a = (acts ?? []).find((x) => x.item_id === r.item.id) as Actual | undefined, b = got(r.item.id); return (
                <tr key={r.item.id}><td><Link href={to({ line: r.item.id })} scroll={false} className="font-medium hover:underline">{r.item.description}</Link><div className="text-[12px] text-muted">{r.item.code} · {fmtNum(r.qty, 0)} {r.item.unit}<span className="sm:hidden"> · {tx('bid {v}', { v: fmtMoney(r.bid) })}</span></div></td>
                  <td className="num hidden whitespace-nowrap sm:table-cell">{fmtMoney(r.bid)}</td><td className="num whitespace-nowrap">{r.real === null ? <span className="text-muted">—</span> : fmtMoney(r.real)}</td>
                  <td className="num">{r.pct === null ? <span className="text-[12px] text-muted">{tx('not known')}</span> : <Pill tone={TONE[r.state]} dot={false}>{signed(r.pct, pctText(fmtNum(r.pct, 1)))}</Pill>}</td><td className={`num hidden whitespace-nowrap md:table-cell ${(r.effect ?? 0) > 0 && r.state === 'dearer' ? 'text-danger' : ''}`}>{r.effect === null ? '—' : signed(r.effect, short(r.effect, t.currency))}</td>
                  <td className="hidden text-[12px] text-muted lg:table-cell">{a ? <>{ACTUAL_SOURCE[a.source]} · {fmtDay(a.on_day)}{a.note && <div className="line-clamp-2 max-w-sm">{a.note}</div>}</> : b ? tx('bought {q} {u} at {p} on average', { q: fmtNum(b.qty, 0), u: b.unit, p: fmtMoney(b.unit_price) }) : ''}</td></tr>); })}</tbody></table></div>
          </Section>}
        </>}
      </div>
      {sel && t && <SidePanel title={sel.item.description} sub={[sel.item.code, t.title].filter(Boolean).join(' · ')} close={to({ line: '' })}>
        <div className="space-y-5">
          <Section title={tx('In the bid')}><dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px]">{([[tx('Labour'), Number(sel.item.labour_hours ?? 0) * Number(t.labour_rate ?? 0)], [tx('Material'), sel.item.material], [tx('Machine'), sel.item.machine], [tx('Subcontractor'), sel.item.subcontract]] as [string, number | null][]).filter(([, v]) => Number(v) > 0).map(([l, v]) => <div key={l} className="flex justify-between gap-3"><dt className="text-muted">{l}</dt><dd className="tabular-nums">{fmtMoney(v)}</dd></div>)}</dl><p className="mt-3 flex justify-between border-t border-border pt-2 text-[13px] font-semibold"><span>{tx('Cost of one unit')}</span><span className="tabular-nums">{fmtMoney(sel.bid)} {t.currency}</span></p></Section>
          {(() => { const b = got(sel.item.id); return b ? <p className="rounded-lg border border-border bg-surface-2/50 px-3 py-2 text-[13px]">{tx('Our orders in this project: {n} orders, {q} {u}, {p} on average. That is the material only; labour and machines come on top.', { n: b.n, q: fmtNum(b.qty, 0), u: b.unit, p: `${fmtMoney(b.unit_price)} ${t.currency}` })}</p> : null; })()}
          {can.price ? <Section title={tx('What it costs today')}><form key={act?.on_day ?? 'new'} action={saveActual} className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="item" value={sel.item.id} />
            <Field label={tx('Cost of one unit')} required hint={tx('Everything that goes into it, without general costs and profit')}><input name="unit_cost" required inputMode="decimal" defaultValue={act ? amountInput(act.unit_cost, 4) : ''} className="input text-end" /></Field>
            <Field label={tx('Quantity known today ({u})', { u: sel.item.unit ?? '' })} hint={tx('Empty: as in the bid, {q}', { q: fmtNum(sel.item.qty, 2) })}><input name="qty" inputMode="decimal" defaultValue={numberInput(act?.qty)} className="input text-end" /></Field>
            <Field label={tx('Where the figure comes from')}><select name="source" defaultValue={act?.source ?? 'typed'} className="input">{Object.entries(ACTUAL_SOURCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tx('Day')}><DateField name="on_day" defaultValue={act?.on_day ?? todayIst()} required /></Field>
            <Field label={tx('Why does it differ?')} wide hint={tx('The next estimator reads this')}><textarea name="note" rows={2} maxLength={300} defaultValue={act?.note ?? ''} className="input" /></Field>
            <div className="flex gap-2 sm:col-span-2"><button className="btn-gold">{tx('Save')}</button>{act && <DeleteButton formAction={dropActual} className="btn-ghost text-danger" what={sel.item.description}>{tx('Delete the figure')}</DeleteButton>}</div></form></Section>
            : act && <Section title={tx('What it costs today')}><p className="text-[15px] font-semibold tabular-nums">{fmtMoney(act.unit_cost)} {t.currency}</p><p className="mt-1 text-[13px] text-muted">{[ACTUAL_SOURCE[act.source], fmtDay(act.on_day), act.note].filter(Boolean).join(' · ')}</p></Section>}
        </div>
      </SidePanel>}
    </div>
  );
}
