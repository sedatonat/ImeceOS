import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Pill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum } from '@/lib/format';
import { mrStatusQuery, type MrStatusFilter } from '@/lib/mr-status-query';
import { MR_STAGES, OPEN_STAGES, stageLabel } from '@/lib/mr-stage';
import { tx } from '@/lib/tx';

const LIMIT = 300;

/** MR line status list (M58): every requisition line with its stage from MR to issue. Tabs = stage; chips = project, buyer, critical. */
export default async function MrLineStatus({ searchParams }: { searchParams: MrStatusFilter }) {
  const { supabase } = await requireActive();
  const f = searchParams;
  const cur = f.durum ?? 'open';
  const [{ data: rows, error }, { data: counts }, { data: projects }, { data: people }] = await Promise.all([
    mrStatusQuery(supabase, f).limit(LIMIT),
    supabase.rpc('mr_line_stage_counts', { p_job: f.p ?? null }),
    supabase.from('projects').select('job_no, name').order('job_no'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name'),
  ]);
  const n = new Map<string, number>(((counts ?? []) as any[]).map((c) => [c.stage, Number(c.n)]));
  const open = OPEN_STAGES.reduce((a, k) => a + (n.get(k) ?? 0), 0);
  const all = Array.from(n.values()).reduce((a, x) => a + x, 0);
  const keep = (o: Partial<MrStatusFilter>) => {
    const u = new URLSearchParams(); const m = { ...f, ...o } as Record<string, string | undefined>;
    for (const [k, v] of Object.entries(m)) if (v) u.set(k, v);
    return `/app/requisitions/status?${u.toString()}`;
  };
  const csv = `/api/mr-status?${new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString()}`;
  const nm = (id?: string) => { const p = (people ?? []).find((x: any) => x.id === id); return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email : id; };
  const chips = [
    f.p && { label: `${tx('Project')}: ${f.p}`, href: keep({ p: undefined }) },
    f.buyer && { label: `${tx('Buyer')}: ${nm(f.buyer)}`, href: keep({ buyer: undefined }) },
    f.crit === '1' && { label: tx('Urgent / critical only'), href: keep({ crit: undefined }) },
    f.q && { label: `“${f.q}”`, href: keep({ q: undefined }) },
  ].filter(Boolean) as { label: string; href: string }[];
  const tone = (k: string) => MR_STAGES.find((s) => s.k === k)?.tone ?? 'muted';
  return (
    <div>
      <PageHead title={tx('MR line status')} kicker={tx('Procurement · every requisition line from MR to issue')}>
        <Link href="/app/requisitions/items" className="btn-ghost">{tx('MR items')}</Link>
        <a href={csv} className="btn-ghost">{tx('Download CSV')}</a>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={cur} href={(k) => keep({ durum: k })} tabs={[
          { k: 'open', l: tx('In progress'), n: open, tone: 'gold' },
          ...MR_STAGES.map((s) => ({ k: s.k, l: s.l, n: n.get(s.k) ?? 0, tone: s.tone })),
          { k: 'all', l: tx('All'), n: all },
        ]} />
        <form className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="durum" value={cur} />
          <input name="q" defaultValue={f.q ?? ''} placeholder={tx('Search MR, order, vendor, stock code or description')} className="input max-w-sm" />
          <select name="p" defaultValue={f.p ?? ''} className="input !w-56"><option value="">{tx('All projects')}</option>{(projects ?? []).map((p: any) => <option key={p.job_no} value={p.job_no}>{p.job_no} · {p.name}</option>)}</select>
          <select name="buyer" defaultValue={f.buyer ?? ''} className="input !w-48"><option value="">{tx('All buyers')}</option>{(people ?? []).map((p: any) => <option key={p.id} value={p.id}>{nm(p.id)}</option>)}</select>
          <label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" name="crit" value="1" defaultChecked={f.crit === '1'} />{tx('Urgent / critical only')}</label>
          <button className="btn-ghost">{tx('Filter')}</button>
        </form>
        <FilterChips chips={chips} clear="/app/requisitions/status" />
        {error ? <p className="text-sm text-danger">{error.message}</p> : !rows?.length ? <Empty title={tx('No lines in this stage')} /> : (
          <div className="card overflow-x-auto p-2">
            <table className="tbl min-w-full"><thead><tr>
              <th>MR</th><th>{tx('Item')}</th><th>{tx('Description')}</th><th className="text-end">{tx('Qty')}</th><th>{tx('Buyer')}</th><th>ROS</th><th>RFQ</th><th>PO · {tx('Vendor')}</th><th>{tx('Promised date')}</th><th>{tx('Shipment')}</th>
              <th className="text-end">{tx('Received')}</th><th className="text-end">{tx('Issued')}</th><th className="text-end">{tx('Balance')}</th><th>{tx('Stage')}</th></tr></thead>
              <tbody>{(rows as any[]).map((r) => (
                <tr key={r.mr_line_id}>
                  <td><Link href={`/app/requisitions/${r.mr_id}`} className="font-mono text-[12px] text-gold">{r.mr_number}</Link><span className="block text-[11px] text-muted">{r.job_no}</span></td>
                  <td className="font-mono text-[12px]">{r.item_no}</td>
                  <td className="max-w-[260px] text-[12px]"><span className="block truncate" title={r.description}>{r.description}</span>{r.stock_code && <span className="font-mono text-[11px] text-muted">{r.stock_code}</span>}</td>
                  <td className="text-end font-mono text-[12px]">{fmtNum(r.qty, 2)} <span className="text-muted">{r.unit}</span></td>
                  <td className="text-[12px]">{r.buyer_name ?? '—'}</td>
                  <td className="whitespace-nowrap text-[12px]">{r.ros_date ? fmtDay(r.ros_date) : '—'}{r.days_to_ros !== null && r.days_to_ros < 0 && OPEN_STAGES.includes(r.stage) && r.stage !== 'part_issued' && <span className="block text-[11px] text-danger">{tx('{d} days past', { d: -r.days_to_ros })}</span>}</td>
                  <td className="font-mono text-[12px]">{r.rfq_number ?? '—'}</td>
                  <td className="text-[12px]">{r.po_id ? <Link href={`/app/orders/${r.po_id}`} className="font-mono text-gold">{r.po_number}</Link> : '—'}<span className="block text-[11px] text-muted">{r.vendor_name}</span></td>
                  <td className="whitespace-nowrap text-[12px]">{r.promised_date ? fmtDay(r.promised_date) : '—'}</td>
                  <td className="text-[12px]">{r.shipment_number ?? '—'}{r.shipment_status && <span className="block text-[11px] text-muted">{r.shipment_status}</span>}</td>
                  <td className="text-end font-mono text-[12px]">{fmtNum(r.received_qty, 2)}{Number(r.qc_hold_qty) > 0 && <span className="block text-[11px] text-warn">{tx('{n} on QC hold', { n: fmtNum(r.qc_hold_qty, 2) })}</span>}</td>
                  <td className="text-end font-mono text-[12px]">{fmtNum(r.issued_qty, 2)}</td>
                  <td className="text-end font-mono text-[12px]">{fmtNum(r.balance_qty, 2)}</td>
                  <td><Pill tone={tone(r.stage) as any}>{stageLabel(r.stage)}</Pill></td>
                </tr>))}</tbody></table>
            {rows.length >= LIMIT && <p className="p-2 text-[11px] text-muted">{tx('First {n} lines by required date. Narrow the filters or download the CSV for all.', { n: LIMIT })}</p>}
          </div>)}
      </div>
    </div>
  );
}
