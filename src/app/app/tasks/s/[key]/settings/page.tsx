import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireActive } from '@/lib/session';
import type { Space } from '@/lib/tasks';
import { SPACE_CAT, SPACE_ROLES, deptLabel } from '@/lib/tasks';
import { isLeadRole, loadCatalog, loadCompanies, loadPeople, spaceRole } from '@/lib/tasks-server';
import { setMember, updateSpace } from '../../../actions';
import Automation from '../../../automation';
import { Field, NotInstalled, SETTINGS } from '../../../ui';
import { tx, L, sys } from '@/lib/tx';

export const dynamic = 'force-dynamic';

const TABS: [string, string][] = L([['details', 'Details tab'], ['people', 'People tab'], ['automation', 'Automation'], ['workflows', 'Workflows'], ['types', 'Work types']]);

/** Space settings (Jira). Has its own left menu; changes are made by the space lead / admin. */
export default async function SpaceSettings(props: { params: Promise<{ key: string }>; searchParams: Promise<{ tab?: string; ok?: string; err?: string; id?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, profile } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const { data: space } = await supabase.from('tm_spaces').select('*').eq('key', decodeURIComponent(params.key).toUpperCase()).maybeSingle();
  if (!space) notFound();
  const sp = space as Space;
  const tab = TABS.some((t) => t[0] === searchParams.tab) ? searchParams.tab! : 'details';
  const [{ data: mem }, { P, people }, role, { data: teams }, { data: used }, companies] = await Promise.all([
    supabase.from('tm_space_members').select('user_id, role').eq('space_id', sp.id),
    loadPeople(supabase),
    spaceRole(supabase, sp, user.id, profile.role),
    supabase.from('teams').select('code, name').order('code'),
    supabase.from('tm_items').select('type_code').eq('space_id', sp.id).limit(20000),
    loadCompanies(supabase),
  ]);
  const can = isLeadRole(role);
  const here = `/app/tasks/s/${sp.key}/settings?tab=${tab}`;
  const usedTypes = new Set((used ?? []).map((x: any) => x.type_code));
  const types = cat.types.filter((t) => t.level >= -1);
  const wfs = Array.from(new Set(types.map((t) => t.workflow_code)));

  return (
    <div className={SETTINGS.page}>
      <nav className={SETTINGS.nav}>
        <Link href={`/app/tasks/s/${sp.key}`} className="flex items-center gap-2 font-semibold hover:text-gold"><ArrowLeft size={14} />{tx('Space settings')}</Link>
        <p className="mb-3 mt-2 truncate px-1 text-[12px] text-muted">{sys(sp.name)} · {sp.key}</p>
        <div className={SETTINGS.links}>{TABS.map(([k, l]) => <Link key={k} href={`/app/tasks/s/${sp.key}/settings?tab=${k}`} className={SETTINGS.link(tab === k)}>{l}</Link>)}</div>
        <Link href={`/app/tasks/s/${sp.key}/board/settings`} className="mt-3 block border-t border-border px-2 pt-3 text-muted hover:text-ink">{tx('Board settings →')}</Link>
      </nav>
      <div className={SETTINGS.body}>
        <p className="text-[12px] text-muted"><Link href="/app/tasks/spaces" className="hover:text-ink">{tx('Spaces')}</Link> / <Link href={`/app/tasks/s/${sp.key}`} className="hover:text-ink">{sp.name}</Link> / {tx('Space settings')}</p>
        <h1 className="mt-1 text-[22px] font-semibold">{TABS.find((t) => t[0] === tab)?.[1]}</h1>
        {!can && <p className="mt-2 text-[13px] text-muted">{tx('Read-only: changes need the space lead or admin.')}</p>}

        {tab === 'details' && (
          <form action={updateSpace} className="mt-4 max-w-lg space-y-3">
            <input type="hidden" name="key" value={sp.key} /><input type="hidden" name="back" value={here} />
            <Field l={`${tx('Name')} *`}><input name="name" defaultValue={sp.name} className="input" disabled={!can} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field l={tx('Space key')}><input value={sp.key} disabled className="input font-mono" /></Field>
              <Field l={tx('Category')}><input value={SPACE_CAT.find((c) => c[0] === sp.category)?.[1] ?? sp.category} disabled className="input" /></Field>
            </div>
            <p className="-mt-1 text-[12px] text-muted">{tx('The key is the prefix of item numbers ({key}-142) and does not change. Department: {dept}.', { key: sp.key, dept: deptLabel(sp.department) })}</p>
            <Field l={tx('Description')}><textarea name="description" defaultValue={sp.description ?? ''} rows={3} className="input" disabled={!can} /></Field>
            <Field l={tx('Card categories (one per line)')}><textarea name="categories" defaultValue={(sp.categories ?? []).join('\n')} rows={5} className="input" disabled={!can} /></Field>
            <Field l={tx('Company (its people see this space)')}><select name="company_id" defaultValue={sp.company_id ?? ''} className="input" disabled={!can}>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field l={tx('Space lead')}><select name="lead_id" defaultValue={sp.lead_id ?? ''} className="input" disabled={!can}><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field l={tx('Team')}><select name="team_code" defaultValue={sp.team_code ?? ''} className="input" disabled={!can}><option value="">—</option>{(teams ?? []).map((t: any) => <option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}</select></Field>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="cycles" defaultChecked={sp.cycles} disabled={!can} /> {tx('Use cycles (weekly plan / sprint)')}</label>
            {can && <button className="btn-gold">{tx('Save')}</button>}
          </form>)}

        {tab === 'people' && (
          <div className="mt-4 max-w-4xl">
            {can && (
              <form action={setMember} className="mb-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_auto]">
                <input type="hidden" name="key" value={sp.key} /><input type="hidden" name="back" value={here} />
                <select name="user_id" className="input"><option value="">{tx('Add person…')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <select name="role" className="input">{SPACE_ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <button className="btn-gold">{tx('Add')}</button>
              </form>)}
            <div className="card overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Name')}</th><th>{tx('Role')}</th><th>{tx('What they can do')}</th><th /></tr></thead>
              <tbody>{[...(mem ?? [])].sort((a: any, b: any) => (P[a.user_id] ?? '').localeCompare(P[b.user_id] ?? '', 'tr') || (a.user_id < b.user_id ? -1 : 1)).map((m: any) => (
                <tr key={m.user_id}><td>{P[m.user_id] ?? m.user_id}{sp.lead_id === m.user_id && <span className="ms-2 rounded border border-gold/60 px-1 text-[10px] text-gold">{tx('lead')}</span>}</td>
                  <td>{can ? <form action={setMember} className="flex gap-1"><input type="hidden" name="key" value={sp.key} /><input type="hidden" name="back" value={here} /><input type="hidden" name="user_id" value={m.user_id} />
                    <select name="role" defaultValue={m.role} className="input min-w-[120px] !py-1 text-[13px]">{SPACE_ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="text-[12px] text-gold">{tx('save')}</button></form>
                    : SPACE_ROLES.find((r) => r[0] === m.role)?.[1] ?? m.role}</td>
                  <td className="text-[12px] text-muted">{SPACE_ROLES.find((r) => r[0] === m.role)?.[2]}</td>
                  <td className="text-end">{can && <form action={setMember}><input type="hidden" name="key" value={sp.key} /><input type="hidden" name="back" value={here} /><input type="hidden" name="user_id" value={m.user_id} /><input type="hidden" name="role" value="remove" /><button className="text-[12px] text-muted underline">{tx('remove member')}</button></form>}</td></tr>))}</tbody></table></div>
            <p className="mt-3 text-[12px] text-muted">{tx('Internal users who are not members can see the space and open items. Only members see confidential items. External parties see only items linked to them.')}</p>
          </div>)}

        {tab === 'automation' && <div className="mt-4"><Automation searchParams={searchParams} spaceId={sp.id} canEdit={can} categories={sp.categories ?? []} base={`/app/tasks/s/${sp.key}/settings?tab=automation`} /></div>}

        {tab === 'workflows' && (
          <div className="mt-4 max-w-4xl">
            <p className="text-[13px] text-muted">{tx("This space's workflow scheme: which work type uses which workflow. Only the site admin edits workflows.")}</p>
            <div className="card overflow-x-auto mt-3"><table className="tbl"><thead><tr><th>{tx('Workflow')}</th><th>{tx('Work types')}</th><th /></tr></thead>
              <tbody>{wfs.map((w) => (
                <tr key={w}><td className="font-medium">{cat.W[w]?.name ?? w}<span className="block text-[11px] text-muted">{cat.W[w]?.statuses.map((s) => cat.S[s]?.name ?? s).join(' → ')}</span></td>
                  <td className="text-[13px]">{types.filter((t) => t.workflow_code === w).map((t) => <span key={t.code} className="me-2 inline-block">{t.code} · {t.name}</span>)}</td>
                  <td className="text-end"><Link href={`/app/tasks/admin?tab=workflows&w=${w}`} className="text-[12px] text-gold">{tx('view details')}</Link></td></tr>))}</tbody></table></div>
          </div>)}

        {tab === 'types' && (
          <div className="mt-4 max-w-4xl">
            <p className="text-[13px] text-muted">{tx('Work types usable in this space and their workflows. Hierarchy: level 1 epic, 0 standard item, −1 subtask.')}</p>
            <div className="card overflow-x-auto mt-3"><table className="tbl"><thead><tr><th>{tx('Work item type')}</th><th>{tx('Level')}</th><th>{tx('Workflow')}</th><th className="text-end">{tx('In this space')}</th></tr></thead>
              <tbody>{types.map((t) => (
                <tr key={t.code}><td><span className="font-mono text-[12px]">{t.code}</span> {t.name}</td><td>{t.level}</td><td>{cat.W[t.workflow_code]?.name ?? t.workflow_code}</td>
                  <td className="text-end text-[12px]">{usedTypes.has(t.code) ? (used ?? []).filter((x: any) => x.type_code === t.code).length : '—'}</td></tr>))}</tbody></table></div>
          </div>)}
      </div>
    </div>
  );
}
