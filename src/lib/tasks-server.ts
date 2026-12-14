import type { SupabaseClient } from '@supabase/supabase-js';
import type { Board, Item, Space, Status, Transition, Workflow, WorkType } from './tasks';
import { addDays, todayTR } from './tasks';
import { tx, sys } from './tx';

/** Catalogue (status, workflow, transition, type) — once per request. */
export async function loadCatalog(s: SupabaseClient) {
  const [st, wf, tr, ty] = await Promise.all([
    s.from('tm_statuses').select('*').order('sort'),
    s.from('tm_workflows').select('*'),
    s.from('tm_transitions').select('*').order('sort'),
    s.from('tm_work_types').select('*').order('sort'),
  ]);
  const statuses = ((st.data ?? []) as Status[]).map((x) => ({ ...x, name: sys(x.name) }));
  const workflows = ((wf.data ?? []) as Workflow[]).map((x) => ({ ...x, name: sys(x.name), note: x.note && sys(x.note) }));
  const transitions = ((tr.data ?? []) as Transition[]).map((x) => ({ ...x, name: sys(x.name), approval: x.approval && x.approval.map((a) => ({ ...a, label: sys(a.label) })) }));
  const types = ((ty.data ?? []) as WorkType[]).map((x) => ({ ...x, name: sys(x.name) }));
  return {
    ok: !st.error, statuses, workflows, transitions, types,
    S: Object.fromEntries(statuses.map((x) => [x.code, x])) as Record<string, Status>,
    W: Object.fromEntries(workflows.map((x) => [x.code, x])) as Record<string, Workflow>,
    T: Object.fromEntries(types.map((x) => [x.code, x])) as Record<string, WorkType>,
  };
}
export type Catalog = Awaited<ReturnType<typeof loadCatalog>>;

