import Link from 'next/link';
import { BellRing, CalendarCheck, HandCoins, Wallet } from 'lucide-react';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs, Timeline, type Tone } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople, loadTerms } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { fmtDay, fmtMoney, pctText, fmtNum } from '@/lib/format';
import { CHASE_KIND, lateInterest, nextStep, PROMISE, reminderText, STEPS, word, type Chase, type ChaseKind, type Next, type Promised, type Step } from '@/lib/late-clients';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { loadOpenInvoices } from '@/lib/statement-server';
import { tx } from '@/lib/tx';
import { money, sums } from '../../financing/parts';
import { AccNav, NoAccess } from '../nav';
import { addChase, closeChase, dropChase, saveSteps } from './actions';

type SP = { tab?: string; id?: string };
type Row = { party_id: string; name: string; phone: string | null; email: string | null; property: boolean; cur: { currency: string; open: number; late: number }[]; late_n: number; oldest_due: string | null; next_due: string | null; paid_n: number; paid_late: number | null };
const KINDS: ChaseKind[] = ['call', 'mail', 'visit', 'letter', 'dispute', 'legal'];
const P_TONE: Record<Promised['state'], Tone> = { kept: 'ok', late: 'warn', waiting: 'info', broken: 'danger' };

/** What is next, in words. */
const says = (n: Next): string => {
  if (n.k === 'legal') return tx('with the lawyer since {d}', { d: fmtDay(n.on) });
  if (n.k === 'dispute') return tx('they object since {d}', { d: fmtDay(n.on) });
  if (n.k === 'due') return tx('falls due on {d}', { d: fmtDay(n.on) });
  if (n.k === 'waiting') return tx('money expected on {d}', { d: fmtDay(n.on) });
  if (n.k === 'broken') return tx('the money promised for {d} did not come: call', { d: fmtDay(n.on) });
  if (n.k === 'again') return n.now ? tx('ask again, agreed for {d}', { d: fmtDay(n.on) }) : tx('ask again on {d}', { d: fmtDay(n.on) });
  if (n.k === 'step') return n.now ? `${CHASE_KIND[n.kind!]}: ${tx('due since {d}', { d: fmtDay(n.on) })}` : `${CHASE_KIND[n.kind!]}: ${fmtDay(n.on)}`;
  return tx('every step is done: decide how to go on');
};

