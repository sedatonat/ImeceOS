// My to-dos: panes and order (structure of the Taakkul to-do page). Shared by the screen and its tests.
import { addDays } from './tasks';

export interface TodoList { id: string; kind: 'list' | 'group'; group_id: string | null; name: string; sort: number }
export interface TodoStep { t: string; d: boolean }
export type TodoStatus = 'todo' | 'doing' | 'done';
export interface Mark { item_id: string; my_day: string | null; important: boolean; list_id: string | null; sort: number | null }
export interface Todo {
  id: string; title: string; note: string | null; status: TodoStatus; important: boolean; my_day: string | null; due_date: string | null;
  remind_at: string | null; repeat: string; steps: TodoStep[]; list_id: string | null; sort: number | null; source_link: string | null;
  done_at: string | null; deleted_at: string | null; created_at: string; updated_at: string;
  /** Set on a Task Management card shown among the to-dos. */
  card?: { key: string; status: string };
}
export const TODO_FIELDS = ['title', 'note', 'status', 'important', 'my_day', 'due_date', 'remind_at', 'repeat', 'steps', 'list_id', 'sort', 'source_link', 'deleted_at'] as const;
export const PANES = ['myday', 'important', 'planned', 'all', 'done', 'unlisted', 'trash'] as const;

export const isOpen = (t: Todo) => !t.deleted_at && t.status !== 'done';

/** Does the to-do belong to the pane (open and done alike)? `list:<id>` is a personal list. */
export function inPane(t: Todo, pane: string, today: string): boolean {
  if (pane === 'trash') return !!t.deleted_at;
  if (t.deleted_at) return false;
  if (pane === 'myday') return t.my_day === today;
  if (pane === 'important') return t.important;
  if (pane === 'planned') return !!t.due_date;
  if (pane === 'unlisted') return !t.list_id;
  if (pane === 'done') return t.status === 'done';
  if (pane.startsWith('list:')) return t.list_id === pane.slice(5);
  return true;
}

export type PlannedGroup = 'overdue' | 'today' | 'tomorrow' | 'later';
export const plannedGroup = (due: string, today: string): PlannedGroup => (due < today ? 'overdue' : due === today ? 'today' : due === addDays(today, 1) ? 'tomorrow' : 'later');

/** Hand-made order first; then important, then the latest change. */
export const sortTodos = (l: Todo[]) => [...l].sort((a, b) =>
  a.sort != null && b.sort != null ? a.sort - b.sort : a.sort != null ? -1 : b.sort != null ? 1
    : a.important !== b.important ? (a.important ? -1 : 1) : b.updated_at.localeCompare(a.updated_at));

/** What a to-do typed into a pane starts with. */
export const paneDefaults = (pane: string, today: string): Partial<Todo> =>
  pane === 'myday' ? { my_day: today } : pane === 'important' ? { important: true } : pane === 'planned' ? { due_date: today } : pane.startsWith('list:') ? { list_id: pane.slice(5) } : {};

/** Turkish letters fold the same way on every device. */
const fold = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
export const matches = (t: Todo, q: string) => fold([t.title, t.note ?? '', t.card?.key ?? '', ...t.steps.map((s) => s.t)].join('\n')).includes(fold(q));
