import Link from 'next/link';
import Status from '@/components/Status';
import Refresh from '@/components/grid/Refresh';
import { requireActive, displayName } from '@/lib/session';
import { decideRegistration } from '../actions';
import { loadRights } from '@/lib/rights';
import AgreementsHead from '../Head';
import { tx } from '@/lib/tx';

/** Incoming: other people's requests (mine to decide). Outgoing: the requests I made. */
export default async function Requests(props: { searchParams: Promise<{ dir?: string; all?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const out = searchParams.dir === 'out', all = searchParams.all === '1';
  let q = supabase.from('ba_requests').select('*, ba(id, number, title, originator), projects(job_no, name)').order('created_at', { ascending: false }).limit(500);
  q = out ? q.eq('applicant_user', user.id) : q.neq('applicant_user', user.id);
  if (!all) q = q.eq('status', 'waiting');
  const [{ data: rows }, { data: people }, rights] = await Promise.all([q, supabase.from('profiles').select('id, first_name, last_name, email'), loadRights(supabase, 'procurement')]);
  const may = rights.has('procurement.ba_requests.decide');
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const href = (d: string, a: boolean) => `?dir=${d}${a ? '&all=1' : ''}`;
  return (
    <div>
      <AgreementsHead cur="req" title={tx('Registration requests')} kicker={tx('Projects ask to be registered to a blanket agreement')} />
      <div className="space-y-3 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="seg"><Link href={href('in', all)} className={out ? '' : 'on'}>{tx('Incoming requests')}</Link><Link href={href('out', all)} className={out ? 'on' : ''}>{tx('Outgoing requests')}</Link></span>
          <Link href={href(out ? 'out' : 'in', !all)} className={`btn-ghost !py-1 ${all ? 'border-gold/60 text-gold' : ''}`}>{all ? '☑ ' : '☐ '}{tx('Show all statuses')}</Link>
          <Refresh />
        </div>
        <div className="card overflow-x-auto p-2">
          <table className="tbl min-w-full">
            <thead><tr><th>{tx('Applicant project')}</th><th>{tx('BA no.')}</th><th>{tx('Title')}</th><th>{tx('Originator')}</th><th>{tx('Applicant user')}</th><th>{tx('Status')}</th><th>{tx('Reason')}</th><th /></tr></thead>
            <tbody>
              {(rows ?? []).map((r: any) => (
                <tr key={r.id}>
                  <td>{r.projects?.job_no} · {r.projects?.name}</td><td className="code"><Link href={`/app/agreements/${r.ba_id}`} className="text-gold">{r.ba?.number}</Link></td>
                  <td>{r.ba?.title}</td><td>{who(r.ba?.originator)}</td><td>{who(r.applicant_user)}</td><td><Status s={r.status} /></td><td>{r.reason ?? '—'}</td>
                  <td>{!out && !may && r.status === 'waiting' && <span className="text-[12px] text-muted">{tx('Waiting for the person who runs purchasing')}</span>}{!out && may && r.status === 'waiting' && <form action={decideRegistration} className="flex flex-wrap gap-1"><input type="hidden" name="id" value={r.id} /><input name="reason" placeholder={tx('Reason (required to reject)')} className="input min-w-[190px] flex-1 !py-1 text-[12px]" /><button name="status" value="approved" className="btn-gold !px-2 !py-1 text-[12px]">{tx('Approve')}</button><button name="status" value="declined" className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Reject')}</button></form>}</td>
                </tr>))}
              {!rows?.length && <tr><td colSpan={8} className="py-10 text-center text-muted">{tx('No records yet')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
