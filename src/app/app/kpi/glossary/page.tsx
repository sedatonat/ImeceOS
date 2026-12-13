import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { saveKpiDef } from '../actions';

/** KPI sözlüğü: formül, kaynak alan, ağırlıklandırma, çakışma, hedef, sürüm geçmişi. Formül değişince eski sürüm geçmişe yazılır. */
export default async function Sozluk() {
  const { supabase, profile } = await requireActive();
  const [{ data: defs }, { data: hist }] = await Promise.all([supabase.from('kpi_definitions').select('*').order('family').order('code'), supabase.from('kpi_definition_history').select('*').order('changed_at', { ascending: false })]);
  const canEdit = ['admin', 'manager'].includes(profile.role);
  return (
    <div>
      <PageHead title="KPI sözlüğü" kicker="Her kriterin formülü, kaynak alanı, ağırlığı, çakıştığı kriterler ve sürüm geçmişi tek yerde"><Link href="/app/kpi" className="btn-ghost">KPI merkezi</Link></PageHead>
      <div className="grid gap-3 p-4 sm:p-6 xl:grid-cols-2">
        {(defs ?? []).map((d) => (
          <form key={d.code} action={saveKpiDef} className="card space-y-2 p-4">
            <input type="hidden" name="code" value={d.code} />
            <div className="flex items-center gap-2"><span className="font-mono text-gold">{d.code}</span><input name="name" defaultValue={d.name} disabled={!canEdit} className="input !py-1 font-semibold" /><span className="pill border-border text-muted">v{d.version}</span><span className="pill border-border text-muted">{d.family}</span></div>
            <label className="block text-[11px] text-muted">Formül<textarea name="formula" defaultValue={d.formula} disabled={!canEdit} rows={3} className="input mt-1" /></label>
            <label className="block text-[11px] text-muted">Kaynak alanlar<input name="source" defaultValue={d.source} disabled={!canEdit} className="input mt-1" /></label>
            <div className="grid grid-cols-4 gap-2">
              <label className="text-[11px] text-muted">Ağırlıklandırma<select name="weighting" defaultValue={d.weighting} disabled={!canEdit} className="input mt-1"><option value="both">Adet + tutar</option><option value="count">Adet</option><option value="amount">Tutar</option></select></label>
              <label className="text-[11px] text-muted">Hedef %<input name="target_pct" defaultValue={d.target_pct ?? ''} disabled={!canEdit} className="input mt-1" /></label>
              <label className="text-[11px] text-muted">Bileşik ağırlık<input name="weight" defaultValue={d.weight} disabled={!canEdit} className="input mt-1" /></label>
              <label className="flex items-end gap-2 text-[11px] text-muted"><input type="checkbox" name="active" defaultChecked={d.active} disabled={!canEdit} /> Aktif</label>
            </div>
            <label className="block text-[11px] text-muted">Çakışma notu<input name="overlap_note" defaultValue={d.overlap_note ?? ''} disabled={!canEdit} className="input mt-1" /></label>
            <label className="block text-[11px] text-muted">Örnek / not<input name="notes" defaultValue={d.notes ?? ''} disabled={!canEdit} className="input mt-1" /></label>
            {canEdit && <div className="flex gap-2"><input name="reason" placeholder="Formül değiştiyse gerekçe" className="input !py-1" /><button className="btn-gold">Kaydet</button></div>}
            {(hist ?? []).filter((h) => h.code === d.code).map((h) => <p key={h.id} className="text-[11px] text-muted">v{h.version} · {fmtDateTime(h.changed_at)} · {h.reason}: <i>{h.formula}</i></p>)}
          </form>))}
      </div>
    </div>
  );
}
