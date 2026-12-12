import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Field, FormBar, FormSection } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { createPo } from '../actions';
import { withOk } from '@/lib/fail';

/** Sipariş açılınca yeni sayfasında ortak başarı bandı çıkar (createPo kendi sayfasına yönlendirir; adrese ok eklenir). */
async function createPoOk(f: FormData) {
  'use server';
  await withOk(() => createPo(f), 'Sipariş taslak olarak açıldı. Ödeme planını girip onaya gönderin.');
}
import { PO_TYPE, BIDDING } from '@/lib/grids';
import { SOLE_REASONS } from '@/lib/grids';

export default async function NewPo({ searchParams }: { searchParams: { mr?: string } }) {
  const { supabase } = await requireActive();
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
      <PageHead title="Yeni sipariş" back={{ href: '/app/siparisler', label: 'Siparişler' }} kicker={mr ? `Talepten · ${mr.projects?.job_no}-${mr.number}` : 'PO · SO · SC'} />
      {mr && mr.status !== 'approved' && <p className="mx-4 mt-4 rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm text-warn sm:mx-6">Bu talep onaylı değil; sipariş yalnız onaylı talepten oluşturulur.</p>}
      {!mr && <p className="mx-4 mt-4 rounded-lg border border-border bg-surface-2/60 p-3 text-[13px] text-muted sm:mx-6">Siparişler normalde onaylı MR'dan ya da RFQ ödülünden açılır. MR'sız sipariş yalnız istisnai durumlar için.</p>}
      <form action={createPoOk} className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_300px] px-4 pt-6 sm:px-6">
        <div className="min-w-0">
        {mr && <input type="hidden" name="mr_id" value={mr.id} />}
        <FormSection n={1} title="Kime, ne için?" hint="Başlık siparişin çıktısında ve listelerde görünür.">
          <Field label="Başlık" required wide><input name="title" required defaultValue={mr?.title ?? ''} className="input" /></Field>
          <Field label="Tedarikçi" required wide><select name="vendor_id" required className="input"><option value="">Seçin</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field label="Proje" required><select name="project_id" required defaultValue={mr?.project_id ?? ''} className="input"><option value="" disabled>Proje seçin</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
          <Field label="B.L.I.O"><select name="budget_item" className="input"><option value="">—</option>{(blios ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {b.name}</option>)}</select></Field>
        </FormSection>
        <FormSection n={2} title="Sipariş türü" hint="PO malzeme, SO hizmet, SC taşeron sözleşmesi. Çerçeve sipariş onaydan sonra çekişlerle kullanılır." cols={3}>
          <Field label="PO tipi"><select name="po_type" className="input">{PO_TYPE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Bölüm (Div)"><select name="division" defaultValue="200" className="input">{(divs ?? []).map((d) => <option key={d.code} value={d.code}>{d.code} · {d.name}</option>)}</select></Field>
          <Field label="Emtia"><select name="commodity" defaultValue="GEN" className="input">{(coms ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</select></Field>
          <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-[13px] sm:col-span-full"><input type="checkbox" name="is_blanket" className="h-4 w-4 accent-[#c9a227]" /> Çerçeve (blanket) sipariş · onaydan sonra çekiş (release) açılır</label>
        </FormSection>
        <FormSection n={3} title="Alım yöntemi" hint="Tek kaynak ya da saha girişimi ise gerekçe denetimde istenir.">
          <Field label="Alım yöntemi"><select name="bidding_type" className="input"><option value="">—</option>{BIDDING.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Tek kaynak gerekçesi"><input name="sole_reason" list="sole-reasons" className="input" /><datalist id="sole-reasons">{SOLE_REASONS.map((r) => <option key={r} value={r} />)}</datalist></Field>
        </FormSection>
        <FormSection n={4} title="Ticari şartlar" hint="Ödeme planı sipariş detayında girilir; toplamı KDV dahil tutara eşit olmadan onaya çıkmaz." cols={3}>
          <Field label="Para birimi"><select name="currency" className="input"><option>TRY</option><option>USD</option><option>EUR</option></select></Field>
          <Field label="KDV %"><input name="vat_pct" defaultValue="20" inputMode="decimal" className="input" /></Field>
          <Field label="Teslim şekli (Incoterms)"><input name="incoterms" className="input" placeholder="DAP, FCA …" /></Field>
          <Field label="Avans %"><input name="advance_pct" defaultValue="0" inputMode="decimal" className="input" /></Field>
          <Field label="Teminat kesintisi %"><input name="retention_pct" defaultValue="0" inputMode="decimal" className="input" /></Field>
          <span className="hidden sm:block" />
          <Field label="Teslim yeri"><input name="delivery_place" className="input" /></Field>
          <Field label="Teslim tarihi"><DateField name="delivery_date" className="input" /></Field>
          <Field label="Açıklama / özel şartlar" wide><textarea name="remarks" rows={2} className="input" /></Field>
        </FormSection>

        {mr && mr.status === 'approved' && (
          <FormSection n={5} title="Talep kalemleri" hint="Siparişlenecek kalemleri seçin; miktar kalan miktarı aşamaz." cols={1}>
            <div className="-mx-1 overflow-x-auto rounded-xl border border-border">
            <table className="tbl min-w-full">
              <thead><tr><th /><th>#</th><th>Tanım</th><th className="text-end">Kalan</th><th>Miktar</th><th>Birim fiyat</th></tr></thead>
              <tbody>
                {lines.map((l) => {
                  const b = bal.find((x) => x.mr_line_id === l.id);
                  const rem = Number(b?.remaining ?? l.qty);
                  return (
                    <tr key={l.id} className={rem <= 0 ? 'text-muted' : ''}>
                      <td><input type="checkbox" name={`sel_${l.id}`} defaultChecked={rem > 0} disabled={rem <= 0} className="h-4 w-4 accent-[#c9a227]" /></td>
                      <td className="code">{fmtNum(l.item_no)}</td>
                      <td>{l.description}</td>
                      <td className="num">{fmtNum(rem, 3)} <span className="text-muted">{l.unit}</span></td>
                      <td><input name={`qty_${l.id}`} defaultValue={rem > 0 ? rem : ''} inputMode="decimal" className="input w-28" /></td>
                      <td><input name={`price_${l.id}`} defaultValue={l.est_unit_price ?? ''} inputMode="decimal" className="input w-32" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </FormSection>
        )}
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-4">
            <div className="card p-4">
              <p className="text-[13px] font-semibold">Sonraki adımlar</p>
              <ol className="mt-3 space-y-3 text-[13px]">
                {[['Sipariş', 'Şimdi: tedarikçi, proje, koşullar'],['Kalemler', 'MR / ödülden satırlar'],['Onay', 'Tutara göre onay zinciri'],['Gönderim', 'Tedarikçiye PO'],['Takip', 'Teslim ve sevkiyat']].map(([t, d], i) => (
                  <li key={t} className="flex gap-3"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${i === 0 ? 'bg-gold text-on-gold' : 'border border-border text-muted'}`}>{i + 1}</span><span><span className="block font-medium">{t}</span><span className="block text-[12px] text-muted">{d}</span></span></li>))}
              </ol>
            </div>
            <div className="card p-4 text-[12px] text-muted"><p className="mb-2 text-[13px] font-semibold text-ink">Zorunlu bilgiler</p><ul className="list-disc space-y-1 ps-4"><li>Tedarikçi ve proje</li><li>Para birimi ve ödeme koşulu</li><li>Teslim yeri ve tarihi</li></ul></div>
          </div>
        </aside>
        <div className="lg:col-span-2">
        <FormBar note="Oluşturulan sipariş taslak olarak açılır."><a href="/app/siparisler" className="btn-ghost">Vazgeç</a><button className="btn-gold">Siparişi oluştur →</button></FormBar>
        </div>
      </form>
    </div>
  );
}
