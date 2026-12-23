import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Empty, Pill, Stat, StatGrid, StatusPill } from '@/components/ui';
import { STATUS_TR } from '@/lib/finance';
import { fmtDay, fmtNum } from '@/lib/format';
import { OPEN, standing, type Kind, type Round } from '@/lib/negotiation';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../../supply-chain/PageTitle';
import { CostNav } from '../../nav';

/** Every open change of all projects: last number of each side, the gap, and who has to answer. */
export default async function Page() {
  const { supabase } = await requireActive();
  const [p, c] = await Promise.all([
    supabase.from('fin_prime_cos').select('*, projects(job_no), fin_prime_contracts(currency, client_name), fin_prime_co_lines(revenue_amount, asked_amount), fin_co_rounds(*)').in('status', OPEN).order('created_at').limit(500),
    supabase.from('fin_commitment_cos').select('*, projects(job_no), po(currency, vendors(name)), fin_commitment_co_lines(amount, asked_amount), fin_co_rounds(*)').in('status', OPEN).order('created_at').limit(500),
  ]);
  if (p.error || c.error) throw new Error((p.error ?? c.error)!.message);
  const today = todayIst();
  const row = (kind: Kind, x: any, who: string, cur: string, asked: number) => ({ kind, x, who, cur, st: standing(kind, asked, x.submitted_at ?? x.created_at, (x.fin_co_rounds ?? []) as Round[], today),
    href: `/app/cost/contracts?p=${x.project_id}&sekme=${kind === 'pco' ? 'isveren' : 'taahhut'}&${kind === 'pco' ? 'co' : 'cco'}=${x.id}` });
  const add = (ls: any[], k: string) => (ls ?? []).reduce((a, l) => a + Number(l.asked_amount ?? l[k]), 0);
  const all = [...(p.data ?? []).map((x: any) => row('pco', x, x.fin_prime_contracts?.client_name ?? tx('Client'), x.fin_prime_contracts?.currency ?? '', add(x.fin_prime_co_lines, 'revenue_amount'))),
    ...(c.data ?? []).map((x: any) => row('cco', x, x.po?.vendors?.name ?? '—', x.po?.currency ?? '', add(x.fin_commitment_co_lines, 'amount')))];
  // A draft request to the client has not been sent, so nobody owes an answer on it.
  const talking = (r: (typeof all)[number]) => !r.x.agreed_at && !(r.kind === 'pco' && r.x.status === 'draft');
  const ours = all.filter((r) => talking(r) && !r.x.hold_condition && r.st.turn === 'us');
  const rank = (r: (typeof all)[number]) => (ours.includes(r) ? 0 : r.x.hold_condition ? 1 : talking(r) ? 2 : 3);
  all.sort((a, b) => rank(a) - rank(b) || b.st.waiting - a.st.waiting);
  const n = (v: number | null) => (v === null ? '—' : fmtNum(v, 0));
  return (
    <div>
      <PageTitle title={tx('Change negotiations')} sub={tx('Open changes of every project: what each side last offered, how far apart you are and who has to answer.')} />
      <CostNav at="/app/cost/changes" />
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={4}>
          <Stat label={tx('Our answer is due')} value={ours.length} tone={ours.length ? 'warn' : 'ok'} />
          <Stat label={tx('Waiting for the other side')} value={all.filter((r) => talking(r) && !r.x.hold_condition && r.st.turn === 'them').length} />
          <Stat label={tx('On hold')} value={all.filter((r) => r.x.hold_condition).length} />
          <Stat label={tx('Agreed, waiting for approval')} value={all.filter((r) => r.x.agreed_at).length} />
        </StatGrid>
        <section className="card overflow-x-auto">
          {all.length ? <table className="tbl min-w-full">
            <thead><tr><th>{tx('Change')}</th><th>{tx('With')}</th><th>{tx('State')}</th><th className="text-end">{tx('Our side')}</th><th className="text-end">{tx('Other side')}</th><th className="text-end">{tx('Gap')}</th><th>{tx('Next step')}</th></tr></thead>
            <tbody>{all.map((r) => (
              <tr key={r.x.id}>
                <td className="min-w-[200px]"><Link href={r.href} className="code text-gold hover:underline">{r.x.number}</Link> <span className="text-[12px] text-muted">{r.x.projects?.job_no}</span><span className="block text-[13px]">{r.x.title}</span></td>
                <td className="min-w-[130px] text-[13px]">{r.who}</td><td><StatusPill s={r.x.status} label={STATUS_TR[r.x.status]} /></td>
                <td className="num whitespace-nowrap">{n(r.st.us)} {r.st.us !== null && r.cur}</td><td className="num whitespace-nowrap">{n(r.st.them)} {r.st.them !== null && r.cur}</td><td className="num whitespace-nowrap">{r.x.agreed_at ? '—' : n(r.st.gap)}</td>
                <td className="min-w-[170px] text-[13px]">{r.x.hold_condition ? <><Pill tone="warn">{tx('On hold')}</Pill><span className="block text-[12px] text-muted">{r.x.hold_condition}{r.x.hold_until && ` · ${fmtDay(r.x.hold_until)}`}</span></>
                  : r.x.agreed_at ? <Pill tone="ok">{tx('Agreed, waiting for approval')}</Pill> : !talking(r) ? <span className="text-muted">{tx('Not sent yet')}</span>
                    : <>{r.st.turn === 'us' ? tx('Our answer is due') : tx('Waiting for the other side')}<span className={`block text-[12px] ${r.st.expired ? 'text-danger' : 'text-muted'}`}>{r.st.expired ? tx('The last offer has expired') : tx('for {n} days', { n: r.st.waiting })}</span></>}</td>
              </tr>))}</tbody>
          </table> : <Empty title={tx('No open change')} />}
        </section>
      </div>
    </div>
  );
}