/** Late money, client by client: what was said, what was promised and what has to happen next. */
export default async function FollowUp({ searchParams: sp }: { searchParams: SP }) {
  const { supabase, user } = await requireActive(), rights = await loadRights(supabase, 'acc');
  if (!rights.has('acc.books.view')) return <div><PageHead title={tx('Late clients')} /><NoAccess /></div>;
  const today = todayIst(), can = rights.has('acc.chases.change');
  const [{ data: raw }, { data: said }, { data: gave }, { data: st }, invoices, terms, people, { data: org }] = await Promise.all([
    supabase.rpc('acc_late_clients'), supabase.from('acc_chases').select('*').order('on_day', { ascending: false }).order('created_at', { ascending: false }).order('id').limit(2000), supabase.rpc('acc_promises'),
    supabase.from('acc_chase_steps').select('days, kind').order('days').order('kind'), loadOpenInvoices(supabase), loadTerms(supabase), loadPeople(supabase), supabase.from('organizations').select('name').limit(1).maybeSingle()]);
  const steps = (st?.length ? st : STEPS) as Step[], promises = ((gave ?? []) as any[]).map((p) => ({ ...p, came: Number(p.came) })) as Promised[], by = new Map<string, Row>();
  for (const r of (raw ?? []) as any[]) {
    const x: Row = by.get(r.party_id) ?? { party_id: r.party_id, name: r.name, phone: r.phone, email: r.email, property: r.property, cur: [], late_n: 0, oldest_due: null, next_due: null, paid_n: r.paid_n, paid_late: r.paid_late === null ? null : Number(r.paid_late) };
    x.cur.push({ currency: r.currency, open: Number(r.open), late: Number(r.late) }); x.late_n += r.late_n;
    if (r.oldest_due && (!x.oldest_due || r.oldest_due < x.oldest_due)) x.oldest_due = r.oldest_due;
    if (r.next_due && (!x.next_due || r.next_due < x.next_due)) x.next_due = r.next_due;
    by.set(r.party_id, x);
  }
  const talks = (id: string) => ((said ?? []) as Chase[]).filter((c) => c.party_id === id), theirs = (id: string) => promises.filter((p) => p.party_id === id), bills = (id: string) => invoices.filter((i) => i.party_id === id);
  const rows = [...by.values()].map((r) => ({ r, talks: talks(r.party_id), given: theirs(r.party_id), n: nextStep({ oldest_due: r.oldest_due, next_due: r.next_due, late: bills(r.party_id).filter((i) => i.due < today).map((i) => i.id) }, talks(r.party_id), theirs(r.party_id), steps, today) }))
    .sort((a, b) => (a.r.oldest_due ?? '9').localeCompare(b.r.oldest_due ?? '9') || (a.r.next_due ?? '9').localeCompare(b.r.next_due ?? '9') || a.r.name.localeCompare(b.r.name, 'tr'));
  const groups: Record<string, typeof rows> = { now: rows.filter((x) => x.n.now), wait: rows.filter((x) => !x.n.now && ['waiting', 'again', 'step', 'end'].includes(x.n.k)), stopped: rows.filter((x) => ['dispute', 'legal'].includes(x.n.k)), due: rows.filter((x) => x.n.k === 'due') };
  const tab = groups[sp.tab ?? ''] ? sp.tab! : groups.now.length ? 'now' : groups.wait.length ? 'wait' : groups.stopped.length ? 'stopped' : 'due', late = rows.filter((x) => x.r.late_n > 0), broken = rows.filter((x) => x.n.k === 'broken'), coming = ((said ?? []) as Chase[]).filter((c) => c.promise_amount && promises.some((p) => p.id === c.id && p.state === 'waiting' && p.latest));
  const to = (q: Partial<SP>) => { const p = new URLSearchParams(Object.entries({ tab: sp.tab, ...q }).filter(([, v]) => v) as [string, string][]); return `/app/accounting/follow-up${p.size ? `?${p}` : ''}`; }, sel = rows.find((x) => x.r.party_id === sp.id);
  const Kept = ({ p }: { p: Promised[] }) => { const w = word(p); return w.of ? <span className={w.kept * 2 < w.of ? 'text-danger' : ''}>{tx('kept {a} of {b} promises', { a: w.kept, b: w.of })}</span> : null; };
  return (
    <div>
      <PageHead title={tx('Who owes us, and what was promised?')} kicker={tx('Accounting · late clients')} sub={tx('Every call and letter in one place, so the next one does not start from the beginning. A promised day goes straight into the weekly cash plan.')} />
      <AccNav at="/app/accounting/follow-up" />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Past the due date')} value={late.length ? sums(late.flatMap((x) => x.r.cur.map((c) => [c.currency, c.late] as [string, number]))) : 0} tone={late.length ? 'danger' : 'ok'} icon={Wallet} sub={tx('{n} clients, {m} invoices', { n: late.length, m: late.reduce((a, x) => a + x.r.late_n, 0) })} />
          <Stat label={tx('Something to do today')} value={groups.now.length} tone={groups.now.length ? 'warn' : 'ok'} icon={BellRing} href={to({ tab: 'now' })} sub={groups.now.length ? tx('a call, a letter or a broken promise') : tx('nobody waits for a call')} />
          <Stat label={tx('Promises that did not come')} value={broken.length} tone={broken.length ? 'danger' : 'ok'} icon={HandCoins} sub={broken.length ? broken.map((x) => x.r.name).join(', ') : tx('every promise was kept or is still ahead')} />
          <Stat label={tx('Promised money still ahead')} value={coming.length ? sums(coming.map((c) => [c.currency!, Number(c.promise_amount)])) : 0} icon={CalendarCheck} sub={coming.length ? tx('the next on {d}', { d: fmtDay(coming.map((c) => c.promise_on!).sort()[0]) }) : tx('no open promise')} />
        </StatGrid>
        <StatusTabs cur={tab} href={(k) => to({ tab: k })} tabs={[{ k: 'now', l: tx('To do today'), n: groups.now.length, tone: groups.now.length ? 'warn' : 'muted' }, { k: 'wait', l: tx('Waiting for a day'), n: groups.wait.length }, { k: 'stopped', l: tx('Objection or lawyer'), n: groups.stopped.length }, { k: 'due', l: tx('Not late yet'), n: groups.due.length }]} />
        <div className="card overflow-x-auto">{!groups[tab].length ? <Empty compact title={tab === 'now' ? tx('Nobody waits for a call today') : tx('Nobody here')} /> :
          <table className="tbl w-full"><thead><tr><th>{tx('Client')}</th><th className="text-end">{tab === 'due' ? tx('Open') : tx('Late')}</th><th className="hidden md:table-cell">{tx('Last contact')}</th><th className="hidden lg:table-cell">{tx('What they promised')}</th><th className="hidden sm:table-cell">{tx('Next')}</th></tr></thead>
            <tbody>{groups[tab].map(({ r, talks: t, given, n }) => { const last = t[0], pr = t.find((c) => c.promise_on), ps = pr && given.find((p) => p.id === pr.id); return (
              <tr key={r.party_id}>
                <td><Link href={to({ id: r.party_id })} scroll={false} className="font-medium hover:underline">{r.name}</Link>{r.property && <> <Pill tone="muted" dot={false}>{tx('tenant or buyer')}</Pill></>}
                  <div className="text-[12px] text-muted">{r.paid_n > 0 ? (r.paid_late ?? 0) >= 1 ? tx('pays {n} days late on average', { n: Math.round(r.paid_late!) }) : tx('pays on time') : tx('no payment in the last year')}</div>
                  <div className={`mt-1 text-[12px] sm:hidden ${n.now ? 'text-danger' : 'text-muted'}`}>{says(n)}</div></td>
                <td className="text-end">{r.cur.filter((c) => (tab === 'due' ? c.open : c.late) > 0).map((c) => <div key={c.currency} className="whitespace-nowrap font-medium tabular-nums">{money(tab === 'due' ? c.open : c.late, c.currency)}</div>)}{r.oldest_due && <div className="text-[12px] text-muted">{tx('{n} invoices, the oldest {d} days late', { n: r.late_n, d: dayDiff(r.oldest_due, today) })}</div>}</td>
                <td className="hidden text-[13px] md:table-cell">{last ? <>{CHASE_KIND[last.kind]} · {fmtDay(last.on_day)}<div className="line-clamp-2 max-w-md text-[12px] text-muted">{[last.person, last.says].filter(Boolean).join(': ')}</div></> : <span className="text-muted">{tx('nobody has asked yet')}</span>}</td>
                <td className="hidden text-[13px] lg:table-cell">{pr && ps ? <><Pill tone={P_TONE[ps.state]}>{PROMISE[ps.state]}</Pill> <span className="tabular-nums">{fmtDay(pr.promise_on)}</span><div className="text-[12px] text-muted"><Kept p={given} /></div></> : '—'}</td>
                <td className={`hidden text-[13px] sm:table-cell ${n.now ? 'font-medium text-danger' : ''}`}>{says(n)}</td>
              </tr>); })}</tbody></table>}
        </div>
        <Section title={tx('When we ask')} sub={tx('Days after the due date of the oldest invoice. The page asks for the next step; nothing is sent by itself.')}>
          {can ? <form action={saveSteps} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: Math.min(6, steps.length + 1) }, (_, i) => steps[i]).map((s, i) => <div key={i} className="flex items-center gap-2"><input name={`days${i}`} inputMode="numeric" defaultValue={s?.days ?? ''} aria-label={tx('Days after the due date')} className="input !w-20 text-end" /><span className="text-[12px] text-muted">{tx('days')}</span><select name={`kind${i}`} defaultValue={s?.kind ?? ''} aria-label={tx('What we do')} className="input min-w-0 flex-1"><option value="">—</option>{(['mail', 'call', 'visit', 'letter', 'legal'] as ChaseKind[]).map((k) => <option key={k} value={k}>{CHASE_KIND[k]}</option>)}</select></div>)}</div><button className="btn-ghost">{tx('Keep these steps')}</button></form>
            : <ol className="flex flex-wrap gap-2">{steps.map((s) => <li key={`${s.days}${s.kind}`}><Pill tone="muted" dot={false}>{tx('{n} days', { n: s.days })} · {CHASE_KIND[s.kind]}</Pill></li>)}</ol>}
        </Section>
      </div>
      {sel && <Panel {...sel} close={to({ id: '' })} invoices={bills(sel.r.party_id)} terms={terms} today={today} can={can} me={user.id} who={people.name} firm={org?.name ?? ''} />}
    </div>
  );
}

