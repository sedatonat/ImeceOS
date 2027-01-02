import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Status from '@/components/Status';
import ConfirmButton from '@/components/ConfirmButton';
import { requireActive } from '@/lib/session';
import { fmtNum, fmtMoney } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { procLookups } from '@/lib/lookups';
import { loadRights } from '@/lib/rights';
import { updateBa, setBaStatus, saveBaItem, removeBaItem, requestRegistration } from '../actions';
import BaFields from '../Fields';
import { tx, sys } from '@/lib/tx';

export default async function Agreement(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data: a } = await supabase.from('ba').select('*').eq('id', params.id).maybeSingle();
  if (!a) notFound();
  const [lk, rights, { data: projects }, { data: vendors }, { data: coms }, { data: regs }, { data: items }] = await Promise.all([
    procLookups(supabase),
    loadRights(supabase, 'procurement'),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('vendors').select('id, name').eq('status', 'active').order('name'),
    supabase.from('commodity_codes').select('code, name').eq('is_active', true).order('code'),
    supabase.from('ba_projects').select('project_id').eq('ba_id', a.id),
    supabase.from('ba_items_r').select('*').eq('ba_id', a.id).order('item_no'),
  ]);
  const { data: from } = a.rfq_id ? await supabase.from('rfq').select('id, number, rfq_auctions(number, status, given_up_at)').eq('id', a.rfq_id).maybeSingle() : { data: null }, auction = (from?.rfq_auctions ?? []).find((x: any) => x.status === 'ended' && !x.given_up_at);
  const draft = a.status === 'draft';
  const registered = (regs ?? []).map((x) => x.project_id);
  const free = (projects ?? []).filter((p) => p.id !== a.project_id && !registered.includes(p.id));
  const move = (s: string, label: string, cls = 'btn-ghost') => <form action={setBaStatus}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value={s} /><button className={cls}>{label}</button></form>;
  const inp = (name: string, label: string, v?: any, list?: string) => <label className="text-[11px] text-muted">{label}<input name={name} defaultValue={v ?? ''} list={list} autoComplete="off" className="input !py-1" /></label>;
  const itemForm = (l?: any) => (
    <form action={saveBaItem} className="grid gap-2 sm:grid-cols-6">
      <input type="hidden" name="ba_id" value={a.id} />{l && <input type="hidden" name="id" value={l.id} />}
      <label className="text-[11px] text-muted sm:col-span-3">{tx('Item description')}<input name="description" required defaultValue={l?.description ?? ''} className="input !py-1" /></label>
      {inp('qty', tx('Qty'), numberInput(l?.qty))}{inp('unit', tx('Unit'), l?.unit ?? 'EA')}{inp('unit_price', tx('Unit price'), numberInput(l?.unit_price))}
      {inp('category_code', tx('Category code'), l?.category_code, 'ba-cat')}{inp('material_type', tx('Material type'), l?.material_type, 'ba-mt')}{inp('stock_code', tx('Stock code'), l?.stock_code)}
      {inp('third_party_code', tx('3rd party stock code'), l?.third_party_code)}{inp('brand', tx('Brand'), l?.brand)}{inp('model', tx('Model'), l?.model)}
      <label className="text-[11px] text-muted sm:col-span-5">{tx('Notes')}<input name="notes" defaultValue={l?.notes ?? ''} className="input !py-1" /></label>
      <button className="btn-ghost self-end !py-1">{l ? tx('Save') : tx('+ Item')}</button>
    </form>
  );
  return (
    <div>
      <PageHead title={a.title} back={{ href: '/app/agreements', label: tx('Blanket agreements') }} status={<Status s={a.status} mark />}
        meta={<><span className="code text-ink">{tx('{number} · Rev {rev}', { number: a.number, rev: a.rev })}</span>{from && <span>{tx('Prices from')} <Link href={`/app/rfq/${from.id}?sekme=${auction ? 'ihale' : 'odul'}`} className="text-gold hover:underline">{auction ? `${tx('E-auction')} ${auction.number}` : from.number}</Link></span>}</>}>
        {draft && move('waiting', tx('Send for approval'), 'btn-gold')}
        {a.status === 'waiting' && (rights.has('procurement.ba.decide') ? <>{move('approved', tx('Approve'), 'btn-gold')}{move('declined', tx('Reject'))}</> : <span className="text-[12px] text-muted">{tx('Waiting for the person who runs purchasing')}</span>)}
        {a.status === 'waiting' && move('draft', tx('Recall for editing'))}
        {(a.status === 'approved' || a.status === 'declined') && move('draft', tx('Revise'))}
        {a.status === 'approved' && move('closed', tx('Close'))}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <section className="card p-4">
          <p className="text-[14px] font-semibold">{tx('Items')}</p>
          <datalist id="ba-cat">{lk.categories.map((c) => <option key={c.code} value={c.code}>{sys(c.name)}</option>)}</datalist>
          <datalist id="ba-mt">{lk.materialTypes.map((m) => <option key={m} value={m} />)}</datalist>
          <ul className="divide-y divide-border/60">
            {(items ?? []).map((l: any) => (
              <li key={l.id} className="py-2 text-[13px]">
                <p className="flex gap-3"><span className="font-mono">{fmtNum(l.item_no)}</span><span className="flex-1">{l.description}</span><span className="tabular-nums">{fmtNum(l.qty, 3)} {l.unit}</span><span className="tabular-nums">{l.unit_price != null ? `${fmtMoney(l.unit_price, 4)} ${a.currency}` : ''}</span></p>
                {draft && <details><summary className="cursor-pointer text-[11px] text-gold">{tx('Edit line fields')}</summary><div className="mt-2">{itemForm(l)}</div>
                  <form action={removeBaItem} className="mt-1"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="ba_id" value={a.id} /><ConfirmButton className="text-[12px] text-danger" title={tx('Remove item {a}?', { a: fmtNum(l.item_no) })} message={l.description} confirmLabel={tx('Remove item')}>{tx('Remove')}</ConfirmButton></form></details>}
              </li>))}
          </ul>
          {!items?.length && <p className="py-4 text-center text-sm text-muted">{tx('No records yet')}</p>}
          {draft && <div className="mt-3 border-t border-border pt-3">{itemForm()}</div>}
        </section>
        <form action={updateBa} className="card grid gap-3 p-4 sm:grid-cols-3">
          <input type="hidden" name="id" value={a.id} />
          <fieldset disabled={!draft} className="contents"><BaFields lk={lk} projects={projects ?? []} vendors={vendors ?? []} commodities={coms ?? []} a={a} registered={registered} /></fieldset>
          {draft && <div className="flex justify-end sm:col-span-full"><button className="btn-gold">{tx('Save')}</button></div>}
        </form>
        {a.status === 'approved' && free.length > 0 && (
          <form action={requestRegistration} className="card flex flex-wrap items-end gap-2 p-4">
            <input type="hidden" name="ba_id" value={a.id} />
            <label className="text-[11px] text-muted">{tx('Applicant project')}<select name="project_id" className="input">{free.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
            <label className="min-w-[220px] flex-1 text-[11px] text-muted">{tx('Reason')}<input name="reason" className="input" /></label>
            <button className="btn-ghost">{tx('Request registration')}</button>
          </form>
        )}
      </div>
    </div>
  );
}
