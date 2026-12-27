import Link from 'next/link';
import { ClipboardCheck, HandCoins, PackageOpen, UserRoundX } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { amountInput, fmtDay, fmtMoney, fmtNum, pctText } from '@/lib/format';
import { handedLines, handedState, handedText, HANDED_STATE, HANDED_TONE, unitPrice, type Handed, type HandedState } from '@/lib/handed';
import { loadCounts, loadHanded, loadLoose, loadSlips, loadSubs } from '@/lib/handed-server';
import { sums } from '@/lib/money-sums';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { closeHanded, countHanded, decideCount, nameSlips, saveHanded, undoCount, unnameSlip } from './actions';

type SP = { v?: string; id?: string; new?: string; po?: string };
const nq = (n: number) => fmtNum(n, n % 1 ? 2 : 0), RANK: Record<HandedState, number> = { missing: 0, never: 1, due: 2, ok: 3, closed: 4 };

/** Material our store gave to a subcontractor: what his finished work needs, what lies at his place, what is missing. */
export default async function HandedPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst();
  const [all, loose, projects, rights] = await Promise.all([loadHanded(supabase), loadLoose(supabase), loadProjects(supabase), loadRights(supabase, 'warehouse')]);
  const can = rights.has('warehouse.handed.change'), list = all.map((h) => ({ h, s: handedState(h, today) })).sort((a, b) => RANK[a.s] - RANK[b.s]), open = list.filter((x) => x.s !== 'closed'), closed = list.filter((x) => x.s === 'closed'), miss = open.filter((x) => x.s === 'missing'), count = open.filter((x) => x.s === 'never' || x.s === 'due');
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/wms/handed${q ? `?${q}` : ''}`; };
  const view = ['loose', 'closed'].includes(sp.v ?? '') ? sp.v! : 'open', rows = view === 'closed' ? closed : open, sel = list.find((x) => x.h.id === sp.id) ?? null, gapWorth = (h: Handed) => ({ amount: unitPrice(h) === null ? null : h.gap_qty * unitPrice(h)!, cur: h.currency ?? h.paid_currency });
  return (
    <div>
      <PageTitle title={tx('Material given to subcontractors')} sub={tx('What our store gave him has to stand in his finished work, lie at his place or come back. Count it together, and settle what is missing before his next payment.')}>
        {can && <Link href={url({ v: '', id: '', new: '1' })} scroll={false} className="btn-gold">{tx('New material account')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Missing at the last count')} value={miss.length ? (miss.some((x) => gapWorth(x.h).amount) ? sums(miss.map((x) => gapWorth(x.h)), 2) : miss.length) : 0} icon={HandCoins} tone={miss.length ? 'danger' : 'ok'} href={url({ v: '', id: '' })} sub={miss.length ? tx('{n} accounts wait for a decision', { n: miss.length }) : tx('every count is decided')} />
          <Stat label={tx('To be counted')} value={count.length} icon={ClipboardCheck} tone={count.length ? 'warn' : 'ok'} href={url({ v: '', id: '' })} sub={count.length ? tx('material went out since the last count') : tx('all accounts are up to date')} />
          <Stat label={tx('Slips without a name')} value={loose.length} icon={UserRoundX} tone={loose.length ? 'warn' : 'ok'} href={url({ v: 'loose', id: '' })} sub={loose.length ? tx('went out in the last 60 days, for whom?') : tx('every slip says for whom')} />
          <Stat label={tx('Open accounts')} value={open.length} icon={PackageOpen} sub={tx('{n} subcontractors', { n: new Set(open.map((x) => x.h.vendor_id)).size })} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'open' ? '' : k, id: '' })} tabs={[{ k: 'open', l: tx('Open accounts'), n: open.length, tone: miss.length ? 'danger' : 'ok' }, { k: 'loose', l: tx('Slips without a name'), n: loose.length, tone: 'warn' }, { k: 'closed', l: tx('Closed'), n: closed.length, tone: 'muted' }]} /></div>
          {view === 'loose' ? (!loose.length ? <Empty title={tx('Every slip says for whom the material was')} /> : <form action={nameSlips}>
            <p className="px-4 pt-3 text-[12px] text-muted">{tx('These slips carry material of an open account, but no subcontractor. Tick the ones that were for him.')}</p>
            <div className="overflow-x-auto"><table className="tbl mt-2 w-full"><thead><tr><th>{tx('Slip')}</th><th className="text-end">{tx('Qty')}</th><th className="hidden sm:table-cell">{tx('Taken by')}</th><th>{tx('Probably for')}</th></tr></thead>
              <tbody>{loose.map((l) => <tr key={l.doc_id}><td><label className="flex items-start gap-2">{can && <input type="checkbox" name="slip" value={`${l.doc_id}|${l.po_id}`} className="mt-1" aria-label={l.number} />}<span><Link href={`/app/warehouse/${l.doc_id}`} className="text-gold hover:underline">{l.number}</Link><span className="block text-[12px] text-muted">{fmtDay(l.on_day)} · {l.item}</span></span></label></td><td className="whitespace-nowrap text-end tabular-nums">{nq(l.qty)} {l.unit}</td><td className="hidden sm:table-cell">{l.taken_by ?? '—'}</td><td>{l.vendor}<div className="text-[12px] text-muted">{projects.of(l.project_id)?.name}</div></td></tr>)}</tbody></table></div>
            {can && <div className="border-t border-border/60 px-4 py-3"><button className="btn-gold">{tx('Write the name on the ticked slips')}</button></div>}</form>)
          : !rows.length ? <Empty title={view === 'closed' ? tx('No account is closed yet') : tx('No account yet')} text={view === 'open' ? tx('Open one for the material a subcontractor takes from our store: rebar, duct, tiles.') : undefined} />
          : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Material')}</th><th className="hidden text-end md:table-cell">{tx('Given, less what came back')}</th><th className="hidden text-end md:table-cell">{tx('Work needs')}</th><th className="text-end">{tx('Missing')}</th><th className="hidden sm:table-cell">{tx('State')}</th></tr></thead>
            <tbody>{rows.map(({ h, s }) => { const w = gapWorth(h); return (
              <tr key={h.id} className={sel?.h.id === h.id ? 'bg-gold/10' : ''}><td><Link href={url({ id: h.id })} scroll={false} className="font-medium hover:underline">{h.name}</Link><div className="text-[12px] text-muted">{h.vendor} · {projects.of(h.project_id)?.name}</div><div className="mt-1 space-y-1 sm:hidden"><Pill tone={HANDED_TONE[s]}>{HANDED_STATE[s]}</Pill><p className="text-[12px] text-muted">{handedText(h, today)}</p></div></td>
                <td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{nq(h.given - h.back)} {h.unit}</td><td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{h.count_id ? <>{nq(h.need_qty)} {h.unit}<div className="text-[12px] text-muted">{nq(h.work_qty)} {h.work_unit}</div></> : '—'}</td>
                <td className="whitespace-nowrap text-end tabular-nums">{!h.count_id ? '—' : h.gap_qty > 0 ? <span className={s === 'missing' ? 'text-danger' : ''}>{nq(h.gap_qty)} {h.unit}{w.amount !== null && <span className="block text-[12px] text-muted">{fmtMoney(w.amount)} {w.cur}</span>}</span> : tx('none')}</td>
                <td className="hidden sm:table-cell"><Pill tone={HANDED_TONE[s]}>{HANDED_STATE[s]}</Pill><div className="mt-0.5 text-[12px] text-muted">{handedText(h, today)}</div></td></tr>); })}</tbody></table></div>}
        </div>
      </div>
      {sel ? <Panel h={sel.h} s={sel.s} /> : sp.new && can ? <NewPanel /> : null}
    </div>
  );

  async function Panel({ h, s }: { h: Handed; s: HandedState }) {
    const [counts, slips, people, buying] = await Promise.all([loadCounts(supabase, h.id), loadSlips(supabase, h.id), loadPeople(supabase), loadRights(supabase, 'procurement')]);
    const c = counts[0] ?? null, prev = counts.slice(1).find((x) => x.gap_qty > 0 && x.decided) ?? null, fresh = c ? c.gap_qty - (prev?.gap_qty ?? 0) : 0, rate = unitPrice(h), cur = h.currency ?? h.paid_currency ?? '', charge = buying.has('procurement.vendor_claims.change'), wait = s === 'missing';
    return (
      <SidePanel wide title={h.name} sub={`${h.vendor} · ${projects.of(h.project_id)?.name ?? ''}`} close={url({ id: '' })} actions={<Link href={`/app/orders/${h.po_id}`} className="btn-ghost">{tx('Subcontract')}</Link>}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={HANDED_TONE[s]}>{HANDED_STATE[s]}</Pill><span className="text-[13px] text-muted">{handedText(h, today)}</span></div>
          {c && <Section title={tx('Count of {d}', { d: fmtDay(c.on_day) })} sub={c.with_whom ? tx('counted with {n}', { n: c.with_whom }) : undefined} pad={false}><div className="overflow-x-auto"><table className="tbl w-full"><tbody>
            {handedLines(c, h).map((l) => <tr key={l.text}><td>{l.text}</td><td className="whitespace-nowrap text-end tabular-nums">{l.minus && l.qty ? '− ' : ''}{nq(l.qty)} {h.unit}</td></tr>)}
            <tr className="font-semibold"><td>{c.gap_qty >= 0 ? tx('Missing') : tx('Less used than expected')}</td><td className={`whitespace-nowrap text-end tabular-nums ${c.gap_qty > 0 && wait ? 'text-danger' : ''}`}>{nq(Math.abs(c.gap_qty))} {h.unit}{c.need_qty > 0 && <span className="block text-[12px] font-normal text-muted">{tx('{p} of what the work needs', { p: pctText(fmtNum((Math.abs(c.gap_qty) / c.need_qty) * 100, 1)) })}</span>}</td></tr></tbody></table></div></Section>}
          {c?.decided && <p className="text-[13px]">{c.decided === 'charged' ? tx('Charged to him on {d} by {n}.', { d: fmtDay(c.decided_on), n: people.name(c.decided_by) }) : tx('Accepted on {d} by {n}.', { d: fmtDay(c.decided_on), n: people.name(c.decided_by) })}{c.why && <span className="block text-muted">{c.why}</span>}{c.claim_id && <Link href={`/app/vendors/${h.vendor_id}`} className="text-gold hover:underline">{tx('Claims against him')}</Link>}</p>}
          {wait && c && can && <Section title={tx('What happens with the missing material?')}>
            {fresh > 0 && rate !== null && <p className="mb-3 text-[13px]">{prev ? tx('{q} of it is new since the last decision: {a}.', { q: `${nq(fresh)} ${h.unit}`, a: `${fmtMoney(fresh * rate)} ${cur}` }) : tx('At {p} for one {u} that is {a}.', { p: `${fmtMoney(rate, 4)} ${cur}`, u: h.unit, a: `${fmtMoney(fresh * rate)} ${cur}` })}</p>}
            <form key={c.id} action={decideCount} className="space-y-3"><input type="hidden" name="count" value={c.id} /><Field label={tx('Reason')} hint={tx('needed when we accept it')}><input name="why" maxLength={300} className="input" /></Field>
              <div className="flex flex-wrap gap-2">{charge && fresh > 0 && <button name="how" value="charged" className="btn-gold">{tx('Charge it to him')}</button>}<button name="how" value="accepted" className="btn-ghost">{tx('Accept it')}</button></div></form></Section>}
          {can && !h.closed_on && !wait && <Section title={tx('New count')} sub={tx('Finished work and scrap are counted from the first day, not since the last count.')}><form key={c?.id ?? 'first'} action={countHanded} className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={h.id} />
            <Field label={tx('Day')} required><DateField name="on" required max={today} defaultValue={today} /></Field><Field label={tx('Counted with')}><input name="with" maxLength={120} className="input" /></Field>
            <div className="sm:col-span-2"><Field label={`${tx('Finished work so far')}: ${h.work} (${h.work_unit})`} required hint={c ? tx('at the last count {n}', { n: nq(c.work_qty) }) : undefined}><input name="done" required inputMode="decimal" className="input text-end" /></Field></div>
            <Field label={`${tx('Still lies at his place')} (${h.unit})`}><input name="left" inputMode="decimal" className="input text-end" /></Field><Field label={`${tx('Scrap so far')} (${h.unit})`} hint={c ? tx('at the last count {n}', { n: nq(c.scrap_qty) }) : undefined}><input name="scrap" inputMode="decimal" defaultValue={c?.scrap_qty ? numberInput(c.scrap_qty) : ''} className="input text-end" /></Field>
            <div className="sm:col-span-2"><button className="btn-gold">{tx('Save the count')}</button></div></form></Section>}
          <Props rows={[[tx('Subcontract'), h.po], [tx('Items of the store'), h.items.join(', ')], [tx('One unit of work needs'), `${fmtNum(h.per_unit, 4)} ${h.unit} / ${h.work_unit} · ${tx('{p} waste allowed', { p: pctText(fmtNum(h.waste_pct, h.waste_pct % 1 ? 1 : 0)) })}`], ...(rate !== null ? [[tx('A missing unit costs'), `${fmtMoney(rate, 4)} ${cur}${h.price === null ? ` · ${tx('what we paid on average')}` : ''}`] as [string, string]] : []), ...(h.note ? [[tx('Note'), h.note] as [string, string]] : [])]} />
          {counts.length > 1 && <Section title={tx('Earlier counts')} pad={false}><div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Day')}</th><th className="text-end">{tx('Finished work')}</th><th className="text-end">{tx('Missing')}</th><th className="hidden sm:table-cell">{tx('Decision')}</th></tr></thead><tbody>{counts.slice(1).map((x) => <tr key={x.id}><td className="whitespace-nowrap">{fmtDay(x.on_day)}</td><td className="whitespace-nowrap text-end tabular-nums">{nq(x.work_qty)} {h.work_unit}</td><td className="whitespace-nowrap text-end tabular-nums">{x.gap_qty > 0 ? `${nq(x.gap_qty)} ${h.unit}` : tx('none')}</td><td className="hidden text-[13px] sm:table-cell">{x.decided === 'charged' ? tx('charged') : x.decided === 'accepted' ? tx('accepted') : '—'}{x.why && <span className="block text-[12px] text-muted">{x.why}</span>}</td></tr>)}</tbody></table></div></Section>}
          <Section title={tx('Slips of the store')} n={slips.length} pad={false}>{!slips.length ? <Empty compact title={tx('No slip names this subcontract yet')} text={tx('Choose the subcontract on the slip when the material leaves the store.')} /> : <ul className="max-h-72 divide-y divide-border/60 overflow-y-auto">{slips.map((x, i) => <li key={`${x.doc_id}${i}`} className="flex items-center justify-between gap-3 px-4 py-2 text-[13px]"><span className="min-w-0"><Link href={`/app/warehouse/${x.doc_id}`} className="text-gold hover:underline">{x.number}</Link><span className="block truncate text-[12px] text-muted">{fmtDay(x.on_day)} · {x.item}</span></span><span className="flex shrink-0 items-center gap-3"><span className="tabular-nums">{x.back ? '− ' : ''}{nq(x.qty)} {h.unit}</span>{can && !h.closed_on && (!c || x.on_day > c.on_day) && <form action={unnameSlip}><input type="hidden" name="doc" value={x.doc_id} /><button className="text-[12px] text-muted hover:text-danger">{tx('not his')}</button></form>}</span></li>)}</ul>}</Section>
          {can && !h.closed_on && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('Change the account')}</summary><form key={h.id} action={saveHanded} className="mt-3 grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={h.id} /><Fields h={h} /><div className="sm:col-span-2"><button className="btn-ghost">{tx('Save')}</button></div></form></details>}
          {can && <div className="flex flex-wrap items-center gap-4">{c && !h.closed_on && <form action={undoCount}><input type="hidden" name="count" value={c.id} /><ConfirmButton className="text-[13px] text-danger hover:underline" title={tx('Take the last count back?')} message={tx('The count of {d} is deleted, with the claim it made.', { d: fmtDay(c.on_day) })} confirmLabel={tx('Take it back')}>{tx('Take the last count back')}</ConfirmButton></form>}
            <form action={closeHanded}><input type="hidden" name="id" value={h.id} />{h.closed_on ? <><input type="hidden" name="open" value="1" /><button className="btn-ghost">{tx('Open the account again')}</button></> : <ConfirmButton className="text-[13px] text-muted hover:underline" title={tx('Close this account?')} message={tx('Do this when his work is finished and the last count is decided.')} confirmLabel={tx('Close it')}>{tx('Close the account')}</ConfirmButton>}</form></div>}
        </div>
      </SidePanel>
    );
  }
  function Fields({ h, cur }: { h?: Handed; cur?: string }) {
    return <>
      <div className="sm:col-span-2"><Field label={tx('Name')} required><input name="name" required minLength={2} maxLength={120} defaultValue={h?.name ?? ''} placeholder={tx('Rebar, blocks B and C')} className="input" /></Field></div>
      <Field label={tx('What is measured')} required><input name="work" required minLength={2} maxLength={120} defaultValue={h?.work ?? ''} placeholder={tx('Rebar in place')} className="input" /></Field><Field label={tx('Unit of the work')} required><input name="work_unit" required maxLength={12} defaultValue={h?.work_unit ?? ''} placeholder={tx('ton')} className="input" /></Field>
      <Field label={tx('Material for one unit of work')} required hint={tx('by the drawing, without waste')}><input name="per_unit" required inputMode="decimal" defaultValue={h ? numberInput(h.per_unit) : ''} className="input text-end" /></Field><Field label={tx('Unit of the material')} required><input name="unit" required maxLength={12} defaultValue={h?.unit ?? ''} className="input" /></Field>
      <Field label={tx('Waste he may have (%)')}><input name="waste_pct" inputMode="decimal" defaultValue={h ? numberInput(h.waste_pct) : ''} className="input text-end" /></Field><Field label={tx('A missing unit costs')} hint={tx('empty: what we paid on average')}><span className="flex gap-2"><input name="price" inputMode="decimal" defaultValue={h?.price != null ? amountInput(h.price, 4) : ''} className="input min-w-0 flex-1 text-end" /><input name="currency" maxLength={3} defaultValue={h?.currency ?? cur ?? 'TRY'} aria-label={tx('Currency')} className="input !w-20" /></span></Field>
      <div className="sm:col-span-2"><Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={h?.note ?? ''} className="input" /></Field></div></>;
  }
  async function NewPanel() {
    const subs = await loadSubs(supabase), sub = subs.find((x) => x.id === sp.po) ?? null, { data } = sub ? await supabase.rpc('wh_handed_items', { p_project: sub.project_id }) : { data: [] as any[] }, items = (data ?? []) as { id: string; item: string; unit: string; slips: number }[];
    return (
      <SidePanel wide title={tx('New material account')} sub={sub ? `${sub.vendor} · ${sub.number}` : tx('First choose the subcontract')} close={url({ new: '', po: '' })}>
        <div className="space-y-5">
          <form className="flex items-end gap-2" data-nodraft><input type="hidden" name="new" value="1" /><div className="min-w-0 flex-1"><Field label={tx('Subcontract')}><select name="po" defaultValue={sub?.id ?? ''} className="input"><option value="">{tx('Choose')}</option>{subs.map((x) => <option key={x.id} value={x.id}>{x.job} · {x.vendor} · {x.title}</option>)}</select></Field></div><button className={sub ? 'btn-ghost' : 'btn-gold'}>{tx('Next')}</button></form>
          {sub && (!items.length ? <Empty compact title={tx('Nothing has left the store of this project yet')} /> : <form key={sub.id} action={saveHanded} className="space-y-4"><input type="hidden" name="po" value={sub.id} />
            <Section title={tx('Which items of the store belong to it?')} sub={tx('Only items with the same unit')} pad={false}><ul className="max-h-60 overflow-y-auto px-4 py-2">{items.map((i) => <li key={i.id}><label className="flex items-center gap-2 py-1 text-[13px]"><input type="checkbox" name="item" value={i.id} /><span className="min-w-0 flex-1 truncate">{i.item}</span><span className="text-[12px] text-muted">{i.unit} · {tx('{n} slips', { n: i.slips })}</span></label></li>)}</ul></Section>
            <div className="grid items-start gap-3 sm:grid-cols-2"><Fields cur={sub.currency} /></div><button className="btn-gold">{tx('Open the account')}</button></form>)}
        </div>
      </SidePanel>
    );
  }
}
