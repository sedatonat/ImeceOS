import { PageHead } from '@/components/Shell';
import { requireActive, displayName } from '@/lib/session';
import { createWarehouse, addLocation, toggleWarehouseUser } from '../actions';

export default async function Depolar() {
  const { supabase } = await requireActive();
  const [{ data: whs }, { data: locs }, { data: wu }, { data: people }, { data: projects }] = await Promise.all([
    supabase.from('warehouses').select('*, projects(job_no)').order('code'),
    supabase.from('locations').select('*').order('code'),
    supabase.from('warehouse_users').select('*'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
  ]);
  return (
    <div>
      <PageHead title="Ambarlar ve lokasyonlar" kicker="Ambar yetkisi: bir ambara kişi atanırsa yalnız o kişiler (ve admin) işlem yapar" />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {(whs ?? []).map((w: any) => {
            const users = (wu ?? []).filter((x) => x.warehouse_id === w.id).map((x) => x.user_id);
            return (
              <section key={w.id} className="card p-4">
                <p className="font-medium"><span className="font-mono text-gold">{w.code}</span> · {w.name} <span className="text-[12px] text-muted">({w.kind}{w.projects ? ` · ${w.projects.job_no}` : ''})</span></p>
                <p className="mt-2 text-[12px] text-muted">Lokasyonlar</p>
                <div className="mt-1 flex flex-wrap gap-1">{(locs ?? []).filter((l) => l.warehouse_id === w.id).map((l) => <span key={l.id} className="pill border-border font-mono">{l.code}</span>)}</div>
                <form action={addLocation} className="mt-2 flex gap-2"><input type="hidden" name="warehouse_id" value={w.id} /><input name="codes" placeholder="A-02, A-03, RAF-1" className="input" /><button className="btn-ghost">Ekle</button></form>
                <p className="mt-3 text-[12px] text-muted">Yetkili kişiler {users.length ? '' : '(atanmamış: tüm aktif kullanıcılar)'}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {(people ?? []).map((p) => {
                    const on = users.includes(p.id);
                    return <form key={p.id} action={toggleWarehouseUser}><input type="hidden" name="warehouse_id" value={w.id} /><input type="hidden" name="user_id" value={p.id} /><input type="hidden" name="on" value={on ? '0' : '1'} /><button className={`pill ${on ? 'border-gold text-gold' : 'border-border text-muted'}`}>{on ? '✓ ' : '+ '}{displayName(p)}</button></form>;
                  })}
                </div>
              </section>
            );
          })}
        </div>
        <section className="card h-fit p-4">
          <p className="kicker">Yeni ambar</p>
          <form action={createWarehouse} className="mt-3 grid gap-2">
            <input name="code" required placeholder="Kod (ör. SAHA-2)" className="input" />
            <input name="name" required placeholder="Ad" className="input" />
            <select name="kind" className="input"><option value="closed">Kapalı ambar</option><option value="open">Açık saha</option><option value="container">Konteyner</option><option value="central">Merkez ambar</option></select>
            <select name="project_id" className="input"><option value="">Proje (opsiyonel)</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
            <button className="btn-gold">Oluştur</button>
          </form>
        </section>
      </div>
    </div>
  );
}
