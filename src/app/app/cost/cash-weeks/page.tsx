import Link from 'next/link';
import { Banknote } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, SidePanel, Stat, StatGrid, type Tone } from '@/components/ui';
import { AHEAD, BACK, GROUP_NAME, heldUp, worst, type Held } from '@/lib/cash-check';
import { loadCashBase, loadCashCheck, loadCashItems, loadCashLines, loadTills, tillFor } from '@/lib/cash-desk-server';
import { CASH_KIND, currenciesOf, IN_KINDS, lastDay, lowestOf, mondayOf, OUT_KINDS, rescue, shortage, shortMoney, SURE, unitOf, weeksOf, type CashKind, type Item, type Week } from '@/lib/cash-weeks';
import { addDays, dayDiff } from '@/lib/claims';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { percent, shortDay } from '@/lib/supply-chain';
import { L, tx } from '@/lib/tx';
import { CostNav } from '../nav';
import { addLine, dropLine, moveItem, paySalaries, saveBalances } from './actions';

type SP = { c?: string; s?: string; w?: string; k?: string; set?: string };
const EVERY = L({ once: 'Once', week: 'Every week', month: 'Every month', quarter: 'Every three months' }) as Record<string, string>;
const TONE: Record<string, Tone> = { known: 'ok', likely: 'gold', estimate: 'muted' };

