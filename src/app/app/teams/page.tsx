import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive, displayName } from '@/lib/session';
import { loadEff } from '@/lib/perms';
import { fmtDate } from '@/lib/format';
import { saveTeam, deleteTeam, addMember, setMemberRole, removeMember, syncRule } from './actions';

const ROUTES: [string, string, string][] = [
  ['all', 'Tüm üyelere bildir', 'Atama gelince ekipteki herkes bildirim alır.'],
  ['lead_first', 'Önce lidere, sonra herkese', 'Lider (izindeyse vekil) 24 saat içinde okumazsa tüm üyelere gider.'],
  ['round_robin', 'Sırayla bir üyeye ata', 'Açık NCR’ı en az olan üye kişi olarak da atanır.'],
];
const ROLE: Record<string, string> = { lead: 'Lider', member: 'Üye', deputy: 'Vekil' };

/** Ekipler: her departmanın merkez ve proje ekibi. Telefon: liste → detay; tablet/masaüstü: yan yana. */
export default async function Ekipler({ searchParams }: { searchParams: { t?: string; yeni?: string; s?: string; ok?: string } }) {
  const { supabase, user, profile } = await requireActive();
  const can = (await loadEff(supabase, user.id, profile.role)).mod('ekipler');
  const [{ data: teams }, { data: counts }, { data: projects }, { data: people }] = await Promise.all([
    supabase.from('teams').select('*, projects(job_no, name)').order('department').order('scope').order('name'),
    supabase.from('team_members').select('team_code'),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('profiles').select('id, first_name, last_name, email, department, title, company').eq('status', 'active').order('first_name'),
  ]);
  const n = (code: string) => (counts ?? []).filter((x) => x.team_code === code).length;
  const scopeF = searchParams.s;
  const list = (teams ?? []).filter((t) => !scopeF || (scopeF === 'central' ? t.scope === 'central' : t.scope === 'project'));
  const cur = searchParams.yeni ? null : (teams ?? []).find((t) => t.code === searchParams.t) ?? null;
  const [{ data: mem }, { count: openNcr }, { data: dels }] = cur ? await Promise.all([
    supabase.from('team_members').select('*, profiles(first_name, last_name, email, title, department)').eq('team_code', cur.code).order('role'),
    supabase.from('ncr_assignees').select('ncr_id, ncr!inner(status)', { count: 'exact', head: true }).eq('kind', 'team').eq('ref', cur.code).not('ncr.status', 'in', '(closed,void)'),
    supabase.from('delegations').select('from_user, to_user, end_date').lte('start_date', new Date().toISOString().slice(0, 10)).gte('end_date', new Date().toISOString().slice(0, 10)),
  ]) : [{ data: null }, { count: 0 }, { data: null }];
  const deps = Array.from(new Set((teams ?? []).map((t) => t.department ?? 'Diğer')));
  const showDetail = !!cur || !!searchParams.yeni;
  const name = (p: any) => (p ? displayName(p) : '—');
  const leadOff = (mem ?? []).filter((m: any) => m.role === 'lead').map((m: any) => ({ m, d: (dels ?? []).find((d: any) => d.from_user === m.user_id) })).filter((x) => x.d);
  const T = cur ?? ({} as any);
  return (
    <div>
      <PageHead title="Ekipler" kicker="Ana veri · her departmanın merkez + proje ekibi">
        {can.create && <Link href="?yeni=1" className="btn-gold">+ Yeni ekip</Link>}
      </PageHead>
      {searchParams.ok && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-ok/50 px-3 py-2 text-[13px] text-ok">{searchParams.ok}</p>}
      <div className="flex flex-col gap-5 p-4 md:flex-row md:p-6">
        <section className={`${showDetail ? 'hidden md:block' : ''} md:w-80 md:shrink-0`}>
          <div className="mb-2 flex gap-1.5">
            {[['', 'Tümü'], ['central', 'Merkez'], ['project', 'Proje']].map(([k, l]) => <Link key={k} href={k ? `?s=${k}` : '?'} className={`rounded-full px-3 py-1 text-[12px] ${(scopeF ?? '') === k ? 'bg-ink text-canvas' : 'bg-surface-2'}`}>{l}</Link>)}
          </div>
          {deps.map((d) => {
            const g = list.filter((t) => (t.department ?? 'Diğer') === d);
            return g.length ? (
              <div key={d} className="mb-2">
                <p className="kicker px-1 pb-1 pt-2">{d}</p>
                {g.map((t) => (
                  <Link key={t.code} href={`?t=${encodeURIComponent(t.code)}${scopeF ? `&s=${scopeF}` : ''}`} className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 ${t.code === cur?.code ? 'border-gold bg-surface-2' : 'border-transparent hover:bg-surface'}`}>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{t.name}</span><span className="block text-[11px] text-muted">{t.code}{t.scope === 'project' && t.projects ? ` · ${t.projects.job_no}` : ' · merkez'}{t.is_active ? '' : ' · pasif'}</span></span>
                    <span className="text-[12px] text-muted">{n(t.code)} kişi</span>
                  </Link>))}
              </div>) : null;
          })}
          {!list.length && <p className="text-[13px] text-muted">Ekip yok.</p>}
        </section>

        {showDetail ? (
          <section className="min-w-0 flex-1 space-y-4">
            <Link href="?" className="text-[13px] text-gold md:hidden">‹ Ekipler</Link>
            {cur && (
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="kicker">{cur.code} · {cur.scope === 'central' ? 'merkez ekibi' : `proje ekibi · ${cur.projects?.job_no ?? ''}`} · {cur.department ?? '—'}</p>
                  <h2 className="mt-1 text-[20px] font-semibold">{cur.name}</h2>
                  <p className="text-[13px] text-muted">{(mem ?? []).length} üye · {openNcr ?? 0} açık NCR atanmış{cur.description ? ` · ${cur.description}` : ''}</p></div>
              </div>)}
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="space-y-4">
                {cur && (
                  <section className="card overflow-x-auto p-2">
                    <table className="tbl min-w-[520px]">
                      <thead><tr><th>Üye</th><th>Ekip rolü</th><th>Nasıl eklendi</th><th /></tr></thead>
                      <tbody>
                        {(mem ?? []).map((m: any) => (
                          <tr key={m.user_id}>
                            <td><p className="font-medium">{name(m.profiles)}</p><p className="text-[12px] text-muted">{m.profiles?.title ?? m.profiles?.email}</p></td>
                            <td>{can.edit ? (
                              <form action={setMemberRole} className="flex flex-wrap gap-1.5"><input type="hidden" name="team_code" value={cur.code} /><input type="hidden" name="user_id" value={m.user_id} />
                                <select name="role" defaultValue={m.role} aria-label="Ekip rolü" className="input h-8 w-24 py-0">{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                                <DateField name="deputy_until" defaultValue={m.deputy_until ?? ''} aria-label="Vekil bitiş" className="input h-8 w-36 py-0" title="Vekil ise bitiş tarihi" />
                                <button className="btn-ghost h-8 px-3 py-0 text-[12px]">Kaydet</button></form>)
                              : <span className="pill border-border text-muted">{ROLE[m.role]}{m.deputy_until ? ` · ${fmtDate(m.deputy_until)}` : ''}</span>}</td>
                            <td className="text-[13px] text-muted">{m.source === 'rule' ? 'Kural' : 'Elle'}</td>
                            <td className="text-end">{can.edit && <form action={removeMember}><input type="hidden" name="team_code" value={cur.code} /><input type="hidden" name="user_id" value={m.user_id} /><button className="text-[12px] text-muted hover:text-danger">Çıkar</button></form>}</td>
                          </tr>))}
                      </tbody>
                    </table>
                    {!mem?.length && <p className="p-3 text-[13px] text-muted">Henüz üye yok. Aşağıdan ekleyin veya otomatik kuralı uygulayın.</p>}
                  </section>)}
                {cur && can.edit && (
                  <form action={addMember} className="card grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_120px_auto]">
                    <input type="hidden" name="team_code" value={cur.code} />
                    <label className="text-[12px] text-muted">Kişi<select name="user_id" className="input mt-1" defaultValue=""><option value="">Seçin</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}{p.department ? ` · ${p.department}` : ''}{p.title ? ` · ${p.title}` : ''}</option>)}</select></label>
                    <label className="text-[12px] text-muted">Rol<select name="role" className="input mt-1" defaultValue="member">{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                    <button className="btn-gold self-end">Üye ekle</button>
                  </form>)}
                {leadOff.length > 0 && <section className="card p-4 text-[13px]"><p className="kicker">Vekâlet</p>{leadOff.map(({ m, d }: any) => <p key={m.user_id} className="mt-1 text-muted">{name(m.profiles)} izinde ({fmtDate(d.end_date)}’e kadar) · iş devri kaydı var; bildirimleri ekipteki vekil alır.</p>)}</section>}
              </div>
              <form action={saveTeam} className="card grid gap-3 p-4">
                <p className="font-semibold">{cur ? 'Ekip ayarları' : 'Yeni ekip'}</p>
                {cur ? <input type="hidden" name="_code" value={cur.code} /> : <label className="text-[12px] text-muted">Kod *<input name="code" required placeholder="QC-10001" className="input mt-1" /></label>}
                <label className="text-[12px] text-muted">Ad *<input name="name" required defaultValue={T.name ?? ''} placeholder="Kalite · 10001" className="input mt-1" /></label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[12px] text-muted">Kapsam<select name="scope" defaultValue={T.scope ?? 'project'} className="input mt-1"><option value="central">Merkez</option><option value="project">Proje</option></select></label>
                  <label className="text-[12px] text-muted">Proje<select name="project_id" defaultValue={T.project_id ?? ''} className="input mt-1"><option value="">—</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
                </div>
                <label className="text-[12px] text-muted">Departman<input name="department" defaultValue={T.department ?? ''} placeholder="Kalite, Saha, Tasarım, Planlama, Proje yönetimi…" className="input mt-1" /></label>
                <fieldset><legend className="text-[12px] text-muted">Bu ekibe NCR atanınca</legend>
                  <div className="mt-1 space-y-1.5">{ROUTES.map(([k, l, d]) => <label key={k} className="flex cursor-pointer gap-2 rounded-xl border border-border p-2.5 has-[:checked]:border-gold has-[:checked]:bg-surface-2"><input type="radio" name="route_mode" value={k} defaultChecked={(T.route_mode ?? 'lead_first') === k} className="mt-1 accent-[rgb(var(--c-gold))]" /><span><span className="block text-[14px] font-semibold">{l}</span><span className="block text-[12px] text-muted">{d}</span></span></label>)}</div></fieldset>
                <fieldset className="rounded-xl border border-border p-3"><legend className="px-1 text-[12px] text-muted">Otomatik üyelik kuralı</legend>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[12px] text-muted">Departmanı<input name="auto_department" defaultValue={T.auto_department ?? ''} placeholder="Kalite" className="input mt-1" /></label>
                    <label className="text-[12px] text-muted">Unvanında geçen<input name="auto_title" defaultValue={T.auto_title ?? ''} placeholder="QC (boş: hepsi)" className="input mt-1" /></label>
                  </div>
                  <p className="mt-2 text-[12px] text-muted">Kural kaydedildikten sonra “Kuralı uygula” ile üyeler eşitlenir; elle eklenenlere dokunulmaz.</p>
                </fieldset>
                <label className="text-[12px] text-muted">Açıklama<input name="description" defaultValue={T.description ?? ''} className="input mt-1" /></label>
                {(cur ? can.edit : can.create) && <div className="flex flex-wrap gap-2"><button className="btn-gold">Kaydet</button></div>}
              </form>
            </div>
            {cur && can.edit && (
              <div className="flex flex-wrap gap-3">
                <form action={syncRule}><input type="hidden" name="team_code" value={cur.code} /><button className="btn-ghost">Kuralı uygula</button></form>
                {can.delete && <form action={deleteTeam}><input type="hidden" name="code" value={cur.code} /><button className="btn-danger">Ekibi sil</button></form>}
              </div>)}
          </section>
        ) : <p className="hidden flex-1 text-[14px] text-muted md:block">Soldan bir ekip seçin.</p>}
      </div>
    </div>
  );
}
