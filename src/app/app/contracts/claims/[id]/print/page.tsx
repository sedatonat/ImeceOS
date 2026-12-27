import Link from 'next/link';
import { fmtDay, fmtNum, fmtMoney } from '@/lib/format';
import { CLAIM_STATUS, clauseNo, EVIDENCE, LETTER_NAME } from '@/lib/claims';
import { loadClaimFile } from '@/lib/claim-file';
import { tx } from '@/lib/tx';
import PrintButton from '../../../../reports/vendor-suggest/PrintButton';

/** The claim as one document: summary, order of events, days the site stood still, evidence. Printed or saved as PDF from the browser. */
export default async function ClaimPrint(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { c, from, to, stages, evidence, letters, site, sum, contract, money, people, project } = await loadClaimFile(params.id);
  const events = [
    ...stages.filter((s) => s.on).map((s) => ({ on: s.on!, what: s.label, ref: '' })),
    ...letters.filter((l) => l.dc_mail?.status === 'sent').map((l) => ({ on: l.dc_mail!.sent_at!.slice(0, 10), what: `${LETTER_NAME[l.purpose]}: ${l.dc_mail!.subject}`, ref: l.dc_mail!.number })),
    ...evidence.filter((e) => e.kind !== 'daily_report' && e.happened_on).map((e) => ({ on: e.happened_on!, what: e.label, ref: EVIDENCE[e.kind] })),
  ].sort((a, b) => a.on.localeCompare(b.on));
  const kept = new Set(evidence.filter((e) => e.kind === 'daily_report').map((e) => e.ref_id)), days = site.filter((d) => d.report_id && (kept.size ? kept.has(d.report_id) : (d.stopped ?? 0) > 0));
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-2 mt-6 border-b border-border pb-1 text-[15px] font-semibold">{children}</h2>;
  return (
    <div className="mx-auto max-w-[900px] p-4 sm:p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex gap-2 print:hidden"><Link href={`/app/contracts/claims/${c.id}`} className="btn-ghost">← {tx('Back to the file')}</Link><PrintButton label={tx('Print or save as PDF')} /></div>
      <p className="text-[12px] text-muted">{project ? `${project.job_no} · ${project.name}` : ''}{contract ? ` · ${contract.number} · ${contract.client_name ?? ''}` : ''}</p>
      <h1 className="mt-1 text-[24px] font-semibold leading-tight">{c.title}</h1>
      <p className="mt-1 text-[13px]">{c.number} · {CLAIM_STATUS[c.claim_status]}{c.clause ? ` · ${tx('Clause {c}', { c: clauseNo(c.clause) })}` : ''}</p>
      <div className="overflow-x-auto print:overflow-visible"><table className="tbl mt-4 w-full"><tbody>
        {[[tx('Extra time asked'), tx('{n} days', { n: c.eot_days ?? 0 })], [tx('Extra payment asked'), money?.asked ? `${fmtMoney(money.asked)} ${money.currency}` : '—'], [tx('Became aware'), fmtDay(c.aware_date)], [tx('Notice given'), c.notice_date ? tx('{d} (limit {l})', { d: fmtDay(c.notice_date), l: fmtDay(c.notice_due) }) : '—'], [tx('In charge'), people.name(c.owner_id ?? c.created_by)]].map(([k, v]) => <tr key={k}><td className="w-56 text-muted">{k}</td><td>{v}</td></tr>)}
      </tbody></table></div>
      <H>{tx('What happened')}</H><p className="whitespace-pre-wrap text-[13px] leading-relaxed">{c.facts ?? c.description ?? '—'}</p>
      <H>{tx('Order of events')}</H>
      <div className="overflow-x-auto print:overflow-visible"><table className="tbl w-full"><tbody>{events.map((e, i) => <tr key={i}><td className="w-28 whitespace-nowrap">{fmtDay(e.on)}</td><td>{e.what}</td><td className="w-40 text-muted">{e.ref}</td></tr>)}</tbody></table></div>
      <H>{tx('What the site recorded')}</H>
      <p className="mb-2 text-[13px]">{tx('{a} to {b}: {h} hours stopped, {d} working days lost, {m} man-hours and {s} machine hours waited.', { a: fmtDay(from), b: fmtDay(to), h: fmtNum(sum.hours, 0), d: fmtNum(sum.lost, 1), m: fmtNum(sum.manHours, 0), s: fmtNum(sum.standby, 0) })}</p>
      <div className="overflow-x-auto print:overflow-visible"><table className="tbl w-full"><thead><tr><th>{tx('Day')}</th><th>{tx('What the daily report says')}</th><th className="num">{tx('Hours stopped')}</th><th className="num">{tx('People on site')}</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.day}><td className="whitespace-nowrap">{fmtDay(d.day)}</td><td>{[d.weather, d.delays].filter(Boolean).join(' · ') || '—'}</td><td className="num">{fmtNum(d.stopped, 1)}</td><td className="num">{fmtNum(d.people, 0)}</td></tr>)}</tbody></table></div>
      <p className="mt-8 text-[11px] text-muted">{tx('Read from the records of ImeceOS; the daily reports themselves are the originals.')}</p>
    </div>
  );
}