/** Thirteen weeks ahead: which week runs short, and what can be done about it while there is still time. */
export default async function CashWeeks({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'maliyet'), can = rights.has('maliyet.cash.change'), base = await loadCashBase(supabase);
  const head = (more?: React.ReactNode) => <><PageHead title={tx('Weekly cash')} kicker={tx('The next 13 weeks, from the records where the amounts already stand')} sub={tx('Invoices, progress payments, orders, salaries, taxes, cheques and what clients owe are read where they are. You add only what no record knows, and move a payment to another day.')}>{more}</PageHead><CostNav at="/app/cost/cash-weeks" /></>;
  if (!base) return <div>{head()}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('Amounts are not shown to you')} text={tx('This page is for those with the right “Weekly cash, cheques and notes: see”.')} /></div></div></div>;
  const today = base.today, [items, lines, projects, tills, past] = await Promise.all([loadCashItems(supabase, lastDay(today)), loadCashLines(supabase), loadProjects(supabase), loadTills(supabase), loadCashCheck(supabase, addDays(mondayOf(today), -7 * (BACK + Math.max(...AHEAD))))]);
  const all = currenciesOf(base, items), cur = all.includes(sp.c ?? '') ? sp.c! : all[0] ?? 'TRY', sure = sp.s === 'sure';
  const url = (o: Partial<SP>) => `/app/cost/cash-weeks?${new URLSearchParams(Object.entries({ c: cur, s: sure ? 'sure' : undefined, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const site = (id: string | null) => (id ? projects.of(id)?.name ?? '' : ''), weeks = weeksOf(items, base, cur, !sure), floor = base.floors[cur] ?? 0, low = lowestOf(weeks), gap = shortage(weeks, floor), help = gap && rescue(items, base, cur, weeks, gap);
  const mine = items.filter((x) => x.currency === cur), held = mine.filter((x) => x.held), kinds = (list: readonly CashKind[]) => list.filter((k) => weeks.some((w) => w.by[k]));
  const unit = unitOf(weeks.flatMap((w) => [w.close, w.in, w.out])), n = (v: number | undefined) => (v ? fmtNum(v / unit.by, unit.by === 1 ? 0 : 1) : ''), range = (w: Week) => `${shortDay(w.start)} – ${shortDay(w.end)}`;
  // Two drawings over the same thirteen columns: the balance at the end of each week, and what comes in and goes out
  const top = Math.max(floor, ...weeks.map((w) => w.close), 1), bottom = Math.min(0, ...weeks.map((w) => w.close)), H = 96, y = (v: number) => ((v - bottom) / (top - bottom)) * H;
  const flow = Math.max(1, ...weeks.flatMap((w) => [w.in, w.out])), F = 42;
  const sel = weeks.find((w) => w.start === sp.w), kind = (sp.k ?? '') as CashKind | '', chosen = sel ? mine.filter((x) => !x.held && x.plan_on >= sel.start && x.plan_on <= sel.end && (!kind || x.kind === kind) && (!sure || x.sure !== 'estimate')).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)) : [];
  const check = heldUp(past.shots, past.moved, cur, today), kept = Math.max(0, ...check.map((c) => c.held[1].weeks)), far = worst(check, 4), miss = far ?? worst(check, 1), lesson = miss?.held[far ? 4 : 1];
  const here = url({ w: sel?.start, k: kind || undefined }), money = (v: number) => `${fmtNum(v, 0)} ${cur}`, late = (x: Item) => dayDiff(x.due_on, today);

  const Move = ({ x, to, back }: { x: Item; to?: string | null; back: string }) => (
    <form action={moveItem} className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-border bg-canvas p-2.5 sm:grid-cols-[150px_minmax(0,1fr)_auto_auto]">
      <input type="hidden" name="item" value={x.item} /><input type="hidden" name="back" value={back} />
      <DateField name="on" min={today} defaultValue={to ?? x.plan_on} aria-label={tx('New day')} />
      <input name="note" maxLength={300} defaultValue={x.note ?? ''} placeholder={tx('Why, e.g. agreed on the phone')} aria-label={tx('Note')} className="input max-sm:order-last max-sm:col-span-2" />
      <button name="how" value="move" className="btn-ghost">{tx('Move')}</button>
      {x.moved || x.held ? <button name="how" value="own" className="btn-ghost">{tx('Own day')}</button> : <button name="how" value="hold" className="btn-ghost">{tx('Hold it')}</button>}
    </form>);
  const Row = ({ x }: { x: Item }) => { const run = x.kind === 'payroll' && x.sure === 'known' ? x.href?.split('/').pop() : undefined; return (
    <li className="px-4 py-2.5 text-[13px]">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
        <span className="min-w-0">{x.href ? <Link href={x.href} className="block truncate font-medium hover:text-gold">{x.who ?? x.ref ?? CASH_KIND[x.kind]}</Link> : <span className="block truncate font-medium">{x.ref}</span>}
          <span className="block text-[12px] text-muted">{[x.who ? x.ref : null, site(x.project_id), tx('due {d}', { d: fmtDay(x.due_on) }), x.plan_on !== x.due_on ? tx('expected {d}', { d: fmtDay(x.plan_on) }) : null].filter(Boolean).join(' · ')}</span>
          {(x.moved || x.held) && <span className="block text-[12px] text-gold">{x.held ? tx('on hold') : tx('moved by hand')}{x.note ? ` · ${x.note}` : ''}</span>}</span>
        <span className="text-end tabular-nums"><b className="font-medium">{x.held ? money(Math.abs(x.amount)) : money(x.amount)}</b><span className="mt-0.5 block"><Pill tone={TONE[x.sure]}>{SURE[x.sure]}</Pill></span></span>
      </div>
      {can && <details className="mt-1"><summary className="cursor-pointer select-none text-[12px] text-gold">{run ? tx('Paid, or another day') : tx('Another day')}</summary>
        {run && <form action={paySalaries} className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-border bg-canvas p-2.5 sm:grid-cols-[150px_minmax(0,1fr)_auto]"><input type="hidden" name="run" value={run} /><input type="hidden" name="back" value={here} />
          <DateField name="on" max={today} defaultValue={today} aria-label={tx('Paid on')} /><select name="account" defaultValue={tillFor(tills, cur)?.id} aria-label={tx('From which account')} className="input">{tills.filter((t) => t.currency === cur).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select><button className="btn-ghost max-sm:col-span-2">{tx('Paid')}</button></form>}
        <Move x={x} back={here} /></details>}
    </li>); };
  // What was expected so long before, and how far it was off: red when less came in or more went out
  const Then = ({ h }: { h: Held }) => <td className="text-end tabular-nums">{h.weeks ? <>{shortMoney(h.expected)}{h.off !== null && <span className={`block text-[12px] ${Math.abs(h.off) < 5 ? 'text-muted' : h.off < 0 === h.expected > 0 ? 'text-danger' : 'text-ok'}`}>{h.off > 0 ? '+' : ''}{percent(h.off)}</span>}</> : <span className="text-border">·</span>}</td>;
  const Cell = ({ w, k }: { w: Week; k: CashKind }) => <td className="!px-1.5 text-end tabular-nums">{w.by[k] ? k === 'usual' ? <span className="text-muted">{n(w.by[k])}</span> : <Link href={url({ w: w.start, k })} scroll={false} className="hover:text-gold hover:underline">{n(w.by[k])}</Link> : <span className="text-border">·</span>}</td>;
  const Group = ({ title, list }: { title: string; list: CashKind[] }) => list.length ? <><tr className="bg-surface-2/50"><td colSpan={weeks.length + 1} className="!py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{title}</td></tr>
    {list.map((k) => <tr key={k}><td className="sticky start-0 z-[1] bg-surface !pe-2">{CASH_KIND[k]}</td>{weeks.map((w) => <Cell key={w.start} w={w} k={k} />)}</tr>)}</> : null;

  return (
    <div>
      {head(can && <Link href={url({ set: '1' })} scroll={false} className="btn-ghost">{tx('Balances and own lines')}</Link>)}
      <div className="space-y-4 p-4 sm:p-6">
        {!all.length ? <div className="card"><Empty icon={Banknote} title={tx('No bank account yet')} text={tx('Open the bank accounts in Accounting; the weeks start from their balance.')} action={<Link href="/app/accounting/bank" className="btn-ghost">{tx('Bank and cash')}</Link>} /></div> : <>
          <StatGrid>{all.slice(0, 4).map((c) => { const ws = c === cur ? weeks : weeksOf(items, base, c, !sure), l = lowestOf(ws), f = base.floors[c] ?? 0, bad = l.close < f - 0.5; return (
            <Stat key={c} href={url({ c })} label={`${c}${c === cur ? ` · ${tx('shown below')}` : ''}`} value={shortMoney(l.close)} tone={bad ? 'danger' : 'ok'} sub={`${tx('lowest, week of {d}', { d: shortDay(l.start) })} · ${tx('now {a}', { a: shortMoney(ws[0].open) })}`} />); })}</StatGrid>

          <Section title={gap ? tx('{c}: short from the week of {d}', { c: cur, d: shortDay(weeks[gap.from].start) }) : tx('{c}: no week falls below the floor', { c: cur })} pad={false}
            sub={gap ? gap.until === null ? tx('Up to {a} missing; the floor is {f}', { a: shortMoney(gap.need), f: shortMoney(floor) }) : tx('Until the week of {d} up to {a} missing; the floor is {f}', { d: shortDay(weeks[gap.until].start), a: shortMoney(gap.need), f: shortMoney(floor) }) : tx('Lowest in the week of {d}: {a}. The floor is {f}', { d: shortDay(low.start), a: shortMoney(low.close), f: shortMoney(floor) })}
            action={<Link href={url({ s: sure ? undefined : 'sure' })} scroll={false} className="btn-ghost max-sm:hidden">{sure ? tx('Add the estimates') : tx('Without estimates')}</Link>}>
            <div className="hidden overflow-x-auto md:block"><table className="tbl w-full min-w-[1080px] table-fixed text-[12px]">
              <thead><tr><th className="sticky start-0 z-[2] w-[196px] bg-surface">{unit.name ? `${unit.name} ${cur}` : cur}</th>{weeks.map((w, i) => <th key={w.start} className="!px-1.5 !text-end"><Link href={url({ w: w.start })} scroll={false} title={range(w)} className="hover:text-gold">{i ? shortDay(w.start) : tx('this week')}</Link></th>)}</tr></thead>
              <tbody>
                <tr><td className="sticky start-0 z-[1] bg-surface align-top"><b className="block font-semibold">{tx('End of the week')}</b><span className="mt-1 flex items-center gap-1.5 text-[11px] text-muted"><span className="w-4 border-t-2 border-dashed border-danger/70" />{tx('floor')}</span></td>
                  {weeks.map((w) => { const bad = w.close < floor - 0.5; return <td key={w.start} className="!px-0 !pb-2 !pt-4 align-bottom"><Link href={url({ w: w.start })} scroll={false} title={`${range(w)}: ${money(w.close)}`} className="group block">
                    <span className="relative block" style={{ height: H + 14 }}>
                      {w === low && <span className="absolute inset-x-0 text-center text-[11px] font-semibold tabular-nums" style={{ bottom: Math.max(y(w.close), y(0)) + 1 }}><span className="bg-surface px-0.5">{n(w.close) || '0'}</span></span>}
                      <span className={`absolute inset-x-[22%] rounded-t ${bad ? 'bg-danger' : 'bg-accent'} transition group-hover:opacity-80`} style={{ bottom: Math.min(y(w.close), y(0)), height: Math.max(2, Math.abs(y(w.close) - y(0))) }} />
                      <span className="absolute inset-x-0 border-t border-border" style={{ bottom: y(0) }} />{floor > 0 && <span className="absolute inset-x-0 border-t-2 border-dashed border-danger/70" style={{ bottom: y(floor) }} />}
                    </span></Link></td>; })}</tr>
                <tr className="font-semibold"><td className="sticky start-0 z-[1] bg-surface">{tx('Balance')}</td>{weeks.map((w) => <td key={w.start} className={`!px-1.5 text-end tabular-nums ${w.close < floor - 0.5 ? 'text-danger' : ''}`}>{n(w.close) || '0'}</td>)}</tr>
                <tr><td className="sticky start-0 z-[1] bg-surface align-middle"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-ok" />{tx('Comes in')}</span><span className="mt-1.5 flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-gold" />{tx('Goes out')}</span></td>
                  {weeks.map((w) => <td key={w.start} className="!px-0 !py-2"><Link href={url({ w: w.start })} scroll={false} title={`${range(w)}: + ${money(w.in)} / − ${money(w.out)}`} className="group relative block" style={{ height: F * 2 + 2 }}>
                    <span className="absolute inset-x-[30%] rounded-t bg-ok group-hover:opacity-80" style={{ bottom: F + 1, height: (w.in / flow) * F }} /><span className="absolute inset-x-[30%] rounded-b bg-gold group-hover:opacity-80" style={{ top: F + 1, height: (w.out / flow) * F }} /><span className="absolute inset-x-0 border-t border-border" style={{ top: F }} /></Link></td>)}</tr>
                <Group title={tx('Comes in')} list={kinds(IN_KINDS)} /><Group title={tx('Goes out')} list={kinds(OUT_KINDS)} />
              </tbody></table></div>
            <ul className="divide-y divide-border/60 md:hidden">{weeks.map((w, i) => { const bad = w.close < floor - 0.5; return <li key={w.start}><Link href={url({ w: w.start })} scroll={false} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 text-[13px]">
              <span className="min-w-0"><b className="block font-medium">{i ? range(w) : tx('this week')}</b><span className="block text-[12px] tabular-nums text-muted">+ {shortMoney(w.in)} · − {shortMoney(w.out)}</span></span>
              <span className={`text-end font-semibold tabular-nums ${bad ? 'text-danger' : ''}`}>{shortMoney(w.close)}{bad && <span className="block text-[11px] font-normal">{tx('below the floor')}</span>}</span></Link></li>; })}</ul>
            {!sure && (base.usual[cur] ?? 0) > 0 && <p className="border-t border-border/60 px-4 py-2.5 text-[12px] text-muted">{tx('From the fifth week on, purchases are filled up to an ordinary week of the last three months ({a}), because their invoices have not come yet.', { a: shortMoney(base.usual[cur]) })}</p>}
          </Section>

          {gap && help && <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Section title={tx('Payments that can wait')} pad={false} sub={help.to ? tx('Moved after {d}, the ones not in grey are enough', { d: fmtDay(help.to) }) : tx('The account does not recover in 13 weeks: moving days does not help')}>
              {help.wait.length ? <ul className="divide-y divide-border/60">{help.wait.map(({ x, enough }) => <li key={x.item} className={`px-4 py-2.5 text-[13px] ${enough ? 'opacity-60' : ''}`}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3"><span className="min-w-0">{x.href ? <Link href={x.href} className="block truncate font-medium hover:text-gold">{x.who ?? x.ref}</Link> : <b className="block truncate font-medium">{x.ref}</b>}<span className="block truncate text-[12px] text-muted">{[CASH_KIND[x.kind], x.who ? x.ref : null, late(x) > 0 ? tx('{n} days past due', { n: late(x) }) : tx('due {d}', { d: fmtDay(x.due_on) })].filter(Boolean).join(' · ')}</span></span><b className="font-medium tabular-nums">{money(-x.amount)}</b></div>
                {can && <details className="mt-1"><summary className="cursor-pointer select-none text-[12px] text-gold">{tx('Another day')}</summary><Move x={x} to={help.to} back={url({})} /></details>}</li>)}</ul>
                : <Empty compact title={tx('Nothing here can wait')} text={tx('Salaries, taxes and cheques have a fixed day.')} />}
            </Section>
            <Section title={tx('Money to ask for')} pad={false} sub={tx('Due before that week ends, but expected after it')}>
              {help.late.length || help.spare.length ? <ul className="divide-y divide-border/60">
                {help.late.map((x) => <li key={x.item} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-2.5 text-[13px]"><span className="min-w-0">{x.href ? <Link href={x.href} className="block truncate font-medium hover:text-gold">{x.who ?? x.ref}</Link> : x.who}<span className="block truncate text-[12px] text-muted">{[x.ref, site(x.project_id), late(x) > 0 ? tx('{n} days past due', { n: late(x) }) : tx('due {d}', { d: fmtDay(x.due_on) }), tx('expected {d}', { d: fmtDay(x.plan_on) })].filter(Boolean).join(' · ')}</span></span><b className="font-medium tabular-nums">{money(x.amount)}</b></li>)}
                {help.spare.map((v) => <li key={v.currency} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-2.5 text-[13px]"><span className="min-w-0"><b className="block font-medium">{tx('The {c} account can spare', { c: v.currency })}</b><span className="block text-[12px] text-muted">{tx('without falling below its own floor in 13 weeks')}</span></span><b className="font-medium tabular-nums">{fmtNum(v.amount, 0)} {v.currency}</b></li>)}</ul>
                : <Empty compact title={tx('No client money is late')} />}
            </Section></div>}

          {held.length > 0 && <Section title={tx('Held payments')} n={held.length} pad={false} sub={tx('Not in the weeks until somebody releases them')}><ul className="divide-y divide-border/60">{held.map((x) => <Row key={x.item} x={x} />)}</ul></Section>}

          <Section title={tx('Did the forecast hold?')} pad={false} sub={!kept ? undefined : miss && lesson ? `${GROUP_NAME[miss.group]}: ${lesson.expected > 0 ? far ? tx('for every 100 expected four weeks before, {n} came in', { n: 100 + lesson.off! }) : tx('for every 100 expected a week before, {n} came in', { n: 100 + lesson.off! }) : far ? tx('for every 100 expected four weeks before, {n} went out', { n: 100 + lesson.off! }) : tx('for every 100 expected a week before, {n} went out', { n: 100 + lesson.off! })}` : tx('The last weeks came close to what was expected.')}>
            {kept ? <div className="overflow-x-auto"><table className="tbl w-full text-[13px]">
              <thead><tr><th>{tx('{n} full weeks, {c}', { n: kept, c: cur })}</th><th className="!text-end">{tx('Happened')}</th><th className="!text-end">{tx('Expected a week before')}</th><th className="!text-end">{tx('Expected four weeks before')}</th></tr></thead>
              <tbody>{check.map((c) => <tr key={c.group}><td className="font-medium">{GROUP_NAME[c.group]}</td><td className="text-end tabular-nums">{shortMoney(c.held[1].happened)}</td>{AHEAD.map((a) => <Then key={a} h={c.held[a]} />)}</tr>)}</tbody></table></div>
              : <Empty compact title={tx('The forecast is put aside every Monday')} text={tx('A week later, what really came in and went out stands next to it here.')} />}
          </Section>
        </>}
      </div>

      {sel && !sp.set && <SidePanel wide title={kind ? CASH_KIND[kind] : tx('Week of {d}', { d: shortDay(sel.start) })} sub={`${range(sel)} · ${tx('{n} lines', { n: chosen.length })} · ${money(chosen.reduce((a, x) => a + x.amount, 0))}`} close={url({})}>
        <div className="space-y-4">
          {!kind && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{([[tx('Start'), sel.open], [tx('Comes in'), sel.in], [tx('Goes out'), -sel.out], [tx('End of the week'), sel.close]] as [string, number][]).map(([l, v]) => <div key={l} className="rounded-lg border border-border px-3 py-2"><dt className="text-[11px] text-muted">{l}</dt><dd className={`text-[14px] font-semibold tabular-nums ${v < floor && l === tx('End of the week') ? 'text-danger' : ''}`}>{fmtNum(v, 0)}</dd></div>)}</dl>}
          {(kind ? [kind] : [...IN_KINDS, ...OUT_KINDS]).map((k) => { const list = chosen.filter((x) => x.kind === k); return list.length ? <Section key={k} title={CASH_KIND[k]} n={list.length} pad={false} sub={money(list.reduce((a, x) => a + x.amount, 0))}><ul className="divide-y divide-border/60">{list.slice(0, kind ? 60 : 8).map((x) => <Row key={x.item} x={x} />)}</ul>
            {list.length > (kind ? 60 : 8) && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{kind ? tx('{n} smaller ones are not listed', { n: list.length - 60 }) : <Link href={url({ w: sel.start, k })} scroll={false} className="text-gold hover:underline">{tx('All {n}', { n: list.length })}</Link>}</p>}</Section> : null; })}
          {!chosen.length && <Empty compact title={tx('Nothing is expected in this week')} />}
        </div></SidePanel>}

      {sp.set && can && <SidePanel wide title={tx('Balances and own lines')} close={url({})}>
        <div className="space-y-5">
          <form action={saveBalances} className="space-y-3"><input type="hidden" name="back" value={url({ set: '1' })} /><input type="hidden" name="on" value={today} />
            <Section title={tx('What the bank shows today')} sub={tx('The weeks start from this balance. Left empty, they start from the books')} pad={false}><ul className="divide-y divide-border/60">{base.accounts.map((a) => <li key={a.id} className="grid grid-cols-1 items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-[13px] sm:grid-cols-[minmax(0,1fr)_190px]">
              <span className="min-w-0"><b className="block truncate font-medium">{a.name}</b><span className="block text-[12px] text-muted">{tx('in the books {a}', { a: `${fmtNum(a.books, 0)} ${a.currency}` })}{a.on ? ` · ${tx('bank on {d}: {a}', { d: fmtDay(a.on), a: fmtNum(a.counted, 0) })}` : ''}</span></span>
              <input name={`bal:${a.id}`} inputMode="decimal" defaultValue={a.on === today ? numberInput(a.counted) : ''} placeholder={a.currency} aria-label={tx('Balance of {a}', { a: a.name })} className="input text-end" /></li>)}</ul></Section>
            <Section title={tx('Cash floor')} sub={tx('The least you want to keep; a week below it is shown in red')}><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{all.map((c) => <Field key={c} label={c}><input name={`floor:${c}`} inputMode="decimal" defaultValue={numberInput(base.floors[c])} className="input text-end" /></Field>)}</div></Section>
            <button className="btn-gold w-full">{tx('Save')}</button></form>
          <Section title={tx('Own lines')} n={lines.length} sub={tx('Only what no record knows: a loan instalment, a dividend, the rent of the head office')} pad={false}>
            {lines.length > 0 && <ul className="divide-y divide-border/60">{lines.map((l) => <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 px-4 py-2 text-[13px]"><span className="min-w-0"><b className="block truncate font-medium">{l.name}</b><span className="block text-[12px] text-muted">{EVERY[l.every]} · {fmtDay(l.first_on)}{l.until ? ` – ${fmtDay(l.until)}` : ''} · {SURE[l.sure]}</span></span><span className="tabular-nums">{fmtNum(l.amount, 0)} {l.currency}</span>
              <form action={dropLine}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value={url({ set: '1' })} /><ConfirmButton className="text-[12px] text-danger" title={tx('Delete this line?')} message={tx('It is taken out of all weeks.')}>{tx('Delete')}</ConfirmButton></form></li>)}</ul>}
            <details className="border-t border-border/60 px-4 py-3" open={!lines.length}><summary className="cursor-pointer select-none text-[13px] font-medium text-gold">{tx('Add a line')}</summary>
              <form action={addLine} data-reset className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="back" value={url({ set: '1' })} />
                <Field label={tx('What it is')} required wide><input name="name" required maxLength={200} placeholder={tx('e.g. loan instalment')} className="input" /></Field>
                <Field label={tx('Direction')}><select name="way" className="input"><option value="out">{tx('Goes out')}</option><option value="in">{tx('Comes in')}</option></select></Field>
                <Field label={tx('Amount')} required><span className="flex gap-2"><input name="amount" required inputMode="decimal" className="input text-end" /><select name="currency" defaultValue={cur} aria-label={tx('Currency')} className="input !w-24">{[...new Set([...all, 'TRY', 'USD', 'EUR'])].map((c) => <option key={c}>{c}</option>)}</select></span></Field>
                <Field label={tx('First day')} required><DateField name="first_on" required min={today} /></Field>
                <Field label={tx('Repeats')}><select name="every" className="input">{Object.entries(EVERY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <Field label={tx('Last day, if it repeats')}><DateField name="until" /></Field>
                <Field label={tx('How sure is it?')}><select name="sure" className="input">{Object.entries(SURE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <button className="btn-ghost sm:col-span-2">{tx('Add')}</button></form></details>
          </Section></div></SidePanel>}
    </div>
  );
}
