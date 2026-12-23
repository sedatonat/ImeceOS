'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight, Circle, CircleDot, Columns3, Folder, FolderPlus, Inbox, KanbanSquare, List, ListChecks, Pencil, Plus, Repeat, RotateCcw, Search, Star, Sun, Trash2 } from 'lucide-react';
import { isoToText } from '@/lib/date-text';
import { inPane, isOpen, matches, paneDefaults, plannedGroup, sortTodos, type Todo, type TodoList, type TodoStatus } from '@/lib/todos';
import { tx } from '@/lib/tx';
import Detail from './Detail';
import { addTodo, deleteList, markCard, purgeTodo, saveList, saveTodo, todoToCard } from './actions';

const PANE: [string, string, typeof Sun][] = [['myday', 'My Day', Sun], ['important', 'Important', Star], ['planned', 'Planned', CalendarDays], ['all', 'All to-dos', ListChecks], ['done', 'Finished work', CheckCircle2], ['unlisted', 'No list', Inbox], ['trash', 'Deleted to-dos', Trash2]];
const STATUS: [TodoStatus, string][] = [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Finished']];
const PLANNED: [string, string][] = [['overdue', 'Overdue'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['later', 'Later']];

const store = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private window */ } return null; };

export default function Todos({ today, lists: l0, todos: t0, spaces, pane: p0, openId }: {
  today: string; lists: TodoList[]; todos: Todo[]; spaces: { id: string; name: string }[]; pane?: string; openId?: string;
}) {
  const [lists, setLists] = useState(l0);
  const [todos, setTodos] = useState(t0);
  const [pane, setPane] = useState(p0 ?? (openId ? 'all' : 'myday'));
  const [sel, setSel] = useState<string | null>(openId ?? null);
  const [board, setBoard] = useState(false);
  const [q, setQ] = useState('');
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [naming, setNaming] = useState<{ id: string | null; kind: 'list' | 'group'; name: string } | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [closed, setClosed] = useState<string[]>([]);
  const [showDone, setShowDone] = useState(false);
  const drag = useRef<{ kind: 'todo' | 'list'; id: string } | null>(null);

  useEffect(() => { // the pane and view last used on this device
    const last = store('tm.pane');
    if (!p0 && !openId && last && (PANE.some((x) => x[0] === last) || l0.some((x) => `list:${x.id}` === last))) setPane(last);
    setBoard(store('tm.board') === '1');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (p: string) => { setPane(p); setSel(null); setSure(null); setQ(''); store('tm.pane', p); };

  const swap = (id: string, v: Partial<Todo>) => setTodos((x) => x.map((t) => (t.id === id ? { ...t, ...v } : t)));
  /** Shows the change at once; puts the old values back if it could not be saved. */
  async function save(t: Todo, v: Partial<Todo>) {
    setErr(''); swap(t.id, v);
    const undo = Object.fromEntries(Object.keys(v).map((k) => [k, (t as any)[k]]));
    const r = t.card ? await markCard(t.id, v) : await saveTodo(t.id, v);
    if (r.error) { swap(t.id, undo); setErr(r.error); } else if (!t.card && r.row) swap(t.id, r.row as Todo);
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const title = text.trim(); if (!title) return;
    setText(''); setErr('');
    const top = Math.min(...todos.map((t) => t.sort ?? Infinity));
    const r = await addTodo({ title, ...paneDefaults(pane, today), ...(Number.isFinite(top) ? { sort: top - 1 } : {}) });
    if (r.error || !r.row) { setText(title); setErr(r.error ?? ''); } else setTodos((x) => [r.row!, ...x]);
  }
  async function commitName(e: React.FormEvent) {
    e.preventDefault();
    if (!naming) return;
    const name = naming.name.trim(), n = naming; setNaming(null);
    if (!name) return;
    const r = await saveList(n.id, n.id ? { name } : { name, kind: n.kind });
    if (r.error || !r.row) return setErr(r.error ?? '');
    setLists((x) => (n.id ? x.map((l) => (l.id === n.id ? r.row! : l)) : [...x, r.row!]));
    if (!n.id && n.kind === 'list') go(`list:${r.row.id}`);
  }
  async function patchList(l: TodoList, v: Partial<TodoList>) {
    setLists((x) => x.map((y) => (y.id === l.id ? { ...y, ...v } : y)));
    const r = await saveList(l.id, v);
    if (r.error) { setErr(r.error); setLists((x) => x.map((y) => (y.id === l.id ? l : y))); }
  }
  async function dropList(l: TodoList) {
    const r = await deleteList(l.id);
    if (r.error) return setErr(r.error);
    setLists((x) => x.filter((y) => y.id !== l.id).map((y) => (y.group_id === l.id ? { ...y, group_id: null } : y)));
    setTodos((x) => x.map((t) => (t.list_id === l.id ? { ...t, list_id: null } : t)));
    if (pane === `list:${l.id}`) go('all');
    setSure(null);
  }
  /** Dropped on another to-do: takes the place in front of it. The rows it is shown with get an order if they have none. */
  function reorder(target: Todo, group: Todo[]) {
    const t = todos.find((x) => x.id === drag.current?.id);
    if (drag.current?.kind !== 'todo' || !t || t.id === target.id) return;
    const rest = group.filter((x) => x.id !== t.id), i = rest.findIndex((x) => x.id === target.id);
    const seq = [...rest.slice(0, i), t, ...rest.slice(i)];
    seq.forEach((x, n) => { if (x.sort !== n) void save(x, { sort: n }); });
  }
  function dropOnPane(p: string) {
    const d = drag.current; if (!d) return;
    if (d.kind === 'list') {
      const l = lists.find((x) => x.id === d.id), o = p.startsWith('list:') ? lists.find((x) => x.id === p.slice(5)) : null;
      if (l && o && l.id !== o.id) void patchList(l, { group_id: o.group_id, sort: o.sort - 0.001 });
      return;
    }
    const t = todos.find((x) => x.id === d.id); if (!t) return;
    if (p === 'myday') void save(t, { my_day: today });
    else if (p === 'important') void save(t, { important: true });
    else if (p === 'unlisted') void save(t, { list_id: null });
    else if (p === 'done' && !t.card) void save(t, { status: 'done' });
    else if (p === 'trash' && !t.card) void save(t, { deleted_at: new Date().toISOString() });
    else if (p.startsWith('list:')) void save(t, { list_id: p.slice(5) });
  }

  const count = (p: string) => todos.filter((t) => (p === 'done' || p === 'trash' ? inPane(t, p, today) : isOpen(t) && inPane(t, p, today))).length;
  const shown = useMemo(() => sortTodos(q.trim() ? todos.filter((t) => !t.deleted_at && matches(t, q.trim())) : todos.filter((t) => inPane(t, pane, today))), [todos, pane, q, today]);
  const open = shown.filter(isOpen), done = shown.filter((t) => !t.deleted_at && t.status === 'done').sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''));
  const cur = todos.find((t) => t.id === sel) ?? null;
  const curList = pane.startsWith('list:') ? lists.find((l) => l.id === pane.slice(5)) : null;
  const title = q.trim() ? tx('{n} found', { n: shown.length }) : curList?.name ?? tx(PANE.find((x) => x[0] === pane)?.[1] ?? 'All to-dos');
  const groups = lists.filter((l) => l.kind === 'group').sort((a, b) => a.sort - b.sort);
  const inGroup = (g: string | null) => lists.filter((l) => l.kind === 'list' && l.group_id === g).sort((a, b) => a.sort - b.sort);
  const listName = (id: string | null) => lists.find((l) => l.id === id)?.name;

  const paneRow = (p: string, name: string, Icon: typeof Sun, l?: TodoList) => (
    <button key={p} type="button" onClick={() => go(p)} draggable={!!l} aria-current={pane === p ? 'page' : undefined}
      onDragStart={() => { if (l) drag.current = { kind: 'list', id: l.id }; }} onDragEnd={() => { drag.current = null; }}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); dropOnPane(p); }}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-[13px] ${pane === p && !q ? 'bg-surface-2 font-semibold text-ink' : 'text-muted hover:bg-surface-2 hover:text-ink'} ${l?.group_id ? 'ps-7' : ''}`}>
      <Icon size={15} className="shrink-0" /><span className="min-w-0 flex-1 truncate">{name}</span><span className="text-[11px] tabular-nums">{count(p) || ''}</span>
    </button>);

  const check = (t: Todo) => t.card
    ? <Link href={`/app/tasks/i/${t.card.key}`} title={tx('Open the card')} className="text-muted hover:text-gold"><KanbanSquare size={18} /></Link>
    : <button type="button" onClick={() => save(t, { status: t.status === 'done' ? 'todo' : 'done' })} aria-label={t.status === 'done' ? tx('Reopen') : tx('Mark as finished')} className={t.status === 'done' ? 'text-ok' : t.status === 'doing' ? 'text-gold' : 'text-muted hover:text-ok'}>
      {t.status === 'done' ? <CheckCircle2 size={18} /> : t.status === 'doing' ? <CircleDot size={18} /> : <Circle size={18} />}</button>;
  const star = (t: Todo) => <button type="button" onClick={() => save(t, { important: !t.important })} aria-pressed={t.important} aria-label={tx('Important')} className={t.important ? 'text-gold' : 'text-muted hover:text-gold'}><Star size={16} fill={t.important ? 'currentColor' : 'none'} /></button>;
  const meta = (t: Todo) => {
    const n = t.steps.length, late = isOpen(t) && t.due_date && t.due_date < today;
    const bits = [
      t.card && <span key="k" className="font-mono">{t.card.key} · {t.card.status}</span>,
      t.my_day === today && pane !== 'myday' && <span key="m" className="inline-flex items-center gap-1"><Sun size={11} />{tx('My Day')}</span>,
      t.list_id && pane !== `list:${t.list_id}` && <span key="l">{listName(t.list_id)}</span>,
      n > 0 && <span key="s">{t.steps.filter((s) => s.d).length}/{n}</span>,
      t.due_date && <span key="d" className={`inline-flex items-center gap-1 ${late ? 'font-semibold text-danger' : ''}`}><CalendarDays size={11} />{t.due_date === today ? tx('Today') : isoToText(t.due_date)}</span>,
      t.remind_at && <Bell key="r" size={11} />, t.repeat !== 'none' && <Repeat key="p" size={11} />,
    ].filter(Boolean);
    return bits.length ? <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[11px] text-muted">{bits}</span> : null;
  };
  const row = (t: Todo, group: Todo[]) => (
    <li key={t.id} draggable={!t.deleted_at} onDragStart={() => { drag.current = { kind: 'todo', id: t.id }; }} onDragEnd={() => { drag.current = null; }}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); reorder(t, group); }}
      className={`card flex items-center gap-3 !p-3 ${sel === t.id ? '!border-gold' : ''}`}>
      {t.deleted_at ? <Trash2 size={16} className="text-muted" /> : check(t)}
      <button type="button" onClick={() => { setSel(t.id); setSure(null); }} className="min-w-0 flex-1 text-start">
        <span className={`block text-[14px] ${t.status === 'done' ? 'text-muted line-through' : ''}`}>{t.title}</span>
        {t.deleted_at ? <span className="text-[11px] text-muted">{tx('{n} days left', { n: Math.max(0, 30 - Math.floor((Date.now() - Date.parse(t.deleted_at)) / 864e5)) })}</span> : meta(t)}
      </button>
      {t.deleted_at ? <button type="button" onClick={() => save(t, { deleted_at: null })} className="btn-ghost !py-1 text-[12px]"><RotateCcw size={13} />{tx('Put back')}</button> : star(t)}
    </li>);
  const block = (head: string, l: Todo[]) => l.length ? <section key={head} className="mb-5"><p className="mb-2 text-[12px] font-semibold text-muted">{head} · {l.length}</p><ul className="space-y-2">{l.map((t) => row(t, l))}</ul></section> : null;

  const listRow = (l: TodoList) => paneRow(`list:${l.id}`, l.name, List, l);
  const nameForm = naming && (
    <form onSubmit={commitName} className="flex gap-1 px-1 py-1">
      <input autoFocus value={naming.name} maxLength={80} onChange={(e) => setNaming({ ...naming, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setNaming(null); }}
        placeholder={naming.kind === 'group' ? tx('Group name') : tx('List name')} className="input !py-1.5 text-[13px]" />
      <button aria-label={tx('Save')} className="btn-gold !px-2 !py-1.5"><Check size={14} /></button>
    </form>);

  return (
    <div className={`grid min-w-0 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[230px_minmax(0,1fr)] ${cur ? 'xl:grid-cols-[230px_minmax(0,1fr)_340px]' : ''}`}>
      <aside className="card h-fit !p-2">
        {PANE.map(([k, l, I]) => paneRow(k, tx(l), I))}
        <div className="mt-2 flex items-center gap-1 border-t border-border px-2 pb-1 pt-2">
          <p className="flex-1 text-[12px] font-semibold text-muted">{tx('Lists')}</p>
          <button type="button" onClick={() => setNaming({ id: null, kind: 'group', name: '' })} title={tx('New group')} aria-label={tx('New group')} className="p-1 text-muted hover:text-ink"><FolderPlus size={15} /></button>
          <button type="button" onClick={() => setNaming({ id: null, kind: 'list', name: '' })} title={tx('New list')} aria-label={tx('New list')} className="p-1 text-muted hover:text-ink"><Plus size={15} /></button>
        </div>
        {naming && !naming.id && nameForm}
        {inGroup(null).map(listRow)}
        {groups.map((g) => (
          <div key={g.id} onDragOver={(e) => e.preventDefault()}>
            {naming?.id === g.id ? nameForm : (
              <div onDrop={(e) => { e.preventDefault(); const l = lists.find((x) => x.id === drag.current?.id); if (drag.current?.kind === 'list' && l) void patchList(l, { group_id: g.id }); }} className="group flex items-center gap-1.5 px-2 py-1.5 text-[13px] font-semibold">
                <button type="button" onClick={() => setClosed((x) => (x.includes(g.id) ? x.filter((y) => y !== g.id) : [...x, g.id]))} aria-expanded={!closed.includes(g.id)} className="flex min-w-0 flex-1 items-center gap-1.5 text-start">
                  {closed.includes(g.id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}<Folder size={14} /><span className="truncate">{g.name}</span></button>
                <button type="button" onClick={() => setNaming({ id: g.id, kind: 'group', name: g.name })} aria-label={tx('Rename')} className="text-muted hover:text-ink"><Pencil size={12} /></button>
                <button type="button" onClick={() => (sure === g.id ? dropList(g) : setSure(g.id))} aria-label={tx('Delete group')} className={sure === g.id ? 'text-[11px] text-danger' : 'text-muted hover:text-danger'}>{sure === g.id ? tx('Delete?') : <Trash2 size={12} />}</button>
              </div>)}
            {!closed.includes(g.id) && inGroup(g.id).map(listRow)}
          </div>))}
      </aside>

      <main className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {curList && naming?.id === curList.id ? nameForm : <h1 className="text-[20px] font-semibold">{title}</h1>}
          {curList && !q && naming?.id !== curList.id && <>
            <button type="button" onClick={() => setNaming({ id: curList.id, kind: 'list', name: curList.name })} aria-label={tx('Rename')} className="p-1 text-muted hover:text-ink"><Pencil size={14} /></button>
            <button type="button" onClick={() => (sure === curList.id ? dropList(curList) : setSure(curList.id))} className={`p-1 text-[12px] ${sure === curList.id ? 'text-danger' : 'text-muted hover:text-danger'}`} aria-label={tx('Delete list')}>{sure === curList.id ? tx('Delete the list? Its to-dos stay.') : <Trash2 size={14} />}</button>
            {groups.length > 0 && <select value={curList.group_id ?? ''} onChange={(e) => patchList(curList, { group_id: e.target.value || null })} aria-label={tx('Group')} className="input w-36 !py-1 text-[12px]"><option value="">{tx('No group')}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}
          </>}
          <span className="flex-1" />
          <label className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-muted"><Search size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search to-dos')} className="w-40 bg-transparent text-[13px] text-ink outline-none" /></label>
          <button type="button" aria-pressed={board} onClick={() => { setBoard(!board); store('tm.board', board ? '0' : '1'); }} className="btn-ghost !py-1.5 text-[13px]">{board ? <List size={14} /> : <Columns3 size={14} />}{board ? tx('List') : tx('Board')}</button>
        </div>
        {err && <p role="alert" className="mb-3 rounded-lg border border-danger/50 px-3 py-2 text-[13px] text-danger">{err}</p>}
        {pane !== 'trash' && pane !== 'done' && !q && (
          <form onSubmit={add} className="card mb-5 flex items-center gap-3 !p-3">
            <Plus size={18} className="text-gold" />
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={tx('Add a to-do')} aria-label={tx('Add a to-do')} className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted" />
            {text.trim() && <button className="btn-gold !py-1 text-[13px]">{tx('Add')}</button>}
          </form>)}
        {pane === 'trash' && !q ? <><p className="mb-3 text-[13px] text-muted">{tx('Deleted to-dos stay here for 30 days, then they are gone for good.')}</p><ul className="space-y-2">{shown.map((t) => row(t, shown))}</ul></>
          : board && !q ? (
            <div className="grid gap-3 md:grid-cols-3">{STATUS.map(([s, l]) => { const col = s === 'done' ? done.slice(0, 50) : open.filter((t) => t.status === s); return (
              <section key={s} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const t = todos.find((x) => x.id === drag.current?.id); if (t && !t.card && t.status !== s) void save(t, { status: s }); }} className="min-h-40 rounded-xl border border-border bg-surface p-2">
                <p className="px-1 pb-2 text-[13px] font-semibold">{tx(l)} <span className="font-normal text-muted">{col.length}</span></p><ul className="space-y-2">{col.map((t) => row(t, col))}</ul>
              </section>); })}</div>)
          : <>
            {pane === 'planned' && !q ? PLANNED.map(([g, l]) => block(tx(l), open.filter((t) => plannedGroup(t.due_date!, today) === g).sort((a, b) => a.due_date!.localeCompare(b.due_date!)))) : open.length > 0 && <ul className="mb-5 space-y-2">{open.map((t) => row(t, open))}</ul>}
            {done.length > 0 && (pane === 'done' || q ? <ul className="space-y-2">{done.slice(0, 200).map((t) => row(t, done))}</ul> : <>
              <button type="button" onClick={() => setShowDone(!showDone)} aria-expanded={showDone} className="mb-2 flex items-center gap-1 text-[13px] text-muted hover:text-ink">{showDone ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{tx('Finished')} · {done.length}</button>
              {showDone && <ul className="space-y-2">{done.slice(0, 100).map((t) => row(t, done))}</ul>}</>)}
          </>}
        {!shown.length && <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted">{q ? tx('No to-do matches.') : pane === 'myday' ? tx('Nothing in My Day yet. Add a to-do, or drop one on My Day on the left.') : pane === 'trash' ? tx('Nothing deleted.') : tx('Nothing here yet.')}</p>}
      </main>

      {cur && <Detail key={cur.id} t={cur} today={today} lists={[...inGroup(null), ...groups.flatMap((g) => inGroup(g.id))]} spaces={spaces} save={(v) => save(cur, v)} close={() => setSel(null)} check={check(cur)} star={star(cur)}
        purge={async () => { const r = await purgeTodo(cur.id); if (r.error) setErr(r.error); else { setSel(null); setTodos((x) => x.filter((t) => t.id !== cur.id)); } }}
        toCard={async (space) => { const r = await todoToCard(cur.id, space); if (r.error) setErr(r.error); else window.location.assign(`/app/tasks/i/${r.row}`); }} />}
    </div>
  );
}
