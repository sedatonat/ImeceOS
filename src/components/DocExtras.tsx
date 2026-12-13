import { numberInput } from '@/lib/number';
import DateField from '@/components/DateField';
import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { displayName } from '@/lib/session';
import {
  uploadAttachment, removeAttachment, addMilestone, completeMilestone, removeMilestone,
  saveClassifications, changeNumber, uploadLines, quickEditLine, snapshotPoRevision, createRelease,
} from '@/app/app/document/actions';

export const MR_TABS: [string, string][] = [
  ['ana', 'Ana'], ['yukle', 'Satır listesi yükle'], ['hizli', 'Hızlı düzenleme'], ['ekler', 'Ekler'], ['sinif', 'Sınıflandırma'],
  ['numara', 'Numara değiştir'], ['kilometre', 'Kilometre taşları'], ['gecmis', 'Geçmiş'], ['siparis', 'Sipariş satırları'],
];
export const PO_TABS: [string, string][] = [
  ['ana', 'Ana'], ['yukle', 'Satır listesi yükle'], ['hizli', 'Hızlı düzenleme'], ['ekler', 'Ekler'], ['sinif', 'Sınıflandırma'],
  ['numara', 'Numara değiştir'], ['kilometre', 'Kilometre taşları'], ['revizyon', 'Revizyonlar'], ['cekis', 'Çerçeve çekişleri'],
  ['sevkiyat', 'Sevkiyatlar'], ['envanter', 'Envanter'], ['hareket', 'Ambar hareketleri'], ['gecmis', 'Geçmiş'],
];

const CATS_MR: [string, string][] = [['general', 'Genel ekler'], ['bid_tab', 'Teklif tablosu (bid tab)'], ['hard_copy', 'Islak imzalı onaylar'], ['technical', 'Teknik şartname / çizim']];
const CATS_PO: [string, string][] = [['invoice', 'Fatura & irsaliye'], ['proforma', 'Proforma fatura'], ['material_approval', 'Malzeme onayı (MAS)'], ['bid_tab', 'Teklif tablosu (bid tab)'], ['hard_copy', 'Islak imzalı onaylar'], ['agreement', 'Sözleşmeler / ek protokoller'], ['vendor_doc', 'Tedarikçi dokümanı (VDR)'], ['general', 'Genel (diğer)']];
const CLS: [string, string, string][] = [
  ['cls_area_expediting', 'Bölge takibi (area expediting)', 'Tedarikçi bölgesindeki takip ekibi izler'],
  ['cls_expediting', 'Takip (expediting)', 'Üretim ve teslim takibi yapılır'],
  ['cls_inspection', 'Muayene', 'Sevk öncesi muayene gerekir; sevkiyatta muayene / feragat kaydı istenir'],
  ['cls_sds', 'SDS', 'Güvenlik bilgi formu ile gelir; gümrükte SDS evrakı istenir'],
  ['cls_supplier_quality', 'Tedarikçi kalitesi', 'Tedarikçi kalite planı ve denetimi uygulanır'],
];
const OP: Record<string, string> = { add: 'Eklendi', edit: 'Değişti', delete: 'Silindi' };
const FIELDS = ['item_no', 'description', 'qty', 'unit', 'unit_price', 'est_unit_price', 'cost_code', 'wps_code', 'tag_no', 'drawing_no', 'manufacturer', 'supplier_part_no', 'deleted'];

const H = ({ t, id }: { t: string; id: string }) => (<><input type="hidden" name="doc_type" value={t} /><input type="hidden" name="doc_id" value={id} /></>);

