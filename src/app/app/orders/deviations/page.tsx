import { needsOther } from '@/lib/approval';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, StatusTabs, FilterChips } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { requestDeviation, decideDeviation } from './actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';

const TYPES = L<[string, string][]>([
  ['no_rfq', 'No RFQ'], ['below_min_quotes', 'Fewer quotes than required'], ['not_top_ranked', 'Award not to the best ranked'],
  ['split_order', 'Split order'], ['after_the_fact', 'Order after the fact'], ['over_mr_qty', 'More than the approved requisition quantity'], ['contract_gate', 'Contract rules not met'], ['other', 'Other'],
]);
const STATUS = L<[string, string][]>([['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']]);


/** Procedure deviations (W3-04): requested on an order, decided by another person with the approve right. */
export default async function Deviations(props: { searchParams: Promise<{ all?: string; durum?: string; q?: string; po?: string; type?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const cur = searchParams.durum ?? 'pending';
  const q = (searchParams.q ?? '').trim().toLowerCase();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: rows }, { data: canApprove }, { data: canRequest }, { data: people }, { data: drafts }] = await Promise.all([
    supabase.from('proc_deviations').select('*, po(number, title, vendors(name))').order('created_at', { ascending: false }).limit(500),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.deviations.approve' }),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.deviations.request' }),
    supabase.from('profiles').select('id, first_name, last_name, email'),
    supabase.from('po').select('id, number, title').in('status', ['draft', 'waiting']).order('created_at', { ascending: false }).limit(300),
  ]);
  const who = (id?: string | null) => { const p = (people ?? []).find((x: any) => x.id === id); return p ? displayName(p) : '—'; };
  const all = (rows ?? []).filter((r: any) => !q || `${r.po?.number} ${r.po?.title} ${r.po?.vendors?.name} ${r.justification}`.toLowerCase().includes(q));
  const list = cur === 'all' ? all : all.filter((r: any) => r.status === cur);
  const own = await needsOther(supabase, user.id, list.filter((r: any) => r.status === 'pending').map((r: any) => r.requested_by), 'procurement.deviations.approve');
  const n = (k: string) => all.filter((r: any) => r.status === k).length;
  const href = (k: string) => `/app/orders/deviations?durum=${k}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const tone = (s: string) => (s === 'approved' ? 'ok' : s === 'rejected' ? 'danger' : 'warn') as any;
  return (
    <div>
      <PageHead title={tx('Procedure deviations')} kicker={tx('Procurement')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={cur} href={href} tabs={[{ k: 'pending', l: tx('Pending'), n: n('pending'), tone: 'warn' }, { k: 'approved', l: tx('Approved'), n: n('approved') }, { k: 'rejected', l: tx('Rejected'), n: n('rejected') }, { k: 'all', l: tx('All'), n: all.length }]} />
        <form className="flex gap-2"><input type="hidden" name="durum" value={cur} /><input name="q" defaultValue={q} placeholder={tx('Search order, vendor or justification')} className="input max-w-sm" /><button className="btn-ghost">{tx('Search')}</button></form>
        <FilterChips chips={q ? [{ label: `“${q}”`, href: href(cur).replace(/&q=[^&]*/, '') }] : []} clear={`/app/orders/deviations?durum=${cur}`} />
        {canRequest && (
          <form action={requestDeviation} className="card grid gap-2 p-4 sm:grid-cols-4">
            <p className="kicker sm:col-span-4">{tx('Request deviation')}</p>
            <label className="text-[11px] text-muted">{tx('Order')}<select name="po_id" defaultValue={searchParams.po ?? ''} className="input mt-1" required><option value="">—</option>{(drafts ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select></label>
            <label className="text-[11px] text-muted">{tx('Deviation type')}<select name="deviation_type" defaultValue={searchParams.type ?? ''} className="input mt-1" required><option value="">—</option>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="text-[11px] text-muted sm:col-span-2">{tx('Justification')}<input name="justification" minLength={10} required className="input mt-1" /></label>
            <button className="btn-gold sm:w-40">{tx('Send request')}</button>
            <p className="text-[11px] text-muted sm:col-span-3">{tx('Another person with the approve right decides. An approved deviation of the right type lets the order go to approval above the quote threshold.')}</p>
          </form>
        )}
        {!list.length ? <Empty title={tx('No deviations')} /> : (
          <div className="card overflow-x-auto p-3">
            <table className="tbl"><thead><tr><th>{tx('Order')}</th><th>{tx('Type')}</th><th>{tx('Justification')}</th><th>{tx('Requested by')}</th><th>{tx('Status')}</th><th /></tr></thead>
              <tbody>{firstRows(list, searchParams).map((r: any) => (
                <tr key={r.id}>
                  <td>{r.po_id ? <Link href={`/app/orders/${r.po_id}`} className="font-mono text-[12px] text-gold">{r.po?.number}</Link> : '—'}<span className="block text-[11px] text-muted">{r.po?.vendors?.name}</span></td>
                  <td className="text-[12px]">{TYPES.find((x) => x[0] === r.deviation_type)?.[1] ?? r.deviation_type}</td>
                  <td className="text-[12px]">{r.justification}</td>
                  <td className="text-[12px]">{who(r.requested_by)}<span className="block text-muted">{fmtDate(r.created_at)}</span></td>
                  <td className="text-[12px]"><Pill tone={tone(r.status)}>{STATUS.find((x) => x[0] === r.status)?.[1]}</Pill>{r.decided_by && <span className="block text-muted">{who(r.decided_by)} · {fmtDate(r.decided_at)}{r.decision_note ? ` · ${r.decision_note}` : ''}</span>}</td>
                  <td>{r.status === 'pending' && canApprove && !(own && r.requested_by === user.id) && (
                    <form action={decideDeviation} className="flex flex-wrap gap-1"><input type="hidden" name="id" value={r.id} /><input name="decision_note" placeholder={tx('Note (required to reject)')} className="input !py-1 text-[12px]" />
                      <button name="status" value="approved" className="btn-gold !py-1 text-[12px]">{tx('Approve')}</button><button name="status" value="rejected" className="btn-ghost !py-1 text-[12px]">{tx('Reject')}</button></form>
                  )}</td>
                </tr>))}</tbody></table><MoreRows of={list.length} />
          </div>
        )}
      </div>
    </div>
  );
}
