import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { SidePanel } from '@/components/ui';
import { DISC, FORM_TYPE, ITEM_KIND, QC, discLabel, itemsToText, limits } from '@/lib/qaqc';
import { Empty, F, Flash, Head, NotInstalled } from '../ui';
import { saveChecklist } from '../actions';

export const dynamic = 'force-dynamic';

/** Kontrol listesi şablonları (ITR / muayene formu). Maddeler: uygun-değil, ölçüm (min/max/birim), metin, fotoğraf; kritik madde C sonucu gerektirir. */
export default async function Checklists({ searchParams: sp }: { searchParams: { id?: string; new?: string; ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('qc_checklists').select('*').order('code');
  if (error) return <NotInstalled />;
  const { data: dept } = await supabase.rpc('qc_is_dept');
  const rows = data ?? [];
  const cur = rows.find((r: any) => r.id === sp.id);
  const open = !!cur || !!sp.new;
  return (
    <div className="min-w-0">
      <Head kicker="kontrol listeleri" title="Kontrol listesi şablonları"
        sub="Muayene sırasında telefonda doldurulan formlar. Uygun olmayan madde otomatik punch açar; kritik madde uygun değilse sonuç C olur ve NCR önerilir (Autodesk Build / Dalux otomatik görev). ITP faaliyetine bağlanan liste talep açılınca kendiliğinden gelir.">
        {dept && <Link href={`${QC}/checklists?new=1`} className="btn-gold">Yeni şablon</Link>}
      </Head>
      <Flash sp={sp} />
      <div className="grid gap-3 p-4 sm:p-6 md:grid-cols-2 xl:grid-cols-3">
        {rows.length ? rows.map((c: any) => (
          <Link key={c.id} href={`${QC}/checklists?id=${c.id}`} className={`card block p-4 transition hover:border-layer/60 ${c.is_active ? '' : 'opacity-60'}`}>
            <p className="flex items-center justify-between gap-2"><span className="code">{c.code}</span><span className="chip">{FORM_TYPE[c.form_type]}</span></p>
            <p className="mt-1 font-medium">{c.name}</p>
            <p className="text-[12px] text-muted">{discLabel(c.discipline)} · {c.items.length} madde · {c.items.filter((x: any) => x.crit).length} kritik · v{c.version}</p>
            <ul className="mt-2 space-y-0.5 text-[12px] text-muted">{c.items.slice(0, 4).map((it: any, i: number) => <li key={i} className="truncate">• {it.t}{it.k === 'number' ? ` (${limits(it)})` : ''}</li>)}{c.items.length > 4 && <li>…</li>}</ul>
          </Link>)) : <Empty t="Şablon yok" />}
      </div>
      {open && (
        <SidePanel title={cur ? `${cur.code} · ${cur.name}` : 'Yeni kontrol listesi'} sub={cur ? `v${cur.version} · kaydedince sürüm artar; açık muayeneler eski maddeleriyle kalır` : undefined} close={`${QC}/checklists`} wide>
          <form action={saveChecklist} className="space-y-3">
            {cur && <><input type="hidden" name="id" value={cur.id} /><input type="hidden" name="version" value={cur.version} /></>}
            <div className="grid grid-cols-2 gap-3">
              <F l="Kod"><input name="code" defaultValue={cur?.code ?? ''} required className="input" placeholder="CIV-RC-01" /></F>
              <F l="Tür"><select name="form_type" defaultValue={cur?.form_type ?? 'WIR'} className="input">{Object.entries(FORM_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
              <F l="Ad" className="col-span-2"><input name="name" defaultValue={cur?.name ?? ''} required className="input" /></F>
              <F l="Disiplin"><select name="discipline" defaultValue={cur?.discipline ?? ''} className="input"><option value="">—</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
              <label className="flex items-end gap-2 pb-2 text-[13px]"><input type="checkbox" name="passive" defaultChecked={cur ? !cur.is_active : false} className="h-4 w-4" /> Pasif</label>
            </div>
            <F l="Maddeler · her satır bir madde">
              <textarea name="items" rows={14} defaultValue={cur ? itemsToText(cur.items) : '! Donatı çapı ve adedi çizimle uyumlu | check\n! Paspay | number | 40 | | mm\nEtriye aralığı | number | | 150 | mm\nGenel görünüm | photo'} className="input font-mono text-[12px]" />
            </F>
            <p className="text-[11px] text-muted">Biçim: <code>metin | tür | min | max | birim</code> · tür: {Object.entries(ITEM_KIND).map(([k, l]) => `${k} (${l})`).join(', ')} · başına <code>!</code> = kritik madde.</p>
            {dept ? <button className="btn-gold">Kaydet</button> : <p className="text-[12px] text-muted">Şablonları yalnız Kalite ekibi değiştirir.</p>}
          </form>
        </SidePanel>)}
    </div>
  );
}
