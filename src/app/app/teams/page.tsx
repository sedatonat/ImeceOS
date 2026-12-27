import { canWrite } from '@/lib/rights';
import { Select, May } from '@/components/ui';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive, displayName } from '@/lib/session';
import { loadEff } from '@/lib/perms';
import { fmtDate } from '@/lib/format';
import { saveTeam, deleteTeam, addMember, setMemberRole, removeMember, syncRule } from './actions';
import { tx, L, sys } from '@/lib/tx';
import { todayIst } from '@/lib/day';
import DeleteButton from '@/components/DeleteButton';

const ROUTES: [string, string, string][] = L([
  ['all', 'Notify all members', 'Everyone in the team is notified on assignment.'],
  ['lead_first', 'Lead first, then everyone', 'Goes to all members if the lead (or deputy when on leave) does not read it within 24 hours.'],
  ['round_robin', 'Assign to one member in turn', 'The member with the fewest open NCRs is also assigned personally.'],
]);
const ROLE: Record<string, string> = L({ lead: 'Team lead', member: 'Member', deputy: 'Deputy' });

/** Teams: each department's central and project team. Phone: list → detail; tablet/desktop: side by side. */
export default async function Ekipler(props: { searchParams: Promise<{ t?: string; yeni?: string; s?: string; ok?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user, profile } = await requireActive();
  const may = await canWrite(supabase, ['@org_admin', '@org_admin']);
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
    supabase.from('delegations').select('from_user, to_user, end_date').lte('start_date', todayIst()).gte('end_date', todayIst()),
  ]) : [{ data: null }, { count: 0 }, { data: null }];
  const deps = Array.from(new Set((teams ?? []).map((t) => t.department ?? tx('Other'))));
  const showDetail = !!cur || !!searchParams.yeni;
  const name = (p: any) => (p ? displayName(p) : '—');
  const leadOff = (mem ?? []).filter((m: any) => m.role === 'lead').map((m: any) => ({ m, d: (dels ?? []).find((d: any) => d.from_user === m.user_id) })).filter((x) => x.d);
  const T = cur ?? ({} as any);
  return (
    <div>
      <PageHead title={tx('Teams')} kicker={tx('Master data · central + project team of every department')}>
        {can.create && <May write={may('@org_admin')} hide><Link href="?yeni=1" className="btn-gold">{tx('+ New team')}</Link></May>}
      </PageHead>
      <div className="flex flex-col gap-5 p-4 md:flex-row md:p-6">
        <section className={`${showDetail ? 'hidden md:block' : ''} md:w-80 md:shrink-0`}>
          <div className="mb-2 flex gap-1.5">
            {[['', tx('All')], ['central', tx('Central')], ['project', tx('Project')]].map(([k, l]) => <Link key={k} href={k ? `?s=${k}` : '?'} className={`rounded-lg px-3 py-1 text-[12px] ${(scopeF ?? '') === k ? 'bg-ink text-canvas' : 'bg-surface-2'}`}>{l}</Link>)}
          </div>
          {deps.map((d) => {
            const g = list.filter((t) => (t.department ?? tx('Other')) === d);
            return g.length ? (
              <div key={d} className="mb-2">
                <p className="kicker px-1 pb-1 pt-2">{d}</p>
                {g.map((t) => (
                  <Link key={t.code} href={`?t=${encodeURIComponent(t.code)}${scopeF ? `&s=${scopeF}` : ''}`} className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 ${t.code === cur?.code ? 'border-gold bg-surface-2' : 'border-transparent hover:bg-surface'}`}>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{sys(t.name)}</span><span className="block text-[11px] text-muted">{t.code}{t.scope === 'project' && t.projects ? ` · ${t.projects.job_no}` : ` · ${tx('central')}`}{t.is_active ? '' : ` · ${tx('inactive')}`}</span></span>
                    <span className="text-[12px] text-muted">{tx('{n} people', { n: n(t.code) })}</span>
                  </Link>))}
              </div>) : null;
          })}
          {!list.length && <p className="text-[13px] text-muted">{tx('No teams.')}</p>}
        </section>

        {showDetail ? (
          <section className="min-w-0 flex-1 space-y-4">
            <Link href="?" className="text-[13px] text-gold md:hidden">{tx('‹ Teams')}</Link>
            {cur && (
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="kicker">{cur.code} · {cur.scope === 'central' ? tx('central team') : `${tx('project team')} · ${cur.projects?.job_no ?? ''}`} · {cur.department ?? '—'}</p>
                  <h2 className="mt-1 text-[20px] font-semibold">{sys(cur.name)}</h2>
                  <p className="text-[13px] text-muted">{tx('{m} members · {n} open NCRs assigned', { m: (mem ?? []).length, n: openNcr ?? 0 })}{cur.description ? ` · ${cur.description}` : ''}</p></div>
              </div>)}
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="space-y-4">
                {cur && (
                  <section className="card overflow-x-auto p-2">
                    <table className="tbl min-w-[520px]">
                      <thead><tr><th>{tx('Member')}</th><th>{tx('Team role')}</th><th>{tx('How added')}</th><th /></tr></thead>
                      <tbody>
                        {(mem ?? []).map((m: any) => (
                          <tr key={m.user_id}>
                            <td><p className="font-medium">{name(m.profiles)}</p><p className="text-[12px] text-muted">{m.profiles?.title ?? m.profiles?.email}</p></td>
                            <td>{can.edit ? (
                              <May write={may('@org_admin')}><form action={setMemberRole} className="flex flex-wrap gap-1.5"><input type="hidden" name="team_code" value={cur.code} /><input type="hidden" name="user_id" value={m.user_id} />
                                <select name="role" defaultValue={m.role} aria-label={tx('Team role')} className="input h-8 w-24 py-0">{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                                <DateField name="deputy_until" defaultValue={m.deputy_until ?? ''} aria-label={tx('Deputy end date')} className="input h-8 w-36 py-0" title={tx('End date if deputy')} />
                                <button className="btn-ghost h-8 px-3 py-0 text-[12px]">{tx('Save')}</button></form></May>)
                              : <span className="pill border-border text-muted">{ROLE[m.role]}{m.deputy_until ? ` · ${fmtDate(m.deputy_until)}` : ''}</span>}</td>
                            <td className="text-[13px] text-muted">{m.source === 'rule' ? tx('Rule') : tx('Manual')}</td>
                            <td className="text-end">{can.edit && <May write={may('@org_admin')}><form action={removeMember}><input type="hidden" name="team_code" value={cur.code} /><input type="hidden" name="user_id" value={m.user_id} /><button className="text-[12px] text-muted hover:text-danger">{tx('Remove from team')}</button></form></May>}</td>
                          </tr>))}
                      </tbody>
                    </table>
                    {!mem?.length && <p className="p-3 text-[13px] text-muted">{tx('No members yet. Add below or apply the automatic rule.')}</p>}
                  </section>)}
                {cur && can.edit && (
                  <May write={may('@org_admin')} hide><form action={addMember} className="card grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_120px_auto]">
                    <input type="hidden" name="team_code" value={cur.code} />
                    <label className="text-[12px] text-muted">{tx('Person')}<select name="user_id" className="input mt-1" defaultValue=""><option value="">{tx('Choose…')}</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}{p.department ? ` · ${p.department}` : ''}{p.title ? ` · ${p.title}` : ''}</option>)}</select></label>
                    <label className="text-[12px] text-muted">{tx('Role')}<select name="role" className="input mt-1" defaultValue="member">{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                    <button className="btn-gold self-end">{tx('Add member')}</button>
                  </form></May>)}
                {leadOff.length > 0 && <section className="card p-4 text-[13px]"><p className="kicker">{tx('Delegation')}</p>{leadOff.map(({ m, d }: any) => <p key={m.user_id} className="mt-1 text-muted">{tx('{name} is on leave (until {d}) · a handover record exists; the team deputy receives the notifications.', { name: name(m.profiles), d: fmtDate(d.end_date) })}</p>)}</section>}
              </div>
              <May write={may('@org_admin')}><form action={saveTeam} className="card grid gap-3 p-4">
                <p className="font-semibold">{cur ? tx('Team settings') : tx('New team')}</p>
                {cur ? <input type="hidden" name="_code" value={cur.code} /> : <label className="text-[12px] text-muted">{tx('Code')} *<input name="code" required placeholder="QC-10001" className="input mt-1" /></label>}
                <label className="text-[12px] text-muted">{tx('Name')} *<input name="name" required defaultValue={T.name ?? ''} placeholder={tx('Quality · 10001')} className="input mt-1" /></label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[12px] text-muted">{tx('Scope')}<Select name="scope" defaultValue={T.scope ?? 'project'} className="input mt-1"><option value="central">{tx('Central')}</option><option value="project">{tx('Project')}</option></Select></label>
                  <label className="text-[12px] text-muted">{tx('Project')}<Select name="project_id" defaultValue={T.project_id ?? ''} className="input mt-1"><option value="">—</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></label>
                </div>
                <label className="text-[12px] text-muted">{tx('Department')}<input name="department" defaultValue={T.department ?? ''} placeholder={tx('Quality, Site, Design, Planning, Project management…')} className="input mt-1" /></label>
                <fieldset><legend className="text-[12px] text-muted">{tx('When an NCR is assigned to this team')}</legend>
                  <div className="mt-1 space-y-1.5">{ROUTES.map(([k, l, d]) => <label key={k} className="flex cursor-pointer gap-2 rounded-xl border border-border p-2.5 has-[:checked]:border-gold has-[:checked]:bg-surface-2"><input type="radio" name="route_mode" value={k} defaultChecked={(T.route_mode ?? 'lead_first') === k} className="mt-1 accent-[rgb(var(--c-gold))]" /><span><span className="block text-[14px] font-semibold">{l}</span><span className="block text-[12px] text-muted">{d}</span></span></label>)}</div></fieldset>
                <fieldset className="rounded-xl border border-border p-3"><legend className="px-1 text-[12px] text-muted">{tx('Automatic membership rule')}</legend>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[12px] text-muted">{tx('Department is')}<input name="auto_department" defaultValue={T.auto_department ?? ''} placeholder={tx('Quality')} className="input mt-1" /></label>
                    <label className="text-[12px] text-muted">{tx('Title contains')}<input name="auto_title" defaultValue={T.auto_title ?? ''} placeholder={tx('QC (empty: all)')} className="input mt-1" /></label>
                  </div>
                  <p className="mt-2 text-[12px] text-muted">{tx('After saving the rule, “Apply rule” syncs the members; manually added ones are untouched.')}</p>
                </fieldset>
                <label className="text-[12px] text-muted">{tx('Description')}<input name="description" defaultValue={T.description ?? ''} className="input mt-1" /></label>
                {(cur ? can.edit : can.create) && <div className="flex flex-wrap gap-2"><button className="btn-gold">{tx('Save')}</button></div>}
              </form></May>
            </div>
            {cur && can.edit && (
              <div className="flex flex-wrap gap-3">
                <May write={may('@org_admin')}><form action={syncRule}><input type="hidden" name="team_code" value={cur.code} /><button className="btn-ghost">{tx('Apply rule')}</button></form></May>
                {can.delete && <May write={may('@org_admin')}><form action={deleteTeam}><input type="hidden" name="code" value={cur.code} /><DeleteButton what={cur.name} className="btn-danger" whole>{tx('Delete team')}</DeleteButton></form></May>}
              </div>)}
          </section>
        ) : <p className="hidden flex-1 text-[14px] text-muted md:block">{tx('Select a team on the left.')}</p>}
      </div>
    </div>
  );
}
