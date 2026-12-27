import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum, fmtTime } from '@/lib/format';
import { LINE_KIND, type Ticket } from '@/lib/site-day';
import { loadTicketLines } from '@/lib/site-day-server';
import { tx } from '@/lib/tx';
import PrintButton from '../../../reports/vendor-suggest/PrintButton';

/** The ticket on one sheet: to sign on paper, or to send with the signature that was given on the screen. No prices. */
export default async function TicketPrint(props: { searchParams: Promise<{ id?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data } = await supabase.from('st_tickets').select('*, projects(job_no, name), vendors(name)').eq('id', searchParams.id ?? '').maybeSingle();
  if (!data) notFound();
  const t = data as Ticket & { projects: { job_no: string; name: string } | null; vendors: { name: string } | null }, lines = await loadTicketLines(supabase, t.id);
  const Box = ({ title, name, role, children }: { title: string; name?: string | null; role?: string | null; children?: React.ReactNode }) => <div className="rounded-lg border border-border p-3"><p className="text-[12px] text-muted">{title}</p><div className="flex h-[96px] items-center">{children}</div><p className="border-t border-border pt-1 text-[13px]">{name ?? ' '}{role ? ` · ${role}` : ''}</p></div>;
  return (
    <div className="mx-auto max-w-[820px] p-4 sm:p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex gap-2 print:hidden"><Link href={`/app/site/extra?id=${t.id}`} className="btn-ghost">← {tx('Back to the ticket')}</Link><PrintButton label={tx('Print or save as PDF')} /></div>
      <p className="text-[12px] text-muted">{t.projects ? `${t.projects.job_no} · ${t.projects.name}` : ''}</p>
      <h1 className="mt-1 text-[24px] font-semibold leading-tight">{tx('Extra-work ticket {n}', { n: t.number })}</h1>
      <div className="overflow-x-auto print:overflow-visible"><table className="tbl mt-4 w-full"><tbody>
        {([[tx('Day'), fmtDay(t.work_date)], [tx('Where'), t.place ?? '—'], [tx('Who asked for it'), t.asked_by ?? '—'], [tx('Who did it'), t.vendors?.name ?? t.crew ?? '—']] as [string, string][]).map(([k, v]) => <tr key={k}><td className="w-44 text-muted">{k}</td><td>{v}</td></tr>)}
      </tbody></table></div>
      <h2 className="mb-2 mt-6 border-b border-border pb-1 text-[15px] font-semibold">{tx('What was done')}</h2><p className="whitespace-pre-line text-[14px]">{t.work}</p>
      <h2 className="mb-2 mt-6 border-b border-border pb-1 text-[15px] font-semibold">{tx('Hours, machines and material')}</h2>
      <div className="overflow-x-auto print:overflow-visible"><table className="tbl w-full"><thead><tr><th>{tx('Kind')}</th><th>{tx('Description')}</th><th className="!text-end">{tx('Count')}</th><th className="!text-end">{tx('Hours or amount')}</th><th className="!text-end">{tx('Total')}</th></tr></thead>
        <tbody>{lines.map((l) => <tr key={l.id}><td>{LINE_KIND[l.kind]}</td><td>{l.what}</td><td className="num">{l.people === null ? '—' : fmtNum(l.people, 0)}</td><td className="num">{fmtNum(l.qty, 2)}</td><td className="num">{fmtNum(l.total, 2)} {l.kind === 'material' ? l.unit : tx('h')}</td></tr>)}</tbody></table></div>
      <p className="mt-6 text-[12px] text-muted">{tx('The signature confirms that this work was done with these hours, machines and material. Price and entitlement are settled under the contract.')}</p>
      <div className="mt-3 grid grid-cols-2 gap-4"><Box title={tx('For the site')} />
        <Box title={t.signed_at ? tx('Signed {d}', { d: `${fmtDay(t.signed_at)} ${fmtTime(t.signed_at)}` }) : tx('Confirmed by (name, duty, date, signature)')} name={t.signer} role={t.signer_role}>{t.signature && <svg viewBox="0 0 320 120" className="h-[90px]"><path d={t.signature} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}</Box></div>
    </div>
  );
}
