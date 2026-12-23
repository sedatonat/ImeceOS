'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { dbMessage } from '@/lib/db-message';
import { TODO_FIELDS, type Mark, type Todo, type TodoList } from '@/lib/todos';

// Personal to-dos. Row rules (0126) keep every row to its owner, so these only pass values on.
type R<T> = { row?: T; error?: string };
const pick = (v: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(Object.entries(v).filter(([k]) => keys.includes(k)));
const out = <T,>(r: { data: any; error: any }): R<T> => (r.error ? { error: dbMessage(r.error.message) } : { row: (r.data ?? undefined) as T });

export async function addTodo(v: Partial<Todo>): Promise<R<Todo>> {
  const { supabase } = await requireActive();
  return out(await supabase.from('tm_todos').insert(pick(v, TODO_FIELDS)).select('*').single());
}
export async function saveTodo(id: string, v: Partial<Todo>): Promise<R<Todo>> {
  const { supabase } = await requireActive();
  return out(await supabase.from('tm_todos').update(pick(v, TODO_FIELDS)).eq('id', id).select('*').single());
}
export async function purgeTodo(id: string): Promise<R<null>> {
  const { supabase } = await requireActive();
  return out(await supabase.from('tm_todos').delete().eq('id', id).not('deleted_at', 'is', null));
}
/** The person's own marks on a card: My Day, Important, list, order. */
export async function markCard(item_id: string, v: Partial<Mark>): Promise<R<Mark>> {
  const { supabase } = await requireActive();
  return out(await supabase.from('tm_item_marks').upsert({ ...pick(v, ['my_day', 'important', 'list_id', 'sort']), item_id }, { onConflict: 'user_id,item_id' }).select('*').single());
}
export async function saveList(id: string | null, v: Partial<TodoList>): Promise<R<TodoList>> {
  const { supabase } = await requireActive();
  const row = pick(v, ['name', 'kind', 'group_id', 'sort']);
  return out(await (id ? supabase.from('tm_todo_lists').update(row).eq('id', id) : supabase.from('tm_todo_lists').insert(row)).select('*').single());
}
export async function deleteList(id: string): Promise<R<null>> {
  const { supabase } = await requireActive();
  return out(await supabase.from('tm_todo_lists').delete().eq('id', id));
}
export async function todoToCard(id: string, space: string): Promise<R<string>> {
  const { supabase } = await requireActive();
  const r = out<string>(await supabase.rpc('tm_todo_to_card', { p_todo: id, p_space: space }));
  if (!r.error) revalidatePath('/app/tasks/my');
  return r;
}
