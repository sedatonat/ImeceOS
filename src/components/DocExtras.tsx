import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import DateField from '@/components/DateField';
import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import PoChangeLog from '@/components/PoChangeLog';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fmtDate, fmtDateTime, fmtNum, fmtMoney, STATUS, amountInput } from '@/lib/format';
import { SH_STATUS } from '@/app/app/shipments/meta';
import { displayName } from '@/lib/session';
import {
  uploadAttachment, removeAttachment, addMilestone, completeMilestone, removeMilestone,
  saveClassifications, changeNumber, uploadLines, quickEditLine, snapshotPoRevision, createRelease,
} from '@/app/app/document/actions';
import { addMilestoneTemplate, updateMilestone } from '@/app/app/document/milestone-actions';
import { MILESTONE_KINDS, MILESTONE_KIND_LABEL, MILESTONE_TEMPLATES, milestoneState, type MilestoneKind } from '@/lib/milestones';
import { todayIst } from '@/lib/day';
import DeleteButton from '@/components/DeleteButton';

const TAB: Record<string, string> = L({
  ana: 'Main', yukle: 'Upload item list', hizli: 'Quick edit', ekler: 'Attachments', sinif: 'Classification', numara: 'Change number', kilometre: 'Milestones', gecmis: 'History', siparis: 'Order lines', durum: 'Item status report',
  revizyon: 'Revisions', cekis: 'Blanket releases', sevkiyat: 'Shipments', envanter: 'Inventory', hareket: 'Warehouse transactions', odul: 'Item from MR (award)', paket: 'Packing list', takip: 'Expediting / VDR', sozlesme: 'Contract',
});
/** The tabs of a requisition or an order at this stage: what cannot be used now is left out, what is seldom needed stands under "More". */
export function docTabs(t: 'mr' | 'po', doc: { status: string; is_blanket?: boolean | null; blanket_id?: string | null }, cur: string): { tabs: [string, string][]; more: [string, string][] } {
  const draft = doc.status === 'draft', wide = !!doc.is_blanket;
  const first = t === 'mr' ? (draft ? ['ana', 'yukle', 'hizli', 'ekler'] : ['ana', 'siparis', 'durum', 'ekler'])
    : draft ? ['ana', 'odul', 'yukle', 'hizli', 'sozlesme', 'ekler'] : ['ana', ...(wide ? ['cekis'] : []), 'takip', 'sevkiyat', 'envanter', 'sozlesme', 'ekler'];
  const later = t === 'mr' ? ['sinif', 'numara', 'kilometre', 'gecmis'] : [...(draft ? ['takip'] : ['revizyon', 'hareket']), 'paket', 'sinif', 'numara', 'kilometre', 'gecmis'];
  const named = (k: string): [string, string] => [k, k === 'odul' && doc.blanket_id ? tx('Item from blanket') : TAB[k]];
  if (TAB[cur] && ![...first, ...later].includes(cur)) later.push(cur);   // reached by a link
  return { tabs: first.map(named), more: later.map(named) };
}

// Functions, not constants: tx() must run per request, and the keys must stay untranslated.
const catsMr = (): [string, string][] => [['general', tx('General attachments')], ['bid_tab', tx('Bid tab')], ['hard_copy', tx('Wet-signed approvals')], ['technical', tx('Technical specification / drawing')]];
const catsPo = (): [string, string][] => [['invoice', tx('Invoice & delivery note')], ['proforma', tx('Proforma invoice')], ['material_approval', tx('Material approval (MAS)')], ['bid_tab', tx('Bid tab')], ['hard_copy', tx('Wet-signed approvals')], ['agreement', tx('Contracts / addenda')], ['vendor_doc', tx('Vendor document (VDR)')], ['general', tx('General (other)')]];
const classes = (): [string, string, string][] => [
  ['cls_area_expediting', tx('Area expediting'), tx('Followed by the expediting team in the vendor’s area')],
  ['cls_expediting', tx('Expediting'), tx('Production and delivery are followed up')],
  ['cls_inspection', tx('Inspection'), tx('Pre-shipment inspection required; the shipment asks for an inspection / waiver record')],
  ['cls_sds', 'SDS', tx('Arrives with a safety data sheet; customs asks for the SDS')],
  ['cls_supplier_quality', tx('Vendor quality'), tx('Vendor quality plan and audit apply')],
];
const ops = (): Record<string, string> => ({ add: tx('Added'), edit: tx('Changed'), delete: tx('Deleted') });
const FIELDS = ['item_no', 'description', 'qty', 'unit', 'unit_price', 'est_unit_price', 'cost_code', 'wps_code', 'tag_no', 'drawing_no', 'manufacturer', 'supplier_part_no', 'deleted'];

const H = ({ t, id }: { t: string; id: string }) => (<><input type="hidden" name="doc_type" value={t} /><input type="hidden" name="doc_id" value={id} /></>);

