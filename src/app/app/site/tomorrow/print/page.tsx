import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { span } from '@/lib/day-plan';
import { loadFacts, loadPlan } from '@/lib/day-plan-server';
import { loadProjects } from '@/lib/design-server';
import { fmtDate } from '@/lib/format';
import { PERMIT_TYPE } from '@/lib/site-day';
import { tx } from '@/lib/tx';
import PrintButton from '../../../reports/vendor-suggest/PrintButton';

/** The plan of the day as one sheet for the board at the gate, with a place for the crew leaders to sign. */
export default async function PlanSheet(props: { searchParams: Promise<{ p?: string; d?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), project = (await loadProjects(supabase)).of(sp.p);
  if (!project || !/^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? '')) notFound();
  const [plan, facts] = await Promise.all([loadPlan(supabase, project.id, sp.d!), loadFacts(supabase, project.id, sp.d!)]);
  if (!plan) notFound();
  const machine = (id: string) => { const m = facts.machines.find((x) => x.id === id); return m ? `${m.name} (${m.code})` : null; };
  return (
    <div className="mx-auto max-w-[1080px] p-4 sm:p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex gap-2 print:hidden"><Link href={`/app/site/tomorrow?p=${project.id}&d=${plan.day}`} className="btn-ghost">← {tx('Back to the plan')}</Link><PrintButton label={tx('Print or save as PDF')} /></div>
      <p className="text-[12px] text-muted">{project.job_no} · {project.name}</p>
      <h1 className="mt-1 text-[22px] font-semibold leading-tight">{tx('Plan of the day')} · {fmtDate(plan.day)}</h1>
      <div className="mt-4 overflow-x-auto print:overflow-visible"><table className="tbl w-full"><thead><tr><th>{tx('Crew')}</th><th className="text-end">{tx('People')}</th><th>{tx('Work to do')}</th><th>{tx('Place')}</th><th>{tx('Time')}</th><th>{tx('Machine')}</th><th>{tx('Permit')}</th><th className="w-28">{tx('Signature')}</th></tr></thead>
        <tbody>{plan.rows.map((r, i) => <tr key={i}><td className="font-medium">{r.crew}</td><td className="text-end tabular-nums">{r.people}</td><td>{r.work || '—'}</td><td>{r.place || '—'}</td><td className="whitespace-nowrap">{span(r) || tx('all day')}</td><td>{r.assets.map(machine).filter(Boolean).join(', ') || '—'}</td><td>{r.permit ? PERMIT_TYPE[r.permit] : '—'}</td><td /></tr>)}</tbody></table></div>
      {plan.note && <p className="mt-4 whitespace-pre-line text-[14px]">{plan.note}</p>}
    </div>);
}
