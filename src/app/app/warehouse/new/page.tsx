import { canWrite } from '@/lib/rights';
import { tx, uiLocale } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Field, FormBar, FormSection, MoreFields, Select, May } from '@/components/ui';
import { displayName, requireActive } from '@/lib/session';
import { DOC } from '../meta';
import { createStockDoc } from '../actions';
import OpenOrders from './OpenOrders';
import { withOk } from '@/lib/fail';
import { todayIst } from '@/lib/day';
import { loadSubs } from '@/lib/handed-server';

async function createOk(f: FormData) { 'use server'; await withOk(() => createStockDoc(f), tx('Warehouse document created.')); }

export default async function YeniBelge(props: { searchParams: Promise<{ tur?: string; sevkiyat?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, profile } = await requireActive();
  const may = await canWrite(supabase, ['stock_docs:create']);
  const t = DOC[searchParams.tur ?? ''] ? searchParams.tur! : 'receipt';
  const m = DOC[t];
  const [{ data: whs }, { data: projects }, { data: vendors }, { data: sh }, { data: assets }, { data: eqWo }] = await Promise.all([
    supabase.from('warehouses').select('id, code, name, withdrawal_allowed').eq('is_active', true).order('code'),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name'),
    supabase.from('shipments').select('id, scn, description, project_id, vendor_id').order('created_at', { ascending: false }).limit(100),
    supabase.from('eq_assets').select('code, name').neq('status', 'DISPOSED').order('code').limit(1000),
    supabase.from('eq_work_orders').select('number, title, eq_assets(code)').not('status', 'in', '(DONE,CANCELLED)').order('opened_at', { ascending: false }).limit(500),
  ]);
  const from = (sh ?? []).find((s) => s.id === searchParams.sevkiyat), subs = ['withdrawal', 'return'].includes(t) ? await loadSubs(supabase) : [];
  const W = (n: string, l: string) => <Field label={l} required><select name={n} required className="input">{(whs ?? []).filter((w) => !['withdrawal', 'debit'].includes(t) || w.withdrawal_allowed !== false).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></Field>;
  const I = (n: string, l: string, p = '', req = false, now = '') => <Field label={l} required={req}><input name={n} placeholder={p} required={req} defaultValue={now} className="input" /></Field>;
  const who = { receipt: tx('Received by'), withdrawal: tx('Issued by'), debit: tx('Custody given by'), return: tx('Returned by'), transfer: tx('Transferred by'), vendor_return: tx('Returned by') }[t]!;
  const more: Record<string, string> = {
    receipt: tx('shipment, invoice no., truck plate, reason for a past date, note'), vendor_return: tx('papers, truck plate, reason for a past date, note'),
    withdrawal: tx('work order, machine, liquid, reason for a past date, note'), debit: tx('work order, machine, reason for a past date, note'),
  };
  return (
    <div>
      <PageHead title={tx('New {doc}', { doc: m.label.toLocaleLowerCase(uiLocale()) })} back={{ href: '/app/warehouse', label: tx('Warehouse') }} kicker={`${m.prefix} · ${m.desc}`} />
      <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Document type')}</p>
        <div className="flex gap-1.5 overflow-x-auto pb-2">{Object.entries(DOC).map(([k, v]) => (
          <Link key={k} href={k === 'transfer' ? '/app/warehouse/transfer' : `/app/warehouse/new?tur=${k}${searchParams.sevkiyat ? `&sevkiyat=${searchParams.sevkiyat}` : ''}`} scroll={false}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] transition ${k === t ? 'bg-ink font-medium text-canvas' : 'bg-surface-2 text-muted hover:text-ink'}`}>{v.label}</Link>))}</div>
      </div>
      {t === 'receipt' && !searchParams.sevkiyat && <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6"><OpenOrders supabase={supabase} q={searchParams.q} /></div>}
      <May write={may('stock_docs:create')}><form action={createOk} className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_300px] px-4 pt-4 sm:px-6">
        <div className="min-w-0">
        <input type="hidden" name="doc_type" value={t} />
        <FormSection n={1} title={tx('From where, to where?')} hint={t === 'transfer' ? tx('A transfer is deducted from the source warehouse and enters the destination on approval.') : tx('The document affects the stock of the selected warehouse.')}>
          {W('warehouse_id', t === 'transfer' ? tx('Source warehouse') : tx('Warehouse'))}
          {t === 'transfer' && W('to_warehouse_id', tx('Destination warehouse'))}
          <Field label={tx('Project')}><Select name="project_id" defaultValue={from?.project_id ?? undefined} className="input">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></Field>
        </FormSection>
        <FormSection n={2} title={tx('When, who?')} hint={tx('For a past date, write the reason under “More details”.')}>
          <Field label={tx('Document date')}><DateField name="doc_date" defaultValue={todayIst()} className="input" /></Field>
          {I('person', who, '', ['receipt', 'withdrawal', 'debit', 'return', 'vendor_return'].includes(t), ['receipt', 'withdrawal', 'debit', 'vendor_return'].includes(t) ? displayName(profile) : '')}
          {['withdrawal', 'debit'].includes(t) && I('requested_by', t === 'debit' ? tx('Custodian') : tx('Requested by'), '', true)}
          {t === 'return' && I('received_by', tx('Received by'), '', true)}
          {subs.length > 0 && <Field label={tx('For a subcontractor')} hint={tx('Choose his contract, and the material is counted against his work.')} wide><select name="for_po" className="input"><option value="">{tx('No, for our own crew')}</option>{subs.map((x) => <option key={x.id} value={x.id}>{x.job} · {x.vendor} · {x.title}</option>)}</select></Field>}
        </FormSection>
        {['receipt', 'vendor_return'].includes(t) && (
          <FormSection n={3} title={tx('Vendor and paperwork')} hint={t === 'vendor_return' && tx('The supplier the goods go back to.')}>
            <Field label={tx('Vendor')} wide><Select name="vendor_id" defaultValue={from?.vendor_id ?? ''} className="input"><option value="">—</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
            {t === 'receipt' && I('delivery_note_no', tx('Delivery note no.'))}
          </FormSection>)}
        <MoreFields what={more[t] ?? tx('reason for a past date, note')} open={!!from}>
          {t === 'receipt' && <Field label={tx('Shipment (SCN)')} hint={tx('If a shipment is selected, lines are suggested from its packages.')} wide><select name="shipment_id" defaultValue={searchParams.sevkiyat} className="input"><option value="">—</option>{(sh ?? []).map((s) => <option key={s.id} value={s.id}>{s.scn} · {s.description}</option>)}</select></Field>}
          {['receipt', 'vendor_return'].includes(t) && I('invoice_no', tx('Invoice no.'))}
          {t === 'vendor_return' && I('delivery_note_no', tx('Delivery note no.'))}
          {['receipt', 'vendor_return'].includes(t) && I('truck_no', tx('Truck plate'))}
          {['withdrawal', 'debit'].includes(t) && I('work_order', tx('Work order'))}
          {['withdrawal', 'debit'].includes(t) && <Field label={tx('Equipment / asset code')}><input name="equipment_code" list="eq-assets" className="input" /><datalist id="eq-assets">{(assets ?? []).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</datalist></Field>}
          {['withdrawal', 'debit'].includes(t) && <Field label={tx('Equipment work order')}><select name="eq_wo_number" className="input"><option value="">—</option>{(eqWo ?? []).map((w: any) => <option key={w.number} value={w.number}>{w.number} · {w.eq_assets?.code} · {w.title}</option>)}</select></Field>}
          {t === 'withdrawal' && <Field label={tx('Liquid operation')}><label className="flex items-center gap-2 py-2 text-sm"><input type="checkbox" name="is_liquid" />{tx('Yes')}</label></Field>}
          {I('date_reason', tx('Back-dating reason'), tx('only for past dates'))}
          <Field label={tx('Note')} wide><textarea name="notes" rows={2} className="input" /></Field>
        </MoreFields>
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-4">
            <div className="card p-4">
              <p className="text-[13px] font-semibold">{tx('Next steps')}</p>
              <ol className="mt-3 space-y-3 text-[13px]">
                {[[tx('Document'), tx('Now: type, warehouse, date')],[tx('Document lines'), tx('Items and quantities')],[tx('Approval'), tx('Warehouse chief if required')],[tx('Stock'), tx('Balance is updated')]].map(([t, d], i) => (
                  <li key={t} className="flex gap-3"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${i === 0 ? 'bg-gold text-on-gold' : 'border border-border text-muted'}`}>{i + 1}</span><span><span className="block font-medium">{t}</span><span className="block text-[12px] text-muted">{d}</span></span></li>))}
              </ol>
            </div>
          </div>
        </aside>
        <div className="lg:col-span-2">
        <FormBar note={tx('The document is created as draft; you add lines on the next screen.')}><a href="/app/warehouse" className="btn-ghost">{tx('Cancel')}</a><button className="btn-gold">{tx('Create document and add lines →')}</button></FormBar>
        </div>
      </form></May>
    </div>
  );
}
