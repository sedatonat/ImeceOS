import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import type { Board as B, Item, Space } from '@/lib/tasks';
import { PRIO_COLOR, TYPE_COLOR, addDays, hueOf, isLate, parseTql, runTql, todayTR } from '@/lib/tasks';
import { canEditBoard, loadBoard, loadCatalog, loadPeople } from '@/lib/tasks-server';
import { NotInstalled } from '../../ui';
import Board, { type Card, type Col } from './Board';
import { tx, sys } from '@/lib/tx';
import { istDay } from '@/lib/day';

export const dynamic = 'force-dynamic';

/**
  * Space board (Jira Kanban board).
  * Board = TQL filter + column/status mapping + column constraint (WIP) + swimlane + card settings + quick filters (Board settings).
  * Dragging a card to another column looks for a transition to one of that column's statuses; workflow rules run on the server.
 */
export default async function SpaceBoard(props: { params: Promise<{ key: string }>; searchParams: Promise<{ group?: string; ok?: string; err?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, profile } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const { data: space } = await supabase.from('tm_spaces').select('*').eq('key', decodeURIComponent(params.key).toUpperCase()).maybeSingle();
  if (!space) notFound();
  const sp = space as Space;
  const board = await loadBoard(supabase, sp.id);
  if (!board) return <div className="p-10 text-sm text-muted">{tx('Board tables are not installed yet; run this file:')} <code>supabase/migrations/0027_tasks_boards.sql</code></div>;
  const t = todayTR();

    // The board's filter (TQL). With a space condition only those spaces are read.
  const q = parseTql(board.filter || `space = ${sp.key}`);
  const spaceClause = q.clauses.find((c) => c.f === 'space' && (c.op === '=' || c.op === 'IN'));
  const { data: allSpaces } = await supabase.from('tm_spaces').select('*');
  const SP = Object.fromEntries(((allSpaces ?? []) as Space[]).map((s) => [s.id, s]));
  const spaceIds = spaceClause ? ((allSpaces ?? []) as Space[]).filter((s) => spaceClause.v.some((v) => v.toUpperCase() === s.key)).map((s) => s.id) : null;
  let iq = supabase.from('tm_items').select('*').is('archived_at', null);
  if (spaceIds) iq = iq.in('space_id', spaceIds.length ? spaceIds : ['00000000-0000-0000-0000-000000000000']);
  if (board.hide_done_days > 0) iq = iq.or(`resolved_at.is.null,resolved_at.gte.${addDays(t, -board.hide_done_days)}`);
  const [{ data: its }, { P, people }, canEdit] = await Promise.all([
    iq.order('rank').limit(3000),
    loadPeople(supabase),
    canEditBoard(supabase, board, sp, user.id, profile.role),
  ]);
  const raw = (its ?? []) as Item[];
  const ids = raw.map((i) => i.id);
  const [{ data: recs }, { data: blk }] = ids.length ? await Promise.all([
    supabase.from('tm_record_links').select('item_id, record_type, record_ref').in('item_id', ids),
    supabase.from('tm_links').select('from_id, to_id').eq('link_type', 'blocks').in('to_id', ids),
  ]) : [{ data: [] as any[] }, { data: [] as any[] }];
  const records: Record<string, { record_type: string; record_ref: string }[]> = {};
  for (const r of recs ?? []) (records[r.item_id] ??= []).push(r);
  const ctx = { me: user.id, spaces: SP, statuses: cat.S, people: P, records, keyOf: Object.fromEntries(raw.map((i) => [i.id, i.key])) };
  const all = runTql(raw, q, ctx);
  const byId = Object.fromEntries(raw.map((i) => [i.id, i]));
  const match = (tql: string) => { const p = parseTql(tql); return p.error ? new Set<string>() : new Set(runTql(all, p, ctx).map((i) => i.id)); };
  const qfSets = board.quick_filters.map((f) => match(f.tql));
  const laneSets = board.swimlane === 'query' ? board.swimlane_queries.map((x) => match(x.tql)) : [];
  const colorSets = board.card_color === 'query' ? board.card_colors.map((x) => ({ s: match(x.tql), c: x.color })) : [];

    // Work types shown on the board: epics and above are not cards (Jira Kanban also has a separate epic panel)
  const mapped = new Set(board.columns.flatMap((c) => c.statuses));
  const visible = all.filter((i) => cat.T[i.type_code]?.level !== undefined ? (cat.T[i.type_code]!.level <= 0) : true).filter((i) => mapped.has(i.status));
  const epicOf = (i: Item): Item | null => {
    let p = i.parent_id ? byId[i.parent_id] : null;
    while (p && (cat.T[p.type_code]?.level ?? 0) < 1) p = p.parent_id ? byId[p.parent_id] : null;
    return p ?? null;
  };
  const cards: Card[] = visible.map((i) => {
    const subs = raw.filter((x) => x.parent_id === i.id);
    const r = records[i.id] ?? [];
    const ep = epicOf(i);
    const parent = i.parent_id ? byId[i.parent_id] : null;
    const blockers = (blk ?? []).filter((b: any) => b.to_id === i.id).map((b: any) => byId[b.from_id]).filter((x) => x && !x.resolved_at);
    const since = (i as any).status_changed_at ?? i.updated_at;
    const color = board.card_color === 'type' ? TYPE_COLOR[i.type_code] ?? null
      : board.card_color === 'priority' ? PRIO_COLOR[i.priority] ?? null
      : board.card_color === 'assignee' ? (i.assignee_id ? hueOf(P[i.assignee_id] ?? i.assignee_id) : null)
      : board.card_color === 'query' ? colorSets.find((x) => x.s.has(i.id))?.c ?? null : null;
    return {
      key: i.key, title: i.title, type: i.type_code, status: i.status, priority: i.priority, due: i.due_date, late: isLate(i, t), rank: i.rank,
      whoId: i.assignee_id, who: i.assignee_id ? P[i.assignee_id] ?? null : null, reporter: i.reporter_id ? P[i.reporter_id] ?? null : null,
      labels: i.labels, created: istDay(i.created_at), start: i.start_date, estimate: i.estimate_min, category: i.category ? sys(i.category) : null, eta: i.eta_date ?? null, timeClass: i.time_class ?? null,
      subs: subs.length ? [subs.filter((x) => cat.S[x.status]?.category === 'DONE').length, subs.length] : null,
      wps: r.find((x) => x.record_type === 'WPS')?.record_ref ?? null,
      record: r.find((x) => !['WPS', 'CC', 'ITM', 'PRJ'].includes(x.record_type))?.record_ref ?? null,
      epic: ep ? `${ep.key} · ${ep.title}` : null, parent: parent ? `${parent.key} · ${parent.title}` : null, sub: cat.T[i.type_code]?.level === -1,
      space: SP[i.space_id]?.key ?? '', days: Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 864e5)),
      blocked: blockers.length ? blockers.map((b) => b.key).join(', ') : null, color, text: `${i.key} ${i.title} ${i.description ?? ''}`.toLocaleLowerCase('tr-TR'),
      qf: qfSets.map((s, n) => (s.has(i.id) ? n : -1)).filter((n) => n >= 0),
      lane: board.swimlane === 'query' ? laneSets.findIndex((s) => s.has(i.id)) : -1,
    };
  });
  const cols: Col[] = board.columns.map((c) => ({ name: c.name, statuses: c.statuses, min: c.min, max: c.max, names: c.statuses.map((s) => cat.S[s]?.name ?? s) }));
  const typeWf = Object.fromEntries(cat.types.map((x) => [x.code, x.workflow_code]));
  const avatars = Array.from(new Set(cards.map((c) => c.whoId).filter(Boolean))) as string[];

  return (
    <div className="min-w-0">
      <Board
        k={sp.key} board={{ id: board.id, name: board.name, constraint: board.constraint_type, swimlane: board.swimlane, laneNames: board.swimlane_queries.map((x) => x.name), fields: board.card_fields, days: board.days_in_column, hideDone: board.hide_done_days }}
        cards={cards} cols={cols} transitions={cat.transitions} typeWf={typeWf} statusName={Object.fromEntries(cat.statuses.map((s) => [s.code, s.name]))}
        quick={board.quick_filters.map((f) => ({ name: f.name, description: f.description ?? f.tql }))}
        people={avatars.map((id) => ({ id, name: P[id] ?? '?' }))} me={user.id} canEdit={canEdit} admin={profile.role === 'admin'}
        group={searchParams.group ?? null} allPeople={people.length}
      />
    </div>
  );
}
