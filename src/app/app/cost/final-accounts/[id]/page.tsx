import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Empty } from '@/components/ui';
import { claimKindLabel } from '@/lib/contract';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { MARKS, sidesOf } from '@/lib/final-account';
import { loadFinals } from '@/lib/final-account-server';
import { fmtDay, fmtMoney, fmtNum, pctText } from '@/lib/format';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import PrintButton from '../../../reports/vendor-suggest/PrintButton';

/** The protocol both sides sign: what the work is worth, how each point was decided, what stays held back. */
export default async function Protocol(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const { supabase } = await requireActive(), [data, projects, { data: org }] = await Promise.all([loadFinals(supabase, params.id), loadProjects(supabase), supabase.from('organizations').select('name').limit(1).maybeSingle()]);
  const r = data.list[0], f = r && data.final(r.po_id), back = `/app/cost/final-accounts?id=${params.id}`;
  if (!r || !f) return <div className="p-4 sm:p-6"><div className="card"><Empty title={tx('There is no final account for this subcontract')} action={<Link href="/app/cost/final-accounts" className="btn-ghost">{tx('Final accounts')}</Link>} /></div></div>;
  const pts = data.points(f), s = sidesOf(r, f, pts, data.bills), marks = data.marks(f), p = projects.of(r.project_id), worth = f.agreed ?? s.agreed, held = Math.round(r.work * f.keep_pct) / 100, cuts = r.claims.filter((c) => f.claims.includes(c.id));
  const th = 'border-b border-border py-1.5 text-start text-[11px] font-semibold text-muted', td = 'border-b border-border/60 py-1.5 align-top text-[13px]', no = `${td} whitespace-nowrap ps-4 text-end tabular-nums`;
  const L = ({ l, v, b }: { l: string; v: number; b?: boolean }) => <tr><td className={`${td} ${b ? 'font-semibold' : ''}`}>{l}</td><td className={`${no} ${b ? 'font-semibold' : ''}`}>{fmtMoney(v)} {r.currency}</td></tr>;
  return (
    <div className="mx-auto max-w-[860px] p-4 sm:p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap gap-2 print:hidden"><Link href={back} className="btn-ghost">← {tx('Back')}</Link><PrintButton label={tx('Print or save as PDF')} /></div>
      <p className="text-[12px] text-muted">{org?.name}</p>
      <h1 className="mt-1 text-[22px] font-semibold leading-tight">{tx('Final account protocol')}</h1>
      <p className="mt-1 text-[13px]">{[r.vendor, r.number, r.title].filter(Boolean).join(' · ')}</p>
      <p className="text-[13px] text-muted">{[p && `${p.job_no} ${p.name}`, f.taken_on && tx('taken over on {d}', { d: fmtDay(f.taken_on) })].filter(Boolean).join(' · ')}</p>
      {f.agreed === null && <p className="mt-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{s.undecided.length ? tx('Draft: {n} points are not decided yet.', { n: s.undecided.length }) : tx('Draft: not signed yet.')}</p>}
      <h2 className="mb-1 mt-6 text-[15px] font-semibold">{tx('1. What the work is worth, without VAT')}</h2>
      <div className="overflow-x-auto print:overflow-visible"><table className="w-full"><tbody><L l={tx('Contract with its approved changes, for comparison')} v={r.value + r.changes} /><L l={tx('Work measured by both sides')} v={r.work} />{s.base !== r.work && <L l={tx('Price adjustment')} v={s.base - r.work} />}{pts.length > 0 && <L l={tx('Points decided together (part 2)')} v={s.settled} />}
        {f.agreed !== null && Math.abs(f.agreed - s.agreed) > 0.005 && <L l={tx('Rounded or adjusted at the signing')} v={f.agreed - s.agreed} />}<L l={tx('Worth of the whole work')} v={worth} b /></tbody></table></div>
      {pts.length > 0 && <><h2 className="mb-1 mt-6 text-[15px] font-semibold">{tx('2. Points on which the two sides differed')}</h2><div className="overflow-x-auto print:overflow-visible"><table className="w-full"><thead><tr><th className={th}>{tx('Point')}</th><th className={`${th} ps-4 !text-end`}>{tx('Asked')}</th><th className={`${th} ps-4 !text-end`}>{tx('Settled at')}</th></tr></thead>
        <tbody>{pts.map((x) => <tr key={x.id}><td className={td}>{x.what}{x.why && <span className="block text-[12px] text-muted">{x.why}</span>}</td><td className={no}>{fmtMoney(x.theirs)}</td><td className={no}>{x.settled === null ? tx('open') : fmtMoney(x.settled)}</td></tr>)}</tbody></table></div></>}
      <h2 className="mb-1 mt-6 text-[15px] font-semibold">{tx('3. Retention and deductions')}</h2>
      <ul className="list-disc space-y-1 ps-5 text-[13px]">
        <li>{f.keep_pct > 0 ? tx('{a} ({p} of the work) stays with us until the defects period ends on {d}. The rest of the retention is paid with the closing bill.', { a: `${fmtMoney(held)} ${r.currency}`, p: pctText(fmtNum(f.keep_pct, 2)), d: fmtDay(f.defects_until) }) : tx('The whole retention is paid with the closing bill.')}</li>
        {cuts.map((c) => <li key={c.id}>{tx('Deducted')}: {c.notes || claimKindLabel(c.kind)}, {fmtMoney(c.amount)} {c.currency}</li>)}
        {r.bonds.map((b) => <li key={b.id}>{tx('Guarantee {n}, {a}, valid until {d}', { n: b.no ?? '', a: `${fmtMoney(b.amount)} ${b.currency}`, d: fmtDay(b.until) })}</li>)}
      </ul>
      <h2 className="mb-1 mt-6 text-[15px] font-semibold">{tx('4. Confirmed before the last payment')}</h2>
      <ul className="space-y-1 text-[13px]">{Object.entries(MARKS).map(([k, l]) => { const m = marks.find((y) => y.key === k); return <li key={k} className="flex gap-2"><span aria-hidden>{m ? '☑' : '☐'}</span><span>{l}{m && <span className="text-muted"> · {fmtDay(m.done_on)}</span>}</span></li>; })}</ul>
      <p className="mt-6 text-[13px]">{tx('With this payment and the return of the retention the subcontractor has no further demand from this contract. His liability for hidden defects goes on as the contract and the law say.')}</p>
      <div className="mt-10 grid grid-cols-2 gap-10 text-[13px]"><div><div className="h-14 border-b border-border" />{org?.name}<div className="text-[12px] text-muted">{tx('Name, date, signature')}</div></div><div><div className="h-14 border-b border-border" />{r.vendor}<div className="text-[12px] text-muted">{f.signed_by ? `${f.signed_by} · ${fmtDay(f.agreed_on)}` : tx('Name, date, signature')}</div></div></div>
      <p className="mt-8 text-[11px] text-muted">{tx('Printed on {d}', { d: fmtDay(todayIst()) })}</p>
    </div>
  );
}
