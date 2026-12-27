import Link from 'next/link';
import { notFound } from 'next/navigation';
import { tx } from '@/lib/tx';
import { PageHead } from '@/components/Shell';
import { Pill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { decideProjectTransfer } from '../../ext-actions';

export default async function ProjectTransfer(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data: t } = await supabase.from('v_project_transfer_list').select('*').eq('id', params.id).maybeSingle();
  if (!t) notFound();
  const [{ data: items }, { data: whs }, { data: locs }] = await Promise.all([
    supabase.from('project_transfer_items').select('id, qty, new_item_id, item:inventory_items!project_transfer_items_inventory_item_id_fkey(id, inv_no, description, unit)').eq('transfer_id', t.id),
    supabase.from('warehouses').select('id, code, name').eq('is_active', true).order('code'),
    supabase.from('locations').select('id, code, warehouses(code)').order('code'),
  ]);
  const label = ({ pending: tx('Waiting'), accepted: tx('Accepted'), rejected: tx('Rejected') } as Record<string, string>)[t.status];
  return (
    <div>
      <PageHead title={t.number} back={{ href: '/app/warehouse/project-transfers', label: tx('Transfers between projects') }} status={<Pill tone={t.status === 'accepted' ? 'ok' : t.status === 'rejected' ? 'danger' : 'warn'}>{label}</Pill>}
        meta={<><span>{t.from_project} → {t.to_project}</span><span>{fmtDate(t.transfer_date)}</span><span>{tx('Requested by')}: {t.requested_by}</span><span>{tx('Issued by')}: {t.issued_by}</span>{t.withdrawal_doc_id && <Link href={`/app/warehouse/${t.withdrawal_doc_id}`} className="text-gold">{t.withdrawal_number}</Link>}{t.decision_note && <span>{t.decision_note}</span>}</>} />
      <div className="space-y-4 p-4 sm:p-6">
        <section className="card overflow-x-auto p-4">
          <table className="tbl"><thead><tr><th>{tx('Reserve #')}</th><th>{tx('Item name')}</th><th className="text-end">{tx('Qty.')}</th><th>{tx('New reserve')}</th></tr></thead>
            <tbody>{(items ?? []).map((i: any) => <tr key={i.id}><td className="font-mono">{i.item?.inv_no}</td><td>{i.item?.description}</td><td className="num">{fmtNum(i.qty, 3)} {i.item?.unit}</td><td>{i.new_item_id ? <Link href={`/app/warehouse/envanter/${i.new_item_id}`} className="text-gold">{tx('Open')}</Link> : '—'}</td></tr>)}</tbody></table>
        </section>
        {t.status === 'pending' && (
          <form action={decideProjectTransfer} className="card flex flex-wrap items-end gap-2 p-4"><input type="hidden" name="id" value={t.id} />
            <label className="text-[12px] text-muted">{tx('Receiving warehouse')}<select name="warehouse_id" className="input"><option value="">—</option>{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></label>
            <label className="text-[12px] text-muted">{tx('Location')}<select name="location_id" className="input"><option value="">—</option>{(locs ?? []).map((l: any) => <option key={l.id} value={l.id}>{l.warehouses?.code} · {l.code}</option>)}</select></label>
            <input name="note" placeholder={tx('Note (mandatory on rejection)')} className="input max-w-md" />
            <button name="decision" value="accepted" className="btn-gold">{tx('Accept')}</button>
            <button name="decision" value="rejected" className="btn-danger">{tx('Reject')}</button>
          </form>)}
      </div>
    </div>
  );
}
