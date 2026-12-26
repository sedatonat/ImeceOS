import DateField from '@/components/DateField';
import { formStamp, STAMP } from '@/lib/stale';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import DocExtras, { MR_TABS } from '@/components/DocExtras';
import Status from '@/components/Status';
import { Bar, DetailLayout, Pill, Props, Section, Stepper, type Step } from '@/components/ui';
import StockPicker from '@/components/StockPicker';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtNum, fmtMoney, pctText } from '@/lib/format';
import { roleLabel } from '@/lib/approval';
import { ROLES } from '@/lib/master';
import { MAT_TYPE, URGENCY } from '@/lib/grids';
import { addLine, removeLine, issueForApproval, decide, revoke, claimForEdit, revise, closeMr, updateMr, addApprover, toggleBlock, setStockReason, updateMrLine, copyMr } from '../actions';
import LineFields from '@/components/LineFields';
import { MR_LINE_EXTRA } from '@/lib/line-fields';
import { procLookups } from '@/lib/lookups';
import { Suspense } from 'react';
import MrSupplyHint from '@/components/MrSupplyHint';
import DecisionFacts from '@/components/DecisionFacts';
import Elsewhere from './Elsewhere';
import LessonsPanel from '@/components/LessonsPanel';
import { supplyHits } from '@/lib/mr-supply';
import { createRfqFromMr } from '../../rfq/actions';
import Reminders from '@/components/Reminders';
import ConfirmButton from '@/components/ConfirmButton';
import { tx, sys } from '@/lib/tx';
import { saveLineQuality, decideReceiptAcceptance } from '../quality-actions';

const DOT: Record<string, string> = { approved: 'bg-ok', declined: 'bg-danger', suspended: 'bg-danger' };

