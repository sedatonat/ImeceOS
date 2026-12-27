import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, Select, SidePanel, StatusTabs } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { displayName } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { addMember, addOverride, giveProfile, removeOverride, saveMember, takeProfile } from '../actions';
import { tree } from '../tree';
import { tx, L, localName } from '@/lib/tx';

const WHY: Record<string, string> = L({
  from_profile: 'from profile', granted_to_person: 'added to person', denied_to_person: 'removed from person',
  module_off: 'module off', no_rule: 'no rule', account_inactive: 'account inactive', not_member: 'membership suspended', invalid_scope: 'scope not valid',
});

export default async function Members(props: { searchParams: Promise<{ id?: string; durum?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, orgId, orgName, can } = await requireOrg();
  const [{ data: members }, { data: units }, { data: profiles }, { data: grants }, { data: projects }] = await Promise.all([
    supabase.from('org_members').select('id, user_id, kind, status, unit_id').eq('org_id', orgId).order('created_at'),
    supabase.from('org_units').select('id, parent_id, kind, name').eq('org_id', orgId),
    supabase.from('access_profiles').select('id, name, is_system').eq('org_id', orgId).order('name'),
    supabase.from('member_profiles').select('id, member_id, profile_id, unit_id, project_id').eq('org_id', orgId).order('profile_id').order('id'),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
  ]);
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, email, first_name, last_name').in('id', ids) : { data: [] };
  const who = (uid: string) => (people ?? []).find((p) => p.id === uid);
  const name = (uid: string) => { const p = who(uid); return p ? displayName(p) : tx('Name not visible'); };
  const tr = tree(units ?? []);
  const roles = (profiles ?? []).map((p) => (p.is_system ? { ...p, name: tx('Organisation administrator') } : p));
  const unitName = (id: string | null) => tr.find((u) => u.id === id)?.path ?? '—';
  const scopeName = (g: { unit_id: string | null; project_id: string | null }) =>
    g.unit_id ? unitName(g.unit_id) : g.project_id ? (projects ?? []).find((p) => p.id === g.project_id)?.name ?? tx('project') : tx('Whole organisation');
  const profName = (id: string) => roles.find((p) => p.id === id)?.name ?? '—';

  const durum = searchParams.durum ?? 'hepsi';
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (members ?? [])
    .filter((m) => durum === 'hepsi' || m.status === durum)
    .filter((m) => !q || `${name(m.user_id)} ${who(m.user_id)?.email ?? ''}`.toLocaleLowerCase('tr-TR').includes(q));
  const count = (s: string) => (members ?? []).filter((m) => m.status === s).length;

  const sel = (members ?? []).find((m) => m.id === searchParams.id);
  let effective: { key: string; name: string; allowed: boolean; reason: string; detail: string | null }[] = [];
  let overrides: any[] = [], perms: { key: string; name_en: string; name_tr: string }[] = [];
  if (sel) {
    const [{ data: p }, { data: o }] = await Promise.all([
      supabase.from('permissions').select('key, name_en, name_tr').eq('retired', false).order('key'),
      supabase.from('member_overrides').select('id, permission, effect, reason, expires_on, unit_id, project_id').eq('member_id', sel.id),
    ]);
    perms = p ?? []; overrides = o ?? [];
    if (can.access) {
      const { data } = await supabase.rpc('explain_all', { p_org: orgId, p_user: sel.user_id });
      effective = ((data ?? []) as any[]).filter((r) => perms.some((p) => p.key === r.key)).map((r) => ({ key: r.key, name: localName(perms.find((p) => p.key === r.key) ?? r), allowed: r.allowed, reason: r.reason, detail: r.detail }));
    }
  }
  const permName = (k: string) => localName(perms.find((p) => p.key === k) ?? {}) || k;
  const scopeSelect = (
    <select name="scope" className="input" aria-label={tx('Scope')} defaultValue="">
      <option value="">{tx('Whole organisation')}</option>
      <optgroup label={tx('Unit and below')}>{tr.map((u) => <option key={u.id} value={`u:${u.id}`}>{u.path}</option>)}</optgroup>
      <optgroup label={tx('Project')}>{(projects ?? []).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.job_no} · {p.name}</option>)}</optgroup>
    </select>
  );
  const unitOptions = [<option key="" value="">{tx('— No unit —')}</option>, ...tr.map((u) => <option key={u.id} value={u.id}>{u.path}</option>)];

  return (
    <div>
      <PageHead title={tx('Members')} kicker={orgName} />
      <div className="space-y-4 p-4 sm:p-6">
        {can.usersEdit && (
          <Section title={tx('Add member')} sub={tx('The person must have signed up and been approved first')}>
            <form action={addMember} className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
              <Field label={tx('Email')} required><input name="email" type="email" required className="input" /></Field>
              <Field label={tx('Type')}><select name="kind" className="input"><option value="member">{tx('Member')}</option><option value="guest">{tx('Guest (project only)')}</option></select></Field>
              <Field label={tx('Unit')}><select name="unit_id" className="input">{unitOptions}</select></Field>
              <button className="btn-gold">{tx('Add')}</button>
            </form>
          </Section>)}
        <StatusTabs cur={durum} href={(k) => `/company/members?durum=${k}`} tabs={[{ k: 'hepsi', l: tx('Show all'), n: members?.length ?? 0 }, { k: 'active', l: tx('Active'), n: count('active'), tone: 'ok' }, { k: 'suspended', l: tx('Suspended'), n: count('suspended'), tone: 'danger' }]} />
        <form className="flex gap-2">
          <input type="hidden" name="durum" value={durum} />
          <input name="q" defaultValue={searchParams.q} placeholder={tx('Search name or e-mail')} className="input max-w-xs" />
          <button className="btn-ghost">{tx('Search')}</button>
        </form>
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>{tx('Person')}</th><th>{tx('Type')}</th><th>{tx('Unit')}</th><th>{tx('Profiles')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id}>
                  <td><Link href={`/company/members?id=${m.id}`} scroll={false} className="font-medium text-gold hover:underline">{name(m.user_id)}</Link><span className="block text-[11px] text-muted">{who(m.user_id)?.email}</span></td>
                  <td>{m.kind === 'guest' ? tx('Guest') : tx('Member')}</td>
                  <td>{unitName(m.unit_id)}</td>
                  <td>{(grants ?? []).filter((g) => g.member_id === m.id).map((g) => <span key={g.id} className="chip me-1">{profName(g.profile_id)}</span>)}</td>
                  <td><Pill tone={m.status === 'active' ? 'ok' : 'danger'}>{m.status === 'active' ? tx('Active') : tx('Suspended')}</Pill></td>
                </tr>))}
            </tbody>
          </table>
          {!list.length && <Empty compact title={tx('No members found')} />}
        </div>
      </div>

      {sel && (
        <SidePanel wide title={name(sel.user_id)} sub={who(sel.user_id)?.email} close="/company/members">
          <div className="space-y-4">
            <Section title={tx('Membership')}>
              <form action={saveMember} className="grid gap-3 sm:grid-cols-3">
                <input type="hidden" name="id" value={sel.id} />
                <Field label={tx('Status')}><Select name="status" defaultValue={sel.status} className="input" disabled={!can.usersEdit}><option value="active">{tx('Active')}</option><option value="suspended">{tx('Suspended')}</option></Select></Field>
                <Field label={tx('Type')}><Select name="kind" defaultValue={sel.kind} className="input" disabled={!can.usersEdit}><option value="member">{tx('Member')}</option><option value="guest">{tx('Guest')}</option></Select></Field>
                <Field label={tx('Unit')}><Select name="unit_id" defaultValue={sel.unit_id ?? ''} className="input" disabled={!can.usersEdit}>{unitOptions}</Select></Field>
                {can.usersEdit && <button className="btn-gold sm:col-span-3">{tx('Save')}</button>}
              </form>
            </Section>
            <Section title={tx('Permission profiles')}>
              <ul className="mb-3 space-y-1 text-[13px]">
                {(grants ?? []).filter((g) => g.member_id === sel.id).map((g) => (
                  <li key={g.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">{profName(g.profile_id)} <span className="text-muted">· {scopeName(g)}</span></span>
                    {can.accessEdit && <form action={takeProfile}><input type="hidden" name="id" value={g.id} /><button className="text-[12px] text-danger">{tx('Remove')}</button></form>}
                  </li>))}
              </ul>
              {can.accessEdit && (
                <form action={giveProfile} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input type="hidden" name="member_id" value={sel.id} />
                  <select name="profile_id" className="input" aria-label={tx('Profile')}>{roles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                  {scopeSelect}
                  <button className="btn-ghost">{tx('Assign profile')}</button>
                </form>)}
            </Section>
            <Section title={tx('Personal additions / removals')} sub={tx('A removal always beats a profile')}>
              <ul className="mb-3 space-y-2 text-[13px]">
                {overrides.map((o) => (
                  <li key={o.id} className="flex items-start gap-2">
                    <Pill tone={o.effect === 'grant' ? 'ok' : 'danger'}>{o.effect === 'grant' ? tx('Added') : tx('Removed')}</Pill>
                    <span className="min-w-0 flex-1">{permName(o.permission)}<span className="block text-[11px] text-muted">{scopeName(o)} · {o.reason}{o.expires_on ? tx(' · until {a}', { a: fmtDate(o.expires_on) }) : ''}</span></span>
                    {can.accessEdit && <form action={removeOverride}><input type="hidden" name="id" value={o.id} /><button className="text-[12px] text-danger">{tx('Delete')}</button></form>}
                  </li>))}
              </ul>
              {can.accessEdit && (
                <form action={addOverride} className="grid gap-2 sm:grid-cols-2">
                  <input type="hidden" name="member_id" value={sel.id} />
                  <select name="permission" className="input" aria-label={tx('Permission')}>{perms.map((p) => <option key={p.key} value={p.key}>{localName(p)}</option>)}</select>
                  <select name="effect" className="input" aria-label={tx('Action')}><option value="grant">{tx('Add')}</option><option value="deny">{tx('Remove')}</option></select>
                  {scopeSelect}
                  <DateField name="expires_on" className="input" aria-label={tx('Expiry date (optional)')} />
                  <input name="reason" required placeholder={tx('Reason')} className="input sm:col-span-2" />
                  <button className="btn-ghost sm:col-span-2">{tx('Save')}</button>
                </form>)}
            </Section>
            {!!effective.length && (
              <Section title={tx('What can they do now?')} sub={tx('Across the whole organisation')} pad={false}>
                <ul className="divide-y divide-border/70">
                  {effective.map((e) => (
                    <li key={e.key} className="flex items-center gap-2 px-4 py-2 text-[13px]">
                      <Pill tone={e.allowed ? 'ok' : 'muted'}>{e.allowed ? tx('Yes') : tx('Not allowed')}</Pill>
                      <span className="min-w-0 flex-1">{e.name}<span className="block font-mono text-[10px] text-muted">{e.key}</span></span>
                      <span className="text-[11px] text-muted">{WHY[e.reason] ?? e.reason}{e.detail ? ` · ${e.detail}` : ''}</span>
                    </li>))}
                </ul>
              </Section>)}
          </div>
        </SidePanel>)}
    </div>
  );
}
