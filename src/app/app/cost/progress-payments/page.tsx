import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { Search } from 'lucide-react';
import DateField from '@/components/DateField';
import MoreRows from '@/components/MoreRows';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, Section, StatusPill, StatusTabs, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { firstRows } from '@/lib/first-rows';
import { hasWords } from '@/lib/find-words';
import { fmtDay, fmtMoney } from '@/lib/format';
import { createHakedis } from '../actions';
import { tx, L } from '@/lib/tx';

const HK_ST: Record<string, string> = L({ draft: 'Draft', waiting: 'In approval', approved: 'Approved', paid: 'Paid' });
type SP = { all?: string; s?: string; q?: string; new?: string };

/** Progress payments of subcontractors: the list is the page, the form for a new period opens with its button. */
export default async function Hakedisler(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['hakedis:create', 'hakedis:create']);
  const adding = sp.new === '1';
  const [{ data, error }, { data: pos }, { data: sums }] = await Promise.all([
    supabase.from('hakedis').select('id, period_no, period_end, status, po(id, number, title, currency, vendors(name))').order('period_end', { ascending: false, nullsFirst: false }).order('id'),
    adding ? supabase.from('v_po').select('id, number, vendor_name, po_type, title').eq('status', 'approved').order('number') : Promise.resolve({ data: [] as any[] }),
    supabase.from('v_hakedis_payable').select('id, payable'),
  ]);
  const pay = new Map((sums ?? []).map((x: any) => [x.id, x.payable]));
  const found = ((data ?? []) as any[]).filter((r) => !sp.q || hasWords(`${r.po?.number} ${r.po?.vendors?.name} ${r.po?.title}`, sp.q));
  const s = HK_ST[sp.s ?? ''] ? sp.s! : '', rows = s ? found.filter((r) => r.status === s) : found;
  const href = (patch: Partial<SP>) => `/app/cost/progress-payments?${new URLSearchParams(Object.entries({ s, q: sp.q, ...patch }).filter(([, v]) => v) as [string, string][])}`;
  return (
    <div>
      <PageHead title={tx('Progress payments')} kicker={tx('Subcontract and service contracts · cumulative work · retention · advance recovery · price escalation · VAT')}>
        {!adding && <May write={may('hakedis:create')} hide><Link href={href({ new: '1' })} className="btn-gold">{tx('New progress payment period')}</Link></May>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {adding && (
          <Section title={tx('New progress payment period')} action={<Link href={href({})} className="text-[12px] text-muted hover:text-ink">{tx('Close')}</Link>}>
            <May write={may('hakedis:create')} hide><form action={createHakedis} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
              <Field label={tx('Contract')} required wide><select name="po_id" required className="input"><option value="">{tx('Approved contract / order…')}</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.vendor_name} · {p.title}</option>)}</select></Field>
              <Field label={tx('Period start')}><DateField name="period_start" /></Field>
              <Field label={tx('Period end')} required><DateField name="period_end" required defaultValue={todayIst()} /></Field>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4"><button className="btn-gold">{tx('Create')}</button>
                <p className="min-w-0 flex-1 text-[12px] text-muted">{tx('Lines come from the contract lines (SOV); cumulative quantities of the previous progress payment are carried over. The retention rate is taken from the “retention %” field on the order.')}</p></div>
            </form></May>
          </Section>)}
        <StatusTabs cur={s} href={(k) => href({ s: k || undefined })} tabs={[{ k: '', l: tx('All'), n: found.length }, ...Object.entries(HK_ST).map(([k, l]) => ({ k, l, n: found.filter((r) => r.status === k).length, tone: (k === 'waiting' ? 'warn' : k === 'draft' ? undefined : 'ok') as any }))]} />
        <form className="flex w-full items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm">
          {s && <input type="hidden" name="s" value={s} />}
          <Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q ?? ''} placeholder={tx('Search contract, company or title')} className="w-full bg-transparent py-2 text-sm outline-none" />
        </form>
        <FilterChips chips={sp.q ? [{ label: <>{tx('Search:')} <b>{sp.q}</b></>, href: href({ q: undefined }) }] : []} clear="/app/cost/progress-payments" />
        {error && <p className="text-sm text-danger">{tx('Could not read the list: {message}', { message: error.message })}</p>}
        <section className="card overflow-x-auto">
          <table className="tbl min-w-full"><thead><tr><th>{tx('Contract')}</th><th>{tx('No.')}</th><th>{tx('Company')}</th><th>{tx('Title')}</th><th>{tx('Period end')}</th><th className="text-end">{tx('Payable')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{firstRows(rows, sp).map((r) => <tr key={r.id}><td><Link href={`/app/cost/progress-payments/${r.id}`} className="code text-gold">{r.po?.number}</Link></td><td className="num">{r.period_no}</td><td>{r.po?.vendors?.name}</td><td className="max-w-[320px] truncate" title={r.po?.title}>{r.po?.title}</td><td className="whitespace-nowrap">{fmtDay(r.period_end)}</td>
              <td className="num">{pay.has(r.id) ? <>{fmtMoney(pay.get(r.id))} <span className="text-muted">{r.po?.currency}</span></> : '—'}</td><td><StatusPill s={r.status} label={HK_ST[r.status]} /></td></tr>)}</tbody></table>
          <MoreRows of={rows.length} />
          {!rows.length && <Empty compact title={sp.q || s ? tx('No records match the filter') : tx('No progress payments.')} />}
        </section>
      </div>
    </div>
  );
}