export default async function DocExtras({ supabase, t, doc, tab, sp }: { supabase: SupabaseClient; t: 'mr' | 'po'; doc: any; tab: string; sp: Record<string, string | undefined> }) {
  const id = doc.id;
  const editable = doc.status === 'draft';
  const lineTable = t === 'mr' ? 'mr_lines' : 'po_lines';

  if (tab === 'yukle') {
    return (
      <section className="card m-4 sm:m-6 p-4">
        <p className="kicker">{tx('Upload item list (Excel)')}</p>
        <ol className="mt-2 list-decimal space-y-1 ps-5 text-[13px] text-muted">
          <li><a href={`/api/template/${t}`} className="text-gold underline">{tx('Download the template')}</a> {tx('(opens in Excel) or')} <a href={`/api/lines/${t}/${id}`} className="text-gold underline">{tx('download the current items')}</a>{tx(', and add to them.')}</li>
          <li>{tx('Pick a file, or copy rows from Excel and paste them below (the first row may be a header).')}</li>
          <li>{tx('All rows are validated; if there is an error none is loaded and the problem rows are listed.')}</li>
        </ol>
        <p className="mt-2 font-mono text-[11px]">{tx('Item no · Description · Quantity · Unit · Material type · Stock code · Cost code · WPS')} · {t === 'mr' ? tx('Est. unit price') : tx('Unit price')} · {tx('Currency · ROS · Tag · Drawing no · Manufacturer · Note')}</p>
        {editable ? (
          <form action={uploadLines} className="mt-3 grid gap-3">
            <H t={t} id={id} />
            <textarea name="text" rows={8} className="input font-mono text-[12px]" placeholder={tx('1\tCement CEM I 42.5 R')+'\t120\tTON\tpermanent\tRMYP0W5\t03-100\t03\t3200\tTRY\t2026-12-15'} />
            <div className="flex flex-wrap items-center gap-3">
              <input type="file" name="file" accept=".csv,.txt,.tsv" className="text-sm" />
              <label className="flex items-center gap-1.5 text-sm"><input type="radio" name="mode" value="replace" defaultChecked /> {tx('Replace current items')}</label>
              <label className="flex items-center gap-1.5 text-sm"><input type="radio" name="mode" value="append" /> {tx('Append to the end')}</label>
              <button className="btn-gold">{tx('Validate and upload')}</button>
            </div>
          </form>
        ) : <p className="mt-3 text-sm text-warn">{tx('The document is not a draft; open a revision to upload.')}</p>}
      </section>
    );
  }

  if (tab === 'hizli') {
    const { data: lines } = await supabase.from(`${lineTable}_r`).select('*').eq(`${t}_id`, id).eq('deleted', false).order('item_no');
    return (
      <section className="card m-4 sm:m-6 overflow-x-auto p-4">
        <p className="kicker">{tx('Quick edit')}</p>
        <p className="mt-1 text-[13px] text-muted">{tx('Every change is written to the history.')}{!editable && ` ${tx('The document is not a draft; view only.')}`}</p>
        <div className="mt-3 space-y-2">
          {(lines ?? []).map((l) => (
            <form key={l.id} action={quickEditLine} className="grid items-end gap-1.5 rounded-lg border border-border/60 p-2 text-[12px] sm:grid-cols-12">
              <H t={t} id={id} /><input type="hidden" name="id" value={l.id} />
              <span className="font-mono sm:col-span-1">{fmtNum(l.item_no, 0)}</span>
              <input name="description" defaultValue={l.description} className="input sm:col-span-3" disabled={!editable} />
              <input inputMode="decimal" name="qty" defaultValue={amountInput(l.qty, 6)} className="input" disabled={!editable} />
              <input name="unit" defaultValue={l.unit} className="input" disabled={!editable} />
              <input inputMode="decimal" name="unit_price" defaultValue={amountInput(t === 'po' ? l.unit_price : l.est_unit_price, 6)} placeholder={tx('price')} className="input" disabled={!editable} />
              <input name="cost_code" defaultValue={l.cost_code ?? ''} placeholder={tx('cost')} className="input" disabled={!editable} />
              <input name="wps_code" defaultValue={l.wps_code ?? ''} placeholder="WPS" className="input" disabled={!editable} />
              <input name="tag_no" defaultValue={l.tag_no ?? ''} placeholder={tx('tag (item)')} className="input" disabled={!editable} />
              <input name="manufacturer" defaultValue={l.manufacturer ?? ''} placeholder={tx('manufacturer')} className="input" disabled={!editable} />
              {editable && <button className="btn-ghost !px-2 !py-1">{tx('Save')}</button>}
            </form>
          ))}
        </div>
      </section>
    );
  }

  if (tab === 'ekler') {
    const CATS = t === 'mr' ? catsMr() : catsPo();
    const { data: files } = await supabase.from('attachments').select('*').eq('doc_type', t).eq('doc_id', id).order('created_at', { ascending: false });
    return (
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <p className="kicker">{tx('Attachments')} · {files?.length ?? 0}</p>
          {CATS.map(([c, l]) => {
            const fs = (files ?? []).filter((x) => x.category === c);
            if (!fs.length) return null;
            return (
              <div key={c} className="mt-3">
                <p className="text-[12px] text-muted">{l}</p>
                <ul className="divide-y divide-border/60 text-sm">
                  {fs.map((x) => (
                    <li key={x.id} className="flex items-center gap-2 py-2">
                      <a href={`/api/file/${x.id}`} className="flex-1 text-gold hover:underline">{x.file_name}</a>
                      <span className="text-[11px] text-muted">{fmtNum((x.size_bytes ?? 0) / 1024, 0)} KB · {fmtDateTime(x.created_at)}</span>
                      <form action={removeAttachment}><H t={t} id={id} /><input type="hidden" name="id" value={x.id} /><DeleteButton what={x.file_name} className="text-[12px] text-danger">{tx('Delete')}</DeleteButton></form>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {!files?.length && <p className="mt-3 text-sm text-muted">{tx('No attachments yet.')}</p>}
        </section>
        <section className="card p-4">
          <p className="kicker">{tx('Add file')}</p>
          <form action={uploadAttachment} className="mt-3 grid gap-2">
            <H t={t} id={id} />
            <select name="category" className="input">{CATS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>
            <input type="file" name="file" required className="text-sm" />
            <button className="btn-gold">{tx('Upload')}</button>
            <p className="text-[11px] text-muted">{tx('Up to 10 MB. Files are kept in private storage; the link is valid for 60 seconds.')}</p>
          </form>
        </section>
      </div>
    );
  }

  if (tab === 'sinif') {
    return (
      <section className="card m-4 sm:m-6 p-4">
        <p className="kicker">{tx('Order classifications')}</p>
        <form action={saveClassifications} className="mt-3 grid gap-2">
          <H t={t} id={id} />
          {classes().map(([k, l, d]) => (
            <label key={k} className="flex items-start gap-3 rounded-lg border border-border/60 p-3 text-sm">
              <input type="checkbox" name={k} defaultChecked={!!doc[k]} className="mt-1 accent-[#c9a227]" />
              <span><span className="font-medium">{l}</span><span className="block text-[12px] text-muted">{d}</span></span>
            </label>
          ))}
          <div><button className="btn-gold">{tx('Save')}</button></div>
        </form>
      </section>
    );
  }

  if (tab === 'numara') {
    return (
      <section className="card m-4 sm:m-6 max-w-xl p-4">
        <p className="kicker">{tx('Change number')}</p>
        <p className="mt-1 text-sm">{tx('Current:')} <span className="font-mono text-gold">{doc.number}</span></p>
        <form action={changeNumber} className="mt-3 grid gap-2 sm:grid-cols-3">
          <H t={t} id={id} />
          {t === 'mr' ? (<>
            <div><label className="label">{tx('Type of document')}</label><select name="mr_type" defaultValue={doc.mr_type} className="input"><option>MR</option><option>SR</option><option>SC</option><option>EQ</option></select></div>
            <div><label className="label">{tx('Division')}</label><input name="division" defaultValue={doc.division} className="input" /></div>
            <div><label className="label">{tx('Commodity')}</label><input name="commodity" defaultValue={doc.commodity} className="input" /></div>
          </>) : (<>
            <div className="sm:col-span-3"><label className="label">{tx('New number')}</label><input name="number" defaultValue={doc.number} className="input font-mono" /></div>
            <div><label className="label">{tx('Division')}</label><input name="division" defaultValue={doc.division ?? ''} className="input" /></div>
            <div><label className="label">{tx('Commodity')}</label><input name="commodity" defaultValue={doc.commodity ?? ''} className="input" /></div>
          </>)}
          <div className="sm:col-span-3"><button className="btn-gold">{tx('Change the number')}</button><span className="ms-3 text-[12px] text-muted">{tx('The change is written to the audit trail.')}</span></div>
        </form>
      </section>
    );
  }

  if (tab === 'kilometre') {
    const today = todayIst();
    const [{ data: ms }, { data: ppl }, { data: rl }] = await Promise.all([
      supabase.from('milestones').select('*').eq('doc_type', t).eq('doc_id', id).order('planned_date'),
      supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name'),
      t === 'po' ? supabase.from('po_lines_r').select('ros_date, deleted').eq('po_id', id).not('ros_date', 'is', null) : Promise.resolve({ data: [] as any[] }),
    ]);
    const mayPlan = (await canWrite(supabase, ['milestones']))('milestones');
    // ROS of the order = earliest ROS of its live lines; a forecast after it puts the milestone at risk.
    const ros = ((rl ?? []) as any[]).filter((l) => !l.deleted).map((l) => l.ros_date as string).sort()[0] ?? null;
    const who = (u?: string | null) => { const p = (ppl ?? []).find((x: any) => x.id === u); return p ? displayName(p) : '—'; };
    const KIND = (k?: string | null) => (k ? tx(MILESTONE_KIND_LABEL[k as MilestoneKind] ?? k) : '—');
    const ST: Record<string, [string, string]> = { done: ['border-ok/50 text-ok', tx('Milestone done')], late: ['border-danger/50 text-danger', tx('Delayed')], at_risk: ['border-warn/50 text-warn', tx('After ROS')], ok: ['border-border text-muted', tx('Still waiting')] };
    const People = ({ name, value }: { name: string; value?: string | null }) => <select name={name} defaultValue={value ?? ''} className="input !py-1 text-[12px]"><option value="">{tx('Responsible')}…</option>{(ppl ?? []).map((p: any) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select>;
    return (
      <May write={mayPlan}>
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card overflow-x-auto p-4 lg:col-span-2">
          <p className="kicker">{tx('Milestones')}{ros ? ` · ROS ${fmtDate(ros)}` : ''}</p>
          <table className="tbl mt-3"><thead><tr><th>{tx('Title')}</th><th>{tx('Milestone type')}</th><th>{tx('Original commitment date')}</th><th>{tx('Plan')}</th><th>{tx('Expected date')}</th><th>{tx('Actual date')}</th><th>{tx('Responsible')}</th><th>{tx('Status')}</th><th /></tr></thead>
            <tbody>{(ms ?? []).map((m: any) => {
              const st = milestoneState(m, today, ros);
              return (
                <tr key={m.id}>
                  <td>{m.title}<span className="block text-[11px] text-muted">{m.notes}</span></td>
                  <td className="text-[12px]">{KIND(m.kind)}</td>
                  <td className="text-[12px] text-muted">{fmtDate(m.baseline_date)}</td>
                  <td>{fmtDate(m.planned_date)}</td>
                  <td>{m.actual_date ? fmtDate(m.forecast_date) : (
                    <form action={updateMilestone} className="flex items-center gap-1"><H t={t} id={id} /><input type="hidden" name="id" value={m.id} /><input type="hidden" name="kind" value={m.kind ?? ''} /><input type="hidden" name="owner" value={m.owner ?? ''} />
                      <DateField name="forecast_date" defaultValue={m.forecast_date ?? ''} className="input !w-36 !py-1 text-[12px]" /><button className="text-[12px] text-gold">{tx('Save')}</button></form>)}</td>
                  <td>{fmtDate(m.actual_date)}</td>
                  <td className="text-[12px]">{m.actual_date ? who(m.owner) : (
                    <form action={updateMilestone} className="flex items-center gap-1"><H t={t} id={id} /><input type="hidden" name="id" value={m.id} /><input type="hidden" name="kind" value={m.kind ?? ''} /><input type="hidden" name="forecast_date" value={m.forecast_date ?? ''} />
                      <People name="owner" value={m.owner} /><button className="text-[12px] text-gold">{tx('Save')}</button></form>)}</td>
                  <td><span className={`pill ${ST[st][0]}`}>{ST[st][1]}</span></td>
                  <td className="whitespace-nowrap">
                    {!m.actual_date && <form action={completeMilestone} className="inline"><H t={t} id={id} /><input type="hidden" name="id" value={m.id} /><button className="text-[12px] text-ok">{tx('Mark complete')}</button></form>}
                    <form action={removeMilestone} className="ms-2 inline"><H t={t} id={id} /><input type="hidden" name="id" value={m.id} /><DeleteButton what={m.title} className="text-[12px] text-danger">{tx('Delete')}</DeleteButton></form>
                  </td>
                </tr>);
            })}</tbody></table>
          {!ms?.length && <p className="mt-3 text-sm text-muted">{tx('No milestones. E.g. drawing approval, production start, FAT, dispatch.')}</p>}
          <p className="mt-2 text-[11px] text-muted">{tx('The original commitment date is kept when the plan changes; only users with the rebaseline permission can change it.')}</p>
        </section>
        <div className="space-y-4">
          <section className="card p-4">
            <p className="kicker">{tx('Add')}</p>
            <form action={addMilestone} className="mt-3 grid gap-2"><H t={t} id={id} />
              <input name="title" required placeholder={tx('e.g. Factory acceptance test (FAT)')} className="input" />
              <select name="kind" defaultValue="" className="input"><option value="">{tx('Milestone type')}…</option>{MILESTONE_KINDS.map((k) => <option key={k} value={k}>{KIND(k)}</option>)}</select>
              <label className="text-[11px] text-muted">{tx('Plan')}<DateField name="planned_date" className="input" /></label>
              <label className="text-[11px] text-muted">{tx('Expected date')}<DateField name="forecast_date" className="input" /></label>
              <People name="owner" />
              <textarea name="notes" placeholder={tx('Note')} className="input" />
              <button className="btn-gold">{tx('+ Milestone')}</button>
            </form>
          </section>
          <section className="card p-4">
            <p className="kicker">{tx('Add from template')}</p>
            <form action={addMilestoneTemplate} className="mt-3 grid gap-2"><H t={t} id={id} />
              <select name="template" className="input">{Object.entries(MILESTONE_TEMPLATES).map(([k, v]) => <option key={k} value={k}>{tx(v.label)} · {v.steps.map((x) => KIND(x.kind)).join(', ')}</option>)}</select>
              <People name="owner" />
              <p className="text-[11px] text-muted">{tx('Planned dates count back from the order delivery date; types already added are skipped.')}</p>
              <button className="btn-ghost">{tx('Add from template')}</button>
            </form>
          </section>
        </div>
      </div>
      </May>
    );
  }

  if (tab === 'gecmis') {
    const v = sp.gecmis ?? 'tum';
    let q = supabase.from('line_history').select('*').eq('doc_type', t).eq('doc_id', id).order('at', { ascending: false }).limit(300);
    if (['add', 'edit', 'delete'].includes(v)) q = q.eq('op', v);
    if (v === 'satir' && sp.satir) q = q.eq('line_id', sp.satir);
    if (v === 'rev') {
      const { data: cur } = await supabase.from(lineTable).select('id').eq(`${t}_id`, id).eq('rev', doc.rev ?? 0);
      q = q.in('line_id', (cur ?? []).map((x: any) => x.id).concat(['00000000-0000-0000-0000-000000000000']));
    }
    const [{ data: hist }, { data: people }, { data: lines }] = await Promise.all([
      q, supabase.from('profiles').select('id, first_name, last_name, email'),
      supabase.from(lineTable).select('id, item_no, description').eq(`${t}_id`, id).order('item_no'),
    ]);
    const who = (u?: string) => { const p = (people ?? []).find((x) => x.id === u); return p ? displayName(p) : '—'; };
    const views: [string, string][] = [['rev', tx('Current revision history')], ['tum', tx('All revisions, cumulative')], ['add', tx('Added lines')], ['edit', tx('Changed lines')], ['delete', tx('Deleted lines')], ['satir', tx('Line history')]];
    const base = t === 'mr' ? `/app/requisitions/${id}` : `/app/orders/${id}`;
    return (
      <section className="card m-4 sm:m-6 p-4">
        <div className="flex flex-wrap gap-1.5">
          {views.map(([k, l]) => <Link key={k} href={`${base}?sekme=gecmis&gecmis=${k}`} className={`rounded-lg border px-3 py-1 text-[12px] ${v === k ? 'border-gold text-gold' : 'border-border text-muted'}`}>{l}</Link>)}
        </div>
        {v === 'satir' && (
          <form className="mt-3 flex gap-2"><input type="hidden" name="sekme" value="gecmis" /><input type="hidden" name="gecmis" value="satir" />
            <select name="satir" defaultValue={sp.satir} className="input max-w-md">{(lines ?? []).map((l) => <option key={l.id} value={l.id}>{fmtNum(l.item_no, 0)} · {l.description}</option>)}</select>
            <button className="btn-ghost">{tx('Show')}</button></form>
        )}
        <div className="overflow-x-auto"><table className="tbl mt-3"><thead><tr><th>{tx('Date and time')}</th><th>{tx('Person')}</th><th>{tx('Action')}</th><th>{tx('Row')}</th><th>{tx('Changed fields')}</th></tr></thead>
          <tbody>{(hist ?? []).map((h) => {
            const a = h.after ?? {}, b = h.before ?? {};
            const changed = h.op === 'edit' ? FIELDS.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])) : [];
            return (
              <tr key={h.id}>
                <td className="whitespace-nowrap text-[12px]">{fmtDateTime(h.at)}</td><td className="text-[12px]">{who(h.actor)}</td>
                <td><span className={`pill ${h.op === 'delete' ? 'border-danger/50 text-danger' : h.op === 'add' ? 'border-ok/50 text-ok' : 'border-warn/50 text-warn'}`}>{ops()[h.op] ?? h.op}</span></td>
                <td className="text-[12px]"><span className="font-mono">{fmtNum((a.item_no ?? b.item_no), 0)}</span> {a.description ?? b.description}</td>
                <td className="text-[12px]">{changed.map((k) => <span key={k} className="me-2 inline-block"><span className="text-muted">{k}:</span> <span className="line-through opacity-60">{String(b[k] ?? '—')}</span> → {String(a[k] ?? '—')}</span>)}</td>
              </tr>);
          })}</tbody></table></div>
        {!hist?.length && <p className="mt-3 text-sm text-muted">{tx('No records.')}</p>}
      </section>
    );
  }

  if (tab === 'siparis' && t === 'mr') {
    const { data: rows } = await supabase.from('po_lines_r').select('id, item_no, description, qty, unit, unit_price, po_id, po(number, status, vendors(name)), mr_lines!inner(mr_id, item_no)').eq('mr_lines.mr_id', id);
    return (
      <section className="card m-4 sm:m-6 p-4">
        <p className="kicker">{tx('Order lines opened from this requisition')}</p>
        <div className="overflow-x-auto"><table className="tbl mt-3"><thead><tr><th>{tx('Requisition #')}</th><th>{tx('Order')}</th><th>{tx('Vendor')}</th><th>{tx('Item description')}</th><th className="text-end">{tx('Qty')}</th><th className="text-end">{tx('Price')}</th></tr></thead>
          <tbody>{(rows ?? []).map((r: any) => (
            <tr key={r.id}><td className="font-mono">{fmtNum(r.mr_lines?.item_no, 0)}</td><td><Link href={`/app/orders/${r.po_id}`} className="text-gold">{r.po?.number}</Link></td><td>{r.po?.vendors?.name ?? '—'}</td><td>{r.description}</td><td className="text-end">{fmtNum(r.qty, 3)} {r.unit}</td><td className="text-end">{fmtMoney(r.unit_price, 4)}</td></tr>
          ))}</tbody></table></div>
        {!rows?.length && <p className="mt-3 text-sm text-muted">{tx('No orders yet.')}</p>}
      </section>
    );
  }

  if (tab === 'revizyon' && t === 'po') {
    const may = await canWrite(supabase, ['po_revisions']);
    const { data: revs } = await supabase.from('po_revisions').select('*').eq('po_id', id).order('rev', { ascending: false });
    return (
      <section className="card m-4 sm:m-6 p-4">
        <div className="flex items-center justify-between"><p className="kicker">{tx('Revisions · current Rev {rev}', { rev: doc.rev })}</p>
          {doc.status === 'approved' && <May write={may('po_revisions')} hide><form action={snapshotPoRevision} className="flex gap-2"><H t={t} id={id} /><input name="reason" required placeholder={tx('Reason for the revision')} className="input !py-1" /><button className="btn-ghost">{tx('Open revision (Rev {rev})', { rev: doc.rev + 1 })}</button></form></May>}</div>
        <div className="overflow-x-auto"><table className="tbl mt-3"><thead><tr><th>Rev</th><th>{tx('Date')}</th><th className="text-end">{tx('Row')}</th><th className="text-end">{tx('Net amount')}</th><th>{tx('Status')}</th></tr></thead>
          <tbody>{(revs ?? []).map((r) => {
            const ls = (r.snapshot?.lines ?? []).filter((l: any) => !l.deleted);
            return <tr key={r.id}><td className="font-mono">{r.rev}</td><td>{fmtDateTime(r.created_at)}</td><td className="text-end">{ls.length}</td><td className="text-end">{fmtMoney(ls.reduce((s: number, l: any) => s + Number(l.qty) * Number(l.unit_price), 0))} {r.snapshot?.po?.currency}</td><td>{STATUS[r.snapshot?.po?.status]?.label ?? r.snapshot?.po?.status}</td></tr>;
          })}</tbody></table></div>
        {!revs?.length && <p className="mt-3 text-sm text-muted">{tx('No earlier revision. On an approved order “Open revision” keeps the current state.')}</p>}
        <PoChangeLog supabase={supabase} poId={id} current={doc} />
      </section>
    );
  }

  if (tab === 'cekis' && t === 'po') {
    const { data: rel } = await supabase.from('po').select('id, number, title, status, created_at').eq('blanket_id', id).order('created_at');
    return (
      <section className="card m-4 sm:m-6 p-4">
        <div className="flex items-center justify-between"><p className="kicker">{tx('Blanket order releases')}</p>
          {doc.is_blanket && <form action={createRelease}><H t={t} id={id} /><button className="btn-gold">{tx('+ New release')}</button></form>}</div>
        {!doc.is_blanket && <p className="mt-3 text-sm text-muted">{tx('This order is not a blanket order.')}</p>}
        <ul className="mt-3 divide-y divide-border/60 text-sm">{(rel ?? []).map((r) => <li key={r.id} className="flex gap-3 py-2"><Link href={`/app/orders/${r.id}`} className="font-mono text-gold">{r.number}</Link><span className="flex-1">{r.title}</span><span className="text-muted">{STATUS[r.status]?.label ?? r.status}</span></li>)}</ul>
      </section>
    );
  }

  if (tab === 'sevkiyat' && t === 'po') {
    const { data: sh } = await supabase.from('shipments').select('id, scn, description, status, gross_weight, voyages(name)').eq('po_id', id).order('seq');
    return (
      <section className="card m-4 sm:m-6 p-4">
        <div className="flex items-center justify-between"><p className="kicker">{tx('Shipments')}</p><Link href={`/app/shipments?po=${id}`} className="btn-ghost">{tx('+ Open shipment')}</Link></div>
        <div className="overflow-x-auto"><table className="tbl mt-3"><thead><tr><th>SCN</th><th>{tx('Item description')}</th><th>{tx('Status')}</th><th>{tx('Voyage')}</th><th className="text-end">{tx('Gross kg')}</th></tr></thead>
          <tbody>{(sh ?? []).map((s: any) => <tr key={s.id}><td><Link href={`/app/shipments/${s.id}`} className="font-mono text-gold">{s.scn}</Link></td><td>{s.description}</td><td>{SH_STATUS[s.status] ?? s.status}</td><td>{s.voyages?.name ?? '—'}</td><td className="text-end">{fmtNum(s.gross_weight)}</td></tr>)}</tbody></table></div>
        {!sh?.length && <p className="mt-3 text-sm text-muted">{tx('No shipments.')}</p>}
      </section>
    );
  }

  if (tab === 'envanter' && t === 'po') {
    const { data: inv } = await supabase.from('inventory_summary').select('*').eq('po_id', id).order('inv_no');
    return (
      <section className="card m-4 sm:m-6 overflow-x-auto p-4">
        <p className="kicker">{tx('Inventory items (automatic from order lines)')}</p>
        <table className="tbl mt-3"><thead><tr><th>{tx('Inv. no')}</th><th>{tx('Item description')}</th><th className="text-end">{tx('Order')}</th><th className="text-end">{tx('Received qty')}</th><th className="text-end">{tx('Issued qty')}</th><th className="text-end">{tx('Custody')}</th><th className="text-end">{tx('Returned')}</th><th className="text-end">{tx('In warehouse')}</th></tr></thead>
          <tbody>{(inv ?? []).map((i: any) => <tr key={i.id}><td className="font-mono">{i.inv_no}</td><td>{i.description}</td><td className="text-end">{fmtNum(i.qty, 3)} {i.unit}</td><td className="text-end">{fmtNum(i.received, 3)}</td><td className="text-end">{fmtNum(i.withdrawn, 3)}</td><td className="text-end">{fmtNum(i.debited, 3)}</td><td className="text-end">{fmtNum(i.returned, 3)}</td><td className="text-end font-medium">{fmtNum(i.in_stock, 3)}</td></tr>)}</tbody></table>
      </section>
    );
  }

  if (tab === 'hareket' && t === 'po') {
    const { data: mv } = await supabase.from('stock_moves').select('id, qty, created_at, inventory_items!inner(po_id, description, inv_no), stock_docs(id, number, doc_type, doc_date), warehouses(code)').eq('inventory_items.po_id', id).order('created_at', { ascending: false });
    return (
      <section className="card m-4 sm:m-6 p-4">
        <p className="kicker">{tx('Warehouse transactions')}</p>
        <div className="overflow-x-auto"><table className="tbl mt-3"><thead><tr><th>{tx('Warehouse document')}</th><th>{tx('Type of document')}</th><th>{tx('Date')}</th><th>{tx('Stock item')}</th><th>{tx('Warehouse')}</th><th className="text-end">{tx('Qty')}</th></tr></thead>
          <tbody>{(mv ?? []).map((m: any) => <tr key={m.id}><td><Link href={`/app/warehouse/${m.stock_docs?.id}`} className="font-mono text-gold">{m.stock_docs?.number}</Link></td><td>{m.stock_docs?.doc_type}</td><td>{fmtDate(m.stock_docs?.doc_date)}</td><td>{m.inventory_items?.inv_no} · {m.inventory_items?.description}</td><td>{m.warehouses?.code}</td><td className={`text-end ${Number(m.qty) < 0 ? 'text-danger' : 'text-ok'}`}>{fmtNum(m.qty, 3)}</td></tr>)}</tbody></table></div>
        {!mv?.length && <p className="mt-3 text-sm text-muted">{tx('No transactions.')}</p>}
      </section>
    );
  }
  if (tab === 'takip' && t === 'po') {
    const may = await canWrite(supabase, ['expediting_log:create', 'vdr_items']);
    const { addExpLog, addVdr, updateVdr } = await import('@/app/app/expediting/actions');
    const [{ data: log }, { data: vdr }] = await Promise.all([
      supabase.from('expediting_log').select('*').eq('po_id', id).order('created_at', { ascending: false }),
      supabase.from('vdr_items').select('*').eq('po_id', id).order('code'),
    ]);
    const today = todayIst();
    return (
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
        <section className="card p-4">
          <p className="kicker">{tx('Expediting log · all contact with the vendor')}</p>
          <May write={may('expediting_log:create')} hide><form action={addExpLog} className="mt-2 grid gap-2 sm:grid-cols-4"><input type="hidden" name="po_id" value={id} />
            <select name="kind" className="input"><option value="call">{tx('Phone')}</option><option value="email">{tx('Email')}</option><option value="visit">{tx('Factory visit')}</option><option value="note">{tx('Note')}</option></select>
            <select name="risk" className="input"><option value="">{tx('No risk')}</option><option value="low">{tx('Low')}</option><option value="medium">{tx('Medium')}</option><option value="high">{tx('High (ROS at risk)')}</option></select>
            <DateField name="next_action_date" title={tx('Next follow-up')} className="input" />
            <button className="btn-ghost">{tx('Save')}</button>
            <textarea name="body" required rows={2} placeholder={tx('Summary of the contact, production status, new ETA…')} className="input sm:col-span-4" /></form></May>
          <ul className="mt-3 space-y-2 text-sm">{(log ?? []).map((l: any) => <li key={l.id} className="rounded-lg bg-surface-2/60 p-2"><p className="text-[11px] text-muted">{fmtDateTime(l.created_at)} · {({ call: tx('Phone'), email: tx('Email'), visit: tx('Factory visit'), note: tx('Note') } as Record<string, string>)[l.kind] ?? l.kind}{l.risk ? ` · ${tx('risk')} ${({ high: tx('High'), medium: tx('Medium'), low: tx('Low') } as Record<string, string>)[l.risk] ?? l.risk}` : ''}{l.next_action_date ? ` · ${tx('Next follow-up')} ${fmtDate(l.next_action_date)}` : ''}</p><p>{l.body}</p></li>)}</ul>
        </section>
        <section className="card overflow-x-auto p-4">
          <p className="kicker">{tx('Vendor document list (VDR)')}</p>
          <May write={may('vdr_items')}>
          <form action={addVdr} className="mt-2 flex flex-wrap gap-2"><input type="hidden" name="po_id" value={id} />
            <select name="set" className="input !w-48"><option value="">{tx('Single document')}</option><option value="equipment">{tx('Set: equipment')}</option><option value="material">{tx('Set: material')}</option><option value="service">{tx('Set: service / subcontractor')}</option></select>
            <input name="code" placeholder={tx('Code')} className="input !w-20" /><input name="title" placeholder={tx('Title')} className="input !w-44" /><DateField name="due_date" className="input !w-36" /><button className="btn-ghost">{tx('Add')}</button></form>
          <div className="overflow-x-auto"><table className="tbl mt-2"><thead><tr><th>{tx('Code')}</th><th>{tx('Vendor document name')}</th><th>{tx('Target date')}</th><th>{tx('Submitted')}</th><th>Rev</th><th>{tx('Review status')}</th><th /></tr></thead>
            <tbody>{(vdr ?? []).map((v: any) => (
              <tr key={v.id} className={!v.submitted_date && v.due_date && v.due_date < today ? 'text-danger' : ''}>
                <td className="font-mono">{v.code}</td><td>{v.title}</td><td>{fmtDate(v.due_date)}</td>
                <td><DateField form={'v' + v.id} name="submitted_date" defaultValue={v.submitted_date ?? ''} className="input !w-32 !py-0.5" /></td>
                <td><input form={'v' + v.id} name="rev" defaultValue={v.rev ?? ''} className="input !w-12 !py-0.5" /></td>
                <td><select form={'v' + v.id} name="review_code" defaultValue={v.review_code ?? ''} className="input !w-36 !py-0.5"><option value="">—</option><option value="A">{tx('A · approved')}</option><option value="B">{tx('B · approved with comments')}</option><option value="C">{tx('C · rejected, resubmit')}</option><option value="D">{tx('D · for information')}</option></select></td>
                <td><form id={'v' + v.id} action={updateVdr}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="po_id" value={id} /><button className="text-[12px] text-gold">{tx('Save')}</button></form></td>
              </tr>))}</tbody></table></div>
          </May>
          {!vdr?.length && <p className="mt-2 text-sm text-muted">{tx('No expected documents defined.')}</p>}
        </section>
      </div>
    );
  }

  if (tab === 'durum' && t === 'mr') {
    const { data: ls } = await supabase.from('mr_lines_r').select('id, item_no, rev, description, qty, unit, deleted, ros_date').eq('mr_id', id).order('item_no');
    const lineIds = (ls ?? []).map((l: any) => l.id);
    const [{ data: rl }, { data: pl }] = lineIds.length ? await Promise.all([
      supabase.from('rfq_lines').select('mr_line_id, qty, rfq(number, status)').in('mr_line_id', lineIds),
      supabase.from('po_lines_r').select('id, mr_line_id, qty, deleted, po(number, status)').in('mr_line_id', lineIds),
    ]) : [{ data: [] as any[] }, { data: [] as any[] }];
    const ids = (pl ?? []).map((x: any) => x.id);
    const { data: inv } = ids.length ? await supabase.from('inventory_summary').select('po_line_id, received, withdrawn').in('po_line_id', ids) : { data: [] as any[] };
    return (
      <section className="card m-4 sm:m-6 overflow-x-auto p-4">
        <div className="flex items-center"><p className="kicker flex-1">{tx('Item status report · requisition → RFQ → order → warehouse')}</p><a href={`/api/lines/durum/${id}`} className="text-[12px] text-gold">⤓ Excel</a></div>
        <table className="tbl mt-3"><thead><tr><th>#</th><th>Rev</th><th>{tx('Item description')}</th><th className="text-end">{tx('Requisitioned')}</th><th>RFQ</th><th className="text-end">{tx('Ordered')}</th><th>{tx('Order(s)')}</th><th className="text-end">{tx('Received into warehouse')}</th><th className="text-end">{tx('Issued qty')}</th><th className="text-end">{tx('Remaining (awaiting order)')}</th><th>ROS</th><th>{tx('Status')}</th></tr></thead>
          <tbody>{(ls ?? []).map((l: any) => {
            const r = (rl ?? []).filter((x: any) => x.mr_line_id === l.id);
            const p = (pl ?? []).filter((x: any) => x.mr_line_id === l.id && !x.deleted);
            const ord = p.reduce((a: number, x: any) => a + Number(x.qty), 0);
            const rec = (inv ?? []).filter((x: any) => p.some((y: any) => y.id === x.po_line_id)).reduce((a: number, x: any) => a + Number(x.received), 0);
            const wd = (inv ?? []).filter((x: any) => p.some((y: any) => y.id === x.po_line_id)).reduce((a: number, x: any) => a + Number(x.withdrawn), 0);
            const rem = l.deleted ? 0 : Number(l.qty) - ord;
            const st = l.deleted ? tx('Deleted') : rec >= Number(l.qty) ? tx('Received in full') : rec > 0 ? tx('Partly received') : ord >= Number(l.qty) ? tx('On order') : ord > 0 ? tx('Partly ordered') : r.length ? tx('Out for quotation') : tx('Awaiting order');
            return <tr key={l.id} className={l.deleted ? 'line-through opacity-60' : ''}><td className="font-mono">{fmtNum(l.item_no, 0)}</td><td>{l.rev}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)} {l.unit}</td>
              <td className="text-[11px]">{r.map((x: any) => x.rfq?.number).join(', ') || '—'}</td><td className="text-end">{fmtNum(ord, 3)}</td><td className="text-[11px]">{p.map((x: any) => x.po?.number).join(', ') || '—'}</td>
              <td className="text-end">{fmtNum(rec, 3)}</td><td className="text-end">{fmtNum(wd, 3)}</td><td className={`text-end ${rem > 0 ? 'text-warn' : ''}`}>{fmtNum(rem, 3)}</td><td>{fmtDate(l.ros_date)}</td><td className="text-[12px]">{st}</td></tr>;
          })}</tbody></table>
      </section>
    );
  }
  return null;
}