export default async function MrDetail({ params, searchParams }: { params: { id: string }; searchParams: Record<string, string | undefined> }) {
  const { supabase, user } = await requireActive();
  const { data: mr } = await supabase.from('mr').select('*, projects(job_no, name)').eq('id', params.id).maybeSingle();
  if (!mr) notFound();
  const view = searchParams.gorunum ?? 'guncel';
  const { data: workItems } = await supabase.from('work_items').select('code, name').order('code');
  const [{ data: lines }, { data: steps }, { data: balance }, { data: people }, { data: blios }, { data: stock }, { data: units }, { data: ccodes }, { data: lastAudit }] = await Promise.all([
    supabase.from('mr_lines_r').select('*').eq('mr_id', mr.id).order('item_no'),
    supabase.from('mr_approvals').select('*').eq('mr_id', mr.id).order('step'),
    supabase.from('mr_line_balance').select('*').eq('mr_id', mr.id),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('budget_items').select('code, name').order('code'),
    supabase.from('stock_codes').select('code, description, unit').neq('status', 'closed').order('code').limit(3000),
    supabase.from('units').select('code, name').order('code'),
    mr.budget_item ? supabase.from('budget_cost_codes').select('cost_code, cost_codes(name)').eq('budget_code', mr.budget_item) : supabase.from('cost_codes').select('cost_code:code, name').limit(500),
    supabase.from('audit_log').select('actor_email, at').eq('target', mr.number).order('at', { ascending: false }).limit(1),
  ]);
  // W3-09 stock and duplicate check: lines of the current revision with free stock, open requests or open orders.
  const { data: supply } = await supabase.from('v_mr_line_supply').select('*').eq('mr_id', mr.id).eq('rev', mr.rev).order('item_no');
  // M117 (0097): critical category → standard needed per line; receipts of its items wait for the originator's acceptance.
  const [{ data: catRow }, { data: acc }] = await Promise.all([
    mr.category_code ? supabase.from('category_codes').select('critical_spec').eq('code', mr.category_code).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('v_receipt_acceptance').select('*').eq('mr_id', mr.id).order('doc_date', { ascending: false }),
  ]);
  const critical = !!catRow?.critical_spec;
  const lk = await procLookups(supabase);
  const supplyHitRows = (supply ?? []).map((r: any) => ({ r, hits: supplyHits(r) })).filter((x) => x.hits.length);
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const bal = new Map((balance ?? []).map((b: any) => [b.mr_line_id, b]));
  const shown = (lines ?? []).filter((l) => (view === 'nihai' ? !l.deleted : view === 'tum' ? true : l.rev === mr.rev));
  const isOwner = mr.originator === user.id;
  const draft = mr.status === 'draft';
  const next = (steps ?? []).find((s) => s.decision === 'waiting' || s.decision === 'suspended');
  const lastDone = [...(steps ?? [])].reverse().find((s) => s.decision !== 'waiting');
  const total = shown.filter((l) => !l.deleted).reduce((s, l) => s + Number(l.qty) * Number(l.est_unit_price ?? 0), 0);
  const originatorEmail = (people ?? []).find((p) => p.id === mr.originator)?.email ?? '';
  const ccList = (ccodes ?? []).map((c: any) => ({ code: c.cost_code, name: c.cost_codes?.name ?? c.name ?? '' }));
  const tab = searchParams.sekme ?? 'ana';
  // Life cycle (U-09): Draft → approval chain → approved → order → closed
  const nSteps = (steps ?? []).length, nOk = (steps ?? []).filter((x) => x.decision === 'approved').length;
  const qtyAll = (balance ?? []).reduce((a: number, b: any) => a + Number(b.ordered ?? 0) + Number(b.remaining ?? 0), 0);
  const qtyOrd = (balance ?? []).reduce((a: number, b: any) => a + Number(b.ordered ?? 0), 0);
  const ordPct = qtyAll ? Math.round((qtyOrd / qtyAll) * 100) : 0;
  const st = mr.status as string;
  const life: Step[] = [
    { label: tx('Draft'), sub: fmtDate(mr.created_at), state: st === 'draft' ? 'current' : 'done' },
    { label: tx('Approval chain'), sub: nSteps ? tx('{nOk}/{nSteps} approvals', { nOk, nSteps }) : tx('not built'), state: st === 'declined' || st === 'suspended' ? 'bad' : st === 'waiting' ? 'current' : st === 'draft' ? 'todo' : 'done' },
    { label: tx('Approved'), sub: next ? tx('next: {a}', { a: roleLabel(next.role_name) }) : undefined, state: ['approved', 'closed'].includes(st) ? (ordPct > 0 || st === 'closed' ? 'done' : 'current') : 'todo' },
    { label: tx('Order'), sub: qtyAll ? tx('{ordPct}% ordered', { ordPct }) : undefined, state: ordPct >= 100 ? 'done' : ordPct > 0 ? 'current' : 'todo' },
    { label: tx('Closed'), state: st === 'closed' ? 'done' : 'todo' },
  ];

  return (
    <div>
      <PageHead title={mr.title} back={{ href: '/app/requisitions', label: tx('Material requisitions') }}
        status={<><Status s={mr.status} mark />{mr.urgency !== 'normal' && <Pill tone={mr.urgency === 'critical' ? 'danger' : 'warn'}>{URGENCY.find(([k]) => k === mr.urgency)?.[1]}</Pill>}</>}
        cells={[[tx('Requisition'), <span key="n" className="code">{mr.number}</span>], [tx('Project'), (mr as any).projects?.job_no], [tx('Owned by'), who(mr.originator)], ['Rev', mr.rev], ['ROS', mr.ros_date ? fmtDate(mr.ros_date) : '—'], [tx('Estimated'), <span key="t" className="num">{fmtMoney(total)}</span>]]}
        meta={<><span className="code text-ink">{tx('{number} · Rev {rev}', { number: mr.number, rev: mr.rev })}</span><span>{(mr as any).projects?.job_no} {(mr as any).projects?.name}</span><span>{tx('Requester {a}', { a: who(mr.originator) })}</span>{mr.ros_date && <span>ROS {fmtDate(mr.ros_date)}</span>}<span>{tx('Est. {a}', { a: fmtMoney(total) })}</span></>}>
        {/* Header rule: 1 primary + 2 secondary visible, the rest under "More". Order =
importance (status actions first, then outputs). */}
        {draft && isOwner && <form action={issueForApproval}><input type="hidden" name="id" value={mr.id} /><button className="btn-gold">{tx('Send for approval')}</button></form>}
        {(mr.status === 'waiting' || mr.status === 'declined') && isOwner && <form action={claimForEdit}><input type="hidden" name="id" value={mr.id} /><button className="btn-ghost">{tx('Recall for editing')}</button></form>}
        {mr.status === 'approved' && !mr.blocked && (
          <>
            <Link href={`/app/orders/new?mr=${mr.id}`} className="btn-gold">{tx('Create order')}</Link>
            <form action={createRfqFromMr}><input type="hidden" name="mr_id" value={mr.id} /><button className="btn-ghost">{tx('Open RFQ')}</button></form>
            <form action={revise}><input type="hidden" name="id" value={mr.id} /><button className="btn-ghost">{tx('Revise')}</button></form>
          </>
        )}
        <form action={copyMr}><input type="hidden" name="id" value={mr.id} /><button className="btn-ghost" title={tx('Opens a new draft with the same items')}>{tx('Copy as new')}</button></form>
        <a href={`/api/print/mr/${mr.id}`} target="_blank" className="btn-ghost">{tx('Print')}</a>
        <Link href={`/app/requisitions/${mr.id}?sekme=durum`} className="btn-ghost">{tx('Item status report')}</Link>
        <a href={`/api/rfp/${mr.id}`} className="btn-ghost" title={tx('Request for proposal (RFP) Excel file')}>RFP (Excel)</a>
        <a href={`mailto:${originatorEmail}?subject=${encodeURIComponent(mr.number + ' · ' + mr.title)}`} className="btn-ghost">{tx('E-mail the requester')}</a>
        {mr.status !== 'closed' && <form action={closeMr}><input type="hidden" name="id" value={mr.id} /><ConfirmButton title={tx('Close the requisition?')} message={tx('No order or RFQ can be opened from a closed requisition; remaining quantities count as cancelled. Closing cannot be undone.')} confirmLabel={tx('Close requisition')} reason={{ name: 'reason', label: tx('Reason for closing'), placeholder: tx('e.g. No longer needed, covered by another requisition') }}>{tx('Close requisition')}</ConfirmButton></form>}
      </PageHead>
      {mr.blocked && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-sm text-danger">{tx('Blocked: {block_note}', { block_note: mr.block_note })}</p>}
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={life} /></div>
      <Tabs base={`/app/requisitions/${mr.id}`} tabs={[...MR_TABS, ['durum', tx('Item status report')]]} cur={tab} />
      {tab !== 'ana' ? <DocExtras supabase={supabase} t="mr" doc={mr} tab={tab} sp={searchParams} /> : (
      <DetailLayout
        main={<>
        <section className="card p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="me-auto text-[14px] font-semibold">{tx('Items')}{' '}<span className="ms-1 text-[12px] font-normal text-muted">{shown.filter((l) => !l.deleted).length}</span></p>
            <span className="seg">{[['guncel', tx('Current')], ['nihai', tx('Final cumulative')], ['tum', tx('All revisions')]].map(([k, l]) => (
              <Link key={k} href={`?gorunum=${k}`} scroll={false} className={view === k ? 'on' : ''}>{l}</Link>
            ))}</span>
            <Link href={`?sekme=gecmis&gecmis=rev`} className="pill border-border text-muted">{tx('Current rev. history')}</Link>
            <Link href={`?sekme=gecmis&gecmis=tum`} className="pill border-border text-muted">{tx('All rev. cumulative history')}</Link>
            <Link href={`?sekme=hizli`} className="pill border-border text-muted">{tx('Quick edit')}</Link>
            <Link href={`?sekme=siparis`} className="pill border-border text-muted">{tx('PO items')}</Link>
            <a href={`/api/lines/mr/${mr.id}`} className="pill border-border text-muted">⤓ Excel</a>
          </div>
          <div className="-mx-4 mt-3 overflow-x-auto">
            <table className="tbl min-w-full">
              <thead><tr><th>#</th><th>Rev</th><th>{tx('Item description')}</th><th>{tx('Item type')}</th><th>{tx('Stock / cost')}</th><th className="text-end">{tx('Qty')}</th><th>{tx('Unit')}</th><th className="text-end">{tx('Est. price')}</th><th>{tx('Buyer')}</th><th className="text-end">{tx('Ordered / remaining')}</th><th>ROS</th><th /></tr></thead>
              <tbody>
                {shown.map((l) => {
                  const b: any = bal.get(l.id);
                  return (
                    <tr key={l.id} className={l.deleted ? 'text-muted line-through' : ''}>
                      <td className="font-mono">{fmtNum(l.item_no)}</td><td>{l.rev}</td>
                      <td className="min-w-[220px]">{l.description}<span className="block text-[11px] text-muted">{[l.tag_no && tx('Tag') + ' ' + l.tag_no, l.drawing_no && tx('Dwg ') + l.drawing_no, l.manufacturer, l.notes, l.brand, l.model, l.category_code, l.third_party_code, l.item_code !== l.stock_code && l.item_code, l.classification_1, l.classification_2].filter(Boolean).join(' · ')}</span>
                        {draft && !l.deleted && <details className="mt-1"><summary className="cursor-pointer text-[11px] text-gold">{tx('Edit line fields')}</summary>
                          <form action={updateMrLine} className="mt-2 grid gap-2 sm:grid-cols-2"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="mr_id" value={mr.id} />
                            <label className="text-[11px] text-muted">{tx('Stock code 2')}<input name="item_code" defaultValue={l.item_code ?? ''} className="input !py-1" /></label>
                            <LineFields fields={MR_LINE_EXTRA} lk={lk} row={l} id={'ml' + l.id} />
                            <button className="btn-ghost !py-1 sm:col-span-2">{tx('Save')}</button></form></details>}
                      </td>
                      <td className="text-[12px] text-muted">{MAT_TYPE.find(([k]) => k === l.material_type)?.[1] ?? l.material_type}</td>
                      <td className="font-mono text-[11px] text-muted">{l.stock_code ?? '—'}<br />{l.cost_code ?? '—'}</td>
                      <td className="num">{fmtNum(l.qty, 3)}</td><td>{l.unit}{l.entered_unit ? <span className="block text-[10px] text-muted" title={tx('Entered unit converted to the stock code unit')}>{tx('entered {a} {entered_unit}', { a: fmtNum(l.entered_qty, 3), entered_unit: l.entered_unit })}</span> : null}</td>
                      <td className="num">{fmtMoney(l.est_unit_price)} <span className="text-muted">{l.currency}</span></td>
                      <td className="text-[12px]">{l.buyer ? who(l.buyer) : '—'}</td>
                      <td className="num min-w-[120px]">{b ? <span className="block"><span className="block">{fmtNum(b.ordered, 3)} / {fmtNum(b.remaining, 3)}</span><span className="mt-1 block"><Bar value={Number(b.ordered)} max={Math.max(Number(b.ordered) + Number(b.remaining), 1)} tone={Number(b.remaining) <= 0 ? 'ok' : 'gold'} h={4} /></span></span> : '—'}</td>
                      <td>{fmtDate(l.ros_date)}</td>
                      <td>{!l.deleted && draft && <form action={removeLine}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="mr_id" value={mr.id} /><ConfirmButton className="text-[12px] text-danger" title={tx('Remove item {a}?', { a: fmtNum(l.item_no) })} message={<>{tx('“{description}” is removed from this revision; it stays struck through in history.', { description: l.description })}</>} confirmLabel={tx('Remove item')}>{tx('Remove')}</ConfirmButton></form>}</td>
                    </tr>
                  );
                })}
                {shown.length === 0 && <tr><td colSpan={12} className="py-10 text-center text-muted">{tx('No items in this view. {a}', { a: draft ? tx('Add below or upload Excel from the "Upload line list" tab.') : '' })}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-end text-sm text-muted">{tx('Estimated total:')}{' '}<span className="text-ink">{fmtMoney(total)}</span></p>

          {draft && (
            <details className="mt-4" open={shown.length === 0}><summary className="btn-ghost cursor-pointer list-none">{tx('+ Add item')}</summary>
            <form action={addLine} data-reset className="mt-3 space-y-3 rounded-xl border border-dashed border-border p-4">
              <input type="hidden" name="mr_id" value={mr.id} />
              {/* Philosophy 2: three basic fields are visible; the rest is folded under "More details". When a stock code is chosen the unit comes from the code. */}
              <div className="grid gap-3 sm:grid-cols-6">
                <div className="sm:col-span-4"><label className="label" htmlFor="ml-desc">{tx('Item description *')}</label><input id="ml-desc" name="description" required className="input" placeholder={tx('e.g. NPS 4 carbon steel pipe, SCH40')} /></div>
                <div><label className="label" htmlFor="ml-qty">{tx('Quantity *')}</label><input id="ml-qty" name="qty" required inputMode="decimal" className="input" /></div>
                <div><label className="label" htmlFor="ml-unit">{tx('Unit')}</label><select id="ml-unit" name="unit" defaultValue="EA" className="input">{(units ?? []).map((u) => <option key={u.code} value={u.code}>{u.code} · {sys(u.name)}</option>)}</select></div>
              </div>
              <details className="group rounded-lg border border-border/70 px-3 py-2">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium"><span aria-hidden className="text-muted transition group-open:rotate-90">›</span>{tx('More details')}{' '}<span className="text-[12px] font-normal text-muted">{tx('stock and cost code, price, ROS, buyer, technical data')}</span></summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-6">
                  <div className="sm:col-span-2"><label className="label">{tx('Stock code')}{' '}<span className="normal-case">{tx('(unit comes from code)')}</span></label><StockPicker codes={stock ?? []} /></div>
                  <div><label className="label">{tx('Material type')}</label><select name="material_type" className="input">{[...MAT_TYPE.map(([k, l]) => [k, l]), ...lk.materialTypes.map((m) => [m, m])].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                  <div><label className="label">{tx('Cost code')}{' '}{mr.budget_item && <span className="normal-case">(BLIO {mr.budget_item})</span>}</label>
                    <input name="cost_code" list="dl-cc" className="input font-mono" autoComplete="off" /><datalist id="dl-cc">{ccList.map((c) => <option key={c.code} value={c.code}>{sys(c.name)}</option>)}</datalist></div>
                  <div><label className="label">{tx('Est. unit price')}</label><input name="est_unit_price" inputMode="decimal" className="input" /></div>
                  <div><label className="label">{tx('Ccy')}</label><select name="currency" className="input"><option>TRY</option><option>USD</option><option>EUR</option></select></div>
                  <div><label className="label">ROS</label><DateField name="ros_date" defaultValue={mr.ros_date ?? ''} className="input" /></div>
                  <div><label className="label">WPS</label><input name="wps_code" defaultValue={mr.wps_code ?? ''} className="input font-mono" /></div>
                  <div><label className="label">{tx('Buyer')}</label><select name="buyer" className="input"><option value="">—</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select></div>
                  <div><label className="label">{tx('Item no.')}</label><input name="item_no" placeholder={tx('auto · 2.10 to insert')} className="input" /></div>
                  <div><label className="label">{tx('Common work item')}</label><input name="work_code" list="dl-wi" placeholder="18.01.02" className="input font-mono" autoComplete="off" /><datalist id="dl-wi">{(workItems ?? []).map((w: any) => <option key={w.code} value={w.code}>{sys(w.name)}</option>)}</datalist></div>
                  <div className="sm:col-span-2"><label className="label">{tx('Note')}</label><input name="notes" className="input" /></div>
                  <div><label className="label">{tx('Tag no.')}</label><input name="tag_no" className="input" /></div>
                  <div><label className="label">{tx('Drawing no.')}</label><input name="drawing_no" className="input" /></div>
                  <div><label className="label">{tx('Manufacturer')}</label><input name="manufacturer" className="input" /></div>
                  <div><label className="label">{tx('Vendor part no.')}</label><input name="supplier_part_no" className="input" /></div>
                  <div><label className="label">{tx('Material information')}</label><input name="material_info" className="input" /></div>
                  <div><label className="label">{tx('System code')}</label><input name="system_code" className="input" /></div>
                  <div><label className="label">{tx('Size')}</label><input name="size_info" className="input" /></div>
                  <div className="sm:col-span-2"><label className="label">{tx('Standard / specification')}</label><input name="standard_ref" placeholder={tx('e.g. EN 197-1 CEM II 42.5')} className="input" /></div>
                  <div className="sm:col-span-3"><label className="label">{tx('Acceptance test on arrival')}</label><input name="acceptance_test" className="input" /></div>
                  <label className="flex items-end gap-2 pb-2 text-[13px]"><input type="checkbox" name="sample_required" />{tx('Sample required')}</label>
                  <LineFields fields={MR_LINE_EXTRA} lk={lk} id="ml-new" />
                </div>
              </details>
              <MrSupplyHint projectId={mr.project_id} mrId={mr.id} />
              <div className="flex justify-end"><button className="btn-gold">{tx('+ Add item')}</button></div>
            </form></details>
          )}
        </section>
        <Section title={tx('Requisition details')} sub={draft ? tx('Editable in draft') : tx('After approval starts it changes only by revision')}>
        <form action={updateMr} className="grid gap-4 text-sm sm:grid-cols-3">
          <input type="hidden" name="id" value={mr.id} />
          <input type="hidden" name="_stamp" value={await formStamp(supabase, 'mr', mr.id, STAMP.mr)} />
          <div className="rounded-lg border border-border/60 p-3">
            <p className="kicker">{tx('MR no.')}</p>
            <div className="mt-2 grid grid-cols-5 gap-1 text-center text-[11px]">
              {[[tx('Job no.'), mr.job_no], [tx('Division'), mr.division], [tx('Item type'), mr.mr_type], [tx('Commodity'), mr.commodity], [tx('Seq.'), String(mr.seq).padStart(5, '0')]].map(([l, v]) => <div key={l}><p className="text-muted">{l}</p><p className="rounded bg-surface-2 py-1 font-mono">{v}</p></div>)}
            </div>
            <p className="mt-2 text-[11px] text-muted">{tx('Rev {rev} · from the Change number tab', { rev: mr.rev })}</p>
            <p className="kicker mt-3">{tx('Status')}</p>
            <p className="mt-1 flex items-center gap-2"><Status s={mr.status} /><span className="text-[12px] text-muted">{tx('opened {a}', { a: fmtDateTime(mr.created_at) })}</span></p>
            <p className="text-[12px] text-muted">{tx('Last update {a}{b}', { a: fmtDateTime(mr.updated_at), b: lastAudit?.[0] ? ` · ${lastAudit[0].actor_email}` : '' })}</p>
          </div>
          <div className="space-y-2">
            <p className="kicker">{tx('Descriptions')}</p>
            <input name="title" defaultValue={mr.title} disabled={!draft} className="input" />
            <textarea name="remarks" defaultValue={mr.remarks ?? ''} placeholder={tx('Description')} disabled={!draft} rows={2} className="input" />
            <textarea name="private_note" defaultValue={mr.private_note ?? ''} placeholder={tx('Private note (internal team only)')} disabled={!draft} rows={2} className="input" />
          </div>
          <div className="space-y-2">
            <p className="kicker">{tx('Requester')}</p>
            <p>{who(mr.originator)}</p>
            <label className="label">{tx('Company')}</label>
            <select name="company_id" defaultValue={mr.company_id ?? ''} disabled={!draft} className="input"><option value="">—</option>{lk.companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <label className="label">{tx('Category')}</label>
            <select name="category_code" defaultValue={mr.category_code ?? ''} disabled={!draft} className="input"><option value="">—</option>{lk.categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {sys(c.name)}</option>)}</select>
            <label className="label">B.L.I.O {mr.issued_once && <span className="normal-case text-warn">{tx('(locked)')}</span>}</label>
            <select name="budget_item" defaultValue={mr.budget_item ?? ''} disabled={!draft || mr.issued_once} className="input"><option value="">—</option>{(blios ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {sys(b.name)}</option>)}</select>
            {mr.issued_once && <input type="hidden" name="budget_item" value={mr.budget_item ?? ''} />}
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label">ROS</label><DateField name="ros_date" defaultValue={mr.ros_date ?? ''} disabled={!draft} className="input" /></div>
              <div><label className="label">WPS</label><input name="wps_code" defaultValue={mr.wps_code ?? ''} disabled={!draft} className="input font-mono" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select name="urgency" defaultValue={mr.urgency} disabled={!draft} className="input">{URGENCY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name="urgency_reason" defaultValue={mr.urgency_reason ?? ''} placeholder={tx('Urgency justification')} disabled={!draft} className="input" />
            </div>
          </div>
          {draft && <div className="flex justify-end border-t border-border pt-3 sm:col-span-3"><button className="btn-gold">{tx('Save MR')}</button></div>}
        </form>
        </Section>
        </>}
        rail={<>
        <Props title={tx('Summary')} rows={[
          [tx('Project'), (mr as any).projects ? `${(mr as any).projects.job_no} · ${(mr as any).projects.name}` : '—'],
          [tx('Requester'), who(mr.originator)],
          ['BLIO', mr.budget_item ?? '—'],
          ['WPS', mr.wps_code ? <span className="code">{mr.wps_code}</span> : '—'],
          ['ROS', fmtDate(mr.ros_date)],
          [tx('Urgency'), <Pill key="u" tone={mr.urgency === 'critical' ? 'danger' : mr.urgency === 'urgent' ? 'warn' : 'muted'}>{URGENCY.find(([k]) => k === mr.urgency)?.[1] ?? mr.urgency}</Pill>],
          [tx('Est. total'), <span key="t" className="font-semibold tabular-nums">{fmtMoney(total)}</span>],
          [tx('Order'), qtyAll ? <span key="o" className="flex items-center gap-2"><Bar value={ordPct} /><span className="text-[12px] tabular-nums">{pctText(ordPct)}</span></span> : '—'],
          [tx('Updated'), <span key="g" className="text-[12px]">{fmtDateTime(mr.updated_at)}{lastAudit?.[0] ? <span className="block text-muted">{lastAudit[0].actor_email}</span> : null}</span>],
        ]} />
        <section className="card p-4">
          <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">{tx('Approval chain')}</p>{nSteps > 0 && <span className="text-[12px] text-muted">{nOk}/{nSteps}</span>}</div>
          {(steps ?? []).length === 0 && <p className="mt-3 text-sm text-muted">{tx('Not sent for approval yet. Only the requester can send it, with at least one line. The chain is built from the approval matrix (by amount threshold).')}</p>}
          <ol className="mt-4 space-y-0">
            {(steps ?? []).map((s, i, arr) => {
              const state = s.decision === 'approved' ? 'ok' : ['declined', 'suspended'].includes(s.decision) ? 'bad' : s.id === next?.id ? 'cur' : 'todo';
              const dot = state === 'ok' ? 'border-ok bg-ok text-canvas' : state === 'bad' ? 'border-danger bg-danger/15 text-danger' : state === 'cur' ? 'border-warn bg-warn/15 text-warn' : 'border-border bg-surface text-muted';
              return (
                <li key={s.id} className="relative flex gap-3 pb-4 last:pb-0" title={s.remarks ?? ''}>
                  {i < arr.length - 1 && <span className={`absolute start-[11px] top-6 h-[calc(100%-20px)] w-0.5 ${state === 'ok' ? 'bg-ok' : 'bg-border'}`} />}
                  <span className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold ${dot}`}>{state === 'ok' ? '✓' : state === 'bad' ? '!' : i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[13px] ${state === 'cur' ? 'font-semibold' : ''}`}>{roleLabel(s.role_name)}</span>
                    <span className="block text-[11px] text-muted">{s.approver ? `${who(s.approver)} · ${fmtDateTime(s.decided_at)}` : state === 'cur' ? tx('Next · awaiting decision') : tx('Awaiting decision')}</span>
                    {s.remarks && <span className="mt-1 block rounded-lg bg-surface-2 px-2 py-1 text-[12px]">“{s.remarks}”</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          {(mr.status === 'waiting' || mr.status === 'draft') && !!lines?.length && <Suspense fallback={null}><DecisionFacts kind="mr" id={mr.id} /></Suspense>}
          {(mr.status === 'waiting') && next && (
            <form action={decide} className="mt-4 space-y-2 rounded-xl border border-warn/40 bg-warn/5 p-3"><p className="text-[12px] font-medium">{tx('Decide · {a}', { a: next ? roleLabel(next.role_name) : "" })}</p>
              <input type="hidden" name="mr_id" value={mr.id} />
              <input name="remarks" placeholder={tx('Note (required to reject/hold)')} className="input" />
              <div className="flex flex-wrap gap-2">
                <button name="decision" value="approved" className="btn-gold">{tx('Approve')}</button>
                <ConfirmButton name="decision" value="declined" title={tx('Reject the requisition?')} message={tx('The requisition returns to the requester with your note and must be sent for approval again. Nothing happens if the note is empty.')} confirmLabel={tx('Reject')}>{tx('Reject')}</ConfirmButton>
                <button name="decision" value="suspended" className="btn-ghost">{tx('Put on hold')}</button>
              </div>
            </form>
          )}
          {lastDone && lastDone.approver === user.id && lastDone.step > 0 && mr.status !== 'closed' && (
            <form action={revoke} className="mt-2"><input type="hidden" name="mr_id" value={mr.id} /><button className="text-[12px] text-muted hover:text-gold">{tx('Withdraw my approval')}</button></form>
          )}
          {(steps ?? []).length > 0 && mr.status !== 'closed' && (
            <form action={addApprover} className="mt-4 flex gap-1 border-t border-border pt-3"><input type="hidden" name="mr_id" value={mr.id} />
              <select name="role_name" className="input !py-1 text-[12px]">{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('+ Approver')}</button></form>
          )}
          <form action={toggleBlock} className="mt-3 flex gap-1"><input type="hidden" name="id" value={mr.id} /><input type="hidden" name="on" value={mr.blocked ? '0' : '1'} />
            {!mr.blocked && <input name="block_note" placeholder={tx('Block note')} className="input !py-1 text-[12px]" />}
            <button className="btn-ghost !px-2 !py-1 text-[12px]">{mr.blocked ? tx('Remove block') : tx('Block')}</button></form>
        </section>
        {(critical || (acc ?? []).length > 0) && (
          <section className="card p-4">
            <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">{tx('Quality gate')}</p><Pill tone={critical ? 'warn' : 'muted'}>{critical ? tx('Critical category') : tx('Not critical')}</Pill></div>
            {critical && <p className="mt-1 text-[12px] text-muted">{tx('Every line needs a standard or specification before the requisition is sent for approval. Goods receipts of these items are approved only after the requisition originator accepts them.')}</p>}
            {critical && draft && (lines ?? []).filter((l: any) => !l.deleted).length > 0 && (
              <ul className="mt-2 divide-y divide-border/60 text-[13px]">
                {(lines ?? []).filter((l: any) => !l.deleted && l.rev === mr.rev).map((l: any) => (
                  <li key={l.id} className="py-2">
                    <p><span className="font-mono">{fmtNum(l.item_no)}</span> <span className="text-muted">{l.description}</span></p>
                    <form action={saveLineQuality} className="mt-1 grid gap-1 sm:grid-cols-6"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="mr_id" value={mr.id} />
                      <input name="standard_ref" defaultValue={l.standard_ref ?? ''} aria-label={tx('Standard / specification')} placeholder={tx('Standard / specification')} className={`input !py-1 text-[12px] sm:col-span-2 ${l.standard_ref || l.spec_doc_id ? '' : 'border-warn/60'}`} />
                      <input name="acceptance_test" defaultValue={l.acceptance_test ?? ''} aria-label={tx('Acceptance test on arrival')} placeholder={tx('Acceptance test on arrival')} className="input !py-1 text-[12px] sm:col-span-2" />
                      <label className="flex items-center gap-1 text-[12px]"><input type="checkbox" name="sample_required" defaultChecked={l.sample_required} />{tx('Sample required')}</label>
                      <button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Save')}</button></form>
                  </li>))}
              </ul>
            )}
            {(acc ?? []).length > 0 && (
              <div className="mt-3 border-t border-border pt-3">
                <p className="kicker">{tx('Goods receipts to accept')}</p>
                <ul className="mt-1 divide-y divide-border/60 text-[13px]">
                  {(acc ?? []).map((r: any) => (
                    <li key={r.doc_id} className="py-2">
                      <p className="flex items-center gap-2"><span className="code">{r.doc_number}</span><span className="text-muted">{fmtDate(r.doc_date)}</span>
                        {r.decision ? <Pill tone={r.decision === 'accepted' ? 'ok' : 'danger'}>{r.decision === 'accepted' ? tx('Accepted') : tx('Rejected')}</Pill> : <Pill tone="warn">{tx('Waiting for acceptance')}</Pill>}</p>
                      {r.decision && r.note && <p className="text-[12px] text-muted">{r.note}</p>}
                      {r.doc_status !== 'approved' && (isOwner || r.originator === user.id) && (
                        <form action={decideReceiptAcceptance} className="mt-1 flex flex-wrap gap-1"><input type="hidden" name="doc_id" value={r.doc_id} /><input type="hidden" name="mr_id" value={mr.id} />
                          <input name="note" defaultValue={r.note ?? ''} aria-label={tx('Note (required to reject)')} placeholder={tx('Note (required to reject)')} className="input !py-1 text-[12px]" />
                          <button name="decision" value="accepted" className="btn-gold !px-2 !py-1 text-[12px]">{tx('Accept')}</button>
                          <button name="decision" value="rejected" className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Reject')}</button></form>
                      )}
                    </li>))}
                </ul>
              </div>
            )}
          </section>
        )}
        {['draft', 'waiting', 'approved'].includes(mr.status) && <Suspense fallback={null}><Elsewhere mr={mr.id} /></Suspense>}
        {supplyHitRows.length > 0 && (
          <section className="card border-warn/40 p-4">
            <p className="text-[14px] font-semibold">{tx('Stock and duplicate check')}</p>
            <p className="text-[12px] text-muted">{tx('These lines have free stock, open requests or open orders. Each needs a reason before the requisition goes to approval.')}</p>
            <ul className="mt-2 divide-y divide-border/60 text-[13px]">
              {supplyHitRows.map(({ r, hits }) => (
                <li key={r.mr_line_id} className="py-2">
                  <p><span className="font-mono">{fmtNum(r.item_no)}</span> · <span className="code">{r.stock_code}</span> <span className="text-muted">{r.description}</span></p>
                  <p className="mt-0.5 text-[12px] text-warn">{hits.map((h) => `${({ own_stock: tx('Free in own warehouse'), central_stock: tx('Free in other warehouses'), open_mr: tx('Open requests'), open_po: tx('In transit / open order') } as Record<string, string>)[h.kind]} ${fmtNum(h.qty, 3)}`).join(' · ')}</p>
                  {draft ? (
                    <form action={setStockReason} className="mt-1 flex gap-1"><input type="hidden" name="id" value={r.mr_line_id} /><input type="hidden" name="mr_id" value={mr.id} />
                      <label className="sr-only" htmlFor={`scr-${r.mr_line_id}`}>{tx('Reason to keep buying')}</label>
                      <input id={`scr-${r.mr_line_id}`} name="stock_check_reason" defaultValue={r.stock_check_reason ?? ''} placeholder={tx('Reason to keep buying')} className={`input !py-1 text-[12px] ${r.stock_check_reason ? '' : 'border-warn/60'}`} />
                      <button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Save')}</button></form>
                  ) : <p className="mt-0.5 text-[12px]">{tx('Reason to keep buying')}: {r.stock_check_reason ?? '—'}</p>}
                </li>))}
            </ul>
          </section>
        )}
        <LessonsPanel kind="mr" id={mr.id} />
        <Reminders type="mr" id={mr.id} />
        </>}
      />
)}
    </div>
  );
}
