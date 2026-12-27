import Link from 'next/link';
import { Empty } from '@/components/ui';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtMoney } from '@/lib/format';
import { periodLabel } from '@/lib/equipment';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { accountOf, dayOf, MONEY_NAME, monthsBack, statementOf } from '@/lib/ventures';
import { loadBooks, loadVentures } from '@/lib/ventures-server';
import PrintButton from '../../reports/vendor-suggest/PrintButton';
import { money, NoSight, share } from '../parts';

/** The account of one partner in one month, as it is sent to him: opening, every entry, closing, open calls, and what is not accepted yet. */
export default async function Statement(props: { searchParams: Promise<{ partner?: string; month?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'ventures');
  if (!rights.has('ventures.records.view')) return <div className="p-4 sm:p-6"><NoSight /></div>;
  const [vs, projects, { data: org }] = await Promise.all([loadVentures(supabase), loadProjects(supabase), supabase.from('organizations').select('name').limit(1).maybeSingle()]), months = monthsBack(today, 24), month = months.includes(sp.month ?? '') ? sp.month! : today.slice(8) <= '10' ? months[1] : months[0];
  const p = vs.partners.find((x) => x.id === sp.partner) ?? vs.partners.find((x) => !x.ours) ?? vs.partners[0], v = vs.list.find((x) => x.id === p?.venture_id);
  if (!p || !v) return <div className="p-4 sm:p-6"><div className="card"><Empty title={tx('No venture is entered')} action={<Link href="/app/ventures" className="btn-ghost">{tx('Where do the partners stand?')}</Link>} /></div></div>;
  const books = await loadBooks(supabase, v.id), partners = vs.of(v.id), st = statementOf(p, v, books.moves, books.calls, books.parts, month, today), next = months[months.indexOf(month) - 1], end = next ? `${next}-01` : today, project = projects.of(v.project_id);
  // Where all partners stand at the end of the month: only what was entered up to then
  const a = accountOf(v, partners, books.moves.filter((m) => (next ? dayOf(m) < end : dayOf(m) <= end)), [], [], today), row = a.rows.find((r) => r.p.id === p.id)!, th = 'border-b border-border py-1.5 text-start text-[11px] font-semibold text-muted', td = 'border-b border-border/60 py-1.5 align-top text-[13px]';
  return (
    <div className="mx-auto max-w-[900px] p-4 sm:p-8 print:max-w-none print:p-0">
      <form className="mb-6 flex flex-wrap items-center gap-2 print:hidden" data-nodraft><Link href={`/app/ventures?v=${v.id}&partner=${p.id}`} className="btn-ghost">← {tx('Back')}</Link>
        <select name="partner" defaultValue={p.id} aria-label={tx('Partner')} className="input !w-60">{vs.list.map((x) => <optgroup key={x.id} label={x.name}>{vs.of(x.id).map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</optgroup>)}</select>
        <select name="month" defaultValue={month} aria-label={tx('Month')} className="input !w-40">{months.map((m) => <option key={m} value={m}>{periodLabel(m)}</option>)}</select><button className="btn-ghost">{tx('Show')}</button><PrintButton label={tx('Print or save as PDF')} /></form>
      <p className="text-[12px] text-muted">{org?.name}</p>
      <h1 className="mt-1 text-[22px] font-semibold leading-tight">{tx('Partner statement')} · {periodLabel(month)}</h1>
      <p className="mt-1 text-[13px]">{p.name} · {share(p.share)} · {v.name}{project ? ` · ${project.job_no} ${project.name}` : ''}</p>
      <div className="overflow-x-auto print:overflow-visible"><table className="mt-6 w-full"><thead><tr><th className={th}>{tx('Day')}</th><th className={th}>{tx('What was entered')}</th><th className={`${th} !text-end`}>{tx('Amount')}</th><th className={`${th} !text-end`}>{tx('Balance')}</th></tr></thead>
        <tbody><tr><td className={td}></td><td className={`${td} font-medium`}>{tx('Carried over')}</td><td className={td}></td><td className={`${td} whitespace-nowrap text-end tabular-nums`}>{fmtMoney(st.opening)}</td></tr>
          {st.lines.map((l) => <tr key={l.id}><td className={`${td} whitespace-nowrap pe-4`}>{fmtDay(l.on)}</td><td className={`${td} pe-4`}>{l.what ?? MONEY_NAME[l.kind]}<span className="block text-[11px] text-muted">{[l.what ? MONEY_NAME[l.kind] : null, l.call].filter(Boolean).join(' · ')}</span></td><td className={`${td} whitespace-nowrap text-end tabular-nums`}>{l.amount < 0 ? '−' : ''}{fmtMoney(Math.abs(l.amount))}</td><td className={`${td} whitespace-nowrap text-end tabular-nums`}>{fmtMoney(l.run)}</td></tr>)}
          {!st.lines.length && <tr><td className={td}></td><td className={`${td} text-muted`}>{tx('No entry in this month')}</td><td className={td}></td><td className={td}></td></tr>}</tbody>
        <tfoot><tr><td></td><td className="py-2 text-[13px] font-semibold">{tx('Balance at the end of the month')}</td><td></td><td className="whitespace-nowrap py-2 text-end text-[13px] font-semibold tabular-nums">{money(st.closing, v.currency)}</td></tr></tfoot></table></div>
      <div className="mt-5 rounded-xl border border-border p-4 text-[13px]"><p>{tx('All partners together have given {t}. {p} of it is {s}.', { t: money(a.total, v.currency), p: share(p.share), s: money(row.should, v.currency) })}</p><p className="mt-1 font-semibold">{Math.abs(row.diff) < 1 ? tx('The account is level.') : row.diff > 0 ? tx('This partner has given {n} more than his share.', { n: money(row.diff, v.currency) }) : tx('This partner has given {n} less than his share.', { n: money(-row.diff, v.currency) })}</p></div>
      {st.calls.length > 0 && <><h2 className="mb-1 mt-6 text-[14px] font-semibold">{tx('Calls for money')}</h2><div className="overflow-x-auto print:overflow-visible"><table className="w-full"><thead><tr><th className={th}>{tx('Cash call')}</th><th className={th}>{tx('To be paid by')}</th><th className={`${th} !text-end`}>{tx('Your share')}</th><th className={`${th} !text-end`}>{tx('Paid')}</th><th className={`${th} !text-end`}>{tx('Open')}</th></tr></thead><tbody>{st.calls.map(({ c, s }) => <tr key={c.id}><td className={`${td} pe-4`}>{c.number}<span className="block text-[11px] text-muted">{c.why}</span></td><td className={`${td} whitespace-nowrap pe-4`}>{fmtDay(c.due_on)}{s.interest > 0 && <span className="block text-[11px] text-muted">{tx('interest {n}', { n: fmtMoney(s.interest) })}</span>}</td><td className={`${td} whitespace-nowrap text-end tabular-nums`}>{fmtMoney(s.amount)}</td><td className={`${td} whitespace-nowrap text-end tabular-nums`}>{fmtMoney(s.paid)}</td><td className={`${td} whitespace-nowrap text-end font-medium tabular-nums`}>{fmtMoney(s.open)}</td></tr>)}</tbody></table></div></>}
      {st.waiting.length > 0 && <><h2 className="mb-1 mt-6 text-[14px] font-semibold">{tx('Not accepted yet, so not in the balance')}</h2><ul className="divide-y divide-border/60 text-[13px]">{st.waiting.map((m) => <li key={m.id} className="flex justify-between gap-4 py-1.5"><span>{fmtDay(m.on_day)} · {m.what ?? MONEY_NAME[m.kind]}</span><span className="whitespace-nowrap tabular-nums">{money(m.amount, v.currency)}</span></li>)}</ul></>}
      <p className="mt-8 text-[11px] text-muted">{tx('Printed on {d}. Please tell us within ten days if an entry is wrong or missing.', { d: fmtDay(today) })}</p>
    </div>);
}
