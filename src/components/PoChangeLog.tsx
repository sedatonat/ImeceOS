import type { SupabaseClient } from '@supabase/supabase-js';
import { fmtDate, fmtDateTime, fmtMoney, fmtNum } from '@/lib/format';
import { BIDDING, PO_STATUS } from '@/lib/grids';
import { displayName } from '@/lib/session';
import { dbMessage } from '@/lib/db-message';
import { tx } from '@/lib/tx';

const FIELD = (k: string) => ({
  title: tx('Title'), vendor_id: tx('Vendor'), currency: tx('Currency'), incoterms: tx('Delivery terms'), delivery_place: tx('Delivery place'),
  delivery_date: tx('Delivery date'), retention_pct: tx('Retention %'), advance_pct: tx('Advance %'), budget_item: 'B.L.I.O', bidding_type: tx('Procurement method'),
  sole_reason: tx('Justification'), remarks: tx('Remarks'), status: tx('Status'), rev: 'Rev', is_blanket: tx('Blanket order'), project_id: tx('Project'),
  description: tx('Item description'), qty: tx('Qty'), unit: tx('Unit'), unit_price: tx('Unit price'), vat_pct: tx('VAT %'), ros_date: tx('ROS date'),
  cost_code: tx('Cost code'), deleted: tx('Item removed'), line_added: tx('Item added'),
} as Record<string, string>)[k] ?? k;

/** PO change log (0082): written by database triggers only; read-only here. Also shows the original committed delivery date. */
export default async function PoChangeLog({ supabase, poId, current }: { supabase: SupabaseClient; poId: string; current: { delivery_date?: string | null; revision_reason?: string | null } }) {
  const [{ data: log }, { data: first }, { data: lines }] = await Promise.all([
    supabase.from('po_change_log').select('*').eq('po_id', poId).order('changed_at', { ascending: false }).limit(500),
    supabase.from('po_revisions').select('snapshot').eq('po_id', poId).order('rev').order('created_at').limit(1).maybeSingle(),
    supabase.from('po_lines').select('id, description').eq('po_id', poId),
  ]);
  const ids = Array.from(new Set((log ?? []).map((l: any) => l.changed_by).filter(Boolean)));
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] as any[] };
  const vids = Array.from(new Set((log ?? []).filter((l: any) => l.field === 'vendor_id').flatMap((l: any) => [l.old_value, l.new_value]).filter(Boolean)));
  const { data: vend } = vids.length ? await supabase.from('vendors').select('id, name').in('id', vids) : { data: [] as any[] };
  const vname = (id: string | null) => (vend ?? []).find((x: any) => x.id === id)?.name ?? id;
  const who = (id?: string | null) => { const p = (people ?? []).find((x: any) => x.id === id); return p ? displayName(p) : '—'; };
  const original = (first as any)?.snapshot?.po?.delivery_date ?? null;
  const v = (x: string | null) => (x == null || x === '' ? '—' : /^\d{4}-\d{2}-\d{2}$/.test(x) ? fmtDate(x) : /^-?\d+(\.\d+)?$/.test(x) ? fmtNum(Number(x), 3) : x);
  const NAMES: Record<string, [string, string][]> = { bidding_type: BIDDING, status: PO_STATUS, is_blanket: [['true', tx('Yes')], ['false', tx('No')]], deleted: [['true', tx('Yes')], ['false', tx('No')]] };
  // The log keeps stored values: codes are shown by their names, an added item ("name · 12.000 M2 · 5.7500") with its numbers written out.
  const shown = (l: any, x: string | null) => {
    if (l.field === 'vendor_id') return vname(x) ?? '—';
    if (l.field === 'unit_price') return fmtMoney(x, 4);
    const added = l.field === 'line_added' && x?.match(/^(.*) · (\d+(?:\.\d+)?) ([^·]*) · (\d+(?:\.\d+)?)$/);
    if (added) return [(lines ?? []).find((y) => y.id === l.line_id)?.description ?? added[1], `${fmtNum(added[2], 3)} ${added[3]}`.trim(), fmtMoney(added[4], 4)].join(' · ');
    return NAMES[l.field]?.find(([k]) => k === x)?.[1] ?? v(x);
  };
  return (
    <div className="mt-6 space-y-3">
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
        <span className="text-muted">{tx('Original committed delivery')}{' '}<b className="text-ink">{original ? fmtDate(original) : current.delivery_date ? fmtDate(current.delivery_date) : '—'}</b></span>
        <span className="text-muted">{tx('Current delivery date')}{' '}<b className="text-ink">{current.delivery_date ? fmtDate(current.delivery_date) : '—'}</b></span>
        {current.revision_reason && <span className="text-muted">{tx('Reason of current revision')}{' '}<b className="text-ink">{dbMessage(current.revision_reason)}</b></span>}
      </div>
      <p className="kicker">{tx('Change log (after first approval)')}</p>
      <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Rev</th><th>{tx('When')}</th><th>{tx('Who')}</th><th>{tx('Field')}</th><th>{tx('Old')}</th><th>{tx('New')}</th><th>{tx('Reason')}</th></tr></thead>
        <tbody>{(log ?? []).map((l: any) => (
          <tr key={l.id}><td className="font-mono">{l.rev}</td><td className="text-[12px]">{fmtDateTime(l.changed_at)}</td><td>{who(l.changed_by)}</td>
            <td>{l.line_id ? <span className="text-muted">#{fmtNum(l.item_no, 0)} · </span> : null}{FIELD(l.field)}</td>
            <td className="text-muted">{shown(l, l.old_value)}</td><td>{shown(l, l.new_value)}</td><td className="text-[12px]">{l.reason ? dbMessage(l.reason) : '—'}</td></tr>))}</tbody></table></div>
      {!log?.length && <p className="text-sm text-muted">{tx('No change recorded after approval.')}</p>}
    </div>
  );
}
