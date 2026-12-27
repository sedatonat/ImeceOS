import { requireActive } from '@/lib/session';
import type { Item } from '@/lib/tasks';
import { todayTR } from '@/lib/tasks';
import { loadCatalog } from '@/lib/tasks-server';
import type { Mark, Todo, TodoList } from '@/lib/todos';
import { sys } from '@/lib/tx';
import { NotInstalled } from '../ui';
import Todos from './Todos';

export const dynamic = 'force-dynamic';

/** My to-dos: personal lists with the open cards assigned to me among them. */
export default async function MyTodos(props: { searchParams: Promise<{ pane?: string; id?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const cat = await loadCatalog(supabase);
  const [l, t, m, c, sp] = await Promise.all([
    supabase.from('tm_todo_lists').select('*').order('sort'),
    supabase.from('tm_todos').select('*').order('created_at', { ascending: false }).limit(2000),
    supabase.from('tm_item_marks').select('*'),
    supabase.from('tm_items').select('id, key, title, description, status, due_date, created_at, updated_at').eq('assignee_id', user.id).is('resolved_at', null).is('archived_at', null).order('due_date').limit(500),
    supabase.from('tm_spaces').select('id, key, name').is('archived_at', null).order('key'),
  ]);
  if (!cat.ok || t.error) return <NotInstalled />;
  const M = Object.fromEntries(((m.data ?? []) as Mark[]).map((x) => [x.item_id, x]));
  const cards: Todo[] = ((c.data ?? []) as Item[]).map((i) => ({
    id: i.id, title: i.title, note: i.description, status: cat.S[i.status]?.category === 'IN_PROGRESS' ? 'doing' : 'todo', important: !!M[i.id]?.important, my_day: M[i.id]?.my_day ?? null,
    due_date: i.due_date, remind_at: null, repeat: 'none', steps: [], list_id: M[i.id]?.list_id ?? null, sort: M[i.id]?.sort ?? null, source_link: null, done_at: null, deleted_at: null,
    created_at: i.created_at, updated_at: i.updated_at, card: { key: i.key, status: sys(cat.S[i.status]?.name ?? i.status) },
  }));
  return <Todos key={searchParams.id ?? ''} today={todayTR()} lists={(l.data ?? []) as TodoList[]} todos={[...((t.data ?? []) as Todo[]), ...cards]}
    spaces={(sp.data ?? []).map((s: any) => ({ id: s.id, name: `${s.key} · ${sys(s.name)}` }))} pane={searchParams.pane} openId={searchParams.id} />;
}
