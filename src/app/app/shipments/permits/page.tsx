import Link from 'next/link';
import { Banknote, CalendarClock, PlaneTakeoff, ShieldAlert } from 'lucide-react';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs, Timeline, MoreFields, Select } from '@/components/ui';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { amountInput, fmtDay } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { daysLeft, movedAway, SMOVE_NAME, STAY_TONE, stayState, without, type Machine, type Stay, type StayItem } from '@/lib/stays';
import { loadAbroad, loadItems, loadOldPapers, loadOwnMachines, loadStayMoves, loadStays } from '@/lib/stays-server';
import { tx, uiLocale } from '@/lib/tx';
import { PeopleSelect, ProjectPick } from '../../contracts/parts';
import { money, sums } from '../../financing/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { dropStay, saveStay, stepStay } from './actions';

type SP = { p?: string; t?: string; id?: string; new?: string; edit?: string };
const CURRENCIES = ['USD', 'EUR', 'TRY', 'GBP'];

/** Machines that came into a country for a while: when is the last day, and what is lost if they are still there after it? */
export default async function Permits(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive(), today = todayIst(), [stays, items, own, abroad, old, projects, people, rights] = await Promise.all([loadStays(supabase, sp.p), loadItems(supabase), loadOwnMachines(supabase), loadAbroad(supabase), sp.p ? [] : loadOldPapers(supabase), loadProjects(supabase), loadPeople(supabase), loadRights(supabase, 'logistics')]);
  const can = rights.has('logistics.stays.change'), url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/shipments/permits${q ? `?${q}` : ''}`; };
  const names = new Intl.DisplayNames([uiLocale()], { type: 'region' }), land = (p: string) => { const c = abroad.get(p); return c ? names.of(c) ?? c : null; }, machines = new Map(own.map((m) => [m.id, m])), of = (s: string) => items.filter((i) => i.stay_id === s), state = (s: Stay) => stayState(s, today);
  const open = stays.filter((s) => !s.closed_on), closed = stays.filter((s) => s.closed_on), late = open.filter((s) => state(s) === 'late'), near = open.filter((s) => ['soon', 'near'].includes(state(s))), risk = [...late, ...near].filter((s) => s.deposit).map((s) => [s.currency!, s.deposit!] as [string, number]);
  const bare = without(own.filter((m) => !sp.p || m.project_id === sp.p), new Set(abroad.keys()), stays, items), sites = [...new Set(bare.map((m) => m.project_id!))].map((p) => ({ p, xs: bare.filter((m) => m.project_id === p) })).sort((a, b) => b.xs.length - a.xs.length);
  const TABS = [{ k: 'open', l: tx('Open permits'), xs: open }, { k: 'near', l: tx('To act on'), xs: [...late, ...near] }, { k: 'closed', l: tx('Closed'), xs: closed }], tab = TABS.find((t) => t.k === sp.t) ?? TABS[0], sel = stays.find((s) => s.id === sp.id) ?? (sp.id && sp.p ? (await loadStays(supabase)).find((s) => s.id === sp.id) : undefined);
  const Days = ({ s }: { s: Stay }) => { const n = daysLeft(s, today), k = state(s); return s.closed_on ? <Pill tone="ok">{s.outcome === 'final' ? tx('imported for good') : tx('left the country')}</Pill> : <Pill tone={STAY_TONE[k]}>{n < 0 ? tx('{n} days too long', { n: -n }) : n === 0 ? tx('last day is today') : tx('{n} days left', { n })}</Pill>; };
  return (
    <div>
      <PageTitle title={tx('Temporary import permits')} sub={tx('A machine that came in for a while has a last day. After it the deposit is lost and the duty falls due.')}>
        <ProjectPick list={projects.list.filter((p) => abroad.has(p.id) || p.id === sp.p || stays.some((s) => s.project_id === p.id))} cur={sp.p} keep={{ t: sp.t }} />
        {can && <Link href={url({ new: '1', id: undefined })} scroll={false} className="btn-gold">{tx('Enter a permit')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Past their last day')} value={late.length} icon={ShieldAlert} tone={late.length ? 'danger' : 'ok'} sub={tx('of {n} open permits', { n: open.length })} />
          <Stat label={tx('End within 45 days')} value={near.length} icon={CalendarClock} tone={near.length ? 'warn' : 'ok'} sub={near.length ? tx('{n} of them: extension asked for', { n: near.filter((s) => s.asked_on).length }) : tx('nothing to do now')} />
          <Stat label={tx('Deposits at stake')} value={sums(risk) || '—'} icon={Banknote} tone={risk.length ? 'warn' : undefined} sub={tx('of these permits')} />
          <Stat label={tx('Our machines abroad on no permit')} value={bare.length} icon={PlaneTakeoff} tone={bare.length ? 'warn' : 'ok'} sub={bare.length ? tx('on {n} sites', { n: sites.length }) : tx('every machine has its paper')} />
        </StatGrid>
        <div className={`grid grid-cols-1 items-start gap-4 ${sites.length ? 'xl:grid-cols-[minmax(0,1fr)_380px]' : ''}`}>
          <section className="card overflow-hidden">
            <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.k === 'near' && late.length ? 'danger' as const : undefined }))} cur={tab.k} href={(k) => url({ t: k === 'open' ? undefined : k, id: undefined })} />
            {tab.xs.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('What came in')}</th><th className="hidden md:table-cell">{tx('Site')}</th><th className="hidden text-end lg:table-cell">{tx('Customs deposit')}</th><th className="hidden sm:table-cell">{tx('Last day')}</th><th /></tr></thead>
              <tbody>{tab.xs.map((s) => { const xs = of(s.id), left = xs.filter((i) => !i.out_on).length, away = movedAway(s, xs, machines); return (
                <tr key={s.id}><td><Link href={url({ id: s.id })} scroll={false} className="font-medium hover:text-gold">{s.title}</Link><span className="block text-[12px] text-muted">{[s.number, left < xs.length ? tx('{a} of {b} are still there', { a: left, b: xs.length }) : tx('{n} pieces', { n: xs.length })].join(' · ')}</span><span className="block text-[12px] text-muted md:hidden">{projects.of(s.project_id)?.name}</span>{away.length > 0 && <span className="block text-[12px] text-danger">{tx('Entered on another site already: {list}', { list: away.map((m) => m.code).join(', ') })}</span>}</td>
                  <td className="hidden md:table-cell">{projects.of(s.project_id)?.name}<span className="block text-[12px] text-muted">{[land(s.project_id), s.point].filter(Boolean).join(' · ')}</span></td>
                  <td className="hidden whitespace-nowrap text-end tabular-nums lg:table-cell">{s.deposit ? money(s.deposit, s.currency!) : <span className="text-muted">—</span>}</td><td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{fmtDay(s.closed_on ?? s.until_on)}</td>
                  <td className="text-end"><Days s={s} /><span className="mt-0.5 block text-[12px] text-muted sm:hidden">{fmtDay(s.closed_on ?? s.until_on)}</span>{s.asked_on && <span className="mt-0.5 block text-[12px] text-muted">{tx('extension asked for on {d}', { d: fmtDay(s.asked_on) })}</span>}</td></tr>); })}</tbody></table></div>
              : <Empty title={stays.length ? tx('Nothing here') : tx('No permit entered yet')} text={stays.length ? undefined : tx('Enter the declaration under which a machine of ours came into the country: from then on nobody has to remember its last day.')} />}
          </section>
          {sites.length > 0 && <Section title={tx('Our machines abroad on no permit')} sub={tx('Enter their permit, or note that they were imported for good.')} pad={false}><ul className="divide-y divide-border/60">{sites.map(({ p, xs }) => (
            <li key={p} className="space-y-1 px-4 py-3 text-[13px]"><span className="flex items-baseline justify-between gap-3"><span className="font-medium">{projects.of(p)?.name}<span className="font-normal text-muted"> · {land(p)}</span></span><b className="tabular-nums">{xs.length}</b></span>
              <span className="block text-[12px] text-muted">{xs.slice(0, 4).map((m) => m.name).join(', ')}{xs.length > 4 && ` ${tx('and {n} more machines', { n: xs.length - 4 })}`}</span>{can && <Link href={url({ p, new: '1', id: undefined })} scroll={false} className="inline-block text-gold hover:underline">{tx('Enter a permit for them')}</Link>}</li>))}</ul></Section>}
        </div>
        {old.length > 0 && <Section title={tx('Permits that stand in a customs record of a consignment')} sub={tx('Material and vehicles that came in on a voyage. The last day is changed in the voyage.')} pad={false}><ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">{old.slice(0, 18).map((o) => { const n = daysLeft({ until_on: o.until }, today), T = STAY_TONE[stayState({ until_on: o.until, closed_on: null }, today)], in1 = <><span className="min-w-0"><span className="block truncate font-medium">{o.number}</span><span className="block text-[12px] text-muted">{[o.consignment, fmtDay(o.until)].filter(Boolean).join(' · ')}</span></span><Pill tone={T}>{n < 0 ? tx('{n} days too long', { n: -n }) : tx('{n} days left', { n })}</Pill></>, c = 'flex items-center justify-between gap-3 border-b border-border/60 px-4 py-2.5 text-[13px]'; return <li key={o.id}>{o.voyage_id ? <Link href={`/app/shipments/voyages/${o.voyage_id}`} className={`${c} hover:text-gold`}>{in1}</Link> : <span className={c}>{in1}</span>}</li>; })}</ul></Section>}
      </div>
      {can && sp.new ? <Form /> : sel ? (can && sp.edit && !sel.closed_on ? <Form x={sel} /> : <Panel x={sel} />) : null}
    </div>);

  function Form({ x }: { x?: Stay }) {
    const p = x?.project_id ?? sp.p, taken = new Set(items.filter((i) => i.asset_id && !i.out_on && i.stay_id !== x?.id && open.some((s) => s.id === i.stay_id)).map((i) => i.asset_id!)), mine = new Set(x ? of(x.id).filter((i) => i.asset_id && !i.out_on).map((i) => i.asset_id!) : []);
    const list = own.filter((m) => mine.has(m.id) || m.project_id === p && !taken.has(m.id)).sort((a, b) => a.name.localeCompare(b.name, 'tr') || a.code.localeCompare(b.code)), things = x ? of(x.id).filter((i) => i.what && !i.out_on).map((i) => i.what).join('\n') : '';
    if (!p) return (
      <SidePanel title={tx('Enter a permit')} sub={tx('On which site?')} close={url({})}><ul className="divide-y divide-border/60">{projects.live.filter((y) => abroad.has(y.id)).map((y) => <li key={y.id}><Link href={url({ p: y.id, new: '1' })} scroll={false} className="flex items-baseline justify-between gap-3 py-3 text-[14px] hover:text-gold"><span className="font-medium">{y.name}</span><span className="text-[12px] text-muted">{land(y.id)}</span></Link></li>)}</ul></SidePanel>);
    return (
      <SidePanel wide title={x ? tx('Edit the permit') : tx('Enter a permit')} sub={projects.of(p)?.name} close={url({ id: x?.id })}>
        <form action={saveStay} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{x ? <input type="hidden" name="id" value={x.id} /> : <input type="hidden" name="project_id" value={p} />}
          <Field label={tx('What came in')} required wide><input name="title" required maxLength={160} defaultValue={x?.title} placeholder={tx('Two excavators and a crane')} className="input" /></Field>
          <Field label={tx('Number of the declaration')} required><input name="number" required maxLength={60} defaultValue={x?.number} className="input" /></Field>
          <Field label={tx('Came in on')} required><DateField name="in_on" required max={today} defaultValue={x?.in_on ?? ''} /></Field>{x ? <Field label={tx('Last day')} hint={tx('Changes when an extension is entered')}><p className="py-2 text-[14px] tabular-nums">{fmtDay(x.until_on)}</p></Field> : <Field label={tx('Last day')} required><DateField name="until_on" required /></Field>}
          <Field label={tx('Who looks after it')} hint={tx('Gets a reminder 45, 15 and 5 days before the last day')}><PeopleSelect name="owner_id" list={people.list} value={x?.owner_id} /></Field>
          <MoreFields what={[tx('Customs point'), tx('Deposit or guarantee at customs'), tx('Anything else on it'), tx('Note')].join(', ')}>
            <Field label={tx('Customs point')}><input name="point" maxLength={120} defaultValue={x?.point ?? ''} className="input" /></Field>
            <Field label={tx('Deposit or guarantee at customs')} hint={tx('Lost when it stays longer')}><span className="grid grid-cols-[minmax(0,1fr)_90px] gap-2"><input name="deposit" inputMode="decimal" defaultValue={amountInput(x?.deposit)} className="input tabular-nums" /><Select name="currency" defaultValue={x?.currency ?? 'USD'} aria-label={tx('Currency')} className="input">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></span></Field>
            <Field label={tx('Anything else on it')} hint={tx('One piece in each line: formwork, a measuring set, a container')} wide><textarea name="things" rows={3} defaultValue={things} className="input" /></Field>
            <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={x?.note ?? ''} className="input" /></Field>
          </MoreFields>
          {list.length > 0 && <fieldset className="space-y-1 rounded-xl border border-border p-3 text-[13px] sm:col-span-2"><legend className="px-1 text-[12px] text-muted">{tx('Machines on this permit')}</legend><div className="grid max-h-64 grid-cols-1 gap-x-4 gap-y-1.5 overflow-y-auto sm:grid-cols-2">{list.map((m) => <label key={m.id} className="flex items-start gap-2"><input type="checkbox" name="asset" value={m.id} defaultChecked={mine.has(m.id)} className="mt-0.5" /><span>{m.name}<span className="block text-[12px] text-muted">{m.code}</span></span></label>)}</div></fieldset>}
          <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        {x && <form action={dropStay} className="mt-4 border-t border-border pt-4"><input type="hidden" name="id" value={x.id} /><DeleteButton what={x.number} whole className="text-[13px] text-danger">{tx('Delete')}</DeleteButton></form>}
      </SidePanel>);
  }
  async function Panel({ x }: { x: Stay }) {
    const moves = await loadStayMoves(supabase, x.id), xs = of(x.id).sort((a, b) => (a.out_on ? 1 : 0) - (b.out_on ? 1 : 0)), left = xs.filter((i) => !i.out_on), k = state(x), n = daysLeft(x, today), may = can || x.owner_id === user.id, name = (i: StayItem) => { const m: Machine | undefined = i.asset_id ? machines.get(i.asset_id) : undefined; return m ? `${m.code} · ${m.name}` : i.what ?? tx('A machine that is no longer ours'); }, away = movedAway(x, xs, machines);
    const says = x.closed_on ? (x.outcome === 'final' ? tx('Imported for good on {d}.', { d: fmtDay(x.closed_on) }) : tx('Everything has left the country on {d}. Ask customs for the deposit.', { d: fmtDay(x.closed_on) })) : k === 'late' && x.asked_on ? tx('The last day was {d}, and customs has not answered yet. Call them: every further day costs more.', { d: fmtDay(x.until_on) }) : k === 'late' ? tx('The last day was {d}. Every further day costs more: extend it, take the machines out or import them for good.', { d: fmtDay(x.until_on) }) : x.asked_on ? tx('An extension until {d} was asked for. Until customs answers, the last day stays {e}.', { d: fmtDay(x.asked_until), e: fmtDay(x.until_on) }) : k === 'ok' ? tx('It may stay until {d}. Nothing to do now.', { d: fmtDay(x.until_on) }) : tx('It may stay until {d}, that is {n} more days. Decide now: ask for more days or book the way back.', { d: fmtDay(x.until_on), n });
    const Hidden = ({ kind }: { kind: string }) => <><input type="hidden" name="id" value={x.id} /><input type="hidden" name="kind" value={kind} /></>, Box = ({ t, children }: { t: string; children: React.ReactNode }) => <details className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-[14px] font-semibold">{t}</summary>{children}</details>, Day = ({ l }: { l: string }) => <Field label={l}><DateField name="on" max={today} defaultValue={today} /></Field>;
    return (
      <SidePanel title={x.title} sub={[x.number, projects.of(x.project_id)?.name, land(x.project_id)].filter(Boolean).join(' · ')} close={url({ id: undefined })} actions={can && !x.closed_on && <Link href={url({ id: x.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
        <div className="space-y-5">
          <div className="space-y-2"><Days s={x} /><p className={`text-[14px] ${k === 'late' ? 'font-medium text-danger' : ''}`}>{says}</p>{away.length > 0 && <p className="text-[13px] text-danger">{tx('Entered on another site already: {list}', { list: away.map((m) => m.code).join(', ') })}. {tx('If they have left the country, enter it here: otherwise the deposit is not given back.')}</p>}</div>
          <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('On this permit')}</p><ul className="divide-y divide-border/60">{xs.map((i) => <li key={i.id} className="flex items-center justify-between gap-3 py-2 text-[13px]"><span className={i.out_on ? 'text-muted' : ''}>{i.asset_id && machines.has(i.asset_id) ? <Link href={`/app/equipment/assets/${machines.get(i.asset_id)!.code}`} className="hover:text-gold">{name(i)}</Link> : name(i)}</span>{i.out_on && <span className="whitespace-nowrap text-[12px] text-muted">{tx('out on {d}', { d: fmtDay(i.out_on) })}</span>}</li>)}</ul></div>
          {may && !x.closed_on && <div className="space-y-2">
            {x.asked_on ? <Box t={tx('Customs has answered')}><form action={stepStay} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={tx('Answer')}><select name="kind" className="input"><option value="extended">{tx('Extended')}</option><option value="refused">{tx('Extension refused')}</option></select></Field><input type="hidden" name="id" value={x.id} /><Day l={tx('Day of the answer')} /><Field label={tx('New last day')}><DateField name="until_on" min={x.until_on} defaultValue={x.asked_until ?? ''} /></Field><Field label={tx('Number of the letter')}><input name="ref_no" maxLength={80} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form></Box>
              : <Box t={tx('Ask for more days')}><form action={stepStay} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><Hidden kind="asked" /><Day l={tx('Asked for on')} /><Field label={tx('Until when?')} required><DateField name="until_on" min={x.until_on} required /></Field><Field label={tx('Number of the letter')}><input name="ref_no" maxLength={80} className="input" /></Field><Field label={tx('Note')}><input name="note" maxLength={1000} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form></Box>}
            <Box t={tx('It has left the country')}><form action={stepStay} className="mt-3 space-y-3"><Hidden kind="out" /><fieldset className="space-y-1.5 text-[13px]"><legend className="mb-1 text-[12px] text-muted">{tx('What has left?')}</legend>{left.map((i) => <label key={i.id} className="flex items-start gap-2"><input type="checkbox" name="item" value={i.id} defaultChecked className="mt-0.5" />{name(i)}</label>)}</fieldset><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Day l={tx('Day it left')} /><Field label={tx('Number of the exit paper')}><input name="ref_no" maxLength={80} className="input" /></Field></div><button className="btn-gold w-full">{tx('Save')}</button></form></Box>
            <Box t={tx('It stays for good')}><form action={stepStay} className="mt-3 space-y-3"><Hidden kind="final" /><p className="text-[13px] text-muted">{tx('Duty and tax were paid and the machines were imported for good.')}</p><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Day l={tx('Day')} /><Field label={tx('Number of the declaration')}><input name="ref_no" maxLength={80} className="input" /></Field></div><button className="btn-gold w-full">{tx('Save')}</button></form></Box>
          </div>}
          <Props rows={[[tx('Came in on'), fmtDay(x.in_on)], [tx('Last day'), fmtDay(x.until_on)], [tx('Customs point'), x.point ?? false], [tx('Deposit or guarantee at customs'), x.deposit ? money(x.deposit, x.currency!) : false], [tx('Who looks after it'), x.owner_id ? people.name(x.owner_id) : tx('nobody yet')], [tx('Note'), x.note ?? false]]} />
          <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Files')}</p><Files supabase={supabase} type="lg_stay" id={x.id} back={url({ id: x.id })} can={can} /></div>
          {moves.length > 0 && <div><p className="mb-3 text-[12px] font-semibold text-muted">{tx('History')}</p><Timeline items={moves.map((m) => ({ when: fmtDay(m.on_day), who: people.name(m.by_user), tone: m.kind === 'refused' ? 'danger' as const : ['extended', 'out', 'final'].includes(m.kind) ? 'ok' as const : 'muted' as const, text: [SMOVE_NAME[m.kind], m.until_on && tx('until {d}', { d: fmtDay(m.until_on) }), m.ref_no, m.note].filter(Boolean).join(' · ') }))} /></div>}
          {may && x.closed_on && <form action={stepStay} className="border-t border-border pt-4"><Hidden kind="back" /><button className="btn-ghost">{tx('It is not closed yet')}</button></form>}
        </div>
      </SidePanel>);
  }
}
