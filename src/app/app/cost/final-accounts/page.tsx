import Link from 'next/link';
import { Check, CircleAlert, FileCheck2, Lock, Scale, ShieldCheck } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { PageHead } from '@/components/Shell';
import { Bar, Empty, Field, FilterChips, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { claimKindLabel } from '@/lib/contract';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { checksOf, doneOf, MARKS, sidesOf, STAGE, stageOf, toPay, type Bills, type Check as Fact, type Final, type Point, type Stage, type SubRow } from '@/lib/final-account';
import { loadFinals } from '@/lib/final-account-server';
import { amountInput, fmtDay, fmtMoney, fmtNum, pctText } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { money, sums } from '../../financing/parts';
import { CostNav } from '../nav';
import { agreeFinal, billFinal, closeFinal, dropPoint, markFinal, openFinal, reopenFinal, saveFinal, savePoint } from './actions';

type SP = { tab?: string; id?: string; p?: string };
const TONE: Record<Stage, Tone> = { running: 'muted', ready: 'warn', open: 'gold', agreed: 'info', billed: 'info', defects: 'muted', release: 'warn', finish: 'ok', closed: 'ok' };
const GROUP: Record<string, Stage[]> = { ready: ['ready'], work: ['open', 'agreed', 'billed', 'finish'], hold: ['defects', 'release'], closed: ['closed'], running: ['running'] };
type Item = { r: SubRow; f: Final | null; pts: Point[]; st: Stage };

/** The next step of one subcontract, in words. */
const next = ({ r, f, pts, st }: Item, bills: Bills): string => {
  const s = sidesOf(r, f, pts, bills);
  if (st === 'ready') return tx('open the final account');
  if (st === 'open') return s.undecided.length ? tx('{n} points are not decided', { n: s.undecided.length }) : s.unexplained === null ? tx('ask what they say the whole work is worth') : Math.abs(s.unexplained) > 0.5 ? tx('{a} of their figure is not explained', { a: money(s.unexplained, r.currency) }) : tx('everything is decided: sign the amount');
  if (st === 'agreed') return tx('write the closing bill');
  if (st === 'billed') return tx('closing bill no. {n} waits for approval or payment', { n: bills.get(f!.bill_id!)?.period_no ?? '' });
  if (st === 'defects') return tx('{a} stays with us until {d}', { a: money((r.work * f!.keep_pct) / 100, r.currency), d: fmtDay(f!.defects_until) });
  if (st === 'release') return f!.release_id ? tx('the retention bill waits for payment') : tx('the defects period is over: give the retention back');
  if (st === 'finish') return tx('everything is paid: close it');
  if (st === 'closed') return tx('closed on {d}', { d: fmtDay(f!.closed_on) });
  return tx('{p} of the contract is done', { p: pctText(fmtNum(doneOf(r), 0)) });
};

/** Final accounts of the subcontractors: what is still open before the last money goes out. */
export default async function FinalAccounts({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst(), [rights, projects, data, { data: ends }] = await Promise.all([loadRights(supabase, 'maliyet'), loadProjects(supabase), loadFinals(supabase), supabase.from('fin_prime_contracts').select('project_id, end_date').order('id').limit(500)]);
  const over = new Set((ends ?? []).filter((e) => e.end_date && e.end_date < today).map((e) => e.project_id as string)), can = rights.has('maliyet.hakedis.create'), agree = rights.has('maliyet.finals.agree');
  const all: Item[] = data.list.map((r) => { const f = data.final(r.po_id); return { r, f, pts: data.points(f), st: stageOf(r, f, data.bills, over.has(r.project_id) || projects.of(r.project_id)?.is_active === false, today) }; });
  const items = all.filter((x) => !sp.p || x.r.project_id === sp.p), of = (k: string) => items.filter((x) => GROUP[k].includes(x.st)), sel = all.find((x) => x.r.po_id === sp.id), tab = GROUP[sp.tab ?? ''] ? sp.tab! : Object.keys(GROUP).find((k) => sel ? GROUP[k].includes(sel.st) : of(k).length) ?? 'running';
  const to = (q: Partial<SP>) => { const u = new URLSearchParams(Object.entries({ tab: sp.tab, p: sp.p, ...q }).filter(([, v]) => v) as [string, string][]); return `/app/cost/final-accounts${u.size ? `?${u}` : ''}`; };
  const open = all.filter((x) => x.st === 'open'), apart = open.filter((x) => sidesOf(x.r, x.f, x.pts).undecided.length), held = all.filter((x) => x.st !== 'closed' && x.r.kept > 0), back = all.filter((x) => x.st === 'release' && !x.f!.release_id);
  return (
    <div>
      <PageHead title={tx('What is still open before the last money goes out?')} kicker={tx('Cost control · final accounts of the subcontractors')} sub={tx('Measurement, price differences, papers and deductions of one subcontract on one page. The closing bill comes out of it and takes the usual approval.')} />
      <CostNav at="/app/cost/final-accounts" />
      <div className="space-y-4 p-4 sm:p-6">
        {!all.length ? <div className="card"><Empty icon={Lock} title={tx('No subcontract to show')} text={tx('Prices of subcontracts are only shown to those who may see them.')} /></div> : <>
          <StatGrid>
            <Stat label={tx('To be closed')} value={all.filter((x) => x.st === 'ready').length} tone={all.some((x) => x.st === 'ready') ? 'warn' : 'ok'} icon={FileCheck2} href={to({ tab: 'ready', p: '' })} sub={tx('the work is done, no final account yet')} />
            <Stat label={tx('Points nobody has decided')} value={apart.reduce((a, x) => a + sidesOf(x.r, x.f, x.pts).undecided.length, 0)} tone={apart.length ? 'warn' : 'ok'} icon={Scale} href={to({ tab: 'work', p: '' })} sub={apart.length ? tx('{a} between the two sides', { a: sums(apart.map((x) => [x.r.currency, sidesOf(x.r, x.f, x.pts).apart])) }) : tx('both sides agree everywhere')} />
            <Stat label={tx('Retention we hold')} value={sums(held.map((x) => [x.r.currency, x.r.kept]))} icon={ShieldCheck} sub={tx('{n} subcontracts', { n: held.length })} />
            <Stat label={tx('Retention to give back')} value={back.length} tone={back.length ? 'warn' : 'ok'} icon={CircleAlert} href={to({ tab: 'hold', p: '' })} sub={back.length ? tx('the defects period is over') : tx('nothing is overdue')} />
          </StatGrid>
          <StatusTabs cur={tab} href={(k) => to({ tab: k })} tabs={[{ k: 'ready', l: tx('To be closed'), n: of('ready').length, tone: of('ready').length ? 'warn' : 'muted' }, { k: 'work', l: tx('In work'), n: of('work').length }, { k: 'hold', l: tx('Defects period'), n: of('hold').length }, { k: 'closed', l: tx('Closed'), n: of('closed').length }, { k: 'running', l: tx('Still running'), n: of('running').length }]} />
          {sp.p && <FilterChips chips={[{ label: projects.of(sp.p)?.name ?? '', href: to({ p: '' }) }]} />}
          <div className="card overflow-x-auto">{!of(tab).length ? <Empty compact title={tx('No subcontract here')} /> :
            <table className="tbl w-full"><thead><tr><th>{tx('Subcontract')}</th><th className="hidden text-end md:table-cell">{tx('Measured with price adjustment')}</th><th className="hidden text-end lg:table-cell">{tx('They say')}</th><th className="hidden text-end sm:table-cell">{tx('Retention')}</th><th className="hidden sm:table-cell">{tx('Next')}</th></tr></thead>
              <tbody>{of(tab).map((x) => { const s = sidesOf(x.r, x.f, x.pts, data.bills), p = projects.of(x.r.project_id); return (
                <tr key={x.r.po_id}>
                  <td><Link href={to({ id: x.r.po_id })} scroll={false} className="font-medium hover:underline">{x.r.vendor ?? x.r.number}</Link><div className="text-[13px]">{x.r.title}</div><div className="text-[12px] text-muted"><span className="code">{x.r.number}</span>{p && <> · {p.name}</>}</div><div className="mt-1 space-y-1 text-[12px] sm:hidden"><Pill tone={TONE[x.st]}>{STAGE[x.st]}</Pill><div className="text-muted">{next(x, data.bills)}</div></div></td>
                  <td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{money(s.base, x.r.currency)}</td>
                  <td className="hidden whitespace-nowrap text-end tabular-nums lg:table-cell">{x.f?.theirs === null || !x.f ? '—' : <>{money(x.f.theirs, x.r.currency)}{x.f.agreed === null && <div className="text-[12px] text-muted">{tx('{a} more', { a: fmtMoney(x.f.theirs - s.base) })}</div>}</>}</td>
                  <td className="hidden whitespace-nowrap text-end tabular-nums sm:table-cell">{money(x.r.kept, x.r.currency)}</td>
                  <td className="hidden text-[13px] sm:table-cell"><Pill tone={TONE[x.st]}>{STAGE[x.st]}</Pill><div className="mt-1 text-muted">{next(x, data.bills)}</div></td>
                </tr>); })}</tbody></table>}
          </div>
        </>}
      </div>
      {sel && <Panel supabase={supabase} x={sel} bills={data.bills} marks={data.marks(sel.f)} project={projects.of(sel.r.project_id)} close={to({ id: '' })} can={can} agree={agree} today={today} />}
    </div>
  );
}

const Row = ({ l, v, cur, strong, muted, href }: { l: string; v: number | null; cur: string; strong?: boolean; muted?: boolean; href?: string }) => <div className={`flex items-baseline justify-between gap-4 py-1.5 text-[13px] ${strong ? 'border-t border-border font-semibold' : ''} ${muted ? 'text-muted' : ''}`}>{href ? <Link href={href} className="hover:underline">{l}</Link> : <span>{l}</span>}<span className="whitespace-nowrap tabular-nums">{v === null ? '—' : money(v, cur)}</span></div>;

async function Panel({ supabase, x, bills, marks, project, close, can, agree, today }: { supabase: any; x: Item; bills: Bills; marks: { key: string; done_on: string; note: string | null; done_by: string | null }[]; project: { job_no: string; name: string } | null; close: string; can: boolean; agree: boolean; today: string }) {
  const { r, f, pts, st } = x, s = sidesOf(r, f, pts, bills), people = await loadPeople(supabase), facts = checksOf(r, f), edit = can && !!f && f.agreed === null && !f.closed_on, here = `/app/cost/final-accounts?id=${r.po_id}`, mine = r.claims.filter((c) => c.currency === r.currency && !f?.claims.includes(c.id));
  const SAY: Record<Fact['k'], [string, (c: Fact) => string, string]> = {
    bills: [tx('No progress payment under way'), (c) => tx('{n} progress payments are not finished', { n: c.n }), `/app/cost/progress-payments?p=${r.project_id}`],
    changes: [tx('Every change of this contract is decided'), (c) => tx('{n} changes are not decided: {a}', { n: c.n, a: money(c.amount, r.currency) }), `/app/cost/changes?p=${r.project_id}`],
    advance: [tx('The advance is paid back'), (c) => tx('{a} of the advance is not paid back', { a: money(c.amount, r.currency) }), `/app/cost/progress-payments?p=${r.project_id}`],
    punch: [tx('No open punch item'), (c) => tx('{n} punch items are open', { n: c.n }), '/app/qaqc/punch'],
    ncr: [tx('No open non-conformance'), (c) => tx('{n} non-conformances are open', { n: c.n }), `/app/site/ncr?p=${r.project_id}`],
    claims: [tx('Nothing of ours is left to deduct'), (c) => tx('{n} claims of ours are open: deduct or drop', { n: c.n }), `/app/vendors/claims?vendor=${r.vendor_id ?? ''}`],
    bonds: [f?.defects_until ? tx('His guarantees run until the end of the defects period') : tx('{n} guarantees in our hands', { n: r.bonds.length }), (c) => tx('{n} guarantees end before the defects period does', { n: c.n }), '/app/cost/bonds'] };
  const chosen = mine.reduce((a, c) => a + c.amount, 0), pay = f && f.agreed !== null && !f.bill_id ? toPay(r, f, f.agreed, 0) : null, step = STAGE[st];
  return (
    <SidePanel wide title={r.vendor ?? r.number} sub={[r.number, r.title, project && `${project.job_no} ${project.name}`].filter(Boolean).join(' · ')} close={close} actions={f ? <Link href={`/app/cost/final-accounts/${r.po_id}`} className="btn-ghost">{tx('Protocol to sign')}</Link> : undefined}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3"><Pill tone={TONE[st]}>{step}</Pill><span className="text-[13px]">{next(x, bills)}</span></div>
        {!f ? <>
          <div><div className="mb-1 flex justify-between text-[12px] text-muted"><span>{tx('Measured work of the contract')}</span><span className="tabular-nums">{pctText(fmtNum(doneOf(r), 1))}</span></div><Bar value={Math.min(100, doneOf(r))} tone="ok" h={8} /></div>
          {can ? <Section title={tx('Open the final account')} sub={tx('It gathers what is still open. Nothing is paid by opening it.')}><form action={openFinal} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"><input type="hidden" name="po" value={r.po_id} /><Field label={tx('Day we took the work over')}><DateField name="taken_on" defaultValue={r.last_on && r.last_on <= today ? r.last_on : today} /></Field><button className="btn-gold">{tx('Open it')}</button></form></Section> : null}
        </> : null}
        <Section title={tx('What the work is worth')} sub={tx('Without VAT')}>
          <Row l={tx('Contract')} v={r.value} cur={r.currency} muted />{r.changes !== 0 && <Row l={tx('Approved changes')} v={r.changes} cur={r.currency} muted />}
          <Row l={r.last_no ? tx('Measured until bill no. {n}', { n: f?.bill_id ? (bills.get(f.bill_id)?.period_no ?? r.last_no) - 1 : r.last_no }) : tx('Measured')} v={r.work} cur={r.currency} href={`/app/cost/progress-payments?p=${r.project_id}`} />
          {s.base !== r.work && <Row l={tx('Price adjustment')} v={s.base - r.work} cur={r.currency} />}
          {f && pts.length > 0 && <Row l={tx('Points decided so far')} v={s.settled} cur={r.currency} />}
          {f && <Row l={f.agreed !== null ? tx('Agreed on {d} with {p}', { d: fmtDay(f.agreed_on), p: f.signed_by ?? '' }) : tx('Our figure today')} v={f.agreed ?? s.agreed} cur={r.currency} strong />}
          {f && f.agreed === null && <><Row l={tx('They say')} v={f.theirs} cur={r.currency} />{s.unexplained !== null && Math.abs(s.unexplained) > 0.5 && <p className="mt-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{tx('{a} of their figure stands in no point below. Ask them what it is for before you talk about the sum.', { a: money(s.unexplained, r.currency) })}</p>}</>}
        </Section>
        {f && <Section title={tx('Where the two sides differ')} sub={tx('One line for each point: what they ask, what we see, what was decided and why.')}>
          <div className="space-y-3">{pts.map((p) => <form key={`${p.id}${p.settled}${p.why}`} action={savePoint} className="rounded-lg border border-border p-3">
            <input type="hidden" name="final" value={f.id} /><input type="hidden" name="id" value={p.id} />
            <div className="flex items-start justify-between gap-3"><span className="text-[13px] font-medium">{p.what}</span>{p.settled === null ? <Pill tone="warn">{tx('open')}</Pill> : <Pill tone="ok">{tx('decided')}</Pill>}</div>
            <p className="mt-1 text-[12px] text-muted">{tx('they ask {a} · we see {b}', { a: money(p.theirs, r.currency), b: money(p.ours, r.currency) })}</p>
            {edit ? <div className="mt-2 grid gap-2 sm:grid-cols-[150px_minmax(0,1fr)_auto] sm:items-end"><Field label={tx('Settled at')}><input name="settled" inputMode="decimal" defaultValue={p.settled === null ? '' : amountInput(p.settled)} className="input text-end" /></Field><Field label={tx('Why')}><input name="why" maxLength={500} defaultValue={p.why ?? ''} className="input" /></Field><span className="flex gap-2"><button className="btn-ghost">{tx('Save')}</button><DeleteButton formAction={dropPoint} className="btn-ghost text-danger" what={p.what}>{tx('Remove')}</DeleteButton></span></div>
              : <p className="mt-1 text-[13px]">{p.settled !== null && <b className="tabular-nums">{money(p.settled, r.currency)}</b>}{p.why && <span className="text-muted"> · {p.why}</span>}</p>}
          </form>)}
            {!pts.length && <p className="text-[13px] text-muted">{tx('No point is listed yet.')}</p>}
            {edit && <form key={pts.length} action={savePoint} data-reset className="grid items-end gap-2 rounded-lg border border-dashed border-border p-3 sm:grid-cols-[minmax(0,1fr)_140px_140px_auto]"><input type="hidden" name="final" value={f.id} /><Field label={tx('New point')}><input name="what" required maxLength={300} placeholder={tx('e.g. extra excavation under the foundation')} className="input" /></Field><Field label={tx('They ask')}><input name="theirs" inputMode="decimal" className="input text-end" /></Field><Field label={tx('We see')}><input name="ours" inputMode="decimal" className="input text-end" /></Field><button className="btn-ghost">{tx('Add')}</button></form>}</div>
        </Section>}
        <Section title={tx('Before the last payment')}>
          <ul className="space-y-2 text-[13px]">{facts.map((c) => { const [good, bad, href] = SAY[c.k]; return <li key={c.k} className="flex items-start gap-2.5">{c.ok ? <Check size={16} className="mt-0.5 shrink-0 text-ok" /> : <CircleAlert size={16} className="mt-0.5 shrink-0 text-warn" />}{c.ok ? <span>{good}</span> : <Link href={href} className="hover:underline">{bad(c)}</Link>}</li>; })}
            {f && Object.entries(MARKS).map(([k, l]) => { const m = marks.find((y) => y.key === k); return <li key={k}><form action={markFinal} className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><input type="hidden" name="final" value={f.id} /><input type="hidden" name="key" value={k} /><input type="hidden" name="done" value={m ? '0' : '1'} />{m ? <Check size={16} className="shrink-0 text-ok" /> : <CircleAlert size={16} className="shrink-0 text-warn" />}<span className="min-w-0 flex-1 basis-56">{l}{m && <span className="block text-[12px] text-muted">{[fmtDay(m.done_on), m.done_by && people.name(m.done_by), m.note].filter(Boolean).join(' · ')}</span>}</span>{can && !f.closed_on && (m ? <button className="text-[12px] text-muted hover:text-ink">{tx('Take it back')}</button> : <><input name="note" maxLength={300} placeholder={tx('Note')} aria-label={tx('Note')} className="input !h-8 !w-40" /><button className="btn-ghost !py-1">{tx('It is done')}</button></>)}</form></li>; })}</ul>
        </Section>
        {f && can && !f.closed_on && <Section title={tx('Dates and their figure')}><form key={`${f.theirs}${f.keep_pct}${f.defects_until}`} action={saveFinal} className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={f.id} />
          <Field label={tx('They say the whole work is worth')} hint={tx('Without VAT, with everything they ask for')}><input name="theirs" inputMode="decimal" defaultValue={amountInput(f.theirs)} readOnly={f.agreed !== null} className="input text-end" /></Field>
          <Field label={tx('Day we took the work over')}><DateField name="taken_on" defaultValue={f.taken_on ?? ''} /></Field>
          <Field label={tx('Retention that stays with us (% of the work)')} hint={tx('Until the defects period is over')}><input name="keep_pct" inputMode="decimal" defaultValue={numberInput(f.keep_pct)} readOnly={f.agreed !== null} className="input text-end" /></Field>
          <Field label={tx('Defects period until')}><DateField name="defects_until" defaultValue={f.defects_until ?? (f.taken_on ? addDays(f.taken_on, 365) : '')} /></Field>
          <Field label={tx('In charge')}><select name="owner" defaultValue={f.owner_id ?? ''} className="input"><option value="">—</option>{people.list.map((p) => <option key={p.id} value={p.id}>{p.name}{p.title ? ` · ${p.title}` : ''}</option>)}</select></Field>
          <Field label={tx('Note')}><input name="note" maxLength={1000} defaultValue={f.note ?? ''} className="input" /></Field>
          <div className="sm:col-span-2"><button className="btn-ghost">{tx('Save')}</button></div></form></Section>}
        {f && st === 'open' && agree && <Section title={tx('Sign the amount')} sub={tx('After this the figures are fixed and the closing bill can be written.')}><form key={s.agreed} action={agreeFinal} className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={f.id} />
          <Field label={tx('Agreed worth of the whole work')} required hint={tx('Without VAT')}><input name="agreed" required inputMode="decimal" defaultValue={amountInput(s.agreed)} className="input text-end" /></Field><Field label={tx('Who signed for the subcontractor')} required><input name="signed_by" required maxLength={160} className="input" /></Field><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field>
          <div className="self-end"><ConfirmButton className={s.undecided.length ? 'btn-ghost' : 'btn-gold'} title={tx('Fix the amount?')} message={facts.some((c) => !c.ok) ? tx('Some points above are still open. The amount can be fixed all the same.') : tx('It can be opened again until the closing bill is written.')} confirmLabel={tx('Yes, it is agreed')}>{tx('It is agreed')}</ConfirmButton></div></form></Section>}
        {f && st === 'agreed' && pay && <Section title={tx('The closing bill')} sub={tx('Written as a draft progress payment, with the same approval as every other.')}><form action={billFinal}><input type="hidden" name="id" value={f.id} />
          <Row l={tx('Work not billed yet')} v={pay.more} cur={r.currency} />{pay.vat !== 0 && <Row l={tx('VAT {p}', { p: pctText(fmtNum(r.vat_pct, 0)) })} v={pay.vat} cur={r.currency} />}<Row l={f.keep_pct > 0 ? tx('Retention given back; {a} stays until {d}', { a: money(pay.held, r.currency), d: fmtDay(f.defects_until) }) : tx('Retention given back')} v={pay.back} cur={r.currency} />
          {mine.map((c) => <label key={c.id} className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]"><span className="flex min-w-0 items-baseline gap-2"><input type="checkbox" name="claim" value={c.id} defaultChecked /><span>{tx('Deduct')}: {claimKindLabel(c.kind)}{c.notes && ` · ${c.notes}`}</span></span><span className="whitespace-nowrap tabular-nums">−{money(c.amount, c.currency)}</span></label>)}
          <Row l={chosen ? tx('To be paid with all deductions') : tx('To be paid')} v={pay.total - chosen} cur={r.currency} strong />{pay.unpaid > 0.5 && <Row l={tx('Earlier bills not paid yet, on top')} v={pay.unpaid} cur={r.currency} muted />}
          <div className="mt-3 flex flex-wrap gap-2">{can && <button className="btn-gold">{tx('Write the closing bill')}</button>}{agree && <button formAction={reopenFinal} className="btn-ghost">{tx('Open the amount again')}</button>}</div></form></Section>}
        {f?.bill_id && <Section title={tx('Closing bills')}><ul className="space-y-2 text-[13px]">{[f.bill_id, f.release_id].filter((b): b is string => !!b).map((b, i) => <li key={b} className="flex items-center justify-between gap-3"><Link href={`/app/cost/progress-payments/${b}`} className="text-gold hover:underline">{i ? tx('Return of the retention') : tx('Closing bill')} · {tx('no. {n}', { n: bills.get(b)?.period_no ?? '' })}</Link><Pill tone={bills.get(b)?.status === 'paid' ? 'ok' : 'info'}>{bills.get(b)?.status === 'paid' ? tx('paid') : bills.get(b)?.status === 'approved' ? tx('approved, not paid') : tx('in approval')}</Pill></li>)}</ul>
          {st === 'defects' && <p className="mt-3 text-[13px] text-muted">{tx('The rest of the retention can be given back in {n} days.', { n: dayDiff(today, f.defects_until!) })}</p>}
          {st === 'release' && !f.release_id && can && <form action={billFinal} className="mt-3"><input type="hidden" name="id" value={f.id} /><p className="mb-2 text-[13px]">{tx('Look at the work once more with him before you give it back.')}</p>{mine.map((c) => <label key={c.id} className="mb-2 flex items-center gap-2 text-[13px]"><input type="checkbox" name="claim" value={c.id} />{tx('Deduct')}: {claimKindLabel(c.kind)}{c.notes && ` · ${c.notes}`} · {money(c.amount, c.currency)}</label>)}<button className="btn-gold">{tx('Give the retention back')}</button></form>}
          {st === 'finish' && agree && <form action={closeFinal} className="mt-3"><input type="hidden" name="id" value={f.id} /><button className="btn-gold">{tx('Close the subcontract')}</button></form>}</Section>}
        {f && <Section title={tx('Files')} sub={tx('Signed protocol, measurement sheets, the release')}><Files supabase={supabase} type="fin_final" id={f.id} back={here} can={can} /></Section>}
      </div>
    </SidePanel>
  );
}
