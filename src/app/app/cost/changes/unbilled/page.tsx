import Link from 'next/link';
import { FileQuestion, HandCoins, Hourglass, ReceiptText } from 'lucide-react';
import { Empty, Pill, Section, Stat, StatGrid, type Tone } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import { L, tx } from '@/lib/tx';
import { PageTitle } from '../../../supply-chain/PageTitle';
import { CostNav } from '../../nav';

type Row = { kind: 'billing' | 'agree'; id: string; event_id: string; project_id: string; contract_id: string; number: string; title: string; who: string | null; currency: string; amount: number; done: number; since: string; state: string };
const STATE = L({ no_line: 'Not in the contract lines', not_billed: 'Never billed', partly: 'Partly billed', none: 'Client was not asked', draft: 'Request not sent', submitted: 'Client has not answered', rejected: 'Client turned it down' }) as Record<string, string>;
const TONE: Record<string, Tone> = { no_line: 'danger', not_billed: 'warn', partly: 'gold', none: 'danger', draft: 'danger', submitted: 'warn', rejected: 'danger' };
const sums = (list: Row[]) => { const by = new Map<string, number>(); for (const r of list) by.set(r.currency, (by.get(r.currency) ?? 0) + r.amount - r.done); return [...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${fmtNum(n, 0)} ${c}`).join(' + ') || '—'; };

/** Extra work that was agreed or already costs money, and has not reached a progress payment. */
export default async function Unbilled({ searchParams: sp }: { searchParams: { p?: string } }) {
  const { supabase } = await requireActive(), today = todayIst(), [{ data, error }, projects] = await Promise.all([supabase.rpc('fin_unbilled'), loadProjects(supabase)]);
  if (error) throw new Error(error.message);
  const all = ((data ?? []) as Row[]).map((r) => ({ ...r, amount: Number(r.amount), done: Number(r.done) })), rows = all.filter((r) => !sp.p || r.project_id === sp.p).sort((a, b) => a.since.localeCompare(b.since)), bill = rows.filter((r) => r.kind === 'billing'), agree = rows.filter((r) => r.kind === 'agree');
  const sites = [...new Set(all.map((r) => r.project_id))].map((id) => ({ id, name: projects.of(id)?.name ?? '—' })).sort((a, b) => a.name.localeCompare(b.name, 'tr')), lost = rows.filter((r) => ['no_line', 'none', 'draft'].includes(r.state)), age = (r: Row) => Math.max(dayDiff(r.since, today), 0), oldest = rows[0];
  // The first thing to do, with the page where it is done
  const todo = (r: Row): [string, string] => r.state === 'no_line' ? [tx('Add it to the contract lines'), `/app/cost/contracts?p=${r.project_id}&sekme=isveren&co=${r.id}`] : r.kind === 'billing' ? [tx('Put it in the next progress payment'), `/app/cost/client-payments?p=${r.project_id}`]
    : r.state === 'submitted' ? [tx('Ask for the answer'), '/app/cost/changes/negotiations'] : r.state === 'rejected' ? [tx('Open a claim, or stop the work'), '/app/contracts/claims'] : [tx('Ask the client for a change order'), `/app/cost/changes/${r.event_id}`];
  const List = ({ list }: { list: Row[] }) => <ul className="divide-y divide-border/60">{list.map((r) => { const [does, href] = todo(r); return (
    <li key={`${r.kind}${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-[13px] lg:grid-cols-[minmax(0,1fr)_190px_190px_230px]">
      <span className="min-w-0"><Link href={`/app/cost/changes/${r.event_id}`} className="block truncate font-medium hover:text-gold">{r.title}</Link><span className="block truncate text-[12px] text-muted">{[r.number, projects.of(r.project_id)?.name, r.who].filter(Boolean).join(' · ')}</span></span>
      <span className="text-end tabular-nums"><b className="font-medium">{fmtNum(r.amount - r.done, 0)} {r.currency}</b>{r.done > 0 && <span className="block text-[12px] text-muted">{tx('of {a}', { a: fmtNum(r.amount, 0) })}</span>}</span>
      <span className="lg:text-end"><Pill tone={TONE[r.state]}>{STATE[r.state]}</Pill><span className={`mt-0.5 block text-[12px] ${age(r) > 60 ? 'text-danger' : 'text-muted'}`} title={fmtDay(r.since)}>{tx('for {n} days', { n: age(r) })}</span></span>
      <Link href={href} className="text-end text-gold hover:underline max-lg:col-span-2 max-lg:text-start">{does} →</Link>
    </li>); })}</ul>;
  return (
    <div>
      <PageTitle title={tx('Changes nobody has billed')} sub={tx('Extra work costs money the day it is done, but it is paid only when it stands in a progress payment. This list closes the gap in between.')}>
        {sites.length > 1 && <form className="flex items-center gap-2"><select name="p" defaultValue={sp.p ?? ''} aria-label={tx('Project')} className="input !w-56"><option value="">{tx('All projects')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>}
      </PageTitle>
      <CostNav at="/app/cost/changes" p={sp.p} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Agreed, not billed')} value={bill.length} icon={ReceiptText} tone={bill.length ? 'warn' : 'ok'} sub={sums(bill)} />
          <Stat label={tx('Costs us, client has not agreed')} value={agree.length} icon={HandCoins} tone={agree.length ? 'danger' : 'ok'} sub={sums(agree)} />
          <Stat label={tx('Nobody has started')} value={lost.length} icon={FileQuestion} tone={lost.length ? 'danger' : 'ok'} sub={tx('no contract line, or the client was not asked')} />
          <Stat label={tx('The oldest waits')} value={oldest ? tx('{n} days', { n: age(oldest) }) : '—'} icon={Hourglass} sub={oldest ? oldest.title : tx('nothing is waiting')} />
        </StatGrid>
        <Section title={tx('Agreed, not billed')} n={bill.length} pad={false} sub={tx('The client said yes; the amount is not, or not fully, in a progress payment')}>{bill.length ? <List list={bill} /> : <Empty compact title={tx('Every agreed change is billed')} />}</Section>
        <Section title={tx('Costs us, client has not agreed')} n={agree.length} pad={false} sub={tx('We approved it for the subcontractor, so we owe it. The client owes nothing yet')}>{agree.length ? <List list={agree} /> : <Empty compact title={tx('Nothing is carried by us alone')} />}</Section>
      </div>
    </div>
  );
}
