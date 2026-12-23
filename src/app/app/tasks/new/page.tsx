import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { PRIORITY } from '@/lib/tasks';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import { createItem } from '../actions';
import { ExtraFields, Field, Flash, Head, NotInstalled } from '../ui';
import { tx, sys } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Create task (Jira Create): space, type, summary, assignee, due date; ERP links (T-02) and checklist can be entered right away. */
export default async function NewItem({ searchParams }: { searchParams: { space?: string; parent?: string; type?: string; ok?: string; err?: string; title?: string; records?: string; assignee?: string; due?: string } }) {
  const { supabase, user } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const [{ data: sp }, { people }] = await Promise.all([supabase.from('tm_spaces').select('id, key, name, categories').is('archived_at', null).order('key'), loadPeople(supabase)]);
  const def = (sp ?? []).find((s: any) => s.key === (searchParams.space ?? '').toUpperCase())?.id ?? '';
  const chosen = (sp ?? []).find((s: any) => s.id === def);
  return (
    <div className="min-w-0">
      <Head kicker={tx('Create new')} title={tx('Create task')} sub={tx('The key is generated from the space key (IST01-PRC-143). A linked record (PO, voyage, MR) shows as a chip in the header (T-04).')} />
      <Flash sp={searchParams} />
      <form action={createItem} className="grid max-w-5xl gap-6 p-6 lg:grid-cols-[1fr_320px]">
        <input type="hidden" name="back" value="/app/tasks/new" />
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field l={`${tx('Space')} *`}><select name="space_id" defaultValue={def} required className="input"><option value="">{tx('Choose…')}</option>{(sp ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.key} · {sys(s.name)}</option>)}</select></Field>
            <Field l={tx('Task type')}><select name="type_code" defaultValue={searchParams.type ?? 'TSK'} className="input">{cat.types.filter((t) => t.level >= 0).map((t) => <option key={t.code} value={t.code}>{t.code} · {t.name} ({cat.W[t.workflow_code]?.name})</option>)}</select></Field>
          </div>
          <Field l={`${tx('Summary')} *`}><input name="title" required autoFocus defaultValue={searchParams.title ?? ''} className="input" placeholder={tx('Chiller PO approval — 2 units 450 kW')} /></Field>
          <Field l={tx('Description')}><textarea name="description" rows={6} className="input" /></Field>
          <Field l={tx('ERP links (comma separated) — WPS, cost code, item code, MR/RFQ/PO/voyage')}><input name="records" defaultValue={searchParams.records ?? ''} className="input font-mono text-[13px]" placeholder="WPS:03.02.04, CC:C-3240, ITM:MEC-CHL-0450, PO-2026-0418" /></Field>
          <Field l={tx('Checklist (one item per line)')}><textarea name="checklist" rows={4} className="input" placeholder={tx('Technical evaluation table\\nCommercial comparison\\nDelivery time consistent with ROS')} /></Field>
        </div>
        <div className="card h-fit space-y-3 p-4">
          <Field l={tx('Assigned to')}><select name="assignee_id" defaultValue={searchParams.assignee ?? user.id} className="input"><option value="">{tx('Unassigned')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field l={tx('Priority')}><select name="priority" defaultValue="normal" className="input">{PRIORITY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l={tx('Start')}><DateField name="start_date" className="input" /></Field><Field l={`${tx('Due')} *`}><DateField name="due_date" required defaultValue={searchParams.due ?? ''} className="input" /></Field></div>
          <Field l={tx('Estimate (hours)')}><input type="number" step="0.5" name="estimate_h" className="input" /></Field>
          <ExtraFields categories={chosen?.categories ?? []} people={people} />
          <Field l={tx('Parent task / epic (key)')}><input name="parent_key" defaultValue={searchParams.parent ?? ''} className="input font-mono uppercase" placeholder="IST01-PRC-128" /></Field>
          <Field l={tx('Labels (comma separated)')}><input name="labels" className="input" /></Field>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="confidential" /> {tx('Confidential')}</label>
          <button className="btn-gold w-full">{tx('Create new')}</button>
        </div>
      </form>
    </div>
  );
}
