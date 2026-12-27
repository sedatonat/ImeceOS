import { Select } from '@/components/ui';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { PRIORITY, PRIO_MARK, RESOLUTION } from '@/lib/tasks';
import { loadCatalog } from '@/lib/tasks-server';
import Automation from '../automation';
import { addLevel, removeLevel, saveHierarchy, saveWorkType } from '../actions';
import WorkflowsPanel from '../workflows-panel';
import { NotInstalled, SETTINGS } from '../ui';
import { tx, L, sys } from '@/lib/tx';
import ActionButton from '@/components/ActionButton';

export const dynamic = 'force-dynamic';

const TABS: [string, string, string][] = L([
  ['types', 'Work types', 'Work types'], ['hierarchy', 'Work type hierarchy', 'Work types'],
  ['workflows', 'Workflows', 'Workflows'],
  ['statuses', 'Statuses', 'Work item properties'], ['priorities', 'Priorities', 'Work item properties'], ['resolutions', 'Resolutions', 'Work item properties'],
  ['automation', 'Automation (all spaces)', 'Automation'],
]);
const CAT_TR: Record<string, string> = L({ TODO: 'To do', IN_PROGRESS: 'Ongoing', DONE: 'Finished' });

/** Task management admin settings (Jira: Settings › Jira admin settings › Work items). Changes apply to all spaces. */
export default async function TaskAdmin(props: { searchParams: Promise<{ tab?: string; w?: string; t?: string; id?: string; ok?: string; err?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, profile } = await requireActive();
  if (profile.role !== 'admin') return <div className="p-10"><p className="kicker">{tx('Permission')}</p><h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold">{tx('These settings are open to the site admin only')}</h1><p className="mt-2 text-sm text-muted">{tx('Work types, statuses and workflows affect all spaces.')}</p></div>;
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const tab = TABS.some((t) => t[0] === searchParams.tab) ? searchParams.tab! : 'types';
  const wfOf = (s: string) => cat.workflows.filter((w) => w.statuses.includes(s));
  const groups = Array.from(new Set(TABS.map((t) => t[2])));
  const { data: lvRows } = await supabase.from('tm_levels').select('level, name').order('level', { ascending: false });
  const levels = ((lvRows ?? []) as { level: number; name: string }[]).length ? (lvRows as { level: number; name: string }[])
    : Array.from(new Set(cat.types.map((t) => t.level))).sort((a, b) => b - a).map((l) => ({ level: l, name: l >= 2 ? tx('Initiative') : l === 1 ? 'Epic' : l === 0 ? tx('Standard item') : tx('Subtask') }));
  const lname = (l: number) => levels.find((x) => x.level === l)?.name ?? tx('Level {n}', { n: l });
  const top = levels[0]?.level ?? 1;

  return (
    <div className={SETTINGS.page}>
      <nav className={SETTINGS.nav}>
        <Link href="/app/tasks" className="flex items-center gap-2 font-semibold hover:text-gold"><ArrowLeft size={14} />{tx('Task management settings')}</Link>
        <div className={SETTINGS.links}>{groups.map((g) => (
          <div key={g} className="mt-3 max-md:contents">
            <p className="px-2 pb-1 text-[10px] max-md:hidden font-semibold uppercase tracking-[0.16em] text-muted">{g}</p>
            {TABS.filter((t) => t[2] === g).map(([k, l]) => <Link key={k} href={`/app/tasks/admin?tab=${k}`} className={SETTINGS.link(tab === k)}>{l}</Link>)}
          </div>))}</div>
      </nav>
      <div className={SETTINGS.body}>
        <h1 className="tracking-[-0.01em] text-[22px] font-semibold">{TABS.find((t) => t[0] === tab)?.[1]}</h1>
        <div className="mt-4">
          {tab === 'types' && (
            <div className="max-w-5xl space-y-5">
              <div className="card overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Code')}</th><th>{tx('Name · level · workflow')}</th></tr></thead>
                <tbody>{cat.types.map((t) => (
                  <tr key={t.code}><td className="font-mono text-[12px]">{t.code}</td>
                    <td><form action={saveWorkType} className="grid min-w-[560px] grid-cols-[minmax(0,1fr)_180px_200px_auto] items-center gap-2">
                      <input type="hidden" name="code" value={t.code} />
                      <input name="name" defaultValue={t.name} className="input !py-1 text-[13px]" />
                      <Link href="/app/tasks/admin?tab=hierarchy" className="text-[13px] text-muted hover:text-gold">{t.level} · {lname(t.level)}</Link>
                      <Select name="workflow_code" defaultValue={t.workflow_code} className="input !py-1 text-[13px]">{cat.workflows.map((w) => <option key={w.code} value={w.code}>{sys(w.name)}</option>)}</Select>
                      <button className="text-[12px] text-gold">{tx('save')}</button></form></td></tr>))}</tbody></table></div>
              <form action={saveWorkType} className="card grid gap-3 p-4 sm:grid-cols-2 sm:items-end lg:grid-cols-[110px_minmax(0,1fr)_180px_200px_auto]">
                <input type="hidden" name="new" value="1" />
                <label className="block"><span className="label">{tx('Code')} *</span><input name="code" required maxLength={6} placeholder="RFI" className="input font-mono uppercase" /></label>
                <label className="block"><span className="label">{tx('Name')} *</span><input name="name" required placeholder={tx('Information request')} className="input" /></label>
                <label className="block"><span className="label">{tx('Level')}</span><select name="level" defaultValue={0} className="input">{levels.map((l) => <option key={l.level} value={l.level}>{l.level} · {sys(l.name)}</option>)}</select></label>
                <label className="block"><span className="label">{tx('Workflow')}</span><select name="workflow_code" className="input">{cat.workflows.map((w) => <option key={w.code} value={w.code}>{sys(w.name)}</option>)}</select></label>
                <button className="btn-gold">{tx('Add work type')}</button>
              </form>
            </div>)}
          {tab === 'hierarchy' && (
            <div className="max-w-4xl">
              <p className="text-[13px] text-muted">{tx('Rename levels and assign work types to them. An item can only be placed under an item one level up; the database enforces this too. Changes apply to all spaces.')}</p>
              <form action={saveHierarchy} className="mt-4">
                <div className="card overflow-x-auto"><table className="tbl"><thead><tr><th className="w-10">#</th><th className="w-64">{tx('Level name')}</th><th>{tx('Work types at this level')}</th><th className="w-24" /></tr></thead>
                  <tbody>{levels.map((l) => (
                    <tr key={l.level}><td className="text-muted">{l.level}</td>
                      <td><input name={`name_${l.level}`} defaultValue={l.name} className="input !py-1 text-[13px]" /></td>
                      <td>{cat.types.filter((t) => t.level === l.level).length ? <div className="flex flex-wrap gap-2">{cat.types.filter((t) => t.level === l.level).map((t) => (
                        <label key={t.code} className="flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[12px]"><span className="font-mono">{t.code}</span> {sys(t.name)}
                          <Select name={`lvl_${t.code}`} defaultValue={t.level} disabled={t.code === 'SUB'} title={tx('Change level')} className="ms-1 rounded border border-border bg-canvas px-1 text-[11px]">{levels.map((x) => <option key={x.level} value={x.level}>{x.level}</option>)}</Select></label>))}</div>
                        : <span className="text-[12px] text-muted">{tx('No work types')}{l.level > 1 ? tx(' — move a type to this level') : ''}</span>}</td>
                      <td className="text-end">{l.level > 1 && l.level === top && !cat.types.some((t) => t.level === l.level) && <ActionButton formAction={removeLevel} name="level" value={l.level} className="text-[12px] text-muted underline">{tx('remove')}</ActionButton>}</td></tr>))}</tbody></table></div>
                <div className="mt-4 flex flex-wrap items-center gap-3"><button className="btn-gold">{tx('Save changes')}</button><span className="text-[12px] text-muted">{tx('A level change is rejected if the type has records linked to a parent or child item.')}</span></div>
              </form>
              <form action={addLevel} className="mt-6 flex flex-wrap items-end gap-2 border-t border-border pt-4">
                <label className="block"><span className="label">{tx('New top level')} ({top + 1})</span><input name="name" placeholder="Program" className="input w-64" /></label>
                <button className="btn-ghost">{tx('+ Create level')}</button>
              </form>
            </div>)}
          {tab === 'statuses' && (
            <div className="card overflow-x-auto max-w-5xl"><table className="tbl"><thead><tr><th>{tx('Name')}</th><th>{tx('Category')}</th><th>{tx('Workflows')}</th></tr></thead>
              <tbody>{cat.statuses.map((s) => <tr key={s.code}><td className="font-medium">{sys(s.name)}<span className="ms-2 font-mono text-[11px] text-muted">{s.code}</span></td>
                <td><span className={`pill ${s.category === 'DONE' ? 'border-ok/60 text-ok' : s.category === 'IN_PROGRESS' ? 'border-accent/60 text-accent' : 'border-border text-muted'}`}>{CAT_TR[s.category]}</span></td>
                <td className="text-[13px]">{wfOf(s.code).map((w) => <Link key={w.code} href={`/app/tasks/admin?tab=workflows&w=${w.code}`} className="me-2 text-gold">{sys(w.name)}</Link>)}{!wfOf(s.code).length && <span className="text-muted">{tx('not used')}</span>}</td></tr>)}</tbody></table></div>)}
          {tab === 'priorities' && (
            <div className="card overflow-x-auto max-w-3xl"><table className="tbl"><thead><tr><th>{tx('Priority')}</th><th>{tx('Code')}</th></tr></thead>
              <tbody>{PRIORITY.map(([k, l, tone]) => <tr key={k}><td className={tone}>{PRIO_MARK[k]} {l}</td><td className="font-mono text-[12px]">{k}</td></tr>)}</tbody></table></div>)}
          {tab === 'resolutions' && (
            <div className="card overflow-x-auto max-w-3xl"><table className="tbl"><thead><tr><th>{tx('Resolution')}</th><th>{tx('Code')}</th></tr></thead>
              <tbody>{Object.entries(RESOLUTION).map(([k, l]) => <tr key={k}><td>{l}</td><td className="font-mono text-[12px]">{k}</td></tr>)}</tbody></table></div>)}
          {tab === 'workflows' && <WorkflowsPanel searchParams={searchParams} base="/app/tasks/admin?tab=workflows" />}
          {tab === 'automation' && <Automation searchParams={searchParams} base="/app/tasks/admin?tab=automation" />}
        </div>
      </div>
    </div>
  );
}
