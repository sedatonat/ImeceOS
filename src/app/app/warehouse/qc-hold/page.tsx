import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, Pill, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { ageTone } from '@/lib/qchold';
import { decideHold, disposeHold, holdLine, removeHold, saveQcSetting } from './actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import ConfirmButton from '@/components/ConfirmButton';

/**
 * QC hold: received goods waiting for the quality decision. Held quantity is in the warehouse but not free stock
 * (stock health and minimum stock leave it out). QC releases or rejects; a rejection can open an NCR.
 */
export default async function QcHold(props: { searchParams: Promise<{ all?: string; t?: string; q?: string; wh?: string; old?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: rows }, { data: canHold }, { data: canDecide }, { data: admin }, { data: cfg }, { data: moves }] = await Promise.all([
    supabase.from('v_wh_qc_holds').select('*').order('held_at').limit(2000),
    supabase.rpc('has_perm', { p_org: org, p_key: 'warehouse.qc_holds.change' }),
    supabase.rpc('has_perm', { p_org: org, p_key: 'qaqc.qc_holds.decide' }),
    supabase.rpc('is_org_admin', { p_org: org }),
    supabase.from('wh_stock_settings').select('qc_hold_on_receipt').maybeSingle(),
    supabase.from('stock_moves').select('id, qty, inventory_items(inv_no, description, unit), warehouses(code), stock_docs!inner(number, doc_date, doc_type, status)')
      .eq('stock_docs.doc_type', 'receipt').eq('stock_docs.status', 'approved').gt('qty', 0).order('created_at', { ascending: false }).limit(300),
  ]);
  const all = (rows ?? []) as any[];
  const t = searchParams.t ?? 'pending', q = (searchParams.q ?? '').toLowerCase(), wh = searchParams.wh, old = searchParams.old === '1';
  const inTab = (r: any) => t === 'all' ? true : t === 'rejected' ? r.status === 'rejected' && !r.disposed : r.status === t;
  const shown = all.filter((r) => inTab(r) && (!wh || r.warehouse_code === wh) && (!old || (r.status === 'pending' && r.age_days > 7))
    && (!q || [r.description, r.doc_number, r.po_number, r.vendor_name, r.ncr_number, String(r.inv_no)].some((x) => String(x ?? '').toLowerCase().includes(q))));
  const pending = all.filter((r) => r.status === 'pending');
  const held = new Set(all.map((r) => r.receipt_move_id));
  const free = ((moves ?? []) as any[]).filter((m) => !held.has(m.id));
  const whs = [...new Set(all.map((r) => r.warehouse_code))].sort();
  const href = (p: Record<string, string | undefined>) => '?' + new URLSearchParams(Object.entries({ t, q: searchParams.q, wh, old: searchParams.old, ...p }).filter(([, v]) => v) as [string, string][]);
  const ST: Record<string, string> = { pending: tx('Inspection pending'), released: tx('Released'), rejected: tx('Rejected') };
  return (
    <div>
      <PageHead title={tx('QC hold')} back={{ href: '/app/warehouse', label: tx('Warehouse') }} kicker={tx('Received, waiting for quality acceptance · not counted as free stock')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={t} href={(k) => href({ t: k })} tabs={[
          { k: 'pending', l: tx('Inspection pending'), n: pending.length, tone: 'warn' },
          { k: 'rejected', l: tx('Rejected · not disposed'), n: all.filter((r) => r.status === 'rejected' && !r.disposed).length, tone: 'danger' },
          { k: 'released', l: tx('Released'), n: all.filter((r) => r.status === 'released').length, tone: 'ok' },
          { k: 'all', l: tx('Everything'), n: all.length }]} />
        <form className="flex flex-wrap items-center gap-2"><input type="hidden" name="t" value={t} />{wh && <input type="hidden" name="wh" value={wh} />}{old && <input type="hidden" name="old" value="1" />}
          <span className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm"><Search size={15} className="text-muted" /><input name="q" defaultValue={searchParams.q} placeholder={tx('Search: material, receipt, PO, vendor, NCR')} className="w-full bg-transparent py-2 text-sm outline-none" /></span>
          {whs.map((w) => <Link key={w} href={href({ wh: wh === w ? undefined : w })} className={`pill ${wh === w ? 'border-gold text-gold' : ''}`}>{w}</Link>)}
          <Link href={href({ old: old ? undefined : '1' })} className={`pill ${old ? 'border-gold text-gold' : ''}`}>{tx('Waiting more than 7 days')}</Link>
          <button className="btn-ghost !py-2">{tx('Apply')}</button></form>
        <FilterChips chips={[...(q ? [{ label: `“${searchParams.q}”`, href: href({ q: undefined }) }] : []), ...(wh ? [{ label: wh, href: href({ wh: undefined }) }] : []), ...(old ? [{ label: tx('Waiting more than 7 days'), href: href({ old: undefined }) }] : [])]} clear={href({ q: undefined, wh: undefined, old: undefined })} />
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>{tx('Material')}</th><th>{tx('Receipt')}</th><th>{tx('Order · vendor')}</th><th>{tx('Warehouse')}</th><th className="text-end">{tx('Qty')}</th><th>{tx('Held since')}</th><th className="text-end">{tx('Age (days)')}</th><th>{tx('Status')}</th><th>{tx('Decision')}</th></tr></thead>
            <tbody>{firstRows(shown, searchParams).map((r) => (
              <tr key={r.id}>
                <td><span className="code text-muted">{r.inv_no}</span> {r.description}{r.inspection_ref && <span className="block text-[11px] text-muted">{r.inspection_ref}</span>}</td>
                <td><Link href={`/app/warehouse/${r.doc_id}`} className="code text-gold hover:underline">{r.doc_number}</Link><span className="block text-[11px] text-muted">{fmtDate(r.doc_date)}</span></td>
                <td>{r.po_id ? <Link href={`/app/orders/${r.po_id}`} className="code text-gold hover:underline">{r.po_number}</Link> : <span className="text-muted">—</span>}<span className="block text-[12px] text-muted">{r.vendor_name ?? '—'}</span></td>
                <td>{r.warehouse_code}</td>
                <td className="num">{fmtNum(r.qty, 3)} {r.unit}{r.status === 'rejected' && <span className="block text-[11px] text-danger">{tx('rejected')} {fmtNum(r.rejected_qty, 3)}</span>}</td>
                <td className="text-[12px]">{fmtDate(r.held_at)}</td>
                <td className="num">{r.status === 'pending' ? <Pill tone={ageTone(r.age_days)}>{r.age_days}</Pill> : r.age_days}</td>
                <td><StatusPill s={r.status === 'pending' ? 'waiting' : r.status === 'released' ? 'approved' : 'declined'} label={ST[r.status]} />{r.disposed && <span className="block text-[11px] text-muted">{tx('disposed')}</span>}
                  {r.ncr_id && <Link href={`/app/site/ncr/${r.ncr_id}`} className="block code text-[11px] text-gold">{r.ncr_number}</Link>}</td>
                <td className="min-w-[260px]">
                  {r.status === 'pending' && canDecide && (
                    <div className="flex flex-wrap items-center gap-1">
                      <form action={decideHold}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="released" /><button className="btn-ghost !py-1 text-[12px]">{tx('Release')}</button></form>
                      <form action={decideHold} className="flex flex-wrap items-center gap-1"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="rejected" />
                        <input name="rejected_qty" placeholder={tx('qty (all)')} className="input !w-20 !py-1 text-[12px]" />
                        <label className="flex items-center gap-1 text-[11px]"><input type="checkbox" name="open_ncr" defaultChecked /> NCR</label>
                        <button className="text-[12px] text-danger">{tx('Reject')}</button></form>
                    </div>)}
                  {r.status === 'pending' && canHold && <form action={removeHold} className="mt-1"><input type="hidden" name="id" value={r.id} /><ConfirmButton title={tx('Remove the hold from “{a}”?', { a: r.description ?? r.inv_no })} message={tx('Only for a hold put by mistake: the goods can be issued at once, without an inspection.')} className="text-[11px] text-muted hover:text-danger">{tx('Remove hold')}</ConfirmButton></form>}
                  {r.status === 'rejected' && !r.disposed && (canDecide || canHold) && <form action={disposeHold}><input type="hidden" name="id" value={r.id} /><button className="btn-ghost !py-1 text-[12px]" title={tx('Returned to the vendor or scrapped; it no longer blocks stock')}>{tx('Mark disposed')}</button></form>}
                  {r.status !== 'pending' && r.decided_at && <span className="block text-[11px] text-muted">{fmtDate(r.decided_at)}</span>}
                </td>
              </tr>))}</tbody>
          </table><MoreRows of={shown.length} />
          {!shown.length && <Empty title={tx('No lines on QC hold')} text={tx('Goods received and approved can be put on hold below; held quantity is not counted as free stock.')} />}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          {canHold ? (
            <Section title={tx('Put a received line on hold')}>
              <form action={holdLine} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
                <Field label={tx('Received line')} required wide><select name="receipt_move_id" required className="input"><option value="">—</option>{free.map((m) => <option key={m.id} value={m.id}>{m.stock_docs?.number} · {m.inventory_items?.inv_no} {m.inventory_items?.description} · {fmtNum(m.qty, 3)} {m.inventory_items?.unit} · {m.warehouses?.code}</option>)}</select></Field>
                <Field label={tx('Qty on hold')} hint={tx('empty = whole line')}><input name="qty" className="input" /></Field>
                <Field label={tx('Inspection reference (MIR)')}><input name="inspection_ref" className="input" /></Field>
                <Field label={tx('Note')} wide><input name="notes" className="input" /></Field>
                <button className="btn-gold">{tx('Put on hold')}</button>
              </form>
            </Section>) : <span />}
          <section className="card h-fit space-y-2 p-4 text-[13px]">
            <p className="font-semibold">{tx('Automatic hold')}</p>
            <p className="text-[12px] text-muted">{tx('When on, every line of an approved goods receipt goes on QC hold until quality releases it.')}</p>
            {admin ? (
              <form action={saveQcSetting} className="flex items-center gap-2"><label className="flex items-center gap-2"><input type="checkbox" name="qc_hold_on_receipt" defaultChecked={!!cfg?.qc_hold_on_receipt} /> {tx('Hold every receipt for QC')}</label><button className="btn-ghost !py-1 text-[12px]">{tx('Save')}</button></form>
            ) : <p>{cfg?.qc_hold_on_receipt ? tx('On') : tx('Off')}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
