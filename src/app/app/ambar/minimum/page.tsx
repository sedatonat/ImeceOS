import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum, fmtDate } from '@/lib/format';
import { saveMinStock, deleteMinStock, approveMinStock, createReorderMr } from '../actions';

const POLICY: [string, string][] = [['fixed', 'Sabit miktar'], ['cover', 'Gün kadar karşıla'], ['eoq', 'Ekonomik sipariş (EOQ ≈)']];

/**
 * Minimum stok (saha ekibinin kurgusu): taban stok + yeniden sipariş noktası (min + teslim süresi × günlük tüketim) + sipariş politikası.
 * Ambar şefi tanımlar → maliyet birimi onaylar → aynı malzeme grubu tek MR'da toplanır → MR açılır (elle ya da otomatik).
 */
export default async function MinStock({ searchParams }: { searchParams: { w?: string; e?: string } }) {
  const { supabase } = await requireActive();
  const [{ data: whs }, { data: rules }, { data: stock }] = await Promise.all([
    supabase.from('warehouses').select('id, code, name').order('code'),
    supabase.from('min_stock').select('*, warehouses(code), mr:last_mr_id(id, number)').order('material_group').order('description'),
    supabase.from('v_stock').select('warehouse_id, stock_code, description, qty'),
  ]);
  const wid = searchParams.w ?? whs?.[0]?.id;
  const have = (r: any) => (stock ?? []).filter((s) => s.warehouse_id === r.warehouse_id && (r.stock_code ? s.stock_code === r.stock_code : s.description?.toLowerCase().includes(r.description.toLowerCase()))).reduce((a, s) => a + Number(s.qty), 0);
  const calc = (r: any) => {
    const h = have(r), min = Number(r.min_qty ?? 0), rop = min + Number(r.lead_days) * Number(r.daily_usage);
    const D = Number(r.daily_usage) * 365;
    const q = r.policy === 'cover' ? Math.max(rop - h, 0) + Number(r.cover_days) * Number(r.daily_usage) : r.policy === 'eoq' ? Math.max(Math.round(Math.sqrt((2 * D * 50) / 1)), Number(r.reorder_qty ?? 0)) : Number(r.reorder_qty ?? 0) || Math.max(rop - h, 0);
    return { h, min, rop, q: Math.ceil(q), state: h < min ? 'under' : h <= rop ? 'reorder' : 'ok', days: Number(r.daily_usage) ? h / Number(r.daily_usage) : null };
  };
  const L = (rules ?? []).filter((r: any) => !wid || r.warehouse_id === wid).map((r: any) => ({ r, c: calc(r) }));
  const due = L.filter((x) => x.c.state !== 'ok' && x.r.status === 'approved');
  const groups = Array.from(new Set(L.map((x) => x.r.material_group ?? '(grupsuz)')));
  const edit = (rules ?? []).find((r: any) => r.id === searchParams.e);
  const C = { under: 'text-danger', reorder: 'text-warn', ok: '' } as const;
  return (
    <div>
      <PageHead title="Minimum stok" kicker="Taban stok · yeniden sipariş noktası = min + teslim süresi × günlük tüketim · sipariş politikası · maliyet onayı · gruplu MR">
        <form className="flex gap-2"><select name="w" defaultValue={wid} className="input !w-56">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select><button className="btn-ghost">Göster</button></form>
      </PageHead>
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="card p-3"><p className="kicker">Kural</p><p className="font-mono text-xl">{L.length}</p></div>
            <div className="card p-3"><p className="kicker">Yeniden sipariş noktasında</p><p className="font-mono text-xl text-warn">{L.filter((x) => x.c.state === 'reorder').length}</p></div>
            <div className="card p-3"><p className="kicker">Taban stok altında</p><p className="font-mono text-xl text-danger">{L.filter((x) => x.c.state === 'under').length}</p></div>
          </div>
          <form action={createReorderMr} className="card overflow-x-auto p-2">
            <input type="hidden" name="warehouse_id" value={wid} />
            <div className="flex items-center gap-3 p-2"><p className="flex-1 font-semibold">Kurallar · malzeme grubuna göre</p>{due.length > 0 && <button className="btn-gold">Seçililerden MR aç ({due.length} öneri)</button>}</div>
            <table className="tbl"><thead><tr><th></th><th>Stok kodu</th><th>Tanım</th><th className="text-end">Stok</th><th className="text-end">Min</th><th className="text-end">Yeniden sip. noktası</th><th className="text-end">Kalan gün</th><th>Politika</th><th className="text-end">Önerilen sipariş</th><th>Onay</th><th>Son MR</th><th></th></tr></thead>
              {groups.map((g) => (
                <tbody key={g}><tr><td colSpan={12} className="bg-surface-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{g}</td></tr>
                  {L.filter((x) => (x.r.material_group ?? '(grupsuz)') === g).map(({ r, c }) => (
                    <tr key={r.id} className={C[c.state as keyof typeof C]}>
                      <td>{c.state !== 'ok' && r.status === 'approved' && <input type="checkbox" name="rid" value={r.id} defaultChecked />}</td>
                      <td className="font-mono text-[12px]">{r.stock_code ?? '—'}</td><td>{r.description}{r.auto_mr && <span className="ms-1 pill border-gold text-gold">otomatik MR</span>}</td>
                      <td className="text-end font-mono">{fmtNum(c.h, 0)} {r.unit}</td><td className="text-end font-mono">{fmtNum(c.min, 0)}</td><td className="text-end font-mono">{fmtNum(c.rop, 0)}</td>
                      <td className="text-end font-mono">{c.days === null ? '—' : fmtNum(c.days, 0)}</td><td className="text-[12px]">{POLICY.find((p) => p[0] === r.policy)?.[1]}</td>
                      <td className="text-end"><input name={`q_${r.id}`} defaultValue={c.q} className="input !w-20 !py-0.5 text-end" /></td>
                      <td className="text-[12px]">{r.status === 'approved' ? <span className="text-ok">onaylı {fmtDate(r.approved_at)}</span> : <span className="text-warn">maliyet onayı bekliyor</span>}</td>
                      <td>{r.mr ? <Link href={`/app/talepler/${r.mr.id}`} className="font-mono text-[11px] text-gold">{r.mr.number}</Link> : '—'}</td>
                      <td className="whitespace-nowrap text-[11px]"><Link href={`?w=${wid}&e=${r.id}`} className="text-gold">düzenle</Link></td>
                    </tr>))}</tbody>))}
            </table>
            {!L.length && <p className="p-3 text-sm text-muted">Bu ambarda kural yok.</p>}
          </form>
          <div className="card p-3 text-[12px] text-muted"><b className="text-ink">Neden?</b> Uzun aralıklarla tekrar alınan sarf malzemede unutmayı ve geç siparişi önlemek, kaynak elektrodu gibi proje malzemesinde işin durmasını engellemek, daha az PO ile işlem maliyetini ve satın alma yükünü azaltmak, ölçek ekonomisiyle daha verimli ihale. Onay tabloda tıklanarak değil maliyet birimince aşağıdaki listeden verilir.</div>
          <div className="card p-3"><p className="mb-2 font-semibold">Maliyet onayı bekleyen kurallar</p>
            {(rules ?? []).filter((r: any) => r.status !== 'approved').map((r: any) => <div key={r.id} className="flex items-center gap-2 border-b border-border/60 py-1 text-[12px]"><span className="flex-1">{r.warehouses?.code} · {r.description} · min {fmtNum(r.min_qty, 0)} · {r.daily_usage}/gün · {r.lead_days} gün teslim</span>
              {['approved', 'draft'].map((t) => <form key={t} action={approveMinStock}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={t} /><button className={t === 'approved' ? 'text-ok' : 'text-muted'}>{t === 'approved' ? 'Onayla' : 'Geri gönder'}</button></form>)}</div>)}
            {!(rules ?? []).some((r: any) => r.status !== 'approved') && <p className="text-[12px] text-muted">Bekleyen yok.</p>}</div>
        </div>
        <form action={saveMinStock} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">{edit ? 'Kuralı düzenle' : 'Kural ekle'}</p>{edit && <input type="hidden" name="id" value={edit.id} />}
          <select name="warehouse_id" defaultValue={edit?.warehouse_id ?? wid} className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}</select>
          <input name="stock_code" defaultValue={edit?.stock_code ?? ''} placeholder="Stok kodu" className="input" />
          <input name="description" defaultValue={edit?.description ?? ''} required placeholder="Tanım (ör. kaynak elektrodu 3,25)" className="input" />
          <input name="material_group" defaultValue={edit?.material_group ?? ''} placeholder="Malzeme grubu (aynı MR'da toplanır)" className="input" />
          <div className="grid grid-cols-3 gap-2"><label className="text-[11px] text-muted">Birim<input name="unit" defaultValue={edit?.unit ?? 'EA'} className="input mt-1" /></label><label className="text-[11px] text-muted">Taban (min)<input name="min_qty" required defaultValue={edit?.min_qty ?? ''} className="input mt-1" /></label><label className="text-[11px] text-muted">Sabit sipariş<input name="reorder_qty" defaultValue={edit?.reorder_qty ?? ''} className="input mt-1" /></label></div>
          <div className="grid grid-cols-3 gap-2"><label className="text-[11px] text-muted">Teslim (gün)<input name="lead_days" defaultValue={edit?.lead_days ?? 14} className="input mt-1" /></label><label className="text-[11px] text-muted">Günlük tüketim<input name="daily_usage" defaultValue={edit?.daily_usage ?? 0} className="input mt-1" /></label><label className="text-[11px] text-muted">Karşılama (gün)<input name="cover_days" defaultValue={edit?.cover_days ?? 30} className="input mt-1" /></label></div>
          <select name="policy" defaultValue={edit?.policy ?? 'fixed'} className="input">{POLICY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="auto_mr" defaultChecked={edit?.auto_mr} /> Otomatik MR önerisi (uyarı merkezine her gün düşer)</label>
          <button className="btn-gold w-full">{edit ? 'Kaydet (onay yeniden gerekir)' : 'Ekle'}</button>
          {edit && <button formAction={deleteMinStock} className="w-full text-[12px] text-danger">Kuralı sil</button>}
          <p className="text-[11px] text-muted">Yeniden sipariş noktası = taban + teslim süresi × günlük tüketim. Böylece yeni sipariş gelene kadar taban altına inilmez.</p>
        </form>
      </div>
    </div>
  );
}
