import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Field, FormBar, FormSection } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { DOC } from '../meta';
import { createStockDoc } from '../actions';
import { withOk } from '@/lib/fail';

async function createOk(f: FormData) { 'use server'; await withOk(() => createStockDoc(f), 'Ambar belgesi açıldı.'); }

export default async function YeniBelge({ searchParams }: { searchParams: { tur?: string; sevkiyat?: string } }) {
  const { supabase } = await requireActive();
  const t = DOC[searchParams.tur ?? ''] ? searchParams.tur! : 'receipt';
  const m = DOC[t];
  const [{ data: whs }, { data: projects }, { data: vendors }, { data: sh }] = await Promise.all([
    supabase.from('warehouses').select('id, code, name').eq('is_active', true).order('code'),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name'),
    supabase.from('shipments').select('id, scn, description, project_id, vendor_id').order('created_at', { ascending: false }).limit(100),
  ]);
  const from = (sh ?? []).find((s) => s.id === searchParams.sevkiyat);
  const W = (n: string, l: string) => <Field label={l} required><select name={n} required className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></Field>;
  const I = (n: string, l: string, p = '') => <Field label={l}><input name={n} placeholder={p} className="input" /></Field>;
  const who = { receipt: 'Teslim alan', withdrawal: 'Veren', debit: 'Zimmetleyen', return: 'İade eden', transfer: 'Transfer eden', vendor_return: 'İade eden' }[t]!;
  return (
    <div>
      <PageHead title={`Yeni ${m.label.toLocaleLowerCase('tr-TR')}`} back={{ href: '/app/warehouse', label: 'Ambar' }} kicker={`${m.prefix} · ${m.desc}`} />
      <div className="mx-auto max-w-4xl px-4 pt-4 sm:px-6">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Belge türü</p>
        <div className="flex gap-1.5 overflow-x-auto pb-2">{Object.entries(DOC).map(([k, v]) => (
          <Link key={k} href={k === 'transfer' ? '/app/warehouse/transfer' : `/app/warehouse/new?tur=${k}${searchParams.sevkiyat ? `&sevkiyat=${searchParams.sevkiyat}` : ''}`} scroll={false}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] transition ${k === t ? 'bg-ink font-medium text-canvas' : 'bg-surface-2 text-muted hover:text-ink'}`}>{v.label}</Link>))}</div>
      </div>
      <form action={createOk} className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_300px] px-4 pt-4 sm:px-6">
        <div className="min-w-0">
        <input type="hidden" name="doc_type" value={t} />
        <FormSection n={1} title="Nereden, nereye?" hint={t === 'transfer' ? 'Transfer çıkış ambarından düşer, hedef ambarda onayla girer.' : 'Belge seçilen ambarın stoğunu etkiler.'}>
          {W('warehouse_id', t === 'transfer' ? 'Çıkış ambarı' : 'Ambar')}
          {t === 'transfer' && W('to_warehouse_id', 'Hedef ambar')}
          <Field label="Proje"><select name="project_id" defaultValue={from?.project_id ?? undefined} className="input">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
        </FormSection>
        <FormSection n={2} title="Ne zaman, kim?" hint="Geçmiş tarihli belgede gerekçe zorunludur (denetim izi).">
          <Field label="Belge tarihi"><DateField name="doc_date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></Field>
          {I('date_reason', 'Geriye tarih gerekçesi', 'yalnız geçmiş tarihte')}
          {I('person', who)}
          {['withdrawal', 'debit'].includes(t) && I('requested_by', t === 'debit' ? 'Zimmetlenen kişi' : 'Talep eden')}
          {['withdrawal', 'debit'].includes(t) && I('work_order', 'İş emri')}
          {t === 'debit' && I('equipment_code', 'Ekipman / demirbaş kodu')}
        </FormSection>
        {['receipt', 'vendor_return'].includes(t) && (
          <FormSection n={3} title="Tedarikçi ve evrak" hint={t === 'receipt' ? 'Sevkiyat seçilirse satırlar sevkiyat paketlerinden önerilir.' : 'İade irsaliyesi bilgileri.'}>
            <Field label="Tedarikçi" wide><select name="vendor_id" defaultValue={from?.vendor_id ?? ''} className="input"><option value="">—</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
            {t === 'receipt' && <Field label="Sevkiyat (SCN)" wide><select name="shipment_id" defaultValue={searchParams.sevkiyat} className="input"><option value="">—</option>{(sh ?? []).map((s) => <option key={s.id} value={s.id}>{s.scn} · {s.description}</option>)}</select></Field>}
            {I('invoice_no', 'Fatura no')}{I('delivery_note_no', 'İrsaliye no')}{I('truck_no', 'Araç plakası')}
          </FormSection>)}
        <FormSection title="Not" cols={1}><textarea name="notes" rows={2} className="input" /></FormSection>
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-4">
            <div className="card p-4">
              <p className="text-[13px] font-semibold">Sonraki adımlar</p>
              <ol className="mt-3 space-y-3 text-[13px]">
                {[['Belge', 'Şimdi: tür, ambar, tarih'],['Satırlar', 'Kalem ve miktarlar'],['Onay', 'Gerekiyorsa ambar şefi'],['Stok', 'Bakiye güncellenir']].map(([t, d], i) => (
                  <li key={t} className="flex gap-3"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${i === 0 ? 'bg-gold text-on-gold' : 'border border-border text-muted'}`}>{i + 1}</span><span><span className="block font-medium">{t}</span><span className="block text-[12px] text-muted">{d}</span></span></li>))}
              </ol>
            </div>
            <div className="card p-4 text-[12px] text-muted"><p className="mb-2 text-[13px] font-semibold text-ink">Zorunlu bilgiler</p><ul className="list-disc space-y-1 ps-4"><li>Belge türü ve ambar</li><li>Tarih</li><li>Mal kabulde sipariş (PO)</li></ul></div>
          </div>
        </aside>
        <div className="lg:col-span-2">
        <FormBar note="Belge taslak açılır; satırları sonraki ekranda eklersiniz."><a href="/app/warehouse" className="btn-ghost">Vazgeç</a><button className="btn-gold">Belgeyi aç ve satır ekle →</button></FormBar>
        </div>
      </form>
    </div>
  );
}
