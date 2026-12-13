import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDateS } from '@/lib/format';
import { addProject, setProjectActive, setProjectGroup } from '../masterdata-actions';

export default async function Projects() {
  const { supabase } = await requireActive();
  const [{ data }, { data: mrs }, { data: shs }] = await Promise.all([
    supabase.from('projects').select('*').order('job_no'),
    supabase.from('mr').select('project_id, status').limit(10000),
    supabase.from('shipments').select('project_id, status').limit(10000),
  ]);
  // Proje başına tedarik ilerlemesi (Pinterest proje panolarında her projenin yanında ilerleme çubuğu: 20 ekranın 6'sı).
  const openMr = (id: string) => (mrs ?? []).filter((m: any) => m.project_id === id && (m.status === 'draft' || m.status === 'waiting')).length;
  const ship = (id: string) => { const l = (shs ?? []).filter((x: any) => x.project_id === id); return { n: l.length, at: l.filter((x: any) => x.status === 'at_site').length }; };
  return (
    <div>
      <PageHead title="Projeler" kicker="Ana veri" />
      <form action={addProject} className="flex flex-wrap items-end gap-3 px-6 pt-4">
        <div><label className="label">İş no</label><input name="job_no" required className="input w-32" /></div>
        <div><label className="label">Proje adı</label><input name="name" required className="input w-72" /></div>
        <div><label className="label">Ülke</label><input name="country" className="input w-24" placeholder="TR" /></div>
        <div><label className="label">Grup</label><input name="group_name" className="input w-40" list="proje-gruplari" /></div>
        <datalist id="proje-gruplari">{[...new Set((data ?? []).map((p) => p.group_name).filter(Boolean))].map((g) => <option key={g} value={g} />)}</datalist>
        <button className="btn-ghost">+ Proje ekle</button>
      </form>
      <div className="p-4 sm:p-6"><table className="tbl">
        <thead><tr><th>İş no</th><th>Ad</th><th>Ülke</th><th>Grup</th><th>Durum</th><th>Açık talep</th><th className="min-w-[180px]">Sahaya ulaşan sevkiyat</th><th>Açılış</th><th /></tr></thead>
        <tbody>{(data ?? []).map((p) => (
          <tr key={p.id}><td className="font-mono"><Link href={`/app/projects/${p.id}`} className="hover:text-gold">{p.job_no}</Link></td><td><Link href={`/app/projects/${p.id}`} className="hover:text-gold">{p.name}</Link></td><td>{p.country ?? '—'}</td><td><form action={setProjectGroup} className="flex gap-1"><input type="hidden" name="id" value={p.id} /><input name="group_name" aria-label={`${p.name} grubu`} defaultValue={p.group_name ?? ''} list="proje-gruplari" className="input w-36 !py-1 text-[12px]" /><button className="btn-ghost !py-1 text-[12px]">Kaydet</button></form></td><td>{p.is_active ? 'Aktif' : 'Kapalı'}</td><td className="num">{openMr(p.id) ? <span className="font-semibold">{openMr(p.id)}</span> : <span className="text-muted">0</span>}</td><td>{(() => { const s = ship(p.id); if (!s.n) return <span className="text-[12px] text-muted">sevkiyat yok</span>; const pc = Math.round((s.at / s.n) * 100); return <span className="flex items-center gap-2"><span className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-gold" style={{ width: `${pc}%` }} /></span><span className="num text-[12px]">{s.at}/{s.n}</span></span>; })()}</td><td className="text-muted">{fmtDateS(p.created_at)}</td><td><form action={setProjectActive}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value={p.is_active ? 'closed' : 'open'} /><button className="btn-ghost !py-1 text-[12px]">{p.is_active ? 'Kapat' : 'Yeniden aç'}</button></form></td></tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
