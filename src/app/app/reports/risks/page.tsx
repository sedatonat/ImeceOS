import Link from 'next/link';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, CalendarClock, HardHat, Hourglass, Landmark, Mountain, PencilRuler, PiggyBank, Plus, ScrollText, ShieldAlert, Stamp, TriangleAlert, Truck, Users } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Bar, Empty, Field, Pill, Props, Section, Select, SidePanel, Stat, StatGrid, StatusTabs, Timeline, type Tone } from '@/components/ui';
import { shortMoney } from '@/lib/cash-weeks';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { loadProjects } from '@/lib/design-server';
import { fxTo } from '@/lib/finance';
import { fmtDay, fmtNum, amountInput } from '@/lib/format';
import { loadLooks, loadReserves, loadRisks, loadSignals } from '@/lib/oversight-server';
import { CHANCE, CHANCE_PCT, RESPONSE, RISK_KIND, RISK_KINDS, actionLate, byWeight, coverOf, draftOf, expected, likely, lookDue, signalText, trend, type Look, type Risk, type RiskKind } from '@/lib/risks';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { percent } from '@/lib/supply-chain';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { Left, PeopleSelect, ProjectPick, ProjectSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { endRisk, lookAtRisk, passSignal, saveRisk } from './actions';
import { numberInput } from '@/lib/number';

type SP = { v?: string; p?: string; id?: string; new?: string; s?: string };
const ICON: Record<RiskKind, any> = { contract: ScrollText, money: Banknote, time: CalendarClock, supply: Truck, people: Users, ground: Mountain, safety: HardHat, permit: Stamp, design: PencilRuler, other: TriangleAlert };
const TONE: Record<number, Tone> = { 1: 'muted', 2: 'muted', 3: 'gold', 4: 'warn', 5: 'danger' }, CURS = ['TRY', 'EUR', 'USD', 'GBP', 'RUB'];
const chanceText = (c: number) => `${CHANCE[c]} · ${percent(CHANCE_PCT[c])}`;
const VIEWS = ['open', 'look', 'happened', 'closed'] as const;

/** Project risks: what may go wrong, what it would cost, who looks after it. The records point at risks nobody has written down. */
export default async function Risks(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive(), today = todayIst();
  const rights = await loadRights(supabase, 'rapor'), sees = rights.has('rapor.risks.view'), manage = rights.has('rapor.risks.change'), write = manage || rights.has('rapor.risks.create');
  const [every, signals, reserves, projects, people, fx, looks, supply] = await Promise.all([loadRisks(supabase), sees ? loadSignals(supabase) : [], sees ? loadReserves(supabase) : [], loadProjects(supabase), loadPeople(supabase), fxTo(supabase, 'TRY'),
    loadLooks(supabase, { from: addDays(today, -365) }), supabase.from('supply_risks').select('id', { count: 'exact', head: true }).eq('status', 'open')]);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, p: sp.p, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/reports/risks${q ? `?${q}` : ''}`; };
  const rate = (from: string, to: string) => { const a = fx.rate(from), b = fx.rate(to); return a && b ? a / b : null; }, home = (r: Risk) => (expected(r) ?? 0) * (r.currency === 'TRY' ? 1 : fx.rate(r.currency) || 0);
  const all = every.filter((r) => !sp.p || r.project_id === sp.p), open = all.filter((r) => r.status === 'open').sort(byWeight(home)), due = open.filter((r) => lookDue(r, today)), late = open.filter((r) => actionLate(r, today));
  const view = VIEWS.find((v) => v === sp.v) ?? 'open', rows = view === 'open' ? open : view === 'look' ? [...open.filter((r) => lookDue(r, today) || actionLate(r, today))].sort((a, b) => a.review_on.localeCompare(b.review_on)) : all.filter((r) => r.status === view).sort((a, b) => (b.ended_on ?? '').localeCompare(a.ended_on ?? ''));
  const hints = signals.filter((s) => !sp.p || s.project_id === sp.p), cover = reserves.filter((r) => !sp.p || r.project_id === sp.p).map((r) => ({ r, c: coverOf(r, every, rate) })).filter(({ r, c }) => r.amount > 0 || c.expected > 0).sort((a, b) => Number(b.c.short) - Number(a.c.short) || b.c.expected / (b.r.amount || 1) - a.c.expected / (a.r.amount || 1)), short = cover.filter(({ c }) => c.short);
  const byRisk = new Map<string, Look[]>(); for (const l of looks) byRisk.set(l.risk_id, [...(byRisk.get(l.risk_id) ?? []), l]);
  const sel = every.find((r) => r.id === sp.id) ?? null, may = (r: Risk) => manage || r.owner_id === user.id || r.created_by === user.id, history = sel ? (await loadLooks(supabase, { risk: sel.id })).sort((a, b) => b.created_at.localeCompare(a.created_at)) : [];
  const from = sp.new && sp.s ? signals.find((s) => s.key === sp.s) : undefined, draft: Partial<Risk> = from ? draftOf(from) : { project_id: sp.p ?? null };
  const place = (id: string | null) => (id ? projects.of(id)?.name ?? '—' : tx('The company')), money = (v: number | null, cur: string) => (v === null ? '—' : `${fmtNum(v)} ${cur}`), total = open.reduce((a, r) => a + home(r), 0);
  const arrow = (r: Risk) => { const t = trend(byRisk.get(r.id) ?? []); return t === null ? <span className="text-muted">·</span> : <span title={t === 'up' ? tx('Bigger than at the last look') : t === 'down' ? tx('Smaller than at the last look') : tx('As at the last look')} className={t === 'up' ? 'text-danger' : t === 'down' ? 'text-ok' : 'text-muted'}>{t === 'up' ? <ArrowUpRight size={16} /> : t === 'down' ? <ArrowDownRight size={16} /> : <ArrowRight size={16} />}</span>; };
  const rhythm = tx('Left empty: in two weeks if it is likely, otherwise in a month');
  const grid = 'grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 lg:grid-cols-[minmax(0,1fr)_170px_150px_70px_24px_130px] lg:gap-x-4';
  return (
    <div>
      <PageTitle title={tx('Project risks')} sub={tx('What may go wrong, what it would cost and who keeps an eye on it. The list is worth something only when somebody looks at it again.')}>
        <ProjectPick list={projects.live} cur={sp.p} keep={{ v: sp.v }} />
        {write && <Link href={url({ new: '1' })} scroll={false} className="btn-gold"><Plus size={16} />{tx('Report a risk')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!sees && <p className="rounded-lg border border-border bg-surface-2/50 px-3 py-2 text-[13px] text-muted">{tx('You see the risks that you reported or that you look after.')}</p>}
        <StatGrid>
          <Stat label={tx('Open risks')} value={open.length} icon={ShieldAlert} href={url({ v: undefined })} sub={open.some(likely) ? tx('{n} of them likely', { n: open.filter(likely).length }) : tx('none of them likely')} />
          <Stat label={tx('Expected loss')} value={<>{shortMoney(total)} <span className="text-[13px] font-medium">TRY</span></>} icon={Banknote} sub={tx('chance × cost, at today’s rates')} />
          <Stat label={tx('Nobody has looked')} value={due.length} icon={Hourglass} tone={due.length ? 'warn' : 'ok'} href={url({ v: 'look' })} sub={late.length ? tx('{n} measures are late', { n: late.length }) : tx('no measure is late')} />
          <Stat label={tx('Reserve falls short')} value={cover.length ? short.length : '—'} icon={PiggyBank} tone={short.length ? 'danger' : cover.length ? 'ok' : undefined} href={cover.length ? '#reserve' : undefined} sub={cover.length ? tx('of {n} projects with a reserve', { n: cover.length }) : tx('no project has a reserve code')} />
        </StatGrid>

        {hints.length > 0 && <Section title={tx('What the records say')} n={hints.length} sub={tx('Found in the programme, the budget, the orders and the site records; nobody has written these down as a risk yet')} pad={false}>
          <ul className="divide-y divide-border/60">{hints.slice(0, 6).map(hint)}</ul>
          {hints.length > 6 && <details className="border-t border-border/60"><summary className="cursor-pointer px-4 py-2.5 text-[13px] font-medium">{tx('{n} more', { n: hints.length - 6 })}</summary><ul className="divide-y divide-border/60 border-t border-border/60">{hints.slice(6).map(hint)}</ul></details>}
        </Section>}

        <div className="card">
          <div className="flex flex-wrap items-center justify-between gap-x-4 px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'open' ? undefined : k })} tabs={[{ k: 'open', l: tx('Open'), n: open.length }, { k: 'look', l: tx('To look at'), n: new Set([...due, ...late].map((r) => r.id)).size, tone: 'warn' }, { k: 'happened', l: tx('It happened'), n: all.filter((r) => r.status === 'happened').length }, { k: 'closed', l: tx('Gone by'), n: all.filter((r) => r.status === 'closed').length }]} />
            {!!supply.count && <Link href="/app/supply-risks" className="px-2 py-2 text-[13px] text-muted hover:text-ink">{tx('{n} supply risks are on their own page', { n: supply.count })} →</Link>}</div>
          {!rows.length ? <Empty title={view === 'open' ? tx('No risk is written down') : tx('Nothing here')} text={view === 'open' ? tx('Start with the three things that would hurt this project most.') : undefined} />
            : <ul className="divide-y divide-border/60">{rows.map((r) => { const Icon = ICON[r.kind], e = expected(r); return (
              <li key={r.id}><Link href={url({ id: r.id })} scroll={false} className={`grid ${grid} px-4 py-2.5 text-[13px] hover:bg-surface-2/50 ${sel?.id === r.id ? 'bg-gold/10' : ''}`}>
                <span className="col-span-2 flex min-w-0 items-center gap-3 lg:col-span-1"><Icon size={16} className="shrink-0 text-muted" aria-label={RISK_KIND[r.kind]} /><span className="min-w-0"><b className="block font-medium lg:truncate">{r.title}</b><span className="block text-[12px] text-muted lg:truncate">{[r.number, place(r.project_id), people.name(r.owner_id)].join(' · ')}</span></span></span>
                {r.status === 'open' ? <>
                  <span className="ps-7 lg:ps-0"><Pill tone={TONE[r.chance]}>{chanceText(r.chance)}</Pill></span>
                  <span className="hidden text-end tabular-nums lg:block"><span className="block">{money(e, r.currency)}</span>{e !== null && <span className="block text-[12px] text-muted">{tx('worst {v}', { v: shortMoney(r.amount!) })}</span>}</span>
                  <span className="hidden text-end tabular-nums lg:block">{r.days ? tx('{n} days', { n: r.days }) : '—'}</span><span className="hidden lg:block">{arrow(r)}</span>
                  <span className="lg:text-end">{actionLate(r, today) ? <Pill tone="danger">{tx('measure late')}</Pill> : <Left days={dayDiff(today, r.review_on)} />}</span></>
                  : <><span className="ps-7 text-[12px] text-muted lg:col-span-2 lg:ps-0 lg:text-end">{fmtDay(r.ended_on)}</span><span className="text-end tabular-nums lg:col-span-3">{r.status === 'happened' ? <>{money(r.real_amount, r.currency)}<span className="block text-[12px] text-muted">{tx('expected {v}', { v: money(e, r.currency) })}</span></> : <span className="text-muted">{money(e, r.currency)}</span>}</span></>}
              </Link></li>); })}</ul>}
        </div>

        {cover.length > 0 && <div id="reserve"><Section title={tx('Does the reserve cover them?')} sub={tx('The money set aside for surprises against the expected loss of the open risks')} pad={false}>
          <ul className="divide-y divide-border/60">{cover.map(({ r, c }) => <li key={r.project_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 text-[13px] lg:grid-cols-[minmax(0,1fr)_200px_180px_180px_190px]">
            <span className="min-w-0"><Link href={url({ p: r.project_id })} className="block truncate font-medium hover:underline">{place(r.project_id)}</Link><span className="block truncate text-[12px] text-muted">{r.booked ? tx('Orders are booked on code {c} too, so less is left in truth', { c: r.code }) : tx('Code {c} of the budget', { c: r.code })}</span></span>
            <span className="hidden lg:block" title={tx('{a} expected of {b}', { a: money(c.expected, r.currency), b: money(r.amount, r.currency) })}><Bar value={r.amount ? Math.min(100, (c.expected / r.amount) * 100) : 100} tone={c.short ? 'danger' : c.expected > r.amount * 0.7 ? 'warn' : 'ok'} h={8} /></span>
            <span className="hidden text-end tabular-nums lg:block">{money(r.amount, r.currency)}<span className="block text-[12px] text-muted">{tx('set aside')}</span></span>
            <span className="hidden text-end tabular-nums lg:block">{money(c.expected, r.currency)}<span className="block text-[12px] text-muted">{c.blank ? tx('expected, {n} without a figure', { n: c.blank }) : tx('expected')}</span></span>
            <span className="text-end"><Pill tone={c.short ? 'danger' : 'ok'}>{c.short ? tx('{v} short', { v: `${shortMoney(-c.left)} ${r.currency}` }) : tx('{v} left', { v: `${shortMoney(c.left)} ${r.currency}` })}</Pill></span></li>)}</ul>
        </Section></div>}
      </div>

      {sp.new && write && <SidePanel wide title={from ? tx('Write it down') : tx('Report a risk')} sub={from ? signalText(from).why : tx('One line is enough; the rest can wait')} close={url({})}>{form(draft)}</SidePanel>}

      {sel && !sp.new && <SidePanel wide title={sel.title} sub={[sel.number, place(sel.project_id), RISK_KIND[sel.kind]].join(' · ')} close={url({})} actions={<Link href={`/app/reports/decisions?${new URLSearchParams({ new: '1', t: sel.title, link: `/app/reports/risks?id=${sel.id}`, ...(sel.project_id ? { p: sel.project_id } : {}) })}`} className="btn-ghost"><Landmark size={16} />{tx('Put before a board')}</Link>}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">{sel.status === 'open' ? <><Pill tone={TONE[sel.chance]}>{chanceText(sel.chance)}</Pill><Left days={dayDiff(today, sel.review_on)} /><span className="text-[13px] text-muted">{tx('until the next look')}</span></> : <><Pill tone={sel.status === 'happened' ? 'danger' : 'ok'}>{sel.status === 'happened' ? tx('It happened') : tx('Gone by')}</Pill><span className="text-[13px] text-muted">{fmtDay(sel.ended_on)}</span></>}</div>
          {sel.end_note && <p className="rounded-lg border border-border bg-surface-2/50 px-3 py-2 text-[13px]">{sel.end_note}</p>}
          <Props rows={[...(sel.cause ? [[tx('Why'), sel.cause] as [string, string]] : []), ...(sel.sign ? [[tx('Early sign'), sel.sign] as [string, string]] : []),
            [tx('Cost if it happens'), money(sel.amount, sel.currency)], [tx('Expected loss'), money(expected(sel), sel.currency)], [tx('Delay'), sel.days ? tx('{n} days', { n: sel.days }) : '—'],
            ...(sel.status === 'happened' ? [[tx('What it cost'), `${money(sel.real_amount, sel.currency)}${sel.real_days ? ` · ${tx('{n} days', { n: sel.real_days })}` : ''}`] as [string, string]] : []),
            [tx('What we do'), <span key="a">{RESPONSE[sel.response]}{sel.action && <span className="block">{sel.action}</span>}{sel.action_due && <span className="mt-1 block">{sel.action_done ? <Pill tone="ok">{tx('done on {d}', { d: fmtDay(sel.action_done) })}</Pill> : <Pill tone={actionLate(sel, today) ? 'danger' : 'muted'}>{tx('by {d}', { d: fmtDay(sel.action_due) })}</Pill>}</span>}</span>],
            [tx('Looks after it'), people.name(sel.owner_id)], [tx('Last look'), sel.reviewed_on ? fmtDay(sel.reviewed_on) : tx('none yet')], ...(sel.link ? [[tx('The record behind it'), <Link key="l" href={sel.link} className="text-gold hover:underline">{tx('See')}</Link>] as [string, React.ReactNode]] : [])]} />
          {sel.status === 'open' && may(sel) && <Section title={tx('Look at it again')} sub={tx('The figures of today and one line on what changed')}><form action={lookAtRisk} data-reset className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="back" value={url({ id: sel.id })} />
            <Field label={tx('How likely?')}><select name="chance" defaultValue={sel.chance} className="input">{[1, 2, 3, 4, 5].map((c) => <option key={c} value={c}>{chanceText(c)}</option>)}</select></Field><Field label={tx('Next look')} hint={rhythm}><DateField name="next" min={addDays(today, 1)} /></Field>
            <Field label={`${tx('Cost if it happens')} (${sel.currency})`}><input name="amount" inputMode="decimal" defaultValue={amountInput(sel.amount, 6)} className="input text-end" /></Field><Field label={tx('Delay in days')}><input name="days" inputMode="numeric" defaultValue={numberInput(sel.days)} className="input text-end" /></Field>
            <Field label={tx('What changed?')} wide><input name="note" maxLength={500} className="input" /></Field>
            <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">{sel.action ? <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="action_done" defaultChecked={!!sel.action_done} />{tx('The measure is carried out')}</label> : <span />}<button className="btn-gold">{tx('Save the look')}</button></div></form></Section>}
          {may(sel) && (sel.status === 'open' ? <details className="card"><summary className="cursor-pointer px-4 py-3 text-[13px] font-medium">{tx('It is over')}</summary><form action={endRisk} className="grid grid-cols-1 gap-3 border-t border-border/60 p-4 sm:grid-cols-2"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="back" value={url({ id: sel.id })} />
            <Field label={tx('How did it end?')} required><select name="status" required defaultValue="" className="input"><option value="" disabled>{tx('Choose')}</option><option value="happened">{tx('It happened')}</option><option value="closed">{tx('It can no longer happen')}</option></select></Field><span className="hidden sm:block" />
            <Field label={`${tx('What it cost')} (${sel.currency})`} hint={tx('Only if it happened')}><input name="amount" inputMode="decimal" className="input text-end" /></Field><Field label={tx('Days lost')} hint={tx('Only if it happened')}><input name="days" inputMode="numeric" className="input text-end" /></Field>
            <Field label={tx('In one line')} required wide><input name="note" required maxLength={1000} className="input" /></Field><div className="sm:col-span-2 sm:text-end"><button className="btn-ghost">{tx('Close the risk')}</button></div></form></details>
            : <form action={endRisk}><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="status" value="open" /><input type="hidden" name="back" value={url({ id: sel.id })} /><ConfirmButton className="btn-ghost" title={tx('Open this risk again?')} message={tx('The next look is set to two weeks from today.')} confirmLabel={tx('Open it again')}>{tx('Open it again')}</ConfirmButton></form>)}
          {sel.status === 'open' && may(sel) && <details className="card"><summary className="cursor-pointer px-4 py-3 text-[13px] font-medium">{tx('Correct the record')}</summary><div className="border-t border-border/60 p-4">{form(sel)}</div></details>}
          <Section title={tx('Looks so far')} n={history.length}><Timeline items={history.map((l) => ({ when: fmtDay(l.on_day), who: people.name(l.created_by), text: <>{l.status === 'happened' ? tx('It happened') : l.status === 'closed' ? tx('Gone by') : chanceText(l.chance)}{l.amount !== null && <span className="tabular-nums"> · {money(l.amount, l.currency)}</span>}{!!l.days && <> · {tx('{n} days', { n: l.days })}</>}{l.note && <span className="block text-muted">{l.note}</span>}</>, tone: l.status === 'happened' ? 'danger' : l.status === 'closed' ? 'ok' : TONE[l.chance] }))} /></Section>
        </div></SidePanel>}
    </div>
  );

  function hint(s: (typeof signals)[number]) {
    const t = signalText(s), Icon = ICON[s.kind] ?? TriangleAlert;
    return <li key={s.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-[13px]"><Icon size={16} className="shrink-0 text-warn" /><span className="min-w-0 flex-1 basis-64"><b className="block font-medium">{t.title}</b><span className="block text-[12px] text-muted">{[place(s.project_id), t.why].filter(Boolean).join(' · ')}</span></span>
      {s.amount !== null && <span className="tabular-nums">{money(s.amount, s.cur ?? 'TRY')}</span>}
      <span className="flex items-center gap-2"><Link href={s.href} className="btn-ghost !px-3 !py-1.5 text-[12px]">{tx('See')}</Link>{write && <Link href={url({ new: '1', s: s.key })} scroll={false} className="btn-ghost !px-3 !py-1.5 text-[12px]">{tx('Write it down')}</Link>}
        {manage && <form action={passSignal}><input type="hidden" name="key" value={s.key} /><input type="hidden" name="back" value={url({})} /><button className="px-1 text-[12px] text-muted hover:text-ink" title={tx('The hint stays away for 30 days')}>{tx('Not now')}</button></form>}</span></li>;
  }
  function form(r: Partial<Risk>) {
    const more = !!(r.id && (r.sign || r.days || r.action_due));
    return <form action={saveRisk} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label={tx('What may go wrong?')} required wide><input name="title" required maxLength={200} defaultValue={r.title ?? ''} className="input" autoFocus={!r.id} /></Field>
      <Field label={tx('Project')}><ProjectSelect list={projects.live} value={r.project_id} none={tx('The company')} /></Field><Field label={tx('What is it about?')}><Select name="kind" defaultValue={r.kind ?? 'other'} className="input">{RISK_KINDS.map((k) => <option key={k} value={k}>{RISK_KIND[k]}</option>)}</Select></Field>
      <Field label={tx('How likely?')}><select name="chance" defaultValue={r.chance ?? 3} className="input">{[1, 2, 3, 4, 5].map((c) => <option key={c} value={c}>{chanceText(c)}</option>)}</select></Field>
      <Field label={tx('Cost if it happens')}><span className="flex gap-2"><input name="amount" inputMode="decimal" defaultValue={amountInput(r.amount, 6)} className="input text-end" /><Select name="currency" defaultValue={r.currency ?? 'TRY'} aria-label={tx('Currency')} className="input !w-24">{[...new Set([...CURS, r.currency ?? 'TRY'])].map((c) => <option key={c}>{c}</option>)}</Select></span></Field>
      <Field label={tx('What do we do about it?')} wide><input name="action" maxLength={1000} defaultValue={r.action ?? ''} className="input" /></Field>
      <Field label={tx('Looks after it')}><PeopleSelect name="owner" list={people.list} value={r.owner_id ?? (r.id ? null : user.id)} /></Field><Field label={tx('Next look')} hint={rhythm}><DateField name="review_on" defaultValue={r.review_on ?? ''} /></Field>
      <details open={more} className="rounded-lg border border-border/60 px-3 py-2 sm:col-span-2"><summary className="cursor-pointer text-[13px] font-medium">{tx('More detail')}</summary><div className="mt-3 grid grid-cols-1 gap-3 pb-1 sm:grid-cols-2">
        <Field label={tx('Why may it happen?')} wide><input name="cause" maxLength={1000} defaultValue={r.cause ?? ''} className="input" /></Field><Field label={tx('How will we notice early?')} wide><input name="sign" maxLength={500} defaultValue={r.sign ?? ''} className="input" /></Field>
        <Field label={tx('Delay in days')}><input name="days" inputMode="numeric" defaultValue={numberInput(r.days)} className="input text-end" /></Field><Field label={tx('Our way')}><select name="response" defaultValue={r.response ?? 'reduce'} className="input">{Object.entries(RESPONSE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={tx('Measure until')}><DateField name="action_due" defaultValue={r.action_due ?? ''} /></Field></div></details>
      <div className="sm:col-span-2 sm:text-end"><button className={r.id ? 'btn-ghost' : 'btn-gold'}>{tx('Save')}</button></div>
      {r.id && <input type="hidden" name="id" value={r.id} />}{r.source && <input type="hidden" name="source" value={r.source} />}{r.link && <input type="hidden" name="link" value={r.link} />}
    </form>;
  }
}
