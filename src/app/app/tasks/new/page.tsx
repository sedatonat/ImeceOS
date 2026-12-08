import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { PRIORITY } from '@/lib/tasks';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import { createItem } from '../actions';
import { Field, Flash, Head, NotInstalled } from '../ui';

export const dynamic = 'force-dynamic';

/** Görev oluştur (Jira Create): alan, tip, özet, atanan, termin; ERP bağlantıları (T-02) ve checklist ilk anda girilebilir. */
export default async function NewItem({ searchParams }: { searchParams: { space?: string; parent?: string; type?: string; ok?: string; err?: string } }) {
  const { supabase, user } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const [{ data: sp }, { people }] = await Promise.all([supabase.from('tm_spaces').select('id, key, name').is('archived_at', null).order('key'), loadPeople(supabase)]);
  const def = (sp ?? []).find((s: any) => s.key === (searchParams.space ?? '').toUpperCase())?.id ?? '';
  return (
    <div className="min-w-0">
      <Head kicker="Oluştur" title="Görev oluştur" sub="Anahtar alanın anahtarından üretilir (IST01-PRC-143). Bağlı kayıt (PO, sefer, MR) başlıkta çip olarak görünür (T-04)." />
      <Flash sp={searchParams} />
      <form action={createItem} className="grid max-w-5xl gap-6 p-6 lg:grid-cols-[1fr_320px]">
        <input type="hidden" name="back" value="/app/tasks/new" />
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field l="Alan *"><select name="space_id" defaultValue={def} required className="input"><option value="">Seçin</option>{(sp ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.key} · {s.name}</option>)}</select></Field>
            <Field l="Görev tipi"><select name="type_code" defaultValue={searchParams.type ?? 'TSK'} className="input">{cat.types.filter((t) => t.level >= 0).map((t) => <option key={t.code} value={t.code}>{t.code} · {t.name} ({cat.W[t.workflow_code]?.name})</option>)}</select></Field>
          </div>
          <Field l="Özet *"><input name="title" required autoFocus className="input" placeholder="Chiller PO onayı — 2 adet 450 kW" /></Field>
          <Field l="Açıklama"><textarea name="description" rows={6} className="input" /></Field>
          <Field l="ERP bağlantıları (virgülle) — WPS, maliyet kodu, kalem kodu, MR/RFQ/PO/sefer"><input name="records" className="input font-mono text-[13px]" placeholder="WPS:03.02.04, CC:C-3240, ITM:MEC-CHL-0450, PO-2026-0418" /></Field>
          <Field l="Checklist (satır başına bir madde)"><textarea name="checklist" rows={4} className="input" placeholder={'Teknik değerlendirme tablosu\nTicari karşılaştırma\nTeslim süresi ROS ile uyumlu'} /></Field>
        </div>
        <div className="card h-fit space-y-3 p-4">
          <Field l="Atanan"><select name="assignee_id" defaultValue={user.id} className="input"><option value="">Atanmamış</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field l="Öncelik"><select name="priority" defaultValue="normal" className="input">{PRIORITY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l="Başlangıç"><DateField name="start_date" className="input" /></Field><Field l="Termin"><DateField name="due_date" className="input" /></Field></div>
          <Field l="Tahmini (saat)"><input type="number" step="0.5" name="estimate_h" className="input" /></Field>
          <Field l="Üst görev / ana iş (anahtar)"><input name="parent_key" defaultValue={searchParams.parent ?? ''} className="input font-mono uppercase" placeholder="IST01-PRC-128" /></Field>
          <Field l="Etiketler (virgülle)"><input name="labels" className="input" /></Field>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="confidential" /> Gizli</label>
          <button className="btn-gold w-full">Oluştur</button>
        </div>
      </form>
    </div>
  );
}