export async function loadPeople(s: SupabaseClient) {
  const { data } = await s.from('profiles').select('id, first_name, last_name, email, department, title').eq('status', 'active').order('first_name');
  const people = (data ?? []).map((p: any) => ({ ...p, name: [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || p.email }));
  return { people, P: Object.fromEntries(people.map((p) => [p.id, p.name])) as Record<string, string> };
}

/** The user's role in a space. A company admin is administrator everywhere; the space lead (lead_id) is lead. */
export async function spaceRole(s: SupabaseClient, space: Space, uid: string, profileRole: string): Promise<string | null> {
  if (profileRole === 'admin') return 'admin';
  const { data } = await s.from('tm_space_members').select('role').eq('space_id', space.id).eq('user_id', uid).maybeSingle();
  if (space.lead_id === uid) return data?.role === 'admin' ? 'admin' : 'lead';
  if (data?.role) return data.role;
  if (space.team_code) {
    const { data: tm } = await s.from('team_members').select('role').eq('team_code', space.team_code).eq('user_id', uid).maybeSingle();
    if (tm) return tm.role === 'lead' ? 'lead' : 'member';
  }
  return 'member'; // an internal user can contribute to spaces without membership (Jira "Browse + Create" default)
}
export const isLeadRole = (r: string | null) => r === 'admin' || r === 'lead';

/** The person's delegate valid today (delegations: handover / leave). */
async function delegateOf(s: SupabaseClient, uid: string) {
  const t = todayTR();
  const { data } = await s.from('delegations').select('to_user').eq('from_user', uid).eq('status', 'active').lte('start_date', t).gte('end_date', t).limit(1);
  return (data?.[0]?.to_user as string | undefined) ?? null;
}

/** Approval rule → person: lead = space lead or team lead; space_admin = space administrator. */
async function approverFor(s: SupabaseClient, rule: string, space: Space): Promise<string | null> {
  if (rule.startsWith('user:')) return rule.slice(5);
  if (rule === 'lead') {
    if (space.lead_id) return space.lead_id;
    const { data: m } = await s.from('tm_space_members').select('user_id').eq('space_id', space.id).eq('role', 'lead').limit(1);
    if (m?.[0]) return m[0].user_id;
    if (space.team_code) { const { data: t } = await s.from('team_members').select('user_id').eq('team_code', space.team_code).eq('role', 'lead').limit(1); if (t?.[0]) return t[0].user_id; }
    return null;
  }
  if (rule === 'space_admin') {
    const { data: m } = await s.from('tm_space_members').select('user_id').eq('space_id', space.id).eq('role', 'admin').limit(1);
    return m?.[0]?.user_id ?? null;
  }
  return null;
}

export async function notifyUsers(s: SupabaseClient, ids: (string | null | undefined)[], actor: string, n: { event: string; title: string; body?: string; link: string }) {
  const to = Array.from(new Set(ids.filter((x): x is string => !!x && x !== actor)));
  if (!to.length) return;
  await s.from('notifications').insert(to.map((user_id) => ({ user_id, event: n.event, title: n.title, body: n.body ?? null, link: n.link })));
}

export async function history(s: SupabaseClient, itemId: string, field: string, oldV: any, newV: any) {
  await s.from('tm_history').insert({ item_id: itemId, field, old_value: oldV == null ? null : String(oldV), new_value: newV == null ? null : String(newV) });
}

export type TrCheck = { t: Transition; ok: boolean; why?: string };
/** Transitions of a task + condition result: unavailable ones return ok=false with the reason. */
export async function transitionsFor(s: SupabaseClient, cat: Catalog, item: Item, space: Space, uid: string, role: string | null): Promise<TrCheck[]> {
  const wf = cat.T[item.type_code]?.workflow_code ?? 'STANDARD';
  const list = cat.transitions.filter((t) => t.workflow_code === wf && (t.from_status === item.status || (t.from_status === null && t.to_status !== item.status && cat.S[item.status]?.category !== 'DONE')));
  let pend: any = null;
  if (list.some((t) => t.conditions.includes('current_approver'))) {
    const { data } = await s.from('tm_approvals').select('*').eq('item_id', item.id).eq('decision', 'pending').order('step').limit(1);
    pend = data?.[0] ?? null;
  }
  const lead = isLeadRole(role);
  const { count: co } = await s.from('tm_item_assignees').select('user_id', { count: 'exact', head: true }).eq('item_id', item.id).eq('user_id', uid);
  const mine = item.assignee_id === uid || (co ?? 0) > 0;
  return list.map((t) => {
    for (const c of t.conditions) {
      if (c === 'assignee_or_lead' && !(mine || lead || !item.assignee_id)) return { t, ok: false, why: tx('Only the assignee or the space lead') };
      if (c === 'lead' && !lead) return { t, ok: false, why: tx('Space lead / administrator only') };
      if (c === 'current_approver' && !(pend && (pend.approver_id === uid || role === 'admin'))) return { t, ok: false, why: pend ? tx('You are not the next approver') : tx('No pending approval step') };
    }
    if (role === 'viewer') return { t, ok: false, why: tx('The viewer role cannot change the status') };
    if (role === 'contributor' && !mine) return { t, ok: false, why: tx('Only tasks assigned to you') };
    return { t, ok: true };
  });
}

/** Applies a transition: condition → validator → approval → status → post actions. Returns an error text or null. */
export async function applyTransition(s: SupabaseClient, cat: Catalog, o: { item: Item; space: Space; uid: string; role: string | null; transitionId: string; comment?: string | null }): Promise<{ err?: string; msg?: string }> {
  const { item, space, uid, role } = o;
  const checks = await transitionsFor(s, cat, item, space, uid, role);
  const c = checks.find((x) => x.t.id === o.transitionId);
  if (!c) return { err: tx('There is no such transition from this status ({status}).', { status: cat.S[item.status]?.name ?? item.status }) };
  if (!c.ok) return { err: c.why };
  const t = c.t;
  const note = (o.comment ?? '').trim();

  // Validator
  for (const v of t.validators) {
    if (v === 'comment_required' && !note) return { err: tx('A reason / note is required for this transition.') };
    if (v === 'subtasks_done') {
      const { data: subs } = await s.from('tm_items').select('status').eq('parent_id', item.id);
      const open = (subs ?? []).filter((x: any) => cat.S[x.status]?.category !== 'DONE').length;
      if (open) return { err: tx('{n} subtasks are not finished yet.', { n: open }) };
    }
    if (v === 'checklist_done') {
      const { count } = await s.from('tm_checklist').select('id', { count: 'exact', head: true }).eq('item_id', item.id).eq('done', false);
      if (count) return { err: tx('{n} checklist items are still open.', { n: count }) };
    }
    if (v === 'wps_cc') {
      const { data: rl } = await s.from('tm_record_links').select('record_type').eq('item_id', item.id).in('record_type', ['WPS', 'CC']);
      const ty = new Set((rl ?? []).map((r: any) => r.record_type));
      if (!ty.has('WPS') || !ty.has('CC')) return { err: tx('A WPS and a cost code must be linked.') };
    }
  }

  const link = `/app/tasks/i/${item.key}`;
  let to = t.to_status;
  let msg = t.name;

  // Approval: approve the next step; the status stays while further steps remain
  if (t.conditions.includes('current_approver')) {
    const { data: steps } = await s.from('tm_approvals').select('*').eq('item_id', item.id).eq('decision', 'pending').order('step');
    const cur = steps?.[0];
    if (cur) {
      const approve = cat.S[to]?.category === 'DONE';
      await s.from('tm_approvals').update({ decision: approve ? 'approved' : 'rejected', reason: note || null, decided_at: new Date().toISOString() }).eq('id', cur.id);
      await history(s, item.id, 'approval', cur.label, approve ? tx('approved it') : tx('rejected it'));
      if (approve && (steps?.length ?? 0) > 1) {
        const next = steps![1];
        await notifyUsers(s, [next.approver_id], uid, { event: 'task_approval', title: tx('Your approval is awaited: {key}', { key: item.key }), body: `${item.title} · ${next.label}`, link });
        if (note) await s.from('tm_comments').insert({ item_id: item.id, body: tx('Approval ({step}): {note}', { step: cur.label, note }) });
        return { msg: tx('{step} approved · next: {next}', { step: cur.label, next: next.label }) };
      }
      if (!approve) await s.from('tm_approvals').update({ decision: 'void' }).eq('item_id', item.id).eq('decision', 'pending');
    }
  }

  const patch: Record<string, any> = { status: to };
  const posts: string[] = t.post;
  if (posts.includes('set_start') && !item.start_date) patch.start_date = todayTR();
  if (posts.includes('assign_me') && !item.assignee_id) patch.assignee_id = uid;
  if (posts.includes('resolution_done')) { patch.resolution = 'done'; patch.resolved_at = new Date().toISOString(); }
  if (posts.includes('resolution_cancelled')) { patch.resolution = 'cancelled'; patch.resolved_at = new Date().toISOString(); }
  if (posts.includes('resolution_skipped')) { patch.resolution = 'skipped'; patch.resolved_at = new Date().toISOString(); }
  if (posts.includes('clear_resolution')) { patch.resolution = null; patch.resolved_at = null; }

  // Send for approval: create the steps (delegation applies). A step without an approver is skipped; with none at all go straight to Done.
  if (posts.includes('start_approvals') && t.approval?.length) {
    await s.from('tm_approvals').update({ decision: 'void' }).eq('item_id', item.id).eq('decision', 'pending');
    const rows: any[] = [];
    let n = 0;
    for (const a of t.approval) {
      let who = await approverFor(s, a.rule, space);
      if (!who) continue;
      const dep = await delegateOf(s, who);
      rows.push({ item_id: item.id, step: ++n, label: a.label, approver_id: dep ?? who, delegated_from: dep ? who : null });
    }
    if (rows.length) {
      await s.from('tm_approvals').insert(rows);
      await notifyUsers(s, [rows[0].approver_id], uid, { event: 'task_approval', title: tx('Your approval is awaited: {key}', { key: item.key }), body: `${item.title} · ${rows[0].label}`, link });
      msg = tx('Sent for approval · {chain}', { chain: rows.map((r) => r.label).join(' → ') });
    } else {
      patch.status = to = cat.W[cat.T[item.type_code]?.workflow_code ?? 'STANDARD']?.statuses.includes('DONE') ? 'DONE' : to;
      patch.resolution = 'done'; patch.resolved_at = new Date().toISOString();
      msg = tx('No approver is defined (no space lead / administrator); the task is counted as completed.');
    }
  }

  const { error } = await s.from('tm_items').update(patch).eq('id', item.id);
  if (error) return { err: error.message };
  await history(s, item.id, 'status', cat.S[item.status]?.name ?? item.status, cat.S[to]?.name ?? to);
  if (note) await s.from('tm_comments').insert({ item_id: item.id, body: `${t.name}: ${note}` });

  // Post actions: notifications
  if (posts.includes('notify_lead')) await notifyUsers(s, [space.lead_id], uid, { event: 'task_status', title: `${item.key} ${cat.S[to]?.name}`, body: note || item.title, link });
  if (posts.includes('notify_reporter')) await notifyUsers(s, [item.reporter_id], uid, { event: 'task_status', title: `${item.key} ${cat.S[to]?.name}`, body: note || item.title, link });
  if (posts.includes('reset_approvals')) await notifyUsers(s, [item.assignee_id], uid, { event: 'task_status', title: tx('Rejected: {key}', { key: item.key }), body: note, link });
  const { data: w } = await s.from('tm_watchers').select('user_id').eq('item_id', item.id);
  await notifyUsers(s, [...(w ?? []).map((x: any) => x.user_id), item.reporter_id], uid, { event: 'task_follow', title: `${item.key}: ${cat.S[item.status]?.name} → ${cat.S[to]?.name}`, body: item.title, link });

  // Recurring (next one on completion) — calendar-based ones are opened by cron
  if (cat.S[to]?.category === 'DONE' && item.recurrence_id) {
    const { data: r } = await s.from('tm_recurrences').select('*').eq('id', item.recurrence_id).maybeSingle();
    if (r?.active && r.mode === 'on_complete') { await spawnFromRecurrence(s, r, todayTR()); msg += tx(' · next occurrence opened'); }
  }
  return { msg };
}

/** Opens a task from a recurrence rule (checklist included). */
export async function spawnFromRecurrence(s: SupabaseClient, r: any, day: string) {
  const ref = `${r.id}:${day}`;
  const { data: ex } = await s.from('tm_items').select('id').eq('source', 'recurrence').eq('source_ref', ref).maybeSingle();
  if (ex) return null; // already opened today (do not advance the counter for nothing)
  const { data: it, error } = await s.from('tm_items').insert({
    space_id: r.space_id, type_code: r.type_code ?? 'TSK', title: r.title, description: r.description, status: 'TODO', priority: 'normal',
    assignee_id: r.assignee_id, reporter_id: r.created_by ?? null, start_date: day, due_date: addDays(day, r.due_days ?? 0),
    recurrence_id: r.id, source: 'recurrence', source_ref: ref,
  }).select('id, key').single();
  if (error || !it) return null;
  if (r.checklist?.length) await s.from('tm_checklist').insert(r.checklist.map((text: string, i: number) => ({ item_id: it.id, text, sort: i })));
  await s.from('tm_recurrences').update({ last_run: day }).eq('id', r.id);
  return it;
}

// ───────── Board · star · recently viewed (0027) ─────────
/** The board of a space (first board). null if 0027 is not installed. */
export async function loadBoard(s: SupabaseClient, spaceId: string): Promise<Board | null> {
  const { data, error } = await s.from('tm_boards').select('*').eq('space_id', spaceId).order('created_at').limit(1);
  if (error) return null;
  return (data?.[0] as Board | undefined) ?? null;
}
/** May the board settings be changed: site admin, board admin, space lead/administrator (Jira: board admin / space admin). */
export async function canEditBoard(s: SupabaseClient, b: Board, space: Space | null, uid: string, profileRole: string) {
  if (profileRole === 'admin' || b.admins.includes(uid)) return true;
  if (!space) return false;
  return isLeadRole(await spaceRole(s, space, uid, profileRole));
}
/** Recently viewed (For you › Viewed, left panel › Recent). Errors are swallowed: silent without 0027. */
export async function touchView(s: SupabaseClient, kind: 'space' | 'board' | 'filter' | 'item', ref: string) {
  try { await s.from('tm_views').upsert({ kind, ref, at: new Date().toISOString() }, { onConflict: 'user_id,kind,ref' }); } catch { /* no 0027 */ }
}
export async function starredRefs(s: SupabaseClient, kind: string): Promise<string[]> {
  const { data } = await s.from('tm_stars').select('ref').eq('kind', kind);
  return (data ?? []).map((x: any) => x.ref);
}
