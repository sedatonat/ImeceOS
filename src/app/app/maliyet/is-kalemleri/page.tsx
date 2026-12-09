import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { CostNav } from '../nav';
import { saveWorkItem } from '../actions';

/** Ortak iş kalemleri (alt kademeli BOQ): aynı iş her WPS'te aynı kodla girildiğinde proje genelinde toplam metraj,
 *  bütçe, talep ve sipariş miktarı tek satırda okunur. Üst kademe, altındaki tüm kodların toplamıdır. */
export default async function IsKalemleri({ searchParams }: { searchParams: { p?: string } }) {
  const { supabase } = await requireActive();
  const [{ data: wi }, { data: projects }] = await Promise.all([supabase.from('work_items').select('*').order('code'), supabase.from('projects').select('id, job_no, name').order('job_no')]);
  const pid = searchParams.p ?? '';
  let bq: any = supabase.from('budget_lines').select('work_code, qty, unit, original_amount, approved_changes, wps_code').not('work_code', 'is', null);
  if (pid) bq = bq.eq('project_id', pid);
  const [{ data: bl }, { data: ml }, { data: pl }, { data: mrs }, { data: pos }] = await Promise.all([
    bq, supabase.from('mr_lines_r').select('work_code, qty, unit, mr_id').eq('deleted', false).not('work_code', 'is', null),
    supabase.from('po_lines_r').select('work_code, qty, unit, unit_price, po_id').eq('deleted', false).not('work_code', 'is', null),
    supabase.from('mr').select('id, project_id'), supabase.from('po').select('id, project_id'),
  ]);
  const inP = (rows: any[], key: string, parents: any[]) => (pid ? rows.filter((r) => parents.find((x) => x.id === r[key])?.project_id === pid) : rows);
  const M = inP(ml ?? [], 'mr_id', mrs ?? []), P = inP(pl ?? [], 'po_id', pos ?? []);
  const under = (c: string, w: string) => w === c || w.startsWith(c + '.');
  const roll = (c: string) => {
    const b = (bl ?? []).filter((r: any) => under(c, r.work_code)); const m = M.filter((r: any) => under(c, r.work_code)); const p = P.filter((r: any) => under(c, r.work_code));
    return { bq: b.reduce((a: number, r: any) => a + Number(r.qty ?? 0), 0), ba: b.reduce((a: number, r: any) => a + Number(r.original_amount) + Number(r.approved_changes), 0), wps: new Set(b.map((r: any) => r.wps_code)).size,
      mq: m.reduce((a: number, r: any) => a + Number(r.qty ?? 0), 0), pq: p.reduce((a: number, r: any) => a + Number(r.qty ?? 0), 0), pa: p.reduce((a: number, r: any) => a + Number(r.qty ?? 0) * Number(r.unit_price ?? 0), 0) };
  };
  const depth = (c: string) => c.split('.').length - 1;
  return (
    <div>
      <PageHead title="Ortak iş kalemleri (BOQ alt kademe)" kicker="Aynı iş her yerde aynı kod · üst kademe = altlarının toplamı · bütçe metrajı ↔ talep ↔ sipariş">
        <form className="flex gap-2"><select name="p" defaultValue={pid} className="input !w-72"><option value="">Tüm projeler</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><button className="btn-ghost">Göster</button></form>
      </PageHead>
      <CostNav at="/app/maliyet/is-kalemleri" />
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-4">
        <div className="overflow-x-auto xl:col-span-3">
          <table className="tbl"><thead><tr><th>Kod</th><th>İş kalemi</th><th>Birim</th><th className="text-end">WPS sayısı</th><th className="text-end">Bütçe metrajı</th><th className="text-end">Bütçe tutarı</th><th className="text-end">Talep miktarı</th><th className="text-end">Sipariş miktarı</th><th className="text-end">Sipariş tutarı</th><th className="text-end">Sipariş / bütçe</th></tr></thead>
            <tbody>{(wi ?? []).map((w: any) => { const r = roll(w.code); const pct = r.bq ? Math.round((r.pq / r.bq) * 100) : null; return (
              <tr key={w.code} className={depth(w.code) === 0 ? 'font-semibold' : ''}><td className="font-mono" style={{ paddingLeft: 8 + depth(w.code) * 16 }}>{w.code}</td><td>{w.name}</td><td>{w.unit ?? '—'}</td><td className="text-end">{r.wps || ''}</td>
                <td className="text-end">{r.bq ? fmtNum(r.bq, 1) : ''}</td><td className="text-end">{r.ba ? fmtNum(r.ba, 0) : ''}</td><td className="text-end">{r.mq ? fmtNum(r.mq, 1) : ''}</td><td className="text-end">{r.pq ? fmtNum(r.pq, 1) : ''}</td><td className="text-end">{r.pa ? fmtNum(r.pa, 0) : ''}</td>
                <td className={`text-end ${pct != null && pct > 100 ? 'text-danger' : ''}`}>{pct != null ? `%${pct}` : ''}</td></tr>); })}</tbody></table>
          <p className="mt-2 text-[12px] text-muted">Birimler karışık olduğunda üst kademe toplamı anlamsızlaşır; bu yüzden iş kaleminin birimi tanımlıysa bütçe satırı aynı birimle girilmek zorundadır.</p>
        </div>
        <form action={saveWorkItem} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">İş kalemi ekle / düzenle</p>
          <input name="code" required placeholder="Kod (18.01.02)" className="input font-mono" />
          <input name="name" required placeholder="Ad (Epoksi kaplama)" className="input" />
          <input name="unit" placeholder="Birim (m2)" className="input" />
          <input name="parent_code" placeholder="Üst kademe (boşsa koddan)" className="input font-mono" />
          <textarea name="description" rows={2} placeholder="Kapsam notu" className="input" />
          <button className="btn-gold">Kaydet</button>
          <p className="text-[11px] text-muted">Üst kademe yoksa önce o eklenir. Talep ve sipariş satırları da aynı kodu taşır; proje genelinde "ne kadar epoksi yapıldı" tek satırdır.</p>
        </form>
      </div>
    </div>
  );
}
