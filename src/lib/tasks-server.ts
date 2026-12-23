import type { SupabaseClient } from '@supabase/supabase-js';
import type { Board, Item, Space, Status, Transition, Workflow, WorkType } from './tasks';
import { L, tx, sys } from './tx';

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

/** The user's role in a space (database: tm_role). null = no role: acts only on cards they opened or were given. */
export async function spaceRole(s: SupabaseClient, space: Space, uid: string, profileRole: string): Promise<string | null> {
  if (profileRole === 'admin') return 'admin';
  const { data } = await s.rpc('tm_role', { p_space: space.id, p_uid: uid });
  return (data as string | null) ?? null;
}
export const isLeadRole = (r: string | null) => r === 'admin' || r === 'lead';

/** Companies of the group (0120), for grouping spaces and choosing where a space belongs. */
export async function loadCompanies(s: SupabaseClient): Promise<{ id: string; name: string }[]> {
  const { data } = await s.from('org_units').select('id, name').eq('kind', 'company').order('name');
  return data ?? [];
}

export async function notifyUsers(s: SupabaseClient, ids: (string | null | undefined)[], actor: string, n: { event: string; title: string; body?: string; link: string }) {
  const to = Array.from(new Set(ids.filter((x): x is string => !!x && x !== actor)));
  if (!to.length) return;
  await s.from('notifications').insert(to.map((user_id) => ({ user_id, event: n.event, title: n.title, body: n.body ?? null, link: n.link })));
}

export async function history(s: SupabaseClient, itemId: string, field: string, oldV: any, newV: any) {
  await s.from('tm_history').insert({ item_id: itemId, field, old_value: oldV == null ? null : String(oldV), new_value: newV == null ? null : String(newV) });
}

/** Why a step is closed to this person (codes from tm_blocked in the database). */
const BLOCKED: Record<string, string> = L({
  viewer: 'The viewer role cannot change the status',
  can_act: 'Only the assignee, the reporter and members of the space',
  lead: 'Space lead / administrator only',
  sender: 'Only the person who sent it for approval',
  chief: "Only the sender's manager (or their deputy)",
  manager: 'Only the manager above that manager (or their deputy)',
  approver: 'Only whoever gave the last approval, or the space administrator',
  in_approval: 'The card is in approval; wait for the decision',
});

export type TrCheck = { t: Transition; ok: boolean; why?: string };
/** Steps open from the card's status; closed ones come back with the reason. The database decides, so the screen and tm_move() never disagree. */
export async function transitionsFor(s: SupabaseClient, cat: Catalog, item: Item): Promise<TrCheck[]> {
  const { data } = await s.rpc('tm_moves', { p_item: item.id });
  const T = Object.fromEntries(cat.transitions.map((t) => [t.id, t]));
  return ((data ?? []) as { transition_id: string; blocked: string | null }[]).filter((x) => T[x.transition_id])
    .map((x) => ({ t: T[x.transition_id], ok: !x.blocked, why: x.blocked ? BLOCKED[x.blocked] ?? x.blocked : undefined }));
}

/** Takes a workflow step through tm_move() (rules, approval chain, status), then writes the comment and tells the people concerned. */
export async function applyTransition(s: SupabaseClient, cat: Catalog, o: { item: Item; space: Space; uid: string; transitionId: string; comment?: string | null }): Promise<{ err?: string; msg?: string }> {
  const { item, space, uid } = o;
  const t = cat.transitions.find((x) => x.id === o.transitionId);
  if (!t) return { err: tx('There is no such transition from this status ({status}).', { status: cat.S[item.status]?.name ?? item.status }) };
  const note = (o.comment ?? '').trim();
  const { data, error } = await s.rpc('tm_move', { p_item: item.id, p_transition: t.id, p_note: note || null });
  if (error) return { err: error.details && BLOCKED[error.details] ? BLOCKED[error.details] : tx(error.message) };
  const to: string = data.to, waiting: string[] = data.notify ?? [];
  const link = `/app/tasks/i/${item.key}`;
  const name = (c: string) => cat.S[c]?.name ?? c;
  let msg = `${t.name} · ${name(to)}`;

  await history(s, item.id, 'status', name(data.from), name(to));
  if (note) await s.from('tm_comments').insert({ item_id: item.id, author_id: uid, body: `${t.name}: ${note}` });

  if (waiting.length) await notifyUsers(s, waiting, uid, { event: 'task_approval', title: tx('Your approval is awaited: {key}', { key: item.key }), body: `${item.title} · ${name(to)}`, link });
  if (['APPROVAL_CHIEF', 'APPROVAL_MANAGER'].includes(to) && !waiting.length) msg += ` · ${tx('No manager is recorded on the employee card; the site administrator can decide.')}`;
  const posts: string[] = t.post;
  if (posts.includes('notify_lead')) await notifyUsers(s, [space.lead_id], uid, { event: 'task_status', title: `${item.key} ${name(to)}`, body: note || item.title, link });
  if (posts.includes('reject_step') || posts.includes('back_step')) await notifyUsers(s, [data.sent_by, item.assignee_id], uid, { event: 'task_status', title: tx('Rejected: {key}', { key: item.key }), body: note, link });
  const { data: w } = await s.from('tm_watchers').select('user_id').eq('item_id', item.id);
  await notifyUsers(s, [...(w ?? []).map((x: any) => x.user_id), item.reporter_id, item.assignee_id].filter((x) => !waiting.includes(x)), uid, { event: 'task_follow', title: `${item.key}: ${name(data.from)} → ${name(to)}`, body: note || item.title, link });

  // The database opens the next card of an "on completion" rule itself (tm_after_status).
  if (to === 'DONE' && item.recurrence_id) {
    const { data: r } = await s.from('tm_recurrences').select('mode, active').eq('id', item.recurrence_id).maybeSingle();
    if (r?.active && r.mode === 'on_complete') msg += tx(' · next occurrence opened');
  }
  return { msg };
}

/** Adds a comment to a card and tells the people on it. Used by the card page and by its conversation in Messages. Returns an error text or null. */
export async function commentOn(s: SupabaseClient, uid: string, key: string, body: string | null, internal = false): Promise<string | null> {
  if (!body?.trim()) return tx('Comment is empty');
  const { data: item } = await s.from('tm_items').select('id, key, assignee_id, reporter_id').eq('key', key).maybeSingle();
  if (!item) return tx('Task not found');
  const { error } = await s.from('tm_comments').insert({ item_id: item.id, author_id: uid, body: body.trim(), internal });
  if (error) return /row-level security/i.test(error.message) ? tx('You do not have permission for this action (space membership / role).') : tx(error.message);
  await s.from('tm_items').update({ updated_at: new Date().toISOString() }).eq('id', item.id);
  // @mention: notify active users whose "@First Last" appears
  const { people } = await loadPeople(s);
  const men = people.filter((p) => body.includes('@' + p.name)).map((p) => p.id as string);
  const { data: w } = await s.from('tm_watchers').select('user_id').eq('item_id', item.id);
  const link = `/app/tasks/i/${item.key}`;
  await notifyUsers(s, men, uid, { event: 'task_mention', title: tx('You were mentioned in {key}', { key: item.key }), body: body.slice(0, 200), link });
  await notifyUsers(s, [item.assignee_id, item.reporter_id, ...(w ?? []).map((r: any) => r.user_id)].filter((u) => !men.includes(u)), uid, { event: 'task_comment', title: tx('Comment: {key}', { key: item.key }), body: body.slice(0, 200), link });
  return null;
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