function Panel({ r, talks, given, n, close, invoices, terms, today, can, me, who, firm }: { r: Row; talks: Chase[]; given: Promised[]; n: Next; close: string; invoices: Awaited<ReturnType<typeof loadOpenInvoices>>; terms: Awaited<ReturnType<typeof loadTerms>>; today: string; can: boolean; me: string; who: (id?: string | null) => string; firm: string }) {
  const list = invoices.map((i) => { const t = terms.of(i.project_id), pct = t?.late_pct ? Number(t.late_pct) : null; return { ...i, pct, interest: lateInterest(i.open, i.due, pct, today), stop: i.due < today && t?.stop_days ? addDays(i.due, t.stop_days) : null }; }), late = list.filter((i) => i.due < today), w = word(given), hard = ['letter', 'legal'].includes(n.kind ?? '') || n.k === 'broken' || n.k === 'end';
  const person = talks.find((c) => c.person)?.person ?? null, text = (lang: 'tr' | 'en') => reminderText({ client: r.name, person, firm, today, payBy: addDays(today, hard ? 14 : 5), rows: late, totals: sums(late.map((i) => [i.currency, i.open])), interest: sums(late.map((i) => [i.currency, i.interest])), hard }, lang);
  const curs = [...new Set(late.map((i) => i.currency))], open = talks.filter((c) => ['dispute', 'legal'].includes(c.kind) && !c.closed_on);
  return (
    <SidePanel wide title={r.name} sub={says(n)} close={close}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
          {r.phone && <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} className="text-gold hover:underline">{r.phone}</a>}{r.email && <a href={`mailto:${r.email}`} className="text-gold hover:underline">{r.email}</a>}
          {w.of > 0 && <Pill tone={w.kept * 2 < w.of ? 'danger' : 'ok'}>{tx('kept {a} of {b} promises', { a: w.kept, b: w.of })}</Pill>}{r.paid_n > 0 && <span className="text-muted">{(r.paid_late ?? 0) >= 1 ? tx('pays {n} days late on average', { n: Math.round(r.paid_late!) }) : tx('pays on time')}</span>}
          {r.property && <Link href="/app/property/money" className="text-gold hover:underline">{tx('Rents and instalments')}</Link>}
        </div>
        <Section title={tx('Open invoices')} pad={false}><div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Invoice')}</th><th className="text-end">{tx('Open')}</th><th className="text-end">{tx('Interest of the contract')}</th><th className="hidden sm:table-cell">{tx('Work may stop from')}</th></tr></thead>
          <tbody>{list.map((i) => { const d = dayDiff(i.due, today); return <tr key={i.id}><td><Link href={`/app/accounting/sales/${i.id}`} className="code text-gold hover:underline">{i.number}</Link><div className={`text-[12px] ${d > 0 ? 'text-danger' : 'text-muted'}`}>{fmtDay(i.due)} · {d > 0 ? tx('{n} days late', { n: d }) : d === 0 ? tx('today') : tx('in {n} days', { n: -d })}</div></td><td className="whitespace-nowrap text-end tabular-nums">{money(i.open, i.currency)}</td><td className="whitespace-nowrap text-end tabular-nums">{i.interest ? <>{money(i.interest, i.currency)}<div className="text-[12px] text-muted">{tx('{p} a year', { p: pctText(fmtNum(i.pct, 2)) })}</div></> : d > 0 && !i.pct ? <span className="text-muted">{tx('not agreed')}</span> : '—'}</td><td className={`hidden tabular-nums sm:table-cell ${i.stop && i.stop <= today ? 'font-medium text-danger' : ''}`}>{i.stop ? fmtDay(i.stop) : '—'}</td></tr>; })}</tbody></table></div></Section>
        {open.map((c) => <Section key={c.id} title={c.kind === 'legal' ? tx('The lawyer has it') : tx('They object')} sub={`${fmtDay(c.on_day)}${c.invoice_id ? ` · ${invoices.find((i) => i.id === c.invoice_id)?.number ?? ''}` : ''}`}><p className="text-[13px]">{c.says}</p>{can && <form action={closeChase} className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"><input type="hidden" name="id" value={c.id} /><Field label={tx('How did it end?')}><input name="result" required maxLength={300} className="input" /></Field><button className="btn-ghost">{tx('It is settled')}</button></form>}</Section>)}
        {can && <Section title={tx('What happened?')}><form key={talks[0]?.id ?? 'first'} action={addChase} data-reset className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="party" value={r.party_id} />
          <Field label={tx('How')}><select name="kind" className="input" defaultValue={n.kind && KINDS.includes(n.kind) ? n.kind : 'call'}>{KINDS.map((k) => <option key={k} value={k}>{CHASE_KIND[k]}</option>)}</select></Field>
          <Field label={tx('Day')}><DateField name="on" defaultValue={today} required /></Field>
          <Field label={tx('With whom')}><input name="person" maxLength={120} defaultValue={person ?? ''} className="input" /></Field>
          <Field label={tx('About')}><select name="invoice" className="input" defaultValue=""><option value="">{tx('everything that is late')}</option>{list.map((i) => <option key={i.id} value={i.id}>{i.number} · {money(i.open, i.currency)}</option>)}</select></Field>
          <Field label={tx('What was said')} wide><textarea name="says" rows={2} maxLength={1000} className="input" /></Field>
          <Field label={tx('They promised to pay on')}><DateField name="promise_on" /></Field>
          <Field label={tx('Promised amount')} hint={tx('Empty: everything that is late')}><span className="flex gap-2"><input name="promise_amount" inputMode="decimal" className="input min-w-0 flex-1 text-end" />{curs.length > 1 ? <select name="currency" className="input !w-24" defaultValue={curs[0]}>{curs.map((c) => <option key={c}>{c}</option>)}</select> : <input type="hidden" name="currency" value={curs[0] ?? list[0]?.currency ?? ''} />}</span></Field>
          <Field label={tx('Ask again on')} hint={tx('You are reminded that morning')}><DateField name="next_on" /></Field>
          <div className="sm:col-span-2"><button className="btn-gold">{tx('Write it down')}</button></div></form></Section>}
        {late.length > 0 && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{hard ? tx('Ready text: formal letter') : tx('Ready text: friendly reminder')}</summary><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-canvas p-3 font-sans text-[13px]">{text('tr')}</pre><div className="mt-3 flex flex-wrap gap-2"><CopyText text={text('tr')} label={tx('Copy in Turkish')} /><CopyText text={text('en')} label={tx('Copy in English')} /></div></details>}
        <Section title={tx('What was said so far')}><Timeline empty={tx('Nobody has asked this client yet.')} items={talks.map((c) => { const p = given.find((x) => x.id === c.id); return { when: fmtDay(c.on_day), who: who(c.created_by), tone: c.kind === 'legal' || p?.state === 'broken' ? 'danger' : c.kind === 'dispute' ? 'warn' : p?.state === 'kept' ? 'ok' : 'muted', text: <span className="block"><b>{CHASE_KIND[c.kind]}</b>{c.person && ` · ${c.person}`}{c.says && <span className="block">{c.says}</span>}{c.promise_on && <span className="mt-1 flex flex-wrap items-center gap-2"><Pill tone={p ? P_TONE[p.state] : 'muted'}>{p ? PROMISE[p.state] : ''}</Pill>{c.promise_amount ? tx('{a} for {d}', { a: money(Number(c.promise_amount), c.currency ?? ''), d: fmtDay(c.promise_on) }) : fmtDay(c.promise_on)}{p && p.came > 0 && <span className="text-muted">{tx('{a} came', { a: `${fmtMoney(p.came)} ${c.currency ?? ''}` })}</span>}</span>}{c.closed_on && <span className="block text-muted">{tx('settled on {d}', { d: fmtDay(c.closed_on) })}: {c.result}</span>}</span> }; })} />
          {can && talks[0]?.created_by === me && <form action={dropChase} className="mt-3"><input type="hidden" name="id" value={talks[0].id} /><DeleteButton className="text-[12px] text-danger" what={`${CHASE_KIND[talks[0].kind]} · ${fmtDay(talks[0].on_day)}`}>{tx('Delete my last entry')}</DeleteButton></form>}</Section>
      </div>
    </SidePanel>
  );
}
