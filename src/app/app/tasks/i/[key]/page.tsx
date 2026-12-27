import DateField from '@/components/DateField';
import { Damga, MoreFields, Select } from '@/components/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import type { Item, Space } from '@/lib/tasks';
import { LINK_TYPES, POST_TEXT, PRIORITY, RECORD_TYPES, RESOLUTION, SCREEN_TEXT, VALIDATOR_TEXT, freqText, isLate, prioLabel, recordHref } from '@/lib/tasks';
import { loadCatalog, loadPeople, spaceRole, touchView, transitionsFor } from '@/lib/tasks-server';
import StatusButton from './StatusButton';
import { fmtDateTime } from '@/lib/format';
import { numberInput } from '@/lib/number';
import {
  addComment, addLink, addRecords, checklistAdd, checklistToSub, checklistToggle, createItem, removeLink, removeRecord, setCoAssignees, toggleWatch, transition, updateItem,
} from '../../actions';
import { Avatar, Due, ExtraFields, Field, KeyLink, NotInstalled, Prio, StatusPill, TypeBadge } from '../../ui';
import { tx, L, sys } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Task detail (Jira issue view): key + linked record chip + status transitions on top; description, approval, subtasks, checklist, links, activity in the middle; ERP and fields on the right. */
export default async function ItemView(props: { params: Promise<{ key: string }>; searchParams: Promise<{ ok?: string; err?: string; tab?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, profile } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const { data: it } = await supabase.from('tm_items').select('*').eq('key', params.key.toUpperCase()).maybeSingle();
  if (!it) notFound();
  const item = it as Item;
  const { data: spc } = await supabase.from('tm_spaces').select('*').eq('id', item.space_id).single();
  const space = spc as Space;
  const [{ P, people }, role, subs, parent, cl, lo, li, rl, cm, hi, ap, wt, co, sps, rec, mtg] = await Promise.all([
    loadPeople(supabase),
    spaceRole(supabase, space, user.id, profile.role),
    supabase.from('tm_items').select('*').eq('parent_id', item.id).order('seq'),
    item.parent_id ? supabase.from('tm_items').select('key, title, type_code').eq('id', item.parent_id).maybeSingle() : Promise.resolve({ data: null as any }),
    supabase.from('tm_checklist').select('*').eq('item_id', item.id).order('sort'),
    supabase.from('tm_links').select('id, link_type, to:tm_items!tm_links_to_id_fkey(key, title, status)').eq('from_id', item.id).order('created_at').order('id'),
    supabase.from('tm_links').select('id, link_type, from:tm_items!tm_links_from_id_fkey(key, title, status)').eq('to_id', item.id).order('created_at').order('id'),
    supabase.from('tm_record_links').select('*').eq('item_id', item.id).order('record_type'),
    supabase.from('tm_comments').select('*').eq('item_id', item.id).order('created_at'),
    supabase.from('tm_history').select('*').eq('item_id', item.id).order('at', { ascending: false }).limit(100),
    supabase.from('tm_approvals').select('*').eq('item_id', item.id).neq('decision', 'void').order('created_at').order('step'),
    supabase.from('tm_watchers').select('user_id').eq('item_id', item.id),
    supabase.from('tm_item_assignees').select('user_id').eq('item_id', item.id),
    supabase.from('tm_spaces').select('id, key, name').is('archived_at', null).order('key'),
    item.recurrence_id ? supabase.from('tm_recurrences').select('id, title, freq, weekdays, at_time').eq('id', item.recurrence_id).maybeSingle() : Promise.resolve({ data: null as any }),
    item.meeting_id ? supabase.from('tm_meetings').select('number, title, meeting_date').eq('id', item.meeting_id).maybeSingle() : Promise.resolve({ data: null as any }),
  ]);
  const trs = await transitionsFor(supabase, cat, item);
  const { data: canEdit } = await supabase.rpc('tm_can_edit_id', { p_item: item.id });
  const wfx = cat.W[cat.T[item.type_code]?.workflow_code ?? 'STANDARD'];
  await touchView(supabase, 'item', item.key);
  const subsL = (subs.data ?? []) as Item[];
  const chk = cl.data ?? [];
  const recs = rl.data ?? [];
  const watching = (wt.data ?? []).some((w: any) => w.user_id === user.id);
  const coIds = (co.data ?? []).map((x: any) => x.user_id);
  const chip = recs.find((r: any) => !['WPS', 'CC', 'ITM', 'PRJ'].includes(r.record_type));
  const st = cat.S[item.status];
  const tab = searchParams.tab ?? 'all';
  const feed = [
    ...(cm.data ?? []).map((c: any) => ({ at: c.created_at, kind: 'c' as const, c })),
    ...(hi.data ?? []).map((h: any) => ({ at: h.at, kind: 'h' as const, h })),
  ].filter((x) => tab === 'all' || (tab === 'comments' && x.kind === 'c') || (tab === 'history' && x.kind === 'h')).sort((a, b) => (a.at < b.at ? 1 : -1));
  const H: Record<string, string> = L({ status: 'Status', assignee_id: 'Assigned to', priority: 'Priority', due_date: 'Due', start_date: 'Start', title: 'Summary', description: 'Description', labels: 'Labels', approval: 'Approval', checklist: 'Checklist', link: 'Connection', record: 'ERP link', created: 'Created on', key: 'Key (moved)', co_assignees: 'Co-assignees', confidential: 'Confidential', estimate_min: 'Estimated time', category: 'Category', time_class: 'Time class', complexity: 'Complexity', impact: 'Impact', routine_code: 'Routine code', eta_date: 'Expected finish', meeting_date: 'Meeting date', related_ids: 'Related people' });
  const hv = (f: string, v: string | null) => (v == null ? '—' : f === 'assignee_id' ? P[v] ?? v : f === 'related_ids' ? v.split(',').map((x) => P[x] ?? '').filter(Boolean).join(', ') || '—' : f === 'category' ? sys(v) : f === 'priority' ? prioLabel(v) : f === 'checklist' && v === 'tamam' ? tx('done') : f === 'checklist' && v === 'açık' ? tx('not done') : v);
  const pendingStep = (ap.data ?? []).find((a: any) => a.decision === 'pending');

  return (
    <div className="min-w-0">
      <div className="border-b border-border px-6 py-4">
        <p className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
          <Link href={`/app/tasks/s/${space.key}`} className="hover:text-gold">{space.key} · {sys(space.name)}</Link>
          {parent.data && <><span>›</span><KeyLink k={parent.data.key} /><span className="truncate">{parent.data.title}</span></>}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <TypeBadge t={item.type_code} /><span className="font-mono text-[13px]">{item.key}</span>
          {chip && (recordHref(chip.record_type, chip.record_ref) ? <Link href={recordHref(chip.record_type, chip.record_ref)!} className="pill border-gold/60 font-mono text-gold">{chip.record_ref}</Link> : <span className="pill border-gold/60 font-mono text-gold">{chip.record_ref}</span>)}
          <StatusButton itemKey={item.key} status={{ code: item.status, name: st?.name ?? item.status, category: st?.category ?? 'TODO' }} wfName={wfx?.name ?? ''}
            trs={trs.map(({ t, ok, why }) => ({ id: t.id, name: t.name, to: t.to_status, toName: cat.S[t.to_status]?.name ?? t.to_status, toCat: cat.S[t.to_status]?.category ?? 'TODO', ok, why, steps: t.approval?.length ?? 0,
              note: t.screen || t.validators.includes('comment_required') ? (SCREEN_TEXT[t.screen ?? ''] ?? tx('Reason')) : null }))}
            statuses={(wfx?.statuses ?? []).map((c) => ({ code: c, name: cat.S[c]?.name ?? c, category: cat.S[c]?.category ?? 'TODO' }))}
            edges={cat.transitions.filter((t) => t.workflow_code === wfx?.code).map((t) => ({ from: t.from_status, to: t.to_status, name: t.name }))} />{item.resolution && <span className="text-[12px] text-muted">· {RESOLUTION[item.resolution] ?? item.resolution}</span>}
          {item.confidential && <span className="pill border-danger/50 text-danger">{tx('Confidential')}</span>}
          <Link href={`/app/messages?k=${item.key}`} className="btn-ghost ms-auto !py-1.5 text-[12px]">{tx('Conversation')} · {(cm.data ?? []).length}</Link>
          <Link href={`/app/tasks/new?from=${item.key}`} title={tx('Opens a new card with the same text, checklist and person')} className="btn-ghost !py-1.5 text-[12px]">{tx('Copy as new')}</Link>
          <form action={toggleWatch}><input type="hidden" name="key" value={item.key} /><input type="hidden" name="on" value={watching ? '0' : '1'} /><button className="btn-ghost !py-1.5 text-[12px]">{watching ? `★ ${tx('Watching')}` : `☆ ${tx('Watch item')}`} · {(wt.data ?? []).length}</button></form>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2"><h1 className="tracking-[-0.01em] text-[22px] font-semibold leading-tight">{item.title}</h1>{st?.category === 'DONE' && <Damga tone={item.resolution && /cancel|skip|dup/i.test(item.resolution) ? 'muted' : 'ok'}>{item.resolution ? (RESOLUTION[item.resolution] ?? item.resolution) : (st?.name ?? tx('Completed state'))}</Damga>}</div>
      </div>
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {(ap.data ?? []).length > 0 && (
            <section className="card p-4">
              <p className="font-semibold">{tx('Approval')} {pendingStep ? <span className="text-[12px] font-normal text-warn">· {tx('next: {x}', { x: sys(pendingStep.label) })}</span> : <span className="text-[12px] font-normal text-ok">· {tx('completed')}</span>}</p>
              <ul className="mt-2 space-y-1.5 text-[13px]">{(ap.data ?? []).map((a: any) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${a.decision === 'approved' ? 'bg-ok' : a.decision === 'rejected' ? 'bg-danger' : 'bg-warn'}`} />
                  <span>{a.step}. {sys(a.label)} — {P[a.approver_id] ?? '—'}{a.delegated_from && <span className="text-muted"> ({tx('delegate · original: {name}', { name: P[a.delegated_from] })})</span>}</span>
                  <span className="ms-auto text-[12px] text-muted">{a.decision === 'pending' ? tx('Pending decision') : `${a.decision === 'approved' ? tx('Gave approval') : tx('Turned down')} · ${fmtDateTime(a.decided_at)}`}</span>
                  {a.reason && <span className="w-full ps-5 text-[12px] text-muted">“{a.reason}”</span>}
                </li>))}</ul>
            </section>)}

          <section>
            <p className="label">{tx('Description')}</p>
            {item.description ? <p className="whitespace-pre-wrap text-[14px] leading-relaxed">{item.description}</p> : <p className="text-[13px] text-muted">{tx('No description.')}</p>}
            {(rec.data || mtg.data) && <p className="mt-2 text-[12px] text-muted">{rec.data && <>↻ {tx('Opened by recurrence rule:')} <Link className="text-gold" href="/app/tasks/recurring">{rec.data.title}</Link> ({freqText(rec.data)}) </>}{mtg.data && <>· {tx('Meeting:')} <Link className="text-gold" href={`/app/tasks/meetings?m=${mtg.data.number}`}>{mtg.data.number} {mtg.data.title}</Link></>}</p>}
          </section>

          <section>
            <p className="label">{tx('Subtasks')} ·  {subsL.filter((s) => cat.S[s.status]?.category === 'DONE').length}/{subsL.length}</p>
            {subsL.length > 0 && <ul className="divide-y divide-border/60 rounded-xl border border-border bg-surface px-3">{subsL.map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-1.5 text-[13px]"><KeyLink k={s.key} /><Link href={`/app/tasks/i/${s.key}`} className="min-w-0 flex-1 truncate hover:text-gold">{s.title}</Link><Due i={s} /><StatusPill s={cat.S[s.status]} /><Avatar name={P[s.assignee_id ?? '']} /></li>))}</ul>}
            {item.type_code !== 'SUB' && (
              <form action={createItem} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="space_id" value={item.space_id} /><input type="hidden" name="parent_id" value={item.id} /><input type="hidden" name="type_code" value={item.type_code === 'EPC' ? 'TSK' : 'SUB'} />
                <input type="hidden" name="back" value={`/app/tasks/i/${item.key}`} /><input type="hidden" name="stay" value="1" />
                <input name="title" required placeholder={item.type_code === 'EPC' ? tx('Add a task to this epic') : tx('Add subtask')} className="input min-w-[220px] flex-1" />
                <Select name="assignee_id" defaultValue={item.assignee_id ?? ''} className="input w-auto"><option value="">{tx('Unassigned')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
                <button className="btn-ghost">{tx('Add')}</button>
              </form>)}
          </section>

          <section>
            <p className="label">{tx('Checklist')} · {chk.filter((c: any) => c.done).length}/{chk.length}</p>
            <ul className="space-y-1">{chk.map((c: any) => (
              <li key={c.id} className="flex items-center gap-2 text-[13px]">
                <form action={checklistToggle}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="key" value={item.key} /><input type="hidden" name="done" value={c.done ? '0' : '1'} />
                  <button className={`flex h-4 w-4 items-center justify-center rounded border ${c.done ? 'border-gold bg-gold text-on-gold' : 'border-border'}`} aria-label={c.done ? tx('Mark as open') : tx('Complete item')}>{c.done ? '✓' : ''}</button></form>
                <span className={c.done ? 'text-muted line-through' : ''}>{c.text}</span>
                {!c.done && <form action={checklistToSub} className="ms-auto"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="key" value={item.key} /><button className="text-[11px] text-muted underline">{tx('convert to subtask')}</button></form>}
              </li>))}</ul>
            <form action={checklistAdd} className="mt-2 flex gap-2"><input type="hidden" name="key" value={item.key} /><input name="text" placeholder={tx('Add item (several lines can be pasted)')} className="input flex-1" /><button className="btn-ghost">{tx('Add')}</button></form>
          </section>

          <section>
            <p className="label">{tx('Links')}</p>
            <ul className="space-y-1 text-[13px]">
              {(lo.data ?? []).map((l: any) => <li key={l.id} className="flex items-center gap-2"><span className="w-36 text-muted">{LINK_TYPES.find((x) => x[0] === l.link_type)?.[1]}</span><KeyLink k={l.to?.key} /><span className="min-w-0 flex-1 truncate">{l.to?.title}</span><StatusPill s={cat.S[l.to?.status]} /><form action={removeLink}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="key" value={item.key} /><button className="text-[11px] text-muted">✕</button></form></li>)}
              {(li.data ?? []).map((l: any) => <li key={l.id} className="flex items-center gap-2"><span className="w-36 text-muted">{LINK_TYPES.find((x) => x[0] === l.link_type)?.[2]}</span><KeyLink k={l.from?.key} /><span className="min-w-0 flex-1 truncate">{l.from?.title}</span><StatusPill s={cat.S[l.from?.status]} /><form action={removeLink}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="key" value={item.key} /><button className="text-[11px] text-muted">✕</button></form></li>)}
            </ul>
            <form action={addLink} className="mt-2 flex flex-wrap gap-2"><input type="hidden" name="key" value={item.key} />
              <select name="link_type" className="input w-auto">{LINK_TYPES.map(([k, l]) => <option key={k} value={k}>{tx('This task {rel}', { rel: l })}</option>)}</select>
              <select name="dir" className="input w-auto"><option value="out">{tx('→ that task')}</option><option value="in">{tx('← that task this one')}</option></select>
              <input name="other" required placeholder="IST01-PRC-139" className="input w-40 font-mono uppercase" /><button className="btn-ghost">{tx('Link it')}</button></form>
          </section>

          <section>
            <div className="flex items-center gap-1 border-b border-border">
              {[['all', tx('All')], ['comments', tx('Comments')], ['history', tx('History')]].map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={`-mb-px border-b-2 px-3 py-1.5 text-[13px] ${tab === k ? 'border-gold font-semibold' : 'border-transparent text-muted'}`}>{l}</Link>)}
            </div>
            <form action={addComment} className="mt-3 space-y-2"><input type="hidden" name="key" value={item.key} />
              <textarea name="body" rows={3} required placeholder={tx('Write a comment · mention with @First Last')} className="input" />
              <div className="flex items-center gap-3"><button className="btn-gold">{tx('Add comment')}</button><label className="flex items-center gap-1.5 text-[12px] text-muted"><input type="checkbox" name="internal" /> {tx('Internal note (hidden from external parties)')}</label></div></form>
            <ul className="mt-4 space-y-3">{feed.map((x, i) => x.kind === 'c' ? (
              <li key={'c' + i} className="flex gap-2"><Avatar name={P[x.c.author_id]} size={26} /><div className="min-w-0 flex-1"><p className="text-[12px]"><span className="font-semibold">{P[x.c.author_id] ?? '—'}</span> <span className="text-muted">· {fmtDateTime(x.c.created_at)}{x.c.internal ? ` · ${tx('internal note')}` : ''}</span></p><p className="whitespace-pre-wrap text-[13px]">{x.c.body}</p></div></li>
            ) : (
              <li key={'h' + i} className="border-s-2 border-border ps-3 text-[12px]"><span className="font-semibold">{P[x.h.actor_id] ?? tx('System')}</span> <span className="text-muted">{H[x.h.field] ?? x.h.field}:</span> {x.h.old_value != null && <span className="text-muted line-through">{hv(x.h.field, x.h.old_value)}</span>} → {hv(x.h.field, x.h.new_value)} <span className="text-muted">· {fmtDateTime(x.h.at)}</span></li>
            ))}</ul>
          </section>
        </div>

        {/* Right panel */}
        <aside className="space-y-4">
          <section className="rounded-2xl border border-gold/60 bg-gold/5 p-4">
            <p className="label !text-gold">{tx('ERP links (T-02)')}</p>
            <ul className="space-y-1 text-[13px]">{recs.map((r: any) => { const h = recordHref(r.record_type, r.record_ref); return (
              <li key={r.id} className="flex items-center gap-2"><span className="w-24 text-[12px] text-muted">{RECORD_TYPES.find((x) => x[0] === r.record_type)?.[1] ?? r.record_type}</span>{h ? <Link href={h} className="font-mono text-[12px] hover:text-gold">{r.record_ref}</Link> : <span className="font-mono text-[12px]">{r.record_ref}</span>}
                <form action={removeRecord} className="ms-auto"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="key" value={item.key} /><button className="text-[11px] text-muted">✕</button></form></li>); })}</ul>
            {!recs.length && <p className="text-[12px] text-muted">{tx('No WPS, cost code, item code or MR/PO/voyage linked.')}</p>}
            <form action={addRecords} className="mt-2 flex gap-2"><input type="hidden" name="key" value={item.key} /><input name="records" placeholder="WPS:03.02.04, CC:C-3240, PO-2026-0418" className="input flex-1 text-[12px]" /><button className="btn-ghost !px-3">+</button></form>
          </section>

          <form action={updateItem} className="card p-4">
            {!canEdit && <p className="mb-3 text-[12px] text-warn">{item.status.startsWith('APPROVAL_') ? tx('The card is in approval; its content is locked.') : tx('You can read this card but not change it.')}</p>}
            <fieldset disabled={!canEdit} className="space-y-3">
            <input type="hidden" name="key" value={item.key} /><input type="hidden" name="confidential_set" value="1" />
            <Field l={tx('Summary')}><input name="title" defaultValue={item.title} className="input" /></Field>
            <Field l={tx('Assigned to')}><Select name="assignee_id" defaultValue={item.assignee_id ?? ''} className="input"><option value="">{tx('Unassigned')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field l={tx('Priority')}><Select name="priority" defaultValue={item.priority} className="input">{PRIORITY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field l={tx('Estimate (hours)')}><input name="estimate_h" inputMode="decimal" defaultValue={numberInput(item.estimate_min != null ? Math.round((item.estimate_min / 60) * 100) / 100 : null)} className="input" /></Field>
              <Field l={tx('Start')}><DateField name="start_date" defaultValue={item.start_date ?? ''} className="input" /></Field>
              <Field l={`${tx('Due')}${isLate(item) ? ` · ${tx('past due date')}` : ''}`}><DateField name="due_date" defaultValue={item.due_date ?? ''} className={`input ${isLate(item) ? '!border-danger' : ''}`} /></Field>
              <Field l={tx('Expected finish')}><DateField name="eta_date" defaultValue={item.eta_date ?? ''} className="input" /></Field>
              <Field l={tx('Meeting date')}><DateField name="meeting_date" defaultValue={item.meeting_date ?? ''} className="input" /></Field>
            </div>
            <ExtraFields v={item} categories={space.categories ?? []} people={people} />
            <Field l={tx('Description')}><textarea name="description" defaultValue={item.description ?? ''} rows={4} className="input" /></Field>
            <MoreFields what={[tx('Labels (comma separated)'), tx('Space (moving gives a new key)'), tx('Confidential (space members only)')].join(', ')}>
              <Field l={tx('Labels (comma separated)')}><input name="labels" defaultValue={item.labels.join(', ')} className="input" /></Field>
              <Field l={tx('Space (moving gives a new key)')}><Select name="space_id" defaultValue={item.space_id} className="input">{(sps.data ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.key} · {sys(s.name)}</option>)}</Select></Field>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="confidential" defaultChecked={item.confidential} /> {tx('Confidential (space members only)')}</label>
            </MoreFields>
            {canEdit && <button className="btn-gold w-full">{tx('Save')}</button>}
            </fieldset>
          </form>

          <form action={setCoAssignees} className="card space-y-2 p-4">
            <input type="hidden" name="key" value={item.key} />
            <p className="label">{tx('Co-assignees')}</p>
            <select name="co" multiple disabled={!canEdit} defaultValue={coIds} className="input h-28">{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            {canEdit && <button className="btn-ghost w-full">{tx('Save')}</button>}
          </form>

          <section className="card space-y-1 p-4 text-[12px] text-muted">
            <p>{tx('Reporter:')} <span className="text-ink">{P[item.reporter_id ?? ''] ?? '—'}</span></p>
            <p>{tx('Created:')} {fmtDateTime(item.created_at)}</p>
            <p>{tx('Updated:')} {fmtDateTime(item.updated_at)}</p>
            {item.resolved_at && <p>{tx('Resolved:')} {fmtDateTime(item.resolved_at)}</p>}
            <p>{tx('Priority:')} <Prio p={item.priority} /> {item.priority === 'normal' && tx('Normal')}</p>
            {item.source && <p>{tx('Source:')} {item.source === 'coord' ? tx('Imported from the coordination board') : item.source === 'meeting_action' ? tx('Imported from meeting actions') : item.source === 'recurrence' ? tx('Recurrence rule') : item.source}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
