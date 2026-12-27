import Link from 'next/link';
import { Banknote, Handshake, ListChecks, PhoneCall } from 'lucide-react';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import { Empty, Field, Props, Select, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { amountInput, fmtDay, fmtMoney } from '@/lib/format';
import { PROMISE_NAME, PROMISES, vowState, type Vow } from '@/lib/land';
import { loadVows } from '@/lib/land-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { PeopleSelect, ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { dropVow, keptVow, openVow, saveVow } from '../actions';
import { VowPill } from './parts';
import { only } from '@/lib/only';

type SP = { all?: string; p?: string; t?: string; id?: string; new?: string; edit?: string; parcel?: string; complaint?: string };

/** What was promised to owners and neighbours, by whom and by when: said at the kitchen table, kept in one list. */
export default async function Promises(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive(), today = todayIst(), [rights, projects, vows, people, { data: parcels }, { data: complaints }] = await Promise.all([loadRights(supabase, 'land'), loadProjects(supabase), loadVows(supabase, sp.p), loadPeople(supabase), supabase.from('la_parcels').select('id, name, place, project_id').order('name').order('id').limit(5000), supabase.from('la_complaints').select('id, number, project_id').order('number').order('id').limit(5000)]);
  const can = rights.has('land.promises.change'), url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/land/promises${q ? `?${q}` : ''}`; };
  const parcel = new Map((parcels ?? []).map((x) => [x.id as string, x])), trouble = new Map((complaints ?? []).map((x) => [x.id as string, x])), st = (v: Vow) => vowState(v, today), by = (a: Vow, b: Vow) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || a.what.localeCompare(b.what, 'tr');
  const open = vows.filter((v) => !v.done_on).sort(by), late = open.filter((v) => st(v) === 'late'), soon = open.filter((v) => st(v) === 'soon'), always = open.filter((v) => st(v) === 'always'), dated = open.filter((v) => v.due_on), mine = open.filter((v) => v.who === user.id), done = vows.filter((v) => v.done_on).sort((a, b) => b.done_on!.localeCompare(a.done_on!) || a.what.localeCompare(b.what, 'tr'));
  const TABS = [{ k: 'open', l: tx('With a day'), xs: dated }, { k: 'late', l: tx('Late'), xs: late, tone: 'danger' as const }, { k: 'always', l: tx('Holds all the time'), xs: always }, ...(mine.length ? [{ k: 'mine', l: tx('Mine'), xs: mine }] : []), { k: 'done', l: tx('Kept'), xs: done }], tab = TABS.find((t) => t.k === sp.t) ?? TABS[0];
  const pays = open.filter((v) => v.kind === 'pay' && v.due_on && v.due_on <= addDays(today, 30)), sums = Object.entries(pays.reduce<Record<string, number>>((a, v) => ({ ...a, [v.currency!]: (a[v.currency!] ?? 0) + v.amount! }), {})).sort((a, b) => b[1] - a[1]), year = done.filter((v) => v.due_on && v.done_on! >= addDays(today, -365)), kept = year.filter((v) => v.done_on! <= v.due_on!).length;
  const sites = [...new Set(vows.map((v) => v.project_id))], sel = vows.find((v) => v.id === sp.id) ?? (sp.id && sp.p ? (await loadVows(supabase)).find((v) => v.id === sp.id) : undefined), where = (v: Vow) => [!sp.p ? projects.of(v.project_id)?.job_no : null, v.parcel_id ? tx('parcel {p}', { p: parcel.get(v.parcel_id)?.name ?? '—' }) : null, v.complaint_id ? trouble.get(v.complaint_id)?.number : null].filter(Boolean).join(' · ');
  return (
    <div>
      <PageTitle title={tx('Promises to neighbours')} sub={tx('What was said to an owner or a neighbour, who does it and by which day')}>
        {(sites.length > 1 || sp.p) && <ProjectPick list={projects.list.filter((p) => sites.includes(p.id) || p.id === sp.p)} cur={sp.p} />}
        {can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Enter a promise')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!vows.length ? <div className="card"><Empty icon={Handshake} title={tx('No promise is entered')} text={tx('A fence, a payment, a call before the machines come: write it down on the same day, and the site sees it before it enters the parcel.')} action={can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Enter a promise')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Late')} value={late.length} icon={Handshake} tone={late.length ? 'danger' : 'ok'} href={late.length ? url({ t: 'late' }) : undefined} sub={soon.length ? tx('{n} more within two weeks', { n: soon.length }) : tx('nothing else within two weeks')} />
            <Stat label={tx('To pay within 30 days')} value={sums.length ? `${fmtMoney(sums[0][1], 0)} ${sums[0][0]}` : '—'} icon={Banknote} sub={sums.length > 1 ? sums.slice(1).map(([c, n]) => `${fmtMoney(n, 0)} ${c}`).join(' · ') : pays.length ? tx('{n} payments, late ones included', { n: pays.length }) : tx('no payment is near')} />
            <Stat label={tx('Holds all the time')} value={always.length} icon={PhoneCall} href={always.length ? url({ t: 'always' }) : undefined} sub={tx('shown to the crew before it enters')} />
            <Stat label={tx('Kept in time')} value={year.length ? tx('{n}%', { n: Math.round((kept / year.length) * 100) }) : '—'} icon={ListChecks} sub={tx('{a} of {b} in the last year', { a: kept, b: year.length })} />
          </StatGrid>
          <section className="card overflow-hidden">
            <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length && 'tone' in t ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k === 'open' ? undefined : k })} />
            {tab.xs.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('What was promised')}</th><th className="hidden md:table-cell">{tx('Kind')}</th><th className="hidden text-end sm:table-cell">{tx('Amount')}</th><th className="hidden lg:table-cell">{tx('Who does it')}</th><th className="hidden sm:table-cell">{tab.k === 'done' ? tx('Kept on') : tx('Last day')}</th><th className="text-end">{tx('State')}</th></tr></thead>
              <tbody>{firstRows(tab.xs, sp).map((v) => <tr key={v.id} className={`group ${sel?.id === v.id ? 'bg-gold/10' : ''}`}><td><Link href={url({ id: v.id })} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{v.what}</span><span className="block text-[12px] text-muted">{where(v)}<span className="sm:hidden">{v.amount ? ` · ${fmtMoney(v.amount)} ${v.currency}` : ''}{v.due_on ? ` · ${fmtDay(v.due_on)}` : ''}</span></span></Link></td><td className="hidden md:table-cell">{PROMISE_NAME[v.kind]}</td><td className="hidden whitespace-nowrap text-end tabular-nums sm:table-cell">{v.amount ? `${fmtMoney(v.amount)} ${v.currency}` : '—'}</td><td className="hidden lg:table-cell">{v.who ? people.name(v.who) : <span className="text-muted">{tx('nobody yet')}</span>}</td><td className="hidden whitespace-nowrap sm:table-cell">{tab.k === 'done' ? fmtDay(v.done_on) : v.due_on ? fmtDay(v.due_on) : <span className="text-muted">—</span>}</td><td className="text-end"><VowPill s={st(v)} v={v} today={today} /></td></tr>)}</tbody></table><MoreRows of={tab.xs.length} /></div>
              : <Empty compact title={tx('Nothing here')} />}
          </section>
        </>}
      </div>
      {can && sp.new ? <Form /> : sel ? (sp.edit && can ? <Form v={sel} /> : <Panel v={sel} />) : null}
    </div>);

  function Form({ v }: { v?: Vow }) {
    const from = sp.complaint ? trouble.get(sp.complaint) : undefined, on = sp.parcel ? parcel.get(sp.parcel) : undefined, project = v?.project_id ?? from?.project_id ?? on?.project_id ?? sp.p, close = v ? url({ id: v.id }) : url({}), back = v ? close : sp.complaint ? `/app/land/complaints?id=${sp.complaint}` : sp.parcel ? `/app/land?id=${sp.parcel}` : url({});
    return (
      <SidePanel wide title={v ? tx('Edit the promise') : tx('Enter a promise')} sub={v ? where(v) : from ? from.number : on ? tx('parcel {p}', { p: on.name }) : tx('In the words that were used')} close={v || !(from || on) ? close : back}>
        <form action={saveVow} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="back" value={back} />
          {v ? <input type="hidden" name="id" value={v.id} /> : from || on ? <><input type="hidden" name="project_id" value={project} />{on && <input type="hidden" name="parcel_id" value={on.id} />}{from && <input type="hidden" name="complaint_id" value={from.id} />}</> : <><Field label={tx('Project')} required><Select name="project_id" required defaultValue={project ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></Field><Field label={tx('Parcel')} hint={tx('Empty: it concerns the whole site')}><input name="parcel" maxLength={60} placeholder="112/7" className="input" /></Field></>}
          <Field label={tx('What was promised')} required wide><input name="what" required maxLength={500} defaultValue={v?.what} placeholder={tx('A new gate before the sheep come back from the hills')} className="input" /></Field>
          <Field label={tx('Kind')}><Select name="kind" defaultValue={v?.kind ?? 'notice'} className="input">{PROMISES.map((k) => <option key={k} value={k}>{PROMISE_NAME[k]}</option>)}</Select></Field><Field label={tx('Last day')} hint={tx('Empty: it holds all the time')}><DateField name="due_on" defaultValue={v?.due_on ?? ''} /></Field>
          <Field label={tx('Amount')} hint={tx('Only for a payment')}><input name="amount" inputMode="decimal" defaultValue={amountInput(v?.amount)} className="input tabular-nums" /></Field><Field label={tx('Currency')}><Select name="currency" defaultValue={v?.currency ?? 'TRY'} className="input">{['TRY', 'USD', 'EUR'].concat(v?.currency && !['TRY', 'USD', 'EUR'].includes(v.currency) ? [v.currency] : []).map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label={tx('Who does it')} hint={tx('Gets a reminder three days before')} wide><PeopleSelect name="who" list={people.list} value={v?.who} /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        {v && <form action={dropVow} className="mt-4 border-t border-border pt-4"><input type="hidden" name="id" value={v.id} /><input type="hidden" name="back" value={url({})} /><DeleteButton what={v.what} className="text-[13px] text-danger">{tx('Delete')}</DeleteButton></form>}
      </SidePanel>);
  }
  function Panel({ v }: { v: Vow }) {
    const may = can || v.who === user.id;
    return (
      <SidePanel title={v.what} sub={where(v) || projects.of(v.project_id)?.name} close={url({})} actions={can && !v.done_on && <Link href={url({ id: v.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
        <div className="space-y-5"><VowPill s={st(v)} v={v} today={today} />
          {may && !v.done_on && v.due_on && <form action={keptVow} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-4 sm:grid-cols-2"><input type="hidden" name="id" value={v.id} /><input type="hidden" name="back" value={url({ id: v.id })} /><Field label={tx('Kept on')}><DateField name="on" max={today} defaultValue={today} /></Field><Field label={tx('How was it done?')}><input name="note" maxLength={500} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('It is done')}</button></form>}
          <Props rows={[[tx('Project'), projects.of(v.project_id)?.name ?? '—'], [tx('Parcel'), v.parcel_id ? <Link key="p" href={`/app/land?p=${v.project_id}&id=${v.parcel_id}`} className="text-gold hover:underline">{parcel.get(v.parcel_id)?.name ?? '—'}</Link> : false], [tx('Complaint'), v.complaint_id && trouble.get(v.complaint_id) ? <Link key="c" href={`/app/land/complaints?p=${v.project_id}&id=${v.complaint_id}`} className="text-gold hover:underline">{trouble.get(v.complaint_id)!.number}</Link> : false], [tx('Kind'), PROMISE_NAME[v.kind]], [tx('Amount'), v.amount ? `${fmtMoney(v.amount)} ${v.currency}` : false], [tx('Last day'), v.due_on ? fmtDay(v.due_on) : tx('holds all the time')], [tx('Who does it'), v.who ? people.name(v.who) : tx('nobody yet')], [tx('Kept on'), v.done_on ? fmtDay(v.done_on) : false], [tx('How was it done?'), v.done_note ?? false]]} />
          {can && (v.done_on || !v.due_on) && <div className="flex gap-2 border-t border-border pt-4">{v.done_on ? <form action={openVow}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="back" value={url({ id: v.id })} /><button className="btn-ghost">{tx('Open again')}</button></form> : <form action={keptVow}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="back" value={url({ id: v.id })} /><button className="btn-ghost">{tx('No longer needed')}</button></form>}</div>}
        </div>
      </SidePanel>);
  }
}
