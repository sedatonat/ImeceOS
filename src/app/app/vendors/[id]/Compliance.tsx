import { needsOther } from '@/lib/approval';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Pill, Select } from '@/components/ui';
import DateField from '@/components/DateField';
import { fmtDate } from '@/lib/format';
import { DOC_KINDS, DOC_SCOPES, newestDocs, warnOn } from '@/lib/vendor-docs';
import { PREQUAL_CHECKS, PREQUAL_RESULTS, DEFAULT_CHECKS, prequalSuggestion } from '@/lib/prequal';
import { addVendorDoc, verifyVendorDoc, removeVendorDoc, startPrequal, savePrequalChecks, decidePrequal, savePrequalPolicy } from '../compliance-actions';
import { tx } from '@/lib/tx';
import { numberInput } from '@/lib/number';
import DeleteButton from '@/components/DeleteButton';

const kindLabel = (k: string) => DOC_KINDS.find((x) => x[0] === k)?.[1] ?? k;

/** Vendor documents (W3-07): NDA, code of conduct, certificates… with scope and validity. */
export async function VendorDocuments({ supabase, vendorId, today }: { supabase: SupabaseClient; vendorId: string; today: string }) {
  const [{ data: docs }, { data: files }, { data: projects }, { data: rfqs }] = await Promise.all([
    supabase.from('vendor_documents').select('*').eq('vendor_id', vendorId).order('valid_until', { ascending: true, nullsFirst: false }),
    supabase.from('attachments').select('id, doc_id, file_name').eq('doc_type', 'vendor_document'),
    supabase.from('projects').select('id, job_no, name').order('job_no').limit(200),
    supabase.from('rfq_vendors').select('rfq_id, rfq(number, title)').eq('vendor_id', vendorId),
  ]);
  const F = new Map((files ?? []).map((a: any) => [a.doc_id, a]));
  const pName = (id: string) => (projects ?? []).find((p: any) => p.id === id)?.job_no ?? '';
  const rName = (id: string) => ((rfqs ?? []).find((r: any) => r.rfq_id === id) as any)?.rfq?.number ?? '';
  const { now, earlier } = newestDocs((docs ?? []) as any[]);
  // Only the paper that counts gets a colour: an earlier one has done its work.
  const list = (rows: any[], old = false) => (
    <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Type')}</th><th>{tx('Scope')}</th><th>{tx('Number')}</th><th>{tx('Valid until')}</th><th>{tx('Verified')}</th><th /></tr></thead>
      <tbody>{rows.map((d) => {
        const expired = !old && d.valid_until && d.valid_until < today, near = !old && !expired && d.valid_until && warnOn(d)! <= today, file: any = F.get(d.id);
        return (
          <tr key={d.id}>
            <td>{kindLabel(d.kind)}{file && <a href={`/api/file/${file.id}`} className="ms-2 text-[12px] text-gold">{tx('File ↗')}</a>}</td>
            <td className="text-[12px]">{DOC_SCOPES.find((x) => x[0] === d.scope)?.[1]}{d.project_id ? ` · ${pName(d.project_id)}` : ''}{d.rfq_id ? ` · ${rName(d.rfq_id)}` : ''}</td>
            <td className="text-[12px]">{d.number ?? '—'}{d.issuer ? ` · ${d.issuer}` : ''}</td>
            <td className="text-[12px]">{d.valid_until ? fmtDate(d.valid_until) : tx('Open-ended')}{expired && <span className="ms-2"><Pill tone="danger">{tx('Expired')}</Pill></span>}{near && <span className="ms-2"><Pill tone="warn">{tx('Ending soon')}</Pill></span>}</td>
            <td className="text-[12px]">{d.verified_at ? fmtDate(d.verified_at) : <form action={verifyVendorDoc}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="vendor_id" value={vendorId} /><button className="text-gold">{tx('Mark verified')}</button></form>}</td>
            <td><form action={removeVendorDoc}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="vendor_id" value={vendorId} /><DeleteButton what={kindLabel(d.kind)} className="text-[12px] text-muted hover:text-danger">{tx('Remove')}</DeleteButton></form></td>
          </tr>);
      })}</tbody></table></div>);
  return (
    <section className="card overflow-x-auto p-3">
      <p className="mb-2 font-semibold">{tx('Vendor documents')}</p>
      {now.length > 0 && list(now)}
      {earlier.length > 0 && <details className="mt-2"><summary className="cursor-pointer text-[12px] text-gold">{tx('Earlier papers ({n})', { n: earlier.length })}</summary><div className="mt-2">{list(earlier, true)}</div></details>}
      {!docs?.length && <p className="text-[12px] text-muted">{tx('No documents yet.')}</p>}
      <form action={addVendorDoc} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-4">
        <input type="hidden" name="vendor_id" value={vendorId} />
        <label className="text-[11px] text-muted">{tx('Type')}<select name="kind" className="input mt-1" required>{DOC_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-[11px] text-muted">{tx('Scope')}<select name="scope" className="input mt-1">{DOC_SCOPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-[11px] text-muted">{tx('Project')}<select name="project_id" className="input mt-1"><option value="">—</option>{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
        <label className="text-[11px] text-muted">RFQ<select name="rfq_id" className="input mt-1"><option value="">—</option>{(rfqs ?? []).map((r: any) => <option key={r.rfq_id} value={r.rfq_id}>{r.rfq?.number} · {r.rfq?.title}</option>)}</select></label>
        <label className="text-[11px] text-muted">{tx('Number')}<input name="number" className="input mt-1" /></label>
        <label className="text-[11px] text-muted">{tx('Issuer')}<input name="issuer" className="input mt-1" /></label>
        <label className="text-[11px] text-muted">{tx('Signed on')}<DateField name="signed_on" className="input mt-1" /></label>
        <label className="text-[11px] text-muted">{tx('Valid until')}<DateField name="valid_until" className="input mt-1" /></label>
        <label className="text-[11px] text-muted sm:col-span-2">{tx('File')}<input type="file" name="file" className="input mt-1" /></label>
        <label className="flex items-center gap-2 self-end text-[12px]"><input type="checkbox" name="verified" />{tx('Verified against the original')}</label>
        <button className="btn-ghost self-end">{tx('Add document')}</button>
        <p className="text-[11px] text-muted sm:col-span-4">{tx('A company-scope NDA covers every RFQ; a project or RFQ NDA covers only that project or RFQ. Leave "valid until" empty for open-ended documents.')}</p>
      </form>
    </section>
  );
}

/** Prequalification (W3-08): checks, suggested result, decision by a second person. No prices here. */
export async function Prequalification({ supabase, vendorId, userId }: { supabase: SupabaseClient; vendorId: string; userId: string }) {
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: pq }, { data: pol }, { data: docs }, { data: canDecide }] = await Promise.all([
    supabase.from('vendor_prequal').select('*, vendor_prequal_checks(*)').eq('vendor_id', vendorId).order('created_at', { ascending: false }),
    supabase.from('prequal_policy').select('*').maybeSingle(),
    supabase.from('vendor_documents').select('id, kind, number').eq('vendor_id', vendorId),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.prequal.decide' }),
  ]);
  const codes: string[] = pol?.check_codes?.length ? pol.check_codes : DEFAULT_CHECKS;
  const label = (k: string) => PREQUAL_CHECKS.find((x) => x[0] === k)?.[1] ?? k;
  const resLabel = (k: string) => PREQUAL_RESULTS.find((x) => x[0] === k)?.[1] ?? k;
  const open = (pq ?? []).find((p: any) => p.result === 'pending');
  const own = await needsOther(supabase, userId, [open?.created_by], 'procurement.prequal.decide');
  const tone = (r: string) => (r === 'approved' ? 'ok' : r === 'conditional' ? 'warn' : r === 'rejected' ? 'danger' : 'muted') as any;
  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-center gap-2"><p className="flex-1 font-semibold">{tx('Prequalification')}</p>{pol?.required_for_activation && <Pill tone="info">{tx('Required before activation')}</Pill>}</div>
      {(pq ?? []).filter((p: any) => p.result !== 'pending').slice(0, 3).map((p: any) => (
        <p key={p.id} className="text-[12px]"><Pill tone={tone(p.result)}>{resLabel(p.result)}</Pill> {fmtDate(p.decided_at)}{p.valid_until ? ` · ${tx('valid until {a}', { a: fmtDate(p.valid_until) })}` : ''}{p.category_code ? ` · ${p.category_code}` : ''}</p>
      ))}
      {open ? (() => {
        const C = new Map((open.vendor_prequal_checks ?? []).map((c: any) => [c.check_code, c]));
        const sug = prequalSuggestion(open.vendor_prequal_checks ?? [], codes);
        return (
          <div className="space-y-2">
            <form action={savePrequalChecks} className="space-y-1">
              <input type="hidden" name="vendor_id" value={vendorId} /><input type="hidden" name="prequal_id" value={open.id} />
              {codes.map((k) => { const c: any = C.get(k); return (
                <div key={k} className="grid grid-cols-[1fr_80px] gap-1 border-b border-border/50 pb-1 text-[12px]">
                  <span>{label(k)}<input type="hidden" name="code" value={k} /></span>
                  <select name={'r_' + k} defaultValue={c?.result ?? ''} className="input !py-0.5"><option value="">—</option><option value="ok">{tx('OK')}</option><option value="nok">{tx('Not OK')}</option><option value="na">{tx('N/A')}</option></select>
                  <Select name={'d_' + k} defaultValue={c?.vendor_document_id ?? ''} className="input col-span-2 !py-0.5"><option value="">{tx('Evidence document…')}</option>{(docs ?? []).map((d: any) => <option key={d.id} value={d.id}>{kindLabel(d.kind)}{d.number ? ` · ${d.number}` : ''}</option>)}</Select>
                  <input name={'n_' + k} defaultValue={c?.note ?? ''} placeholder={tx('Note')} className="input col-span-2 !py-0.5" />
                </div>); })}
              <button className="btn-ghost w-full">{tx('Save checks')}</button>
            </form>
            <p className="text-[12px]">{tx('Suggested result')}: <b>{sug === 'incomplete' ? tx('Incomplete: fill every check') : resLabel(sug)}</b></p>
            {canDecide && !own ? (
              <form action={decidePrequal} className="space-y-1">
                <input type="hidden" name="id" value={open.id} /><input type="hidden" name="vendor_id" value={vendorId} />
                <select name="result" defaultValue={sug === 'incomplete' ? '' : sug} className="input"><option value="">{tx('Decision…')}</option>{PREQUAL_RESULTS.filter(([k]) => k !== 'pending').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <label className="block text-[11px] text-muted">{tx('Valid until (empty = policy months)')}<DateField name="valid_until" className="input mt-1" /></label>
                <input name="notes" defaultValue={open.notes ?? ''} placeholder={tx('Decision note')} className="input" />
                <button className="btn-gold w-full">{tx('Save decision')}</button>
                <p className="text-[11px] text-muted">{tx('Approved and conditional set the vendor\'s "approved until" date.')}</p>
              </form>
            ) : <p className="text-[11px] text-muted">{tx('Another person with the decide right makes the decision.')}</p>}
          </div>
        );
      })() : (
        <form action={startPrequal} className="flex gap-1">
          <input type="hidden" name="vendor_id" value={vendorId} />
          <input name="category_code" placeholder={tx('Category (optional)')} className="input !py-1 text-[12px]" />
          <button className="btn-ghost !py-1 text-[12px]">{tx('Start prequalification')}</button>
        </form>
      )}
      {canDecide && (
        <form action={savePrequalPolicy} className="space-y-1 border-t border-border pt-2 text-[12px]">
          <input type="hidden" name="vendor_id" value={vendorId} />
          <p className="kicker">{tx('Company policy')}</p>
          <label className="flex items-center gap-2"><input type="checkbox" name="required_for_activation" defaultChecked={!!pol?.required_for_activation} />{tx('Prequalification required before a candidate is activated')}</label>
          <label className="flex items-center gap-2">{tx('Validity (months)')}<input inputMode="numeric" name="valid_months" defaultValue={numberInput(pol?.valid_months ?? 24)} className="input !w-16 !py-0.5" /></label>
          <button className="btn-ghost !py-1 text-[12px]">{tx('Save policy')}</button>
        </form>
      )}
    </section>
  );
}
