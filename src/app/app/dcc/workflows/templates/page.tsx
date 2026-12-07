import Link from 'next/link';
import { dccPage, pickerOptions, curProject } from '@/lib/dcc-server';
import { loadCfg } from '@/lib/dcc-config';
import { fmtDate } from '@/lib/format';
import { DCC_BASE } from '@/lib/dcc';
import { DHead, Tag, Btn, Ok } from '../../kit';
import Picker from '../../Picker';
import StepEditor from '../../StepEditor';
import { saveTemplate, templateOp } from '../../wf-actions';

/** İş akışı şablonları (Aconex Workflow Templates): ad, not, sonucu belirleyen kural, başlatan seçenekleri, transmittal ayarları, adım tamamlanma kuralları, son transmittal, adımlar. Taslak → Etkin. */
export default async function Templates({ searchParams: sp }: { searchParams: { id?: string; new?: string; ok?: string } }) {
  const { supabase: s, org } = await dccPage();
  const p = curProject();
  const [{ data: list }, cfg, opts, { data: pj }] = await Promise.all([
    s.from('dc_wf_templates').select('id, name, status, steps, outcome_rule, on_reject, project_id, created_at, projects(job_no)').order('status').order('name'),
    loadCfg(s, p || null), pickerOptions(s, p || null), s.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
  ]);
  const edit = sp.new ? ({} as any) : sp.id ? (await s.from('dc_wf_templates').select('*').eq('id', sp.id).maybeSingle()).data : null;
  const steps = ((edit?.steps ?? []) as any[]).map((x, i) => ({ name: x.name, stage: x.stage ?? i + 1, days: x.days ?? 5, participants: x.participants ?? x.reviewers ?? [], cc: x.cc ?? [] }));
  return (
    <div>
      <DHead title="İş akışı şablonları" sub={`${org.name} · her proje en az bir şablonla çalışır; etkin şablonla iş akışı başlatılır`} right={<Btn href="?new=1" gold>Yeni şablon</Btn>} />
      {sp.ok && <Ok>{sp.ok === 'etkin' ? 'Şablon etkin: iş akışı başlatırken seçilebilir.' : 'Şablon taslak olarak kaydedildi.'}</Ok>}
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-[380px_1fr]">
        <div className="card h-fit overflow-hidden">
          <table className="tbl">
            <thead><tr><th>Şablon</th><th>Adım</th><th>Durum</th><th /></tr></thead>
            <tbody>{(list ?? []).map((t: any) => (
              <tr key={t.id} className={t.id === sp.id ? 'bg-gold/5' : ''}>
                <td><Link href={`?id=${t.id}`} className="text-gold">{t.name}</Link><div className="text-[11px] text-muted">{t.projects?.job_no ?? 'tüm projeler'} · {t.outcome_rule === 'lowest' ? 'en düşük sonuç' : 'son adım sonucu'}</div></td>
                <td>{(t.steps ?? []).length}</td>
                <td><Tag tone={t.status === 'active' ? 'ok' : 'muted'}>{t.status === 'active' ? 'Etkin' : 'Taslak'}</Tag></td>
                <td><form action={templateOp} className="flex gap-2 text-[12px]"><input type="hidden" name="id" value={t.id} />
                  <button name="op" value="copy" className="text-muted hover:text-ink">Kopyala</button>
                  {t.status === 'active' ? <button name="op" value="draft" className="text-muted hover:text-ink">Taslağa al</button> : <button name="op" value="delete" className="text-muted hover:text-danger">Sil</button>}</form></td>
              </tr>
            ))}</tbody>
          </table>
          {!(list ?? []).length && <p className="p-4 text-[13px] text-muted">Şablon yok. “Yeni şablon” ile başlayın.</p>}
        </div>

        {edit ? (
          <form action={saveTemplate} className="space-y-4">
            {edit.id && <input type="hidden" name="id" value={edit.id} />}
            <input type="hidden" name="status" value={edit.status ?? 'draft'} />
            <section className="card grid gap-3 p-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><label htmlFor="t-n" className="label">Şablon adı *</label><input id="t-n" name="name" required defaultValue={edit.name} className="input" placeholder="Örn. Yangın tesisatı atölye çizimleri" /></div>
              <div className="sm:col-span-2"><label htmlFor="t-no" className="label">İş akışı notu (inceleyicilere gösterilir)</label><textarea id="t-no" name="note" rows={2} defaultValue={edit.note ?? ''} className="input" /></div>
              <div><label htmlFor="t-p" className="label">Proje</label><select id="t-p" name="project_id" defaultValue={edit.project_id ?? ''} className="input"><option value="">Tüm projeler</option>{(pj ?? []).map((x) => <option key={x.id} value={x.id}>{x.job_no} · {x.name}</option>)}</select></div>
              <div><label htmlFor="t-or" className="label">İş akışı sonucunu belirleyen</label><select id="t-or" name="outcome_rule" defaultValue={edit.outcome_rule ?? 'final'} className="input"><option value="final">Son adımın sonucu</option><option value="lowest">En düşük adım sonucu (herhangi bir red süreci bitirir)</option></select></div>
              <fieldset className="sm:col-span-2"><legend className="label">Başlatan seçenekleri</legend>
                <div className="flex flex-wrap gap-4 text-[13px]">
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="init_change_days" defaultChecked={edit.init_change_days ?? true} />Adım sürelerini değiştirebilir</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="init_change_people" defaultChecked={edit.init_change_people ?? true} />Katılımcıları değiştirebilir</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="init_skip" defaultChecked={edit.init_skip ?? true} />Adım atlayabilir</label>
                </div></fieldset>
              <div><label htmlFor="t-r" className="label">Transmittal ayarı · gönderim nedeni</label><select id="t-r" name="reason" defaultValue={edit.reason_for_issue ?? 'IFR'} className="input">{cfg.list('reason_for_issue').map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}</select></div>
              <div><label htmlFor="t-s" className="label">İnceleme sonuç seti</label><select id="t-s" name="review_set_id" defaultValue={edit.review_set_id ?? ''} className="input"><option value="">Proje varsayılanı</option>{cfg.sets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
              <div><label htmlFor="t-pr" className="label">Varsayılan kural · paralel adımlar tamamlanır</label><select id="t-pr" name="parallel_rule" defaultValue={edit.parallel_rule ?? 'all'} className="input"><option value="all">Hepsi bitince</option><option value="any">Biri bitince</option></select></div>
              <div><label htmlFor="t-rj" className="label">Varsayılan kural · reddedilirse</label><select id="t-rj" name="on_reject" defaultValue={edit.on_reject ?? 'continue'} className="input"><option value="continue">Sonraki adımla devam et</option><option value="return">Başlatana dön</option><option value="terminate">Sonlandır</option></select></div>
              <div className="sm:col-span-2"><Picker name="final_cc" label="Son transmittal · ek Bilgi (Cc) alıcıları" options={opts} initial={edit.final_cc ?? []} /></div>
            </section>
            <section className="card p-4"><p className="mb-3 font-semibold">Adımlar</p><StepEditor key={edit.id ?? 'new'} options={opts} init={steps} /></section>
            <div className="flex gap-2"><button name="intent" value="draft" className="btn-ghost">Taslak kaydet</button><button name="intent" value="activate" className="btn-gold">Kaydet ve etkinleştir</button>
              {edit.created_at && <span className="self-center text-[12px] text-muted">Oluşturuldu {fmtDate(edit.created_at)}. Etkin şablonda yapılan değişiklik devam eden iş akışlarını değiştirmez.</span>}</div>
          </form>
        ) : <div className="card p-6 text-[13px] text-muted">Düzenlemek için soldan bir şablon seçin ya da yeni şablon oluşturun.</div>}
      </div>
    </div>
  );
}
