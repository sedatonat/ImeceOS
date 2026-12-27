import Link from 'next/link';
import { Handshake, HandCoins, Scale, Vote } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Empty, Pill, Props, Section, SidePanel, Stat, StatGrid } from '@/components/ui';
import { loadCashItems } from '@/lib/cash-desk-server';
import type { Item } from '@/lib/cash-weeks';
import { addDays } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fxTo, loadCost, loadRevenue, rollup, totals, wip } from '@/lib/finance';
import { fmtDay, fmtMoney, fmtNum, pctText } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { accountOf, askedOf, FORM_NAME, FORM_SHORT, gapsOf, GIVEN, MONEY_NAME, needOf, roundUp, sharesOf, type Account, type Need, type Partner, type Venture } from '@/lib/ventures';
import { loadBooks, loadMatters, loadVentures } from '@/lib/ventures-server';
import { PageTitle } from '../supply-chain/PageTitle';
import { closeVenture, dropVenture } from './actions';
import { LevelText, money, NoSight, role, share, short, Standing, sums } from './parts';
import VentureForm from './VentureForm';

type SP = { v?: string; partner?: string; new?: string; edit?: string };
const DAYS = 60;

/** Joint ventures: who has given how much against his share, what the project needs next, and what holds the partners up. */
export default async function Ventures(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'ventures'), title = <PageTitle title={tx('Where do the partners stand?')} sub={tx('What every partner has given against his share, and what the project needs next')} />;
  if (!rights.has('ventures.records.view')) return <div>{title}<div className="p-4 sm:p-6"><NoSight /></div></div>;
  const until = addDays(today, DAYS), { data: org } = await supabase.rpc('current_org');
  const [projects, vs, books, { matters, votes }, people, { data: cash }, { data: cost }, fx] = await Promise.all([loadProjects(supabase), loadVentures(supabase), loadBooks(supabase), loadMatters(supabase), loadPeople(supabase), supabase.rpc('has_perm', { p_org: org, p_key: 'maliyet.cash.view' }), supabase.rpc('can_see_price'), fxTo(supabase, 'TRY')]);
  const can = rights.has('ventures.accounts.change'), url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]).toString(); return `/app/ventures${q ? `?${q}` : ''}`; };
  const live = vs.list.filter((v) => !v.closed_on), done = vs.list.filter((v) => v.closed_on), items: Item[] | null = cash && live.length ? await loadCashItems(supabase, until) : null;
  const look = (v: Venture) => {
    const partners = vs.of(v.id), calls = books.calls.filter((c) => c.venture_id === v.id), moves = books.moves.filter((m) => m.venture_id === v.id), rate = (c: string) => fx.rate(c) / (fx.rate(v.currency) || 1);
    // Bills in another currency are counted at today's rate: the partners pay in the currency of the account
    const need = items ? needOf(items.filter((x) => x.project_id === v.project_id).map((x) => ({ ...x, amount: x.amount * rate(x.currency), currency: v.currency })), v.project_id, v.currency, until) : null;
    return { v, partners, calls, moves, a: accountOf(v, partners, moves, calls, books.parts, today), need, asked: matters.filter((m) => m.venture_id === v.id && m.state === 'open').map((m) => askedOf(m, v, partners, votes, today)), waiting: moves.filter((m) => GIVEN.includes(m.kind) && !m.agreed_on) };
  };
  const all = live.map(look), late = all.flatMap((x) => x.a.rows.filter((r) => r.late > 0).map((r) => [x.v.currency, r.late] as [string, number])), asked = all.flatMap((x) => x.asked), held = asked.filter((a) => a.days !== null && a.days <= 7), waiting = all.flatMap((x) => x.waiting.map((m) => [x.v.currency, m.amount] as [string, number])), needs = all.filter((x) => x.need && x.need.short > 0);
  const sel = vs.list.find((v) => v.id === sp.v), seen = sel ? all.find((x) => x.v.id === sel.id) ?? look(sel) : null, partner = seen?.partners.find((p) => p.id === sp.partner);
  return (
    <div>
      <PageTitle title={tx('Where do the partners stand?')} sub={tx('What every partner has given against his share, and what the project needs next')}>{can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Add a venture')}</Link>}</PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!vs.list.length ? <div className="card"><Empty icon={Handshake} title={tx('No venture is entered')} text={tx('Enter the partners and their shares once. From then on every payment, machine and letter of a partner counts against his share.')} action={can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Add a venture')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Late payments of partners')} value={late.length ? sums(late) : '0'} icon={HandCoins} tone={late.length ? 'danger' : 'ok'} href="/app/ventures/calls" sub={late.length ? tx('{n} partners', { n: late.length }) : tx('every call is paid in time')} />
            <Stat label={tx('Decisions that wait')} value={asked.length} icon={Vote} tone={held.length ? 'danger' : asked.length ? 'warn' : 'ok'} href="/app/ventures/decisions" sub={held.length ? tx('{n} decisions are needed within a week', { n: held.length }) : tx('none is needed within a week')} />
            <Stat label={tx('Given, but not accepted yet')} value={waiting.length ? sums(waiting) : '0'} icon={Scale} tone={waiting.length ? 'warn' : 'ok'} href="/app/ventures/calls?t=given" sub={waiting.length ? tx('{n} machines, letters and staff bills', { n: waiting.length }) : tx('nothing waits for the partners')} />
            {items && <Stat label={tx('Money that will be missing')} value={needs.length ? tx('{n} projects', { n: needs.length }) : '0'} icon={Handshake} tone={needs.length ? 'warn' : 'ok'} sub={needs.length ? needs.map((x) => short(x.need!.short, x.v.currency)).join(' · ') : tx('none until {d}', { d: fmtDay(until) })} />}
          </StatGrid>
          {all.map((x) => <Card key={x.v.id} x={x} />)}
          {done.length > 0 && <Section title={tx('Closed ventures')}><ul className="divide-y divide-border/60 text-[13px]">{done.map((v) => <li key={v.id}><Link href={url({ v: v.id })} scroll={false} className="flex flex-wrap justify-between gap-x-4 py-2 hover:text-gold"><span>{v.name}</span><span className="text-muted">{tx('closed on {d}', { d: fmtDay(v.closed_on) })}</span></Link></li>)}</ul></Section>}
        </>}
      </div>
      {can && sp.new ? <VentureForm partners={[]} projects={projects} taken={new Set(vs.list.map((v) => v.project_id))} people={people} close={url({})} />
        : sel && seen ? (sp.edit && can ? <VentureForm v={sel} partners={seen.partners} projects={projects} taken={new Set()} people={people} close={url({ v: sel.id })} /> : partner ? <PartnerPanel p={partner} x={seen} /> : <Panel x={seen} />) : null}
    </div>);

  type Look = ReturnType<typeof look>;
  function Card({ x }: { x: Look }) {
    const p = projects.of(x.v.project_id), gaps = gapsOf(x.v), wait = x.asked.filter((a) => a.days !== null && a.days <= 14).length;
    return (
      <section className="card overflow-hidden">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border/70 px-4 py-3"><div className="min-w-0 flex-1 basis-60"><h2 className="text-[15px] font-semibold"><Link href={url({ v: x.v.id })} scroll={false} className="hover:text-gold">{x.v.name}</Link></h2><p className="text-[12px] text-muted">{[p ? `${p.job_no} · ${p.name}` : null, FORM_SHORT[x.v.form], tx('account in {c}', { c: x.v.currency })].filter(Boolean).join(' · ')}</p></div>
          <Link href={url({ v: x.v.id })} scroll={false} className="btn-ghost">{tx('Agreement')}</Link></header>
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 px-4 pb-4 pt-1"><Standing a={x.a} cur={x.v.currency} href={(id) => url({ v: x.v.id, partner: id })} sel={sp.partner} /><div className="mt-3 border-t border-border/60 pt-3"><LevelText a={x.a} cur={x.v.currency} /></div></div>
          <aside className="space-y-4 border-t border-border/70 bg-surface-2/40 p-4 xl:border-s xl:border-t-0">
            {x.need && <NeedBox x={x} n={x.need} />}
            <ul className="space-y-1.5 text-[13px]">
              {x.a.rows.some((r) => r.late) && <li><Link href={`/app/ventures/calls?v=${x.v.id}`} className="text-danger hover:underline">{tx('A cash call is late: {who}', { who: x.a.rows.filter((r) => r.late).map((r) => r.p.name).join(', ') })}</Link></li>}
              {x.asked.length > 0 && <li><Link href={`/app/ventures/decisions?v=${x.v.id}`} className={wait ? 'text-danger hover:underline' : 'hover:text-gold'}>{tx('{n} decisions wait for a partner', { n: x.asked.length })}</Link></li>}
              {x.waiting.length > 0 && <li><Link href={`/app/ventures/calls?v=${x.v.id}&t=given`} className="hover:text-gold">{tx('{n} entries are not accepted yet: {a}', { n: x.waiting.length, a: money(x.waiting.reduce((a, m) => a + m.amount, 0), x.v.currency) })}</Link></li>}
              {gaps.length > 0 && <li><Link href={url({ v: x.v.id })} scroll={false} className="text-muted hover:text-gold">{tx('The agreement leaves {n} things open', { n: gaps.length })}</Link></li>}
            </ul>
          </aside>
        </div>
      </section>);
  }
  function NeedBox({ x, n }: { x: Look; n: Need }) {
    const ask = roundUp(n.short), due = n.on && n.on < addDays(today, x.v.call_days) ? n.on : undefined;
    return (
      <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('The next {n} days', { n: DAYS })}</p>
        <p className="text-[13px]">{tx('{a} comes in, {b} goes out.', { a: short(n.coming, x.v.currency), b: short(n.going, x.v.currency) })} {n.short > 0 ? <b className="text-danger">{tx('{n} is missing by {d}.', { n: short(n.short, x.v.currency), d: fmtDay(n.low) })}</b> : tx('The project pays for itself.')}</p>
        <p className="mt-1 text-[11px] text-muted">{tx('Calls that are already made count as coming in; the money on the account does not.')}</p>
        {n.short > 0 && can && <Link href={`/app/ventures/calls?v=${x.v.id}&new=1&amount=${ask}${due ? `&due=${due > today ? due : today}` : ''}`} className="btn-ghost mt-2">{tx('Ask the partners for {n}', { n: short(ask, x.v.currency) })}</Link>}
      </div>);
  }
  async function Panel({ x }: { x: Look }) {
    const v = x.v, gaps = gapsOf(v), p = projects.of(v.project_id), empty = !x.calls.length && !x.moves.length && !matters.some((m) => m.venture_id === v.id);
    return (
      <SidePanel wide title={v.name} sub={[p ? `${p.job_no} · ${p.name}` : null, FORM_NAME[v.form]].filter(Boolean).join(' · ')} close={url({})} actions={<>{v.closed_on && <Pill>{tx('Closed')}</Pill>}{can && <Link href={url({ v: v.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}</>}>
        <div className="space-y-5">
          {gaps.length > 0 && <div className="rounded-xl border border-gold/50 bg-gold/10 px-4 py-3"><p className="mb-1 text-[13px] font-semibold">{tx('The agreement leaves this open')}</p><ul className="list-disc space-y-1 ps-5 text-[13px]">{gaps.map((g) => <li key={g}>{g}</li>)}</ul></div>}
          <Props rows={[[tx('Signed on'), v.signed_on ? fmtDay(v.signed_on) : '—'], [tx('Days to pay'), fmtNum(v.call_days, 0)], [tx('Interest for late payment'), v.late_pct !== null ? tx('{n} a year', { n: pctText(fmtNum(v.late_pct, 2)) }) : '—'], [tx('Every partner decides from'), v.both_over !== null ? money(v.both_over, v.currency) : '—'], [tx('What else every partner decides'), v.both_for ?? '—'], [tx('Days to answer'), v.quiet_days !== null ? tx('{n}, then silence counts as a yes', { n: v.quiet_days }) : '—'], [tx('When the partners disagree'), v.split_rule ?? '—'], [tx('Who looks after it with us'), people.name(v.owner_id)], [tx('Note'), v.note ?? false]]} />
          <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Partners')}</p><ul className="divide-y divide-border/60">{x.partners.map((q) => <li key={q.id}><Link href={url({ v: v.id, partner: q.id })} scroll={false} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2 text-[13px] hover:text-gold"><span className="min-w-0"><span className="block font-medium">{q.name}</span><span className="block text-[11px] text-muted">{[role(q), q.person, q.contact].filter(Boolean).join(' · ')}</span></span><span className="tabular-nums">{share(q.share)}</span></Link></li>)}</ul></div>
          {cost && <Result x={x} />}
          <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('The signed agreement')}</p><Files supabase={supabase} type="jv_venture" id={v.id} back={url({ v: v.id })} can={can} /></div>
          {can && <div className="flex flex-wrap gap-2 border-t border-border pt-4"><form action={closeVenture}><input type="hidden" name="id" value={v.id} />{v.closed_on ? <button className="btn-ghost">{tx('Open again')}</button> : <><input type="hidden" name="on" value={today} /><ConfirmButton className="btn-ghost" title={tx('Is the venture finished and the account settled?')} message={tx('It then leaves the overview and the cash forecast. Its records stay.')} confirmLabel={tx('Close the venture')}>{tx('Close the venture')}</ConfirmButton></>}</form>
            {empty && <form action={dropVenture}><input type="hidden" name="id" value={v.id} /><DeleteButton what={v.name} className="btn-ghost text-danger">{tx('Delete')}</DeleteButton></form>}</div>}
        </div>
      </SidePanel>);
  }
  /** What there is to share at the end, from the cost control of the project. */
  async function Result({ x }: { x: Look }) {
    const [d, rev] = await Promise.all([loadCost(supabase, x.v.project_id, null, x.v.currency), loadRevenue(supabase, x.v.project_id, x.v.currency)]), T = totals(rollup(d)), w = wip(T, rev);
    if (!rev.revised || !T.eac) return null;
    return (
      <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('If the job ends as it is forecast today')}</p>
        <p className="text-[13px]">{w.margin >= 0 ? tx('{n} is left to share, {p} of the contract.', { n: money(w.margin, x.v.currency), p: pctText(fmtNum(w.marginPct * 100, 1)) }) : tx('{n} is missing, and the partners carry it by their shares.', { n: money(-w.margin, x.v.currency) })}</p>
        <ul className="mt-1 divide-y divide-border/60 text-[13px]">{x.partners.map((p) => <li key={p.id} className="flex justify-between gap-4 py-1.5"><span className="min-w-0 truncate">{p.name}</span><span className="whitespace-nowrap tabular-nums">{money((w.margin * p.share) / 100, x.v.currency)}</span></li>)}</ul>
        <p className="mt-1 text-[11px] text-muted">{tx('From the cost control of the project, before tax.')}</p></div>);
  }
  function PartnerPanel({ p, x }: { p: Partner; x: Look }) {
    const r = x.a.rows.find((q) => q.p.id === p.id)!, cur = x.v.currency, own = x.moves.filter((m) => m.partner_id === p.id), kinds = GIVEN.map((k) => ({ k, ok: own.filter((m) => m.kind === k && m.agreed_on).reduce((a, m) => a + m.amount, 0), wait: own.filter((m) => m.kind === k && !m.agreed_on).reduce((a, m) => a + m.amount, 0) })).filter((q) => q.ok || q.wait), open = x.calls.flatMap((c) => sharesOf(c, [p], books.parts, x.moves, x.v.late_pct, today).filter((s) => s.open).map((s) => ({ c, s })));
    const Row = ({ l, n, strong, muted }: { l: string; n: number; strong?: boolean; muted?: boolean }) => <li className={`flex justify-between gap-4 py-1.5 ${strong ? 'font-semibold' : ''} ${muted ? 'text-muted' : ''}`}><span>{l}</span><span className="whitespace-nowrap tabular-nums">{n < 0 ? '−' : ''}{money(Math.abs(n), cur)}</span></li>;
    return (
      <SidePanel title={p.name} sub={[x.v.name, share(p.share), role(p)].filter(Boolean).join(' · ')} close={url({ v: x.v.id })} actions={<Link href={`/app/ventures/statement?partner=${p.id}`} className="btn-ghost">{tx('Statement')}</Link>}>
        <div className="space-y-5">
          <ul className="divide-y divide-border/60 text-[13px]"><Row l={MONEY_NAME.cash} n={r.cash} />{kinds.filter((q) => q.ok).map((q) => <Row key={q.k} l={MONEY_NAME[q.k]} n={q.ok} />)}{r.out > 0 && <Row l={MONEY_NAME.out} n={-r.out} />}<Row l={tx('Given so far')} n={r.net} strong /><Row l={tx('Share of all that was given')} n={r.should} /><Row l={r.diff >= 0 ? tx('More than the share') : tx('Less than the share')} n={Math.abs(r.diff)} strong /></ul>
          {kinds.some((q) => q.wait) && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Does not count yet: the other partners have to accept it')}</p><ul className="divide-y divide-border/60 text-[13px]">{kinds.filter((q) => q.wait).map((q) => <Row key={q.k} l={MONEY_NAME[q.k]} n={q.wait} muted />)}</ul><Link href={`/app/ventures/calls?v=${x.v.id}&t=given`} className="mt-1 inline-block text-[12px] text-gold hover:underline">{tx('See the entries')}</Link></div>}
          {open.length > 0 && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Open calls for money')}</p><ul className="divide-y divide-border/60 text-[13px]">{open.map(({ c, s }) => <li key={c.id}><Link href={`/app/ventures/calls?id=${c.id}`} className="flex justify-between gap-4 py-1.5 hover:text-gold"><span>{c.number} <span className={s.late ? 'text-danger' : 'text-muted'}>{s.late ? tx('{n} days late', { n: s.late }) : fmtDay(c.due_on)}</span></span><span className="whitespace-nowrap tabular-nums">{money(s.open, cur)}</span></Link></li>)}</ul>{r.interest > 0 && <p className="mt-1 text-[12px] text-muted">{tx('Interest for late payment so far: {n}', { n: money(r.interest, cur) })}</p>}</div>}
          <Props rows={[[tx('Who may sign'), p.person ?? '—'], [tx('Phone or e-mail'), p.contact ?? '—']]} />
        </div>
      </SidePanel>);
  }
}
