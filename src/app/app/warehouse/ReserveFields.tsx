import { amountInput } from '@/lib/format';
import { tx } from '@/lib/tx';
import { MAT_TYPE } from '@/lib/grids';

/** Every field of a reserve (new and edit). `it` is the stored row when editing. */
export default async function ReserveFields({ supabase, it, locked }: { supabase: any; it?: any; locked?: boolean }) {
  const [{ data: projects }, { data: vendors }, { data: people }, { data: cats }, { data: brands }, { data: groups }, { data: units }, { data: currencies }, { data: price }] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name'),
    supabase.from('category_codes').select('code, name').eq('is_active', true).order('code'),
    supabase.from('equipment_brands').select('name').order('name'),
    supabase.from('material_groups').select('code, name').order('code'),
    supabase.from('units').select('code').order('code'),
    supabase.from('currencies').select('code').order('code'),
    supabase.rpc('can_see_price'),
  ]);
  const v = (k: string) => it?.[k] ?? '';
  const text = (k: string, label: string, list?: string) => <div><label className="label">{label}</label><input name={k} defaultValue={v(k)} list={list} className="input" /></div>;
  const sel = (k: string, label: string, opts: [string, string][]) => (
    <div><label className="label">{label}</label><select name={k} defaultValue={v(k)} className="input"><option value="">—</option>{opts.map(([a, b]) => <option key={a} value={a}>{b}</option>)}{v(k) && !opts.some(([a]) => a === v(k)) && <option value={v(k)}>{v(k)}</option>}</select></div>
  );
  return (
    <>
      {sel('project_id', tx('Project'), (projects ?? []).map((p: any) => [p.id, `${p.job_no} · ${p.name}`]))}
      <div className="sm:col-span-2"><label className="label">{tx('Item name')}</label><input name="description" required defaultValue={v('description')} className="input" /></div>
      <div><label className="label">{tx('Qty.')} {locked && tx('(locked after receipt)')}</label><input inputMode="decimal" name="qty" required={!locked} defaultValue={it ? amountInput(it.qty, 6) : ''} disabled={locked} className="input" /></div>
      {text('unit', tx('Unit'), 'dl-units')}
      {sel('official_unit', tx('Official unit'), (units ?? []).map((u: any) => [u.code, u.code]))}
      <div><label className="label">{tx('Official quantity')}</label><input inputMode="decimal" name="official_qty" defaultValue={it?.official_qty != null ? amountInput(it.official_qty, 6) : ''} className="input" /></div>
      {price === true && <div><label className="label">{tx('Unit price')}</label><input inputMode="decimal" name="unit_price" defaultValue={it?.unit_price != null ? amountInput(it.unit_price, 6) : ''} className="input" /></div>}
      {text('currency', tx('Currency'), 'dl-currencies')}
      {sel('buyer', tx('Buyer'), (people ?? []).map((p: any) => [p.id, [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email]))}
      {sel('vendor_id', tx('Vendor'), (vendors ?? []).map((p: any) => [p.id, p.name]))}
      {text('supplier_name', tx('Supplier'))}
      {text('stock_code', tx('Stock code'))}
      {text('third_party_code', tx('3rd party stock code'))}
      {text('item_code', tx('Material code'))}
      {sel('category_code', tx('Category code'), (cats ?? []).map((c: any) => [c.code, `${c.code} · ${c.name}`]))}
      {sel('material_type', tx('Material type'), MAT_TYPE)}
      {sel('equipment_brand', tx('Equipment brand'), (brands ?? []).map((b: any) => [b.name, b.name]))}
      {text('classification_1', tx('Classification #1'))}
      {text('classification_2', tx('Classification #2'))}
      {text('tag_no', tx('Tag'))}
      {text('manufacturer', tx('Manufacturer'))}
      {text('drawing_no', tx('Drawing number'))}
      {text('supplier_part_no', tx('Supplier part no.'))}
      {[1, 2, 3, 4].map((n) => <div key={n}><label className="label">{tx('Extra info {n}', { n })}</label><input name={`info${n}`} defaultValue={v(`info${n}`)} className="input" /></div>)}
      <div className="sm:col-span-3"><input type="hidden" name="has_groups" value="1" /><p className="label">{tx('Groups')}</p><div className="flex max-h-32 flex-wrap gap-x-4 gap-y-1 overflow-auto rounded-lg border border-border p-2 text-[13px]">{(groups ?? []).map((g: any) => <label key={g.code} className="flex items-center gap-1.5"><input type="checkbox" name="group_codes" value={g.code} defaultChecked={(it?.group_codes ?? []).includes(g.code)} />{g.code} · {g.name}</label>)}{!groups?.length && <span className="text-muted">—</span>}</div></div>
      <div className="sm:col-span-3"><label className="label">{tx('Note')}</label><input name="notes" defaultValue={v('notes')} className="input" /></div>
      <datalist id="dl-units">{(units ?? []).map((u: any) => <option key={u.code} value={u.code} />)}</datalist>
      <datalist id="dl-currencies">{(currencies ?? []).map((u: any) => <option key={u.code} value={u.code} />)}</datalist>
    </>
  );
}
