import { canWrite } from '@/lib/rights';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Field, FormBar, FormSection, MoreFields, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum, amountInput } from '@/lib/format';
import { createPo } from '../actions';
import CodePicker from '@/components/CodePicker';
import { displayName } from '@/lib/session';
import { procLookups } from '@/lib/lookups';
import { withOk } from '@/lib/fail';
import { todayIst } from '@/lib/day';

/** When an order is opened the new page shows the shared success banner (createPo redirects to its own page; ok is added to the address). */
async function createPoOk(f: FormData) {
  'use server';
  await withOk(() => createPo(f), tx('The order was opened as a draft. Enter the payment plan and send it for approval.'));
}
import { BIDDING } from '@/lib/grids';
import { SOLE_REASONS } from '@/lib/grids';
import { tx, sys } from '@/lib/tx';
import { INCOTERM_CODES } from '@/lib/incoterms';
import { only } from '@/lib/only';

export default async function NewPo(props: { searchParams: Promise<{ mr?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['po:create']);
  const lk = await procLookups(supabase);
  const [{ data: projects }, { data: vendors }, { data: divs }, { data: coms }, { data: blios }] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').eq('status', 'active').order('name'),
    supabase.from('divisions').select('code, name').order('code'),
    supabase.from('commodity_codes').select('code, name').eq('is_active', true).order('code'),
    supabase.from('budget_items').select('code, name').order('code'),
  ]);
  let mr: any = null, lines: any[] = [], bal: any[] = [];
  if (searchParams.mr) {
    const r = await supabase.from('mr').select('id, number, title, status, project_id, projects(job_no)').eq('id', searchParams.mr).maybeSingle();
    mr = r.data;
    if (mr) {
      lines = (await supabase.from('mr_lines_r').select('*').eq('mr_id', mr.id).eq('deleted', false).order('item_no')).data ?? [];
      bal = (await supabase.from('mr_line_balance').select('*').eq('mr_id', mr.id)).data ?? [];
    }
  }
  return (
    <div>
      <PageHead title={tx('New order')} back={{ href: '/app/orders', label: tx('Orders') }} kicker={mr ? tx('From requisition · {job_no}-{number}', { job_no: mr.projects?.job_no, number: mr.number }) : 'PO · SO · SC'} />
      {mr && mr.status !== 'approved' && <p className="mx-4 mt-4 rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm text-warn sm:mx-6">{tx('This requisition is not approved; an order can only be created from an approved requisition.')}</p>}
      {!mr && <p className="mx-4 mt-4 rounded-lg border border-border bg-surface-2/60 p-3 text-[13px] text-muted sm:mx-6">{tx('Orders are normally opened from an approved MR or an RFQ award. Orders without MR are for exceptional cases only.')}</p>}
      <May write={may('po:create')}><form action={createPoOk} className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_300px] px-4 pt-6 sm:px-6">
        <div className="min-w-0">
        {mr && <input type="hidden" name="mr_id" value={mr.id} />}
        <FormSection n={1} title={tx('To whom, for what?')} hint={tx('The title appears on the order printout and in lists.')}>
          <Field label={tx('Title')} required wide><input name="title" required defaultValue={mr?.title ?? ''} className="input" /></Field>
          <Field label={tx('Vendor')} required wide><select name="vendor_id" required defaultValue={only(vendors)} className="input"><option value="">{tx('Please select')}</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field label={tx('Project')} required><select name="project_id" required defaultValue={mr?.project_id ?? only(projects)} className="input"><option value="" disabled>{tx('Select project')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
          <Field label={tx('Order currency')}><select name="currency" className="input">{lk.currencies.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label={tx('Delivery date')}><DateField name="delivery_date" className="input" /></Field>
          <Field label={tx('Delivery location')}><input name="delivery_place" className="input" /></Field>
        </FormSection>
        {mr && mr.status === 'approved' && (
          <FormSection n={2} title={tx('Requisition items')} hint={tx('Select the items to order. More than the remaining quantity needs an overage approval, if the company rules allow it.')} cols={1}>
            <div className="-mx-1 overflow-x-auto rounded-xl border border-border">
            <table className="tbl min-w-full">
              <thead><tr><th /><th>#</th><th>{tx('Item description')}</th><th className="text-end">{tx('Remaining')}</th><th className="text-end">{tx('Qty')}</th><th className="text-end">{tx('Unit price')}</th></tr></thead>
              <tbody>
                {lines.map((l) => {
                  const b = bal.find((x) => x.mr_line_id === l.id);
                  const rem = Number(b?.remaining ?? l.qty);
                  return (
                    <tr key={l.id} className={rem <= 0 ? 'text-muted' : ''}>
                      <td><input type="checkbox" name={`sel_${l.id}`} defaultChecked={rem > 0} disabled={rem <= 0} className="h-4 w-4 accent-[#c9a227]" /></td>
                      <td className="code">{fmtNum(l.item_no, 0)}</td>
                      <td>{l.description}</td>
                      <td className="num">{fmtNum(rem, 3)} <span className="text-muted">{l.unit}</span></td>
                      <td className="text-end"><input name={`qty_${l.id}`} defaultValue={amountInput(rem > 0 ? rem : '', 6)} inputMode="decimal" className="input w-28" /></td>
                      <td className="text-end"><input name={`price_${l.id}`} defaultValue={amountInput(l.est_unit_price, 6)} inputMode="decimal" className="input w-32" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </FormSection>
        )}
        <MoreFields what={tx('type and codes, procurement method, VAT, advance, retention, delivery terms and address')} cols={1}>
        <FormSection title={tx('Order type')} hint={tx('PO for material, SO for service, SC for subcontract. A blanket order is used through releases after approval.')} cols={2}>
          <Field label="B.L.I.O"><select name="budget_item" className="input"><option value="">—</option>{(blios ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {b.name}</option>)}</select></Field>
          <Field label={tx('PO type')}><select name="po_type" className="input">{lk.poTypes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label={tx('Division (Div)')}><select name="division" defaultValue="200" className="input">{(divs ?? []).map((d) => <option key={d.code} value={d.code}>{d.code} · {sys(d.name)}</option>)}</select></Field>
          <Field label={tx('Commodity')}><CodePicker name="commodity" defaultValue="GEN" codes={(coms ?? []).map((c) => ({ code: c.code, name: sys(c.name) }))} /></Field>
          <Field label={tx('Company')}><select name="company_id" className="input"><option value="">—</option>{lk.companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label={tx('Job number')}><select name="job_number_id" className="input"><option value="">—</option>{lk.jobs.map((j: any) => <option key={j.id} value={j.id}>{j.alias ? `${j.job_no} · ${j.alias}` : j.job_no}</option>)}</select></Field>
          <Field label={tx('PO opening date')}><DateField name="opening_date" defaultValue={todayIst()} className="input" /></Field>
          <Field label={tx('Originator')}><select name="originator" defaultValue={user.id} className="input">{lk.people.map((x) => <option key={x.id} value={x.id}>{displayName(x)}</option>)}</select></Field>
          <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-[13px] sm:col-span-full"><input type="checkbox" name="is_blanket" className="h-4 w-4 accent-[#c9a227]" />{' '}{tx('Blanket order · releases are opened after approval')}</label>
        </FormSection>
        <FormSection title={tx('Procurement method')} hint={tx('For single source or site initiative the justification is asked in audits.')}>
          <Field label={tx('Procurement method')}><select name="bidding_type" className="input"><option value="">—</option>{BIDDING.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label={tx('Single source justification')}><input name="sole_reason" list="sole-reasons" className="input" /><datalist id="sole-reasons">{SOLE_REASONS.map((r) => <option key={r} value={r} />)}</datalist></Field>
        </FormSection>
        <FormSection title={tx('Commercial terms')} hint={tx('The payment plan is entered on the order detail; it cannot go to approval until its total equals the amount incl. VAT.')} cols={2}>
          <Field label={tx('VAT %')}><input name="vat_pct" defaultValue={amountInput(20)} inputMode="decimal" className="input" /></Field>
          <Field label={tx('Delivery terms (Incoterms)')}><select name="incoterm_code" defaultValue="" className="input"><option value="">—</option>{INCOTERM_CODES.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
          <Field label={tx('Named place')}><input name="incoterm_place" className="input" placeholder="Mersin" /></Field>
          <Field label={tx('Advance %')}><input name="advance_pct" defaultValue={amountInput(0)} inputMode="decimal" className="input" /></Field>
          <Field label={tx('Retention deduction %')}><input name="retention_pct" defaultValue={amountInput(0)} inputMode="decimal" className="input" /></Field>
          <Field label={tx('Country')}><input name="country" list="dl-country" autoComplete="off" className="input" /><datalist id="dl-country">{lk.countries.map((c) => <option key={c} value={c} />)}</datalist></Field>
          <Field label={tx('City')}><input name="city" list="dl-city" autoComplete="off" className="input" /><datalist id="dl-city">{lk.cities.map((c) => <option key={c} value={c} />)}</datalist></Field>
          <Field label={tx('Delivery address')} wide><textarea name="delivery_address" rows={2} className="input" /></Field>
          <Field label={tx('Description / special terms')} wide><textarea name="remarks" rows={2} className="input" /></Field>
        </FormSection>
        </MoreFields>
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-4">
            <div className="card p-4">
              <p className="text-[13px] font-semibold">{tx('Next steps')}</p>
              <ol className="mt-3 space-y-3 text-[13px]">
                {[[tx('Order'), tx('Now: vendor, project, terms')],[tx('Items'), tx('Lines from MR / award')],[tx('Approval'), tx('Approval chain by amount')],[tx('Dispatch'), tx('PO to vendor')],[tx('Follow-up'), tx('Delivery and shipment')]].map(([t, d], i) => (
                  <li key={t} className="flex gap-3"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${i === 0 ? 'bg-gold text-on-gold' : 'border border-border text-muted'}`}>{i + 1}</span><span><span className="block font-medium">{t}</span><span className="block text-[12px] text-muted">{d}</span></span></li>))}
              </ol>
            </div>
            <div className="card p-4 text-[12px] text-muted"><p className="mb-2 text-[13px] font-semibold text-ink">{tx('Required information')}</p><ul className="list-disc space-y-1 ps-4"><li>{tx('Vendor and project')}</li><li>{tx('Currency and payment terms')}</li><li>{tx('Delivery location and date')}</li></ul></div>
          </div>
        </aside>
        <div className="lg:col-span-2">
        <FormBar note={tx('The created order is opened as a draft.')}><a href="/app/orders" className="btn-ghost">{tx('Cancel')}</a><button className="btn-gold">{tx('Create order →')}</button></FormBar>
        </div>
      </form></May>
    </div>
  );
}
