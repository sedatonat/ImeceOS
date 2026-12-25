import Link from 'next/link';
import { AlarmClock, Container, ReceiptText, TimerReset } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { billedTooMuch, BOX_SIZE, BOX_STAGE, byClock, charge, daysLeft, dueSoFar, isRunning, lastFree, LATE_REASON, LATE_REASONS, MOSTLY, NEXT_STEP, overDays, perDay, stageOf, usedDays, WARN, type Box, type BoxStage } from '@/lib/containers';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { sums } from '@/lib/money-sums';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { loadBoxes, loadTariffs, type Tariff } from '@/lib/supply-gaps-server';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { billBox, dropTariff, saveTariff, setBox, stepBox, undoBox } from './actions';
import { numberInput } from '@/lib/number';

type SP = { v?: string; id?: string };
const STEPS: BoxStage[] = ['customs', 'road', 'full', 'empty', 'back']; // the points a box passes, in order
const cash = (n: number, cur: string | null) => `${fmtNum(n, n % 1 ? 2 : 0)} ${cur ?? ''}`.trim();

/** Containers against the clock of the shipping line: how many free days are left, what a day costs, and what the box waits for. */
export default async function Containers({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst();
  const [all, tariffs, rights, projects] = await Promise.all([loadBoxes(supabase), loadTariffs(supabase), loadRights(supabase, 'logistics'), loadProjects(supabase)]);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/logistics/containers${q ? `?${q}` : ''}`; };
  const can = rights.has('logistics.containers.change'), pay = rights.has('logistics.logistics_costs.create'), running = all.filter(isRunning).sort(byClock(today)), coming = all.filter((b) => !b.port_on && !b.back_on).sort((a, b) => (a.eta ?? '9').localeCompare(b.eta ?? '9')), done = all.filter((b) => b.back_on).sort((a, b) => b.back_on!.localeCompare(a.back_on!));
  const left = (b: Box) => daysLeft(b, today), late = running.filter((b) => (left(b) ?? 0) < 0), soon = running.filter((b) => { const n = left(b); return n !== null && n >= 0 && n <= WARN; }), lost = done.filter((b) => overDays(b, today) > 0), billed = done.filter((b) => b.billed), first = soon[0];
  const reasons = LATE_REASONS.map((r) => ({ r, n: lost.filter((b) => b.reason === r).length })).filter((x) => x.n).sort((a, b) => b.n - a.n), view = ['coming', 'done', 'terms'].includes(sp.v ?? '') ? sp.v! : 'run', rows = view === 'coming' ? coming : view === 'done' ? done : running, sel = all.find((b) => b.id === sp.id) ?? null, back = url({ id: sel?.id });
  const tone = (b: Box): Tone => { const n = left(b); return n === null ? 'muted' : n < 0 ? 'danger' : n <= WARN ? 'warn' : 'ok'; };
  const says = (b: Box) => { const n = left(b); if (b.back_on) return n !== null && n < 0 ? tx('{n} days late', { n: -n }) : tx('in time'); return n === null ? tx('free days not known') : n < 0 ? tx('{n} days over', { n: -n }) : n === 0 ? tx('last free day') : tx('{n} days left', { n }); };
  const waits: Partial<Record<BoxStage, string>> = { customs: tx('waits for customs'), truck: tx('waits for a truck'), road: tx('on the road'), full: tx('waits to be emptied'), empty: tx('waits to be taken back') };
  const Clock = ({ b }: { b: Box }) => { const used = usedDays(b, today), free = b.free ?? 0, over = overDays(b, today), all = Math.max(used, free, 1); return (
    <span className="block"><span className="relative block h-2 w-full overflow-hidden rounded-full track" aria-hidden><span className={`absolute inset-y-0 start-0 ${tone(b) === 'warn' ? 'bg-warn' : 'bg-ok'}`} style={{ width: `${(Math.min(used, free) / all) * 100}%` }} />{over > 0 && <span className="absolute inset-y-0 bg-danger" style={{ insetInlineStart: `${(free / all) * 100}%`, width: `${(over / all) * 100}%` }} />}</span>
      <span className="mt-1 block text-[12px] tabular-nums text-muted">{b.free === null ? tx('{n} days so far', { n: used }) : tx('day {n} of {f}', { n: used, f: free })}</span></span>); };
  const title = (b: Box) => b.goods || b.orders.map((o) => o.number).join(', ') || tx('No goods linked');
  return (
    <div>
      <PageTitle title={tx('Container clock')} sub={tx('The free days run from the day a container leaves the ship until the empty box is handed back. After that every day costs money.')}>
        <Link href={url({ v: 'terms', id: undefined })} className="btn-ghost">{tx('Free time and rates')}</Link>
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Clock is running')} value={running.length} icon={Container} href={url({ v: undefined, id: undefined })} sub={tx('{a} at the port, {b} at a site, {c} empty', { a: running.filter((b) => ['customs', 'truck'].includes(stageOf(b))).length, b: running.filter((b) => stageOf(b) === 'full').length, c: running.filter((b) => stageOf(b) === 'empty').length })} />
          <Stat label={tx('Free time ends soon')} value={soon.length} icon={AlarmClock} tone={soon.length ? 'warn' : 'ok'} sub={first ? tx('the first on {d}: {c}', { d: fmtDay(lastFree(first)), c: first.no }) : tx('none within {n} days', { n: WARN })} />
          <Stat label={tx('Costs money now')} value={late.length} icon={TimerReset} tone={late.length ? 'danger' : 'ok'} sub={!late.length ? tx('no container is over its free time') : late.some((b) => b.steps.length) ? tx('{a} every day', { a: sums(late.map((b) => ({ amount: perDay(b, today), cur: b.cur }))) }) : tx('the daily rates are not entered yet')} />
          <Stat label={tx('Paid for waiting, 12 months')} value={billed.length} icon={ReceiptText} sub={billed.length ? [sums(billed.map((b) => ({ amount: b.billed, cur: b.billed_cur }))), reasons[0] ? MOSTLY[reasons[0].r] : ''].filter(Boolean).join(' · ') : tx('no line has charged anything')} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'run' ? undefined : k, id: undefined })} tabs={[{ k: 'run', l: tx('Clock is running'), n: running.length, tone: late.length ? 'danger' : 'ok' }, { k: 'coming', l: tx('Not at the port yet'), n: coming.length, tone: 'info' }, { k: 'done', l: tx('Handed back'), n: done.length, tone: 'muted' }, { k: 'terms', l: tx('Free time and rates'), n: tariffs.length }]} /></div>
          {view === 'terms' ? <Tariffs /> : !rows.length ? <Empty title={view === 'run' ? tx('No container is waiting anywhere') : tx('No containers.')} text={view === 'coming' ? undefined : tx('Containers are added on the voyage; the clock starts with the day they reach the port.')} />
            : <ul className="divide-y divide-border/60">{rows.slice(0, 150).map((b) => (
              <li key={b.id}><Link href={url({ id: b.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_190px_150px_120px_140px] ${sel?.id === b.id ? 'bg-gold/10' : ''}`}>
                <span className="min-w-0"><b className="block truncate font-medium">{title(b)}</b><span className="block truncate text-[12px] text-muted"><span className="font-mono">{b.no}</span>{` · ${[BOX_SIZE[b.size], b.line, `${b.from ?? '?'} → ${b.to ?? '?'}`, projects.of(b.project_id)?.name].filter(Boolean).join(' · ')}`}</span></span>
                <span className="hidden min-w-0 lg:block"><span className="block truncate">{view === 'done' ? tx('handed back on {d}', { d: fmtDay(b.back_on) }) : view === 'coming' ? (b.eta ? tx('expected on {d}', { d: fmtDay(b.eta) }) : tx('no date yet')) : waits[stageOf(b)]}</span>{view === 'run' && b.trouble && <span className="block truncate text-[12px] text-danger">{b.trouble}</span>}{view === 'done' && b.reason && overDays(b, today) > 0 && <span className="block truncate text-[12px] text-muted">{LATE_REASON[b.reason]}</span>}</span>
                <span className="hidden lg:block">{b.port_on ? <Clock b={b} /> : null}</span>
                <span className="hidden text-end tabular-nums lg:block">{b.billed ? cash(b.billed, b.billed_cur) : overDays(b, today) > 0 && b.steps.length ? cash(dueSoFar(b, today), b.cur) : ''}{billedTooMuch(b, today) && <span className="block text-[12px] text-danger">{tx('charged too much')}</span>}</span>
                <span className="text-end">{b.port_on ? <Pill tone={b.back_on && (left(b) ?? 0) >= 0 ? 'muted' : tone(b)}>{says(b)}</Pill> : null}</span></Link></li>))}</ul>}
          {view !== 'terms' && rows.length > 150 && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The first {n} of {total} are listed.', { n: 150, total: rows.length })}</p>}
        </div>
      </div>
      {sel && <Panel b={sel} />}
    </div>
  );

  function Panel({ b }: { b: Box }) {
    const stage = stageOf(b), next = NEXT_STEP[stage], over = overDays(b, today), mates = all.filter((x) => x.id !== b.id && x.voyage_id && x.voyage_id === b.voyage_id && stageOf(x) === stage), pos = stage === 'sea' ? -1 : stage === 'truck' ? 0 : STEPS.indexOf(stage), on: (string | null)[] = [b.port_on, b.out_on, b.site_on, b.empty_on, b.back_on];
    const words = [tx('Reached the port'), tx('Left the port'), tx('At the site'), tx('Emptied'), tx('Handed back')];
    return (
      <SidePanel wide title={title(b)} sub={<><span className="font-mono">{b.no}</span>{` · ${[BOX_SIZE[b.size], b.line, projects.of(b.project_id)?.name].filter(Boolean).join(' · ')}`}</>} close={url({ id: undefined })} actions={b.voyage_id ? <Link href={`/app/shipments/voyages/${b.voyage_id}?sekme=konteyner`} className="btn-ghost">{tx('Voyage')}</Link> : undefined}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={b.back_on ? 'muted' : 'gold'}>{BOX_STAGE[stage]}</Pill>{b.port_on && <Pill tone={tone(b)}>{says(b)}</Pill>}{over > 0 && !b.back_on && b.steps.length > 0 && <Pill tone="danger">{tx('{a} so far, {b} for every further day', { a: cash(dueSoFar(b, today), b.cur), b: cash(perDay(b, today), b.cur) })}</Pill>}</div>
          <ol className="grid grid-cols-5 gap-1 text-[12px]">{words.map((w, i) => <li key={w} className="min-w-0"><span aria-hidden className={`block h-1.5 rounded-full ${i <= pos ? 'bg-ok' : 'track'}`} /><span className={`mt-1.5 block leading-tight ${i <= pos ? '' : 'text-muted'}`}>{w}</span><span className="block tabular-nums text-muted">{on[i] ? fmtDay(on[i]) : i <= pos ? tx('no date') : '—'}</span></li>)}</ol>
          {can && next && <Section title={tx('Next step')}><form action={stepBox} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[170px_minmax(0,1fr)_auto]"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="step" value={next[0]} /><input type="hidden" name="back" value={back} />
            <Field label={tx('Date')}><DateField name="on" max={today} defaultValue={today} /></Field>{stage === 'empty' ? <Field label={tx('Where was it handed back?')}><input name="place" maxLength={160} defaultValue={b.place ?? ''} className="input" /></Field> : <span />}<button className="btn-gold">{tx(next[1])}</button>
            {mates.length > 0 && <label className="flex items-center gap-2 text-[13px] sm:col-span-3"><input type="checkbox" name="also" /><input type="hidden" name="others" value={mates.map((x) => x.id).join(',')} />{tx('Also for the other {n} containers of this voyage', { n: mates.length })}</label>}</form></Section>}
          <Props rows={[[tx('Free days'), b.free === null ? tx('not known; enter the terms of the line') : tx('{n} days, the last one is {d}', { n: b.free, d: fmtDay(lastFree(b)) })], ...(b.steps.length ? [[tx('After that'), b.steps.map((s) => (s.days ? tx('{n} days at {r}', { n: s.days, r: cash(s.rate, b.cur) }) : tx('then {r} a day', { r: cash(s.rate, b.cur) }))).join(', ')] as [string, string]] : []),
            ...(b.paper || b.point ? [[tx('Customs'), [b.point, b.paper, b.cleared ? tx('finished on {d}', { d: fmtDay(b.cleared_on) }) : tx('not finished')].filter(Boolean).join(' · ')] as [string, string]] : []), ...(b.trouble ? [[tx('What holds it'), b.trouble] as [string, string]] : []), [tx('Orders'), b.orders.length ? <span key="o" className="flex flex-wrap gap-x-3">{b.orders.map((o) => <Link key={o.id} href={`/app/orders/${o.id}`} className="text-gold hover:underline">{o.number}</Link>)}</span> : '—'], ...(b.place ? [[tx('Handed back at'), b.place] as [string, string]] : [])]} />
          {over > 0 && (b.billed_days !== null || b.billed ? <Section title={tx('What the line charged')}>
              <Props rows={[[tx('On the bill'), `${cash(b.billed ?? 0, b.billed_cur)}${b.billed_days ? ` · ${tx('{n} days', { n: b.billed_days })}` : ''}`], [tx('We count'), `${tx('{n} days', { n: over })}${b.steps.length ? ` · ${cash(charge(over, b.steps), b.cur)}` : ''}`]]} />
              {billedTooMuch(b, today) && <p className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[13px]">{tx('The line charged {n} days more than we count. Object with the receipt for the empty box.', { n: b.billed_days! - over })}</p>}</Section>
            : pay && b.back_on ? <Section title={tx('What the line charged')} sub={tx('By our count: {n} days, {a}', { n: over, a: b.steps.length ? cash(dueSoFar(b, today), b.cur) : '—' })}><form action={billBox} className="grid grid-cols-1 gap-3 sm:grid-cols-3"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="back" value={back} />
              <Field label={tx('Firm on the invoice')} required><input name="company" required maxLength={160} defaultValue={b.line ?? ''} className="input" /></Field><Field label={tx('Invoice no.')} required><input name="number" required maxLength={60} className="input" /></Field><Field label={tx('Invoice date')} required><DateField name="on" required max={today} defaultValue={today} /></Field>
              <Field label={tx('Days charged')} required><input name="days" required inputMode="numeric" defaultValue={numberInput(over)} className="input" /></Field><Field label={tx('Amount')} required><input name="amount" required inputMode="decimal" className="input" /></Field><Field label={tx('Currency')}><select name="currency" defaultValue={b.cur ?? 'USD'} className="input">{['USD', 'EUR', 'TRY', 'RUB', 'IQD'].map((c) => <option key={c}>{c}</option>)}</select></Field>
              <label className="flex items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="charge_back" />{tx('Somebody else caused it and will be charged; do not put it on the order')}</label><button className="btn-gold">{tx('Save')}</button></form></Section> : null)}
          {can && <Section title={tx('Details')}><form action={setBox} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="back" value={back} />
            <Field label={tx('Shipping line')}><input name="line" maxLength={120} defaultValue={b.line ?? ''} className="input" /></Field><Field label={tx('Free days')} hint={tx('empty: from the terms of the line')}><input name="free" inputMode="numeric" defaultValue={numberInput(b.free)} className="input" /></Field>
            {over > 0 && <Field label={tx('Why was it late?')}><select name="reason" defaultValue={b.reason ?? ''} className="input"><option value="">—</option>{LATE_REASONS.map((r) => <option key={r} value={r}>{LATE_REASON[r]}</option>)}</select></Field>}
            <Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={b.note ?? ''} className="input" /></Field><div className="flex items-center gap-3 sm:col-span-2"><button className="btn-ghost">{tx('Save')}</button></div></form>
            {b.port_on && !b.billed && <form action={undoBox} className="mt-3"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="back" value={back} /><button className="text-[12px] text-gold hover:underline">{tx('Undo the last step')}</button></form>}</Section>}
          <Section title={tx('Files')} sub={tx('The receipt for the empty box is the proof when the line charges too many days')}><Files supabase={supabase} type="container" id={b.id} back={back} can={can} /></Section>
        </div></SidePanel>);
  }
  function Tariffs() {
    const words = (t: Tariff) => [t.free_days ? tx('{n} days free', { n: t.free_days }) : tx('no free day'), ...t.steps.map((s) => (s.days ? tx('{n} days at {r}', { n: s.days, r: cash(s.rate, t.currency) }) : tx('then {r} a day', { r: cash(s.rate, t.currency) })))].join(', ');
    return (
      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div>{tariffs.length ? <ul className="divide-y divide-border/60 rounded-xl border border-border">{tariffs.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"><span className="min-w-0"><b className="block font-medium">{[t.line ?? tx('Every other line'), t.country ?? tx('all countries'), t.size ? BOX_SIZE[t.size as keyof typeof BOX_SIZE] : tx('all sizes')].join(' · ')}</b><span className="block text-[12px] text-muted">{words(t)}</span><span className="block text-[12px] text-muted">{[tx('valid from {d}', { d: fmtDay(t.since) }), t.note].filter(Boolean).join(' · ')}</span></span>
            {can && <form action={dropTariff}><input type="hidden" name="id" value={t.id} /><ConfirmButton className="text-[12px] text-danger hover:underline" title={tx('Delete these terms?')} message={tx('Containers that used them count with the general terms from now on.')} confirmLabel={tx('Delete')}>{tx('Delete')}</ConfirmButton></form>}</li>))}</ul>
          : <Empty title={tx('No terms entered yet')} text={tx('Without the free days and daily rates of the line, only the number of days can be shown.')} />}</div>
        {can && <form action={saveTariff} data-reset className="grid grid-cols-2 gap-3 self-start rounded-xl border border-border p-4"><p className="col-span-2 text-[13px] font-semibold">{tx('Add the terms of a line')}</p>
          <div className="col-span-2"><Field label={tx('Shipping line')} hint={tx('empty: for every line without its own terms')}><input name="line" maxLength={120} className="input" /></Field></div>
          <Field label={tx('Country of arrival')} hint={tx('two letters, empty: all')}><input name="country" maxLength={2} pattern="[A-Za-z]{2}" className="input uppercase" /></Field><Field label={tx('Size')}><select name="size" className="input"><option value="">{tx('all sizes')}</option>{Object.entries(BOX_SIZE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label={tx('Free days')} required><input name="free_days" required inputMode="numeric" className="input" /></Field><Field label={tx('Currency')}><select name="currency" className="input">{['USD', 'EUR', 'TRY'].map((c) => <option key={c}>{c}</option>)}</select></Field>
          {[1, 2, 3].map((i) => <div key={i} className="col-span-2 grid grid-cols-2 gap-3"><Field label={i === 1 ? tx('First rate counts for (days)') : tx('Next rate counts for (days)')}><input name={`days${i}`} inputMode="numeric" className="input" /></Field><Field label={tx('Rate for a day')}><input name={`rate${i}`} inputMode="decimal" className="input" /></Field></div>)}
          <p className="col-span-2 text-[12px] text-muted">{tx('Leave the days of the last rate empty; it goes on until the box is handed back.')}</p>
          <Field label={tx('Valid from')}><DateField name="since" defaultValue={addDays(today, 0)} /></Field><Field label={tx('Note')}><input name="note" maxLength={300} className="input" /></Field><button className="btn-gold col-span-2">{tx('Save')}</button></form>}
      </div>);
  }
}