export default async function DocExtras({ supabase, t, doc, tab, sp }: { supabase: SupabaseClient; t: 'mr' | 'po'; doc: any; tab: string; sp: Record<string, string | undefined> }) {
  const id = doc.id;
  const editable = doc.status === 'draft';
  const lineTable = t === 'mr' ? 'mr_lines' : 'po_lines';

  if (tab === 'yukle') {
    return (
      <section className="card m-4 sm:m-6 p-4">
        <p className="kicker">Satır listesi yükle (Excel)</p>
        <ol className="mt-2 list-decimal space-y-1 ps-5 text-[13px] text-muted">
          <li><a href={`/api/template/${t}`} className="text-gold underline">Şablonu indirin</a> (Excel'de açılır) ya da <a href={`/api/lines/${t}/${id}`} className="text-gold underline">mevcut kalemleri indirin</a>, üzerine ekleyin.</li>
          <li>Dosyayı seçin ya da Excel'den satırları kopyalayıp aşağıya yapıştırın (ilk satır başlık olabilir).</li>
          <li>Tüm satırlar doğrulanır; hata varsa hiçbiri yüklenmez ve hangi satırda ne sorun olduğu listelenir.</li>
        </ol>
        <p className="mt-2 font-mono text-[11px]">Kalem no · Tanım · Miktar · Birim · Malzeme tipi · Stok kodu · Maliyet kodu · WPS · {t === 'mr' ? 'Tah. birim fiyat' : 'Birim fiyat'} · Para · ROS · Tag · Çizim no · Üretici · Not</p>
        {editable ? (
          <form action={uploadLines} className="mt-3 grid gap-3">
            <H t={t} id={id} />
            <textarea name="text" rows={8} className="input font-mono text-[12px]" placeholder={'1\tÇimento CEM I 42.5 R\t120\tTON\tpermanent\tCEM.CEM1-425\t03-100\t03\t3200\tTRY\t2026-12-15'} />
            <div className="flex flex-wrap items-center gap-3">
              <input type="file" name="file" accept=".csv,.txt,.tsv" className="text-sm" />
              <label className="flex items-center gap-1.5 text-sm"><input type="radio" name="mode" value="replace" defaultChecked /> Mevcut kalemleri değiştir</label>
              <label className="flex items-center gap-1.5 text-sm"><input type="radio" name="mode" value="append" /> Sona ekle</label>
              <button className="btn-gold">Doğrula ve yükle</button>
            </div>
          </form>
        ) : <p className="mt-3 text-sm text-warn">Belge taslak değil; yükleme için revizyon açın.</p>}
      </section>
    );
  }

  if (tab === 'hizli') {
    const { data: lines } = await supabase.from(`${lineTable}_r`).select('*').eq(`${t}_id`, id).eq('deleted', false).order('item_no');
    return (
      <section className="card m-4 sm:m-6 overflow-x-auto p-4">
        <p className="kicker">Hızlı düzenleme</p>
        <p className="mt-1 text-[13px] text-muted">Her değişiklik geçmişe yazılır.{!editable && ' Belge taslak değil; yalnız görüntüleme.'}</p>
        <div className="mt-3 space-y-2">
          {(lines ?? []).map((l) => (
            <form key={l.id} action={quickEditLine} className="grid items-end gap-1.5 rounded-lg border border-border/60 p-2 text-[12px] sm:grid-cols-12">
              <H t={t} id={id} /><input type="hidden" name="id" value={l.id} />
              <span className="font-mono sm:col-span-1">{fmtNum(l.item_no)}</span>
              <input name="description" defaultValue={l.description} className="input sm:col-span-3" disabled={!editable} />
              <input name="qty" defaultValue={numberInput(l.qty)} className="input" disabled={!editable} />
              <input name="unit" defaultValue={l.unit} className="input" disabled={!editable} />
              <input name="unit_price" defaultValue={t === 'po' ? l.unit_price : l.est_unit_price ?? ''} placeholder="fiyat" className="input" disabled={!editable} />
              <input name="cost_code" defaultValue={l.cost_code ?? ''} placeholder="maliyet" className="input" disabled={!editable} />
              <input name="wps_code" defaultValue={l.wps_code ?? ''} placeholder="WPS" className="input" disabled={!editable} />
              <input name="tag_no" defaultValue={l.tag_no ?? ''} placeholder="etiket" className="input" disabled={!editable} />
              <input name="manufacturer" defaultValue={l.manufacturer ?? ''} placeholder="üretici" className="input" disabled={!editable} />
              {editable && <button className="btn-ghost !px-2 !py-1">Kaydet</button>}
            </form>
          ))}
        </div>
      </section>
    );
  }

  if (tab === 'ekler') {
    const CATS = t === 'mr' ? CATS_MR : CATS_PO;
    const { data: files } = await supabase.from('attachments').select('*').eq('doc_type', t).eq('doc_id', id).order('created_at', { ascending: false });
    return (
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <p className="kicker">Ekler · {files?.length ?? 0}</p>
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
                      <form action={removeAttachment}><H t={t} id={id} /><input type="hidden" name="id" value={x.id} /><button className="text-[12px] text-danger">Sil</button></form>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {!files?.length && <p className="mt-3 text-sm text-muted">Henüz ek yok.</p>}
        </section>
        <section className="card p-4">
          <p className="kicker">Dosya ekle</p>
          <form action={uploadAttachment} className="mt-3 grid gap-2">
            <H t={t} id={id} />
            <select name="category" className="input">{CATS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>
            <input type="file" name="file" required className="text-sm" />
            <button className="btn-gold">Yükle</button>
            <p className="text-[11px] text-muted">En çok 10 MB. Dosyalar özel depoda tutulur; bağlantı 60 saniye geçerlidir.</p>
          </form>
        </section>
      </div>
    );
  }

  if (tab === 'sinif') {
    return (
      <section className="card m-4 sm:m-6 p-4">
        <p className="kicker">Sipariş sınıflandırmaları</p>
        <form action={saveClassifications} className="mt-3 grid gap-2">
          <H t={t} id={id} />
          {CLS.map(([k, l, d]) => (
            <label key={k} className="flex items-start gap-3 rounded-lg border border-border/60 p-3 text-sm">
              <input type="checkbox" name={k} defaultChecked={!!doc[k]} className="mt-1 accent-[#c9a227]" />
              <span><span className="font-medium">{l}</span><span className="block text-[12px] text-muted">{d}</span></span>
            </label>
          ))}
          <div><button className="btn-gold">Kaydet</button></div>
        </form>
      </section>
    );
  }

  if (tab === 'numara') {
    return (
      <section className="card m-4 sm:m-6 max-w-xl p-4">
        <p className="kicker">Numara değiştir</p>
        <p className="mt-1 text-sm">Şu an: <span className="font-mono text-gold">{doc.number}</span></p>
        <form action={changeNumber} className="mt-3 grid gap-2 sm:grid-cols-3">
          <H t={t} id={id} />
          {t === 'mr' ? (<>
            <div><label className="label">Tür</label><select name="mr_type" defaultValue={doc.mr_type} className="input"><option>MR</option><option>SR</option><option>SC</option><option>EQ</option></select></div>
            <div><label className="label">Bölüm</label><input name="division" defaultValue={doc.division} className="input" /></div>
            <div><label className="label">Emtia</label><input name="commodity" defaultValue={doc.commodity} className="input" /></div>
          </>) : (<>
            <div className="sm:col-span-3"><label className="label">Yeni numara</label><input name="number" defaultValue={doc.number} className="input font-mono" /></div>
            <div><label className="label">Bölüm</label><input name="division" defaultValue={doc.division ?? ''} className="input" /></div>
            <div><label className="label">Emtia</label><input name="commodity" defaultValue={doc.commodity ?? ''} className="input" /></div>
          </>)}
          <div className="sm:col-span-3"><button className="btn-gold">Numarayı değiştir</button><span className="ms-3 text-[12px] text-muted">Değişiklik denetim izine yazılır.</span></div>
        </form>
      </section>
    );
  }

  if (tab === 'kilometre') {
    const { data: ms } = await supabase.from('milestones').select('*').eq('doc_type', t).eq('doc_id', id).order('planned_date');
    const today = new Date().toISOString().slice(0, 10);
    return (
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <p className="kicker">Kilometre taşları</p>
          <table className="tbl mt-3"><thead><tr><th>Başlık</th><th>Plan</th><th>Gerçek</th><th>Durum</th><th /></tr></thead>
            <tbody>{(ms ?? []).map((m) => {
              const late = !m.actual_date && m.planned_date && m.planned_date < today;
              return (
                <tr key={m.id}>
                  <td>{m.title}<span className="block text-[11px] text-muted">{m.notes}</span></td>
                  <td>{fmtDate(m.planned_date)}</td><td>{fmtDate(m.actual_date)}</td>
                  <td>{m.actual_date ? <span className="pill border-ok/50 text-ok">Tamam</span> : late ? <span className="pill border-danger/50 text-danger">Gecikti</span> : <span className="pill border-border text-muted">Bekliyor</span>}</td>
                  <td className="whitespace-nowrap">
                    {!m.actual_date && <form action={completeMilestone} className="inline"><H t={t} id={id} /><input type="hidden" name="id" value={m.id} /><button className="text-[12px] text-ok">Tamamla</button></form>}
                    <form action={removeMilestone} className="ms-2 inline"><H t={t} id={id} /><input type="hidden" name="id" value={m.id} /><button className="text-[12px] text-danger">Sil</button></form>
                  </td>
                </tr>);
            })}</tbody></table>
          {!ms?.length && <p className="mt-3 text-sm text-muted">Kilometre taşı yok. Ör. çizim onayı, üretim başlangıcı, FAT, sevk.</p>}
        </section>
        <section className="card p-4">
          <p className="kicker">Ekle</p>
          <form action={addMilestone} className="mt-3 grid gap-2"><H t={t} id={id} />
            <input name="title" required placeholder="ör. Fabrika kabul testi (FAT)" className="input" />
            <DateField name="planned_date" className="input" />
            <textarea name="notes" placeholder="Not" className="input" />
            <button className="btn-gold">+ Kilometre taşı</button>
          </form>
        </section>
      </div>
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
    const views: [string, string][] = [['rev', 'Güncel revizyon geçmişi'], ['tum', 'Tüm revizyonlar kümülatif'], ['add', 'Eklenen satırlar'], ['edit', 'Değişen satırlar'], ['delete', 'Silinen satırlar'], ['satir', 'Satır geçmişi']];
    const base = t === 'mr' ? `/app/requisitions/${id}` : `/app/orders/${id}`;
    return (
      <section className="card m-4 sm:m-6 p-4">
        <div className="flex flex-wrap gap-1.5">
          {views.map(([k, l]) => <Link key={k} href={`${base}?sekme=gecmis&gecmis=${k}`} className={`rounded-full border px-3 py-1 text-[12px] ${v === k ? 'border-gold text-gold' : 'border-border text-muted'}`}>{l}</Link>)}
        </div>
        {v === 'satir' && (
          <form className="mt-3 flex gap-2"><input type="hidden" name="sekme" value="gecmis" /><input type="hidden" name="gecmis" value="satir" />
            <select name="satir" defaultValue={sp.satir} className="input max-w-md">{(lines ?? []).map((l) => <option key={l.id} value={l.id}>{fmtNum(l.item_no)} · {l.description}</option>)}</select>
            <button className="btn-ghost">Göster</button></form>
        )}
        <table className="tbl mt-3"><thead><tr><th>Zaman</th><th>Kişi</th><th>İşlem</th><th>Satır</th><th>Değişen alanlar</th></tr></thead>
          <tbody>{(hist ?? []).map((h) => {
            const a = h.after ?? {}, b = h.before ?? {};
            const changed = h.op === 'edit' ? FIELDS.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])) : [];
            return (
              <tr key={h.id}>
                <td className="whitespace-nowrap text-[12px]">{fmtDateTime(h.at)}</td><td className="text-[12px]">{who(h.actor)}</td>
                <td><span className={`pill ${h.op === 'delete' ? 'border-danger/50 text-danger' : h.op === 'add' ? 'border-ok/50 text-ok' : 'border-warn/50 text-warn'}`}>{OP[h.op] ?? h.op}</span></td>
                <td className="text-[12px]"><span className="font-mono">{fmtNum((a.item_no ?? b.item_no))}</span> {a.description ?? b.description}</td>
                <td className="text-[12px]">{changed.map((k) => <span key={k} className="me-2 inline-block"><span className="text-muted">{k}:</span> <span className="line-through opacity-60">{String(b[k] ?? '—')}</span> → {String(a[k] ?? '—')}</span>)}</td>
              </tr>);
          })}</tbody></table>
        {!hist?.length && <p className="mt-3 text-sm text-muted">Kayıt yok.</p>}
      </section>
    );
  }

  if (tab === 'siparis' && t === 'mr') {
    const { data: rows } = await supabase.from('po_lines_r').select('id, item_no, description, qty, unit, unit_price, po_id, po(number, status, vendors(name)), mr_lines!inner(mr_id, item_no)').eq('mr_lines.mr_id', id);
    return (
      <section className="card m-4 sm:m-6 p-4">
        <p className="kicker">Bu talepten açılan sipariş satırları</p>
        <table className="tbl mt-3"><thead><tr><th>Talep #</th><th>Sipariş</th><th>Tedarikçi</th><th>Tanım</th><th className="text-end">Miktar</th><th className="text-end">Fiyat</th></tr></thead>
          <tbody>{(rows ?? []).map((r: any) => (
            <tr key={r.id}><td className="font-mono">{fmtNum(r.mr_lines?.item_no)}</td><td><Link href={`/app/orders/${r.po_id}`} className="text-gold">{r.po?.number}</Link></td><td>{r.po?.vendors?.name ?? '—'}</td><td>{r.description}</td><td className="text-end">{fmtNum(r.qty, 3)} {r.unit}</td><td className="text-end">{fmtNum(r.unit_price, 4)}</td></tr>
          ))}</tbody></table>
        {!rows?.length && <p className="mt-3 text-sm text-muted">Henüz sipariş yok.</p>}
      </section>
    );
  }

  if (tab === 'revizyon' && t === 'po') {
    const { data: revs } = await supabase.from('po_revisions').select('*').eq('po_id', id).order('rev', { ascending: false });
    return (
      <section className="card m-4 sm:m-6 p-4">
        <div className="flex items-center justify-between"><p className="kicker">Revizyonlar · şu an Rev {doc.rev}</p>
          {doc.status === 'approved' && <form action={snapshotPoRevision}><H t={t} id={id} /><button className="btn-ghost">Revizyon aç (Rev {doc.rev + 1})</button></form>}</div>
        <table className="tbl mt-3"><thead><tr><th>Rev</th><th>Tarih</th><th className="text-end">Satır</th><th className="text-end">Net tutar</th><th>Durum</th></tr></thead>
          <tbody>{(revs ?? []).map((r) => {
            const ls = (r.snapshot?.lines ?? []).filter((l: any) => !l.deleted);
            return <tr key={r.id}><td className="font-mono">{r.rev}</td><td>{fmtDateTime(r.created_at)}</td><td className="text-end">{ls.length}</td><td className="text-end">{fmtNum(ls.reduce((s: number, l: any) => s + Number(l.qty) * Number(l.unit_price), 0))} {r.snapshot?.po?.currency}</td><td>{r.snapshot?.po?.status}</td></tr>;
          })}</tbody></table>
        {!revs?.length && <p className="mt-3 text-sm text-muted">Önceki revizyon yok. Onaylı siparişte "Revizyon aç" o anki hâli saklar.</p>}
      </section>
    );
  }

  if (tab === 'cekis' && t === 'po') {
    const { data: rel } = await supabase.from('po').select('id, number, title, status, created_at').eq('blanket_id', id).order('created_at');
    return (
      <section className="card m-4 sm:m-6 p-4">
        <div className="flex items-center justify-between"><p className="kicker">Çerçeve sipariş çekişleri</p>
          {doc.is_blanket && <form action={createRelease}><H t={t} id={id} /><button className="btn-gold">+ Yeni çekiş</button></form>}</div>
        {!doc.is_blanket && <p className="mt-3 text-sm text-muted">Bu sipariş çerçeve değil.</p>}
        <ul className="mt-3 divide-y divide-border/60 text-sm">{(rel ?? []).map((r) => <li key={r.id} className="flex gap-3 py-2"><Link href={`/app/orders/${r.id}`} className="font-mono text-gold">{r.number}</Link><span className="flex-1">{r.title}</span><span className="text-muted">{r.status}</span></li>)}</ul>
      </section>
    );
  }

  if (tab === 'sevkiyat' && t === 'po') {
    const { data: sh } = await supabase.from('shipments').select('id, scn, description, status, gross_weight, voyages(name)').eq('po_id', id).order('seq');
    return (
      <section className="card m-4 sm:m-6 p-4">
        <div className="flex items-center justify-between"><p className="kicker">Sevkiyatlar</p><Link href={`/app/shipments?po=${id}`} className="btn-ghost">+ Sevkiyat aç</Link></div>
        <table className="tbl mt-3"><thead><tr><th>SCN</th><th>Tanım</th><th>Durum</th><th>Sefer</th><th className="text-end">Brüt kg</th></tr></thead>
          <tbody>{(sh ?? []).map((s: any) => <tr key={s.id}><td><Link href={`/app/shipments/${s.id}`} className="font-mono text-gold">{s.scn}</Link></td><td>{s.description}</td><td>{s.status}</td><td>{s.voyages?.name ?? '—'}</td><td className="text-end">{fmtNum(s.gross_weight)}</td></tr>)}</tbody></table>
        {!sh?.length && <p className="mt-3 text-sm text-muted">Sevkiyat yok.</p>}
      </section>
    );
  }

  if (tab === 'envanter' && t === 'po') {
    const { data: inv } = await supabase.from('inventory_summary').select('*').eq('po_id', id).order('inv_no');
    return (
      <section className="card m-4 sm:m-6 overflow-x-auto p-4">
        <p className="kicker">Envanter kalemleri (sipariş satırlarından otomatik)</p>
        <table className="tbl mt-3"><thead><tr><th>Env. no</th><th>Tanım</th><th className="text-end">Sipariş</th><th className="text-end">Giriş</th><th className="text-end">Çıkış</th><th className="text-end">Zimmet</th><th className="text-end">İade</th><th className="text-end">Ambarda</th></tr></thead>
          <tbody>{(inv ?? []).map((i: any) => <tr key={i.id}><td className="font-mono">{i.inv_no}</td><td>{i.description}</td><td className="text-end">{fmtNum(i.qty, 3)} {i.unit}</td><td className="text-end">{fmtNum(i.received, 3)}</td><td className="text-end">{fmtNum(i.withdrawn, 3)}</td><td className="text-end">{fmtNum(i.debited, 3)}</td><td className="text-end">{fmtNum(i.returned, 3)}</td><td className="text-end font-medium">{fmtNum(i.in_stock, 3)}</td></tr>)}</tbody></table>
      </section>
    );
  }

  if (tab === 'hareket' && t === 'po') {
    const { data: mv } = await supabase.from('stock_moves').select('id, qty, created_at, inventory_items!inner(po_id, description, inv_no), stock_docs(id, number, doc_type, doc_date), warehouses(code)').eq('inventory_items.po_id', id).order('created_at', { ascending: false });
    return (
      <section className="card m-4 sm:m-6 p-4">
        <p className="kicker">Ambar hareketleri</p>
        <table className="tbl mt-3"><thead><tr><th>Belge</th><th>Tür</th><th>Tarih</th><th>Kalem</th><th>Ambar</th><th className="text-end">Miktar</th></tr></thead>
          <tbody>{(mv ?? []).map((m: any) => <tr key={m.id}><td><Link href={`/app/warehouse/${m.stock_docs?.id}`} className="font-mono text-gold">{m.stock_docs?.number}</Link></td><td>{m.stock_docs?.doc_type}</td><td>{fmtDate(m.stock_docs?.doc_date)}</td><td>{m.inventory_items?.inv_no} · {m.inventory_items?.description}</td><td>{m.warehouses?.code}</td><td className={`text-end ${Number(m.qty) < 0 ? 'text-danger' : 'text-ok'}`}>{fmtNum(m.qty, 3)}</td></tr>)}</tbody></table>
        {!mv?.length && <p className="mt-3 text-sm text-muted">Hareket yok.</p>}
      </section>
    );
  }
  if (tab === 'takip' && t === 'po') {
    const { addExpLog, addVdr, updateVdr } = await import('@/app/app/expediting/actions');
    const [{ data: log }, { data: vdr }] = await Promise.all([
      supabase.from('expediting_log').select('*').eq('po_id', id).order('created_at', { ascending: false }),
      supabase.from('vdr_items').select('*').eq('po_id', id).order('code'),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    return (
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
        <section className="card p-4">
          <p className="kicker">Takip günlüğü (expediting) · tedarikçiyle tüm görüşmeler</p>
          <form action={addExpLog} className="mt-2 grid gap-2 sm:grid-cols-4"><input type="hidden" name="po_id" value={id} />
            <select name="kind" className="input"><option value="call">Telefon</option><option value="email">E-posta</option><option value="visit">Fabrika ziyareti</option><option value="note">Not</option></select>
            <select name="risk" className="input"><option value="">Risk yok</option><option value="low">Düşük</option><option value="medium">Orta</option><option value="high">Yüksek (ROS tehlikede)</option></select>
            <DateField name="next_action_date" title="Sonraki takip" className="input" />
            <button className="btn-ghost">Kaydet</button>
            <textarea name="body" required rows={2} placeholder="Görüşme özeti, üretim durumu, yeni ETA…" className="input sm:col-span-4" /></form>
          <ul className="mt-3 space-y-2 text-sm">{(log ?? []).map((l: any) => <li key={l.id} className="rounded-lg bg-surface-2/60 p-2"><p className="text-[11px] text-muted">{fmtDateTime(l.created_at)} · {l.kind}{l.risk ? ` · risk ${l.risk}` : ''}{l.next_action_date ? ` · sonraki takip ${fmtDate(l.next_action_date)}` : ''}</p><p>{l.body}</p></li>)}</ul>
        </section>
        <section className="card overflow-x-auto p-4">
          <p className="kicker">Tedarikçi doküman listesi (VDR)</p>
          <form action={addVdr} className="mt-2 flex flex-wrap gap-2"><input type="hidden" name="po_id" value={id} />
            <select name="set" className="input !w-48"><option value="">Tek doküman</option><option value="equipment">Set: ekipman</option><option value="material">Set: malzeme</option><option value="service">Set: hizmet / taşeron</option></select>
            <input name="code" placeholder="Kod" className="input !w-20" /><input name="title" placeholder="Başlık" className="input !w-44" /><DateField name="due_date" className="input !w-36" /><button className="btn-ghost">Ekle</button></form>
          <table className="tbl mt-2"><thead><tr><th>Kod</th><th>Doküman</th><th>Termin</th><th>Gönderim</th><th>Rev</th><th>İnceleme</th><th /></tr></thead>
            <tbody>{(vdr ?? []).map((v: any) => (
              <tr key={v.id} className={!v.submitted_date && v.due_date && v.due_date < today ? 'text-danger' : ''}>
                <td className="font-mono">{v.code}</td><td>{v.title}</td><td>{fmtDate(v.due_date)}</td>
                <td><DateField form={'v' + v.id} name="submitted_date" defaultValue={v.submitted_date ?? ''} className="input !w-32 !py-0.5" /></td>
                <td><input form={'v' + v.id} name="rev" defaultValue={v.rev ?? ''} className="input !w-12 !py-0.5" /></td>
                <td><select form={'v' + v.id} name="review_code" defaultValue={v.review_code ?? ''} className="input !w-36 !py-0.5"><option value="">—</option><option value="A">A · onaylı</option><option value="B">B · yorumlu onay</option><option value="C">C · ret, tekrar</option><option value="D">D · bilgi için</option></select></td>
                <td><form id={'v' + v.id} action={updateVdr}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="po_id" value={id} /><button className="text-[12px] text-gold">Kaydet</button></form></td>
              </tr>))}</tbody></table>
          {!vdr?.length && <p className="mt-2 text-sm text-muted">Doküman beklentisi tanımlanmadı.</p>}
        </section>
      </div>
    );
  }

  if (tab === 'durum' && t === 'mr') {
    const [{ data: ls }, { data: rl }, { data: pl }] = await Promise.all([
      supabase.from('mr_lines_r').select('id, item_no, rev, description, qty, unit, deleted, ros_date').eq('mr_id', id).order('item_no'),
      supabase.from('rfq_lines').select('mr_line_id, qty, rfq(number, status)'),
      supabase.from('po_lines_r').select('id, mr_line_id, qty, deleted, po(number, status)').not('mr_line_id', 'is', null),
    ]);
    const ids = (pl ?? []).map((x: any) => x.id);
    const { data: inv } = ids.length ? await supabase.from('inventory_summary').select('po_line_id, received, withdrawn').in('po_line_id', ids) : { data: [] as any[] };
    return (
      <section className="card m-4 sm:m-6 overflow-x-auto p-4">
        <div className="flex items-center"><p className="kicker flex-1">Kalem durum raporu · talep → RFQ → sipariş → ambar</p><a href={`/api/lines/durum/${id}`} className="text-[12px] text-gold">⤓ Excel</a></div>
        <table className="tbl mt-3"><thead><tr><th>#</th><th>Rev</th><th>Tanım</th><th className="text-end">Talep</th><th>RFQ</th><th className="text-end">Siparişli</th><th>Sipariş(ler)</th><th className="text-end">Ambara giren</th><th className="text-end">Çıkış</th><th className="text-end">Kalan (sipariş bekleyen)</th><th>ROS</th><th>Durum</th></tr></thead>
          <tbody>{(ls ?? []).map((l: any) => {
            const r = (rl ?? []).filter((x: any) => x.mr_line_id === l.id);
            const p = (pl ?? []).filter((x: any) => x.mr_line_id === l.id && !x.deleted);
            const ord = p.reduce((a: number, x: any) => a + Number(x.qty), 0);
            const rec = (inv ?? []).filter((x: any) => p.some((y: any) => y.id === x.po_line_id)).reduce((a: number, x: any) => a + Number(x.received), 0);
            const wd = (inv ?? []).filter((x: any) => p.some((y: any) => y.id === x.po_line_id)).reduce((a: number, x: any) => a + Number(x.withdrawn), 0);
            const rem = l.deleted ? 0 : Number(l.qty) - ord;
            const st = l.deleted ? 'Silindi' : rec >= Number(l.qty) ? 'Teslim alındı' : rec > 0 ? 'Kısmi teslim' : ord >= Number(l.qty) ? 'Siparişte' : ord > 0 ? 'Kısmi sipariş' : r.length ? 'Teklifte' : 'Sipariş bekliyor';
            return <tr key={l.id} className={l.deleted ? 'line-through opacity-60' : ''}><td className="font-mono">{fmtNum(l.item_no)}</td><td>{l.rev}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)} {l.unit}</td>
              <td className="text-[11px]">{r.map((x: any) => x.rfq?.number).join(', ') || '—'}</td><td className="text-end">{fmtNum(ord, 3)}</td><td className="text-[11px]">{p.map((x: any) => x.po?.number).join(', ') || '—'}</td>
              <td className="text-end">{fmtNum(rec, 3)}</td><td className="text-end">{fmtNum(wd, 3)}</td><td className={`text-end ${rem > 0 ? 'text-warn' : ''}`}>{fmtNum(rem, 3)}</td><td>{fmtDate(l.ros_date)}</td><td className="text-[12px]">{st}</td></tr>;
          })}</tbody></table>
      </section>
    );
  }
  return null;
}
