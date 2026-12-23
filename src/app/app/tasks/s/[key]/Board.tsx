'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Check, ChevronDown, Filter, Layers, MoreHorizontal, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import type { Transition } from '@/lib/tasks';
import { CARD_FIELDS, GROUP_BY, PRIO_MARK, TIME_CLASS, TYPE_COLOR, prioLabel, prioRank } from '@/lib/tasks';
import { boardMove, boardRank } from '../../actions';
import { tx, uiLocale } from '@/lib/tx';

export type Card = {
  key: string; title: string; type: string; status: string; priority: string; due: string | null; late: boolean; rank: number;
  whoId: string | null; who: string | null; reporter: string | null; labels: string[]; created: string; start: string | null; estimate: number | null; category: string | null; eta: string | null; timeClass: string | null;
  subs: [number, number] | null; wps: string | null; record: string | null; epic: string | null; parent: string | null; sub: boolean; space: string;
  days: number; blocked: string | null; color: string | null; text: string; qf: number[]; lane: number;
};
export type Col = { name: string; statuses: string[]; min: number | null; max: number | null; names: string[] };
type BoardMeta = { id: string; name: string; constraint: string; swimlane: string; laneNames: string[]; fields: string[]; days: boolean; hideDone: number };

const ini = (n: string) => n.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toLocaleUpperCase('tr-TR');
const hue = (n: string) => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 45% 42%)`; };
function Av({ n, size = 24, ring }: { n: string | null; size?: number; ring?: boolean }) {
  if (!n) return <span className="inline-flex shrink-0 items-center justify-center rounded-full border border-dashed border-border text-[10px] text-muted" style={{ width: size, height: size }} title={tx('Unassigned')}>?</span>;
  return <span title={n} className={`inline-flex shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${ring ? 'ring-2 ring-gold ring-offset-1 ring-offset-canvas' : ''}`} style={{ width: size, height: size, background: hue(n) }}>{ini(n)}</span>;
}
const dd = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString(uiLocale(),  { day: '2-digit', month: 'short', year: 'numeric' });

/** Menu: closes on outside click. */
function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const c = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    document.addEventListener('pointerdown', c);
    return () => document.removeEventListener('pointerdown', c);
  }, [open, close]);
  return ref;
}

type View = { size: 'fixed' | 'flex'; scroll: 'col' | 'board'; fields: string[] | null };

export default function Board({ k, board, cards: initial, cols, transitions, typeWf, statusName, quick, people, me, canEdit, admin, group }: {
  k: string; board: BoardMeta; cards: Card[]; cols: Col[]; transitions: Transition[]; typeWf: Record<string, string>; statusName: Record<string, string>;
  quick: { name: string; description: string }[]; people: { id: string; name: string }[]; me: string; canEdit: boolean; admin: boolean; group: string | null; allPeople: number;
}) {
  const router = useRouter();
  const path = usePathname() ?? '';
  const sp = useSearchParams();
  const [cards, setCards] = useState(initial);
  useEffect(() => setCards(initial), [initial]);
  const [text, setText] = useState('');
  const [who, setWho] = useState<string[]>([]);
  const [qf, setQf] = useState<number[]>([]);
  const [menu, setMenu] = useState<'filter' | 'group' | 'more' | null>(null);
  const [panel, setPanel] = useState(false);
  const [view, setView] = useState<View>({ size: 'fixed', scroll: 'col', fields: null });
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [over, setOver] = useState<string | null>(null);
  const [toast, setToast] = useState<{ t: string; bad?: boolean } | null>(null);
  const [ask, setAsk] = useState<{ card: Card; tr: Transition } | null>(null);
  const [note, setNote] = useState('');
  const [pending, start] = useTransition();
  const closeMenu = useMemo(() => () => setMenu(null), []);
  const menuRef = useOutside(!!menu, closeMenu);

    // Personal view (Jira View settings and Group are per user): stored in the browser.
  const vk = `tm-view:${board.id}`;
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(vk) || 'null'); if (v) setView(v); } catch {} }, [vk]);
  const saveView = (v: View) => { setView(v); try { localStorage.setItem(vk, JSON.stringify(v)); } catch {} };
  const fields = view.fields ?? board.fields;
    // Group: in the URL (?group=); if not chosen, the board's swimlane setting applies
  const grp = group ?? (board.swimlane === 'none' ? 'none' : `lane:${board.swimlane}`);
  const setGroup = (g: string) => { const p = new URLSearchParams(sp?.toString()); if (g === '') p.delete('group'); else p.set('group', g); setMenu(null); router.replace(`${path}${p.toString() ? `?${p}` : ''}`); };

  const say = (t: string, bad?: boolean) => { setToast({ t, bad }); setTimeout(() => setToast(null), 4200); };
  const pick = (c: Card, col: Col) => {
    const wf = typeWf[c.type] ?? 'STANDARD';
    for (const to of col.statuses) {
      const tr = transitions.filter((t) => t.workflow_code === wf && t.to_status === to && (t.from_status === c.status || t.from_status === null)).sort((a, b) => (a.from_status ? 0 : 1) - (b.from_status ? 0 : 1))[0];
      if (tr) return tr;
    }
    return null;
  };
  const run = (c: Card, tr: Transition, comment: string | null) => {
    const prev = c.status;
    setCards((cs) => cs.map((x) => (x.key === c.key ? { ...x, status: tr.to_status, days: 0 } : x)));
    start(async () => {
      const r = await boardMove(c.key, tr.id, comment);
      if (r.err) { setCards((cs) => cs.map((x) => (x.key === c.key ? { ...x, status: prev } : x))); say(`${c.key}: ${r.err}`, true); }
      else { say(`${c.key}: ${tr.name} → ${statusName[tr.to_status] ?? tr.to_status}`); router.refresh(); }
    });
  };
  const colOf = (status: string) => cols.findIndex((c) => c.statuses.includes(status));
  const drop = (key: string, ci: number, beforeKey?: string) => {
    const c = cards.find((x) => x.key === key);
    const col = cols[ci];
    if (!c || !col) return;
    if (colOf(c.status) === ci) {
      const colCards = cards.filter((x) => colOf(x.status) === ci && x.key !== key).sort((a, b) => a.rank - b.rank);
      const idx = beforeKey ? colCards.findIndex((x) => x.key === beforeKey) : colCards.length;
      const lo = idx > 0 ? colCards[idx - 1].rank : (colCards[0]?.rank ?? 0) - 1000, hi = idx >= 0 && idx < colCards.length ? colCards[idx].rank : lo + 2000;
      const rank = (lo + hi) / 2;
      setCards((cs) => cs.map((x) => (x.key === key ? { ...x, rank } : x)));
      start(async () => { await boardRank(key, rank); });
      return;
    }
    const tr = pick(c, col);
    if (!tr) { say(tx('No transition: {from} → {to}. The workflow has no arrow from this status to this column.', { from: statusName[c.status] ?? c.status, to: col.name }), true); return; }
    if (tr.screen || tr.validators.includes('comment_required')) { setNote(''); setAsk({ card: c, tr }); return; }
    run(c, tr, null);
  };

    // Filtering: search · person avatars · quick filters (all combined with AND, as in Jira)
  const shown = cards.filter((c) => (!text || c.text.includes(text.toLocaleLowerCase('tr-TR')))
    && (!who.length || who.some((w) => (w === '-' ? !c.whoId : c.whoId === w)))
    && qf.every((n) => c.qf.includes(n)));

  const laneOf = (c: Card): string => {
    switch (grp) {
      case 'assignee': case 'lane:assignee': return c.who ?? `￿${tx('Unassigned')}`;
      case 'epic': case 'lane:epic': return c.epic ?? `￿${tx('No epic')}`;
      case 'priority': return `${prioRank(c.priority)}${prioLabel(c.priority)}`;
      case 'label': return c.labels[0] ?? `￿${tx('No label')}`;
      case 'category': return c.category ?? `￿${tx('No category')}`;
      case 'type': return c.type;
      case 'subtask': case 'lane:story': return c.sub && c.parent ? c.parent : `${c.key} · ${c.title}`;
      case 'lane:space': return c.space;
      case 'lane:query': return c.lane >= 0 ? `${String(c.lane).padStart(3, '0')}${board.laneNames[c.lane]}` : `￿${tx('Other')}`;
      default: return '';
    }
  };
  const laneLabel = (l: string) => (grp === 'priority' ? l.slice(1) : grp === 'lane:query' && !l.startsWith('￿') ? l.slice(3) : l.replace('￿', ''));
  const lanes = grp === 'none' ? [''] : Array.from(new Set(shown.map(laneOf))).sort((a, b) => a.localeCompare(b, 'tr'));
  const doneCol = cols.length - 1;

  const count = (ci: number) => cards.filter((c) => colOf(c.status) === ci && (board.constraint !== 'count_nosub' || !c.sub)).length;
  const wipState = (ci: number) => {
    if (board.constraint === 'none') return null;
    const n = count(ci), c = cols[ci];
    if (c.max != null && n > c.max) return 'over';
    if (c.min != null && n < c.min) return 'under';
    return null;
  };

  const fieldView = (c: Card, f: string) => {
    switch (f) {
      case 'due': return c.due ? <span key={f} className={c.late ? 'font-semibold text-danger' : ''}>{c.late ? '⚠ ' : ''}{dd(c.due)}</span> : null;
      case 'priority': return <span key={f}>{PRIO_MARK[c.priority]} {prioLabel(c.priority)}</span>;
      case 'labels': return c.labels.length ? <span key={f} className="flex gap-1">{c.labels.slice(0, 3).map((l) => <span key={l} className="rounded bg-surface px-1">{l}</span>)}</span> : null;
      case 'wps': return c.wps ? <span key={f} className="rounded border border-border px-1 font-mono">{c.wps}</span> : null;
      case 'record': return c.record ? <span key={f} className="rounded border border-gold/60 px-1 font-mono text-gold">{c.record}</span> : null;
      case 'reporter': return c.reporter ? <span key={f}>{tx('Reporter:')} {c.reporter}</span> : null;
      case 'created': return <span key={f}>{dd(c.created)}</span>;
      case 'start': return c.start ? <span key={f}>{tx('Start {d}', { d: dd(c.start) })}</span> : null;
      case 'category': return c.category ? <span key={f} className="rounded bg-surface px-1">{c.category}</span> : null;
      case 'eta': return c.eta ? <span key={f}>{tx('ETA {d}', { d: dd(c.eta) })}</span> : null;
      case 'timeclass': return c.timeClass ? <span key={f}>{TIME_CLASS.find((x) => x[0] === c.timeClass)?.[1]}</span> : null;
      case 'estimate': return c.estimate ? <span key={f}>{tx('{n} h', { n: Math.round(c.estimate / 60 * 10) / 10 })}</span> : null;
    }
    return null;
  };

  const CardV = ({ c, ci }: { c: Card; ci: number }) => (
    <article draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.key); e.dataTransfer.effectAllowed = 'move'; }}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(null); drop(e.dataTransfer.getData('text/plain'), ci, c.key); }}
      onClick={(e) => { if ((e.target as HTMLElement).closest('a')) return; router.push(`/app/tasks/i/${c.key}`); }}
      className={`group grid cursor-pointer gap-1.5 rounded-md border bg-surface-2 p-2.5 text-[13px] shadow-sm hover:border-muted ${c.blocked ? 'border-danger/50' : 'border-border'}`}
      style={c.color ? { borderLeft: `4px solid ${c.color}` } : undefined}>
      <p className={`font-medium leading-snug ${ci === doneCol ? 'text-muted line-through decoration-1' : ''}`}>{c.title}</p>
      {c.parent && c.sub && <p className="truncate text-[11px] text-muted">↳ {c.parent}</p>}
      {c.blocked && <p className="text-[11px] text-danger">⛓ {tx('waiting on:')} {c.blocked}</p>}
      {fields.length > 0 && <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">{fields.map((f) => fieldView(c, f))}</div>}
      {c.subs && <div className="flex items-center gap-1.5 text-[11px] text-muted"><span>{tx('Subtasks')}</span><span className="rounded bg-surface px-1">{c.subs[0]}/{c.subs[1]}</span><span className="h-1 flex-1 overflow-hidden rounded bg-border"><span className="block h-full bg-ok" style={{ width: `${(c.subs[0] / c.subs[1]) * 100}%` }} /></span></div>}
      <div className="flex items-center gap-1.5 text-[11px] text-muted">
        <span className="inline-flex h-4 w-4 items-center justify-center rounded-sm text-[8px] font-bold text-black" style={{ background: TYPE_COLOR[c.type] ?? '#888' }} title={c.type}>{c.type.slice(0, 1)}</span>
        <Link href={`/app/tasks/i/${c.key}`} className="font-mono hover:text-gold">{c.key}</Link>
        {board.days && c.days > 0 && <span title={tx('In this column for {n} days', { n: c.days })} className="ms-1 flex gap-[2px]">{Array.from({ length: Math.min(c.days, 8) }).map((_, n) => <span key={n} className={`h-1 w-1 rounded-full ${c.days > 7 ? 'bg-danger' : c.days > 3 ? 'bg-warn' : 'bg-muted'}`} />)}</span>}
        <span className="ms-auto" /><Av n={c.who} />
      </div>
    </article>
  );

  const btn = (on: boolean) => `flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[13px] ${on ? 'border-gold/70 bg-gold/10 text-gold' : 'border-border text-ink hover:bg-surface'}`;
  const activeFilters = who.length + qf.length;

  return (
    <div className={`px-4 pb-6 pt-3 sm:px-6 ${pending ? 'opacity-90' : ''}`}>
      {/* Toolbar: same order as Jira */}
      <div ref={menuRef} className="relative mb-3 flex flex-wrap items-center gap-2">
        <label className="flex w-44 items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-muted focus-within:border-gold/70">
          <Search size={13} /><input value={text} onChange={(e) => setText(e.target.value)} placeholder={tx('Search the board')} className="w-full bg-transparent text-[13px] text-ink outline-none" />
          {text && <button onClick={() => setText('')} aria-label={tx('Clear search')}><X size={12} /></button>}
        </label>
        <div className="flex items-center -space-x-1">
          {people.slice(0, 6).map((p) => <button key={p.id} onClick={() => setWho((w) => (w.includes(p.id) ? w.filter((x) => x !== p.id) : [...w, p.id]))} title={p.name}><Av n={p.id === me ? `${p.name}` : p.name} size={26} ring={who.includes(p.id)} /></button>)}
          {people.length > 6 && <button onClick={() => setMenu('filter')} className="inline-flex h-[26px] min-w-[26px] items-center justify-center rounded-lg border border-border bg-surface px-1 text-[11px] text-muted">+{people.length - 6}</button>}
        </div>
        <button onClick={() => setMenu(menu === 'filter' ? null : 'filter')} className={btn(activeFilters > 0 || menu === 'filter')}><Filter size={13} />{tx('Filter view')}{activeFilters ? ` · ${activeFilters}` : ''}<ChevronDown size={12} /></button>
        <button onClick={() => setMenu(menu === 'group' ? null : 'group')} className={btn(grp !== 'none' || menu === 'group')}><Layers size={13} />{tx('Group by')}{grp !== 'none' ? `: ${GROUP_BY.find((g) => g[0] === grp)?.[1] ?? tx('Board swimlane')}` : ''}<ChevronDown size={12} /></button>
        <span className="flex-1" />
        <button onClick={() => setPanel(!panel)} title={tx('View settings')} className={`flex h-8 w-8 items-center justify-center rounded-md border ${panel ? 'border-gold/70 text-gold' : 'border-border text-muted hover:text-ink'}`}><SlidersHorizontal size={14} /></button>
        <button onClick={() => router.refresh()} title={tx('Refresh')} className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted hover:text-ink"><RefreshCw size={14} /></button>
        <button onClick={() => setMenu(menu === 'more' ? null : 'more')} title={tx('Board actions')} className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted hover:text-ink"><MoreHorizontal size={15} /></button>

        {menu === 'filter' && (
          <div className="absolute start-0 top-full z-40 mt-1 w-80 rounded-xl border border-border bg-surface p-2 text-[13px] shadow-2xl">
            <p className="px-1 pb-1 text-[10px] uppercase tracking-[0.16em] text-muted">{tx('Quick filters')}</p>
            {quick.length ? quick.map((f, n) => (
              <button key={n} onClick={() => setQf((x) => (x.includes(n) ? x.filter((y) => y !== n) : [...x, n]))} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-surface-2">
                <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${qf.includes(n) ? 'border-gold bg-gold text-on-gold' : 'border-border'}`}>{qf.includes(n) && <Check size={11} />}</span>
                <span><span className="block">{f.name}</span><span className="block text-[11px] text-muted">{f.description}</span></span>
              </button>)) : <p className="px-2 py-1 text-[12px] text-muted">{tx('No quick filters defined.')}</p>}
            <p className="mt-1 border-t border-border px-1 pb-1 pt-2 text-[10px] uppercase tracking-[0.16em] text-muted">{tx('Assigned to')}</p>
            <div className="max-h-48 overflow-y-auto">
              {[{ id: '-', name: tx('Unassigned') }, ...people].map((p) => (
                <button key={p.id} onClick={() => setWho((w) => (w.includes(p.id) ? w.filter((x) => x !== p.id) : [...w, p.id]))} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-start hover:bg-surface-2">
                  <span className={`flex h-4 w-4 items-center justify-center rounded border ${who.includes(p.id) ? 'border-gold bg-gold text-on-gold' : 'border-border'}`}>{who.includes(p.id) && <Check size={11} />}</span>
                  <Av n={p.id === '-' ? null : p.name} size={20} />{p.name}
                </button>))}
            </div>
            {canEdit && <Link href={`/app/tasks/s/${k}/board/settings?tab=quick-filters`} className="mt-1 block border-t border-border px-2 pt-2 text-[12px] text-gold">{tx('Edit quick filters')}</Link>}
            {activeFilters > 0 && <button onClick={() => { setWho([]); setQf([]); }} className="mt-1 block px-2 text-[12px] text-muted underline">{tx('Reset all filters')}</button>}
          </div>)}
        {menu === 'group' && (
          <div className="absolute start-48 top-full z-40 mt-1 w-56 rounded-xl border border-border bg-surface p-1.5 text-[13px] shadow-2xl">
            <button onClick={() => setGroup('')} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-start hover:bg-surface-2">{tx('Board swimlane')} ({board.swimlane === 'none' ? tx('no swimlane') : board.swimlane}){!group && <Check size={13} />}</button>
            {GROUP_BY.map(([g, l]) => <button key={g} onClick={() => setGroup(g)} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-start hover:bg-surface-2">{l}{group === g && <Check size={13} />}</button>)}
            <p className="border-t border-border px-2 pt-1.5 text-[11px] text-muted">{tx('Grouping only changes your own view.')}</p>
          </div>)}
        {menu === 'more' && (
          <div className="absolute end-0 top-full z-40 mt-1 w-56 rounded-xl border border-border bg-surface p-1.5 text-[13px] shadow-2xl">
            <Link href={`/app/tasks/s/${k}/board/settings?tab=columns`} className="block rounded-lg px-2 py-1.5 hover:bg-surface-2">{tx('Configure columns')}</Link>
            <Link href={`/app/tasks/s/${k}/board/settings`} className="block rounded-lg px-2 py-1.5 hover:bg-surface-2">{tx('Board settings')}</Link>
            {admin && <Link href="/app/tasks/admin?tab=workflows" className="block rounded-lg px-2 py-1.5 hover:bg-surface-2">{tx('Manage workflows')}</Link>}
            {!canEdit && <p className="px-2 pt-1 text-[11px] text-muted">{tx('Board settings are read-only (you are not a board admin).')}</p>}
          </div>)}
      </div>

      <div className="flex gap-4">
        <div className={`min-w-0 flex-1 ${view.scroll === 'board' ? '' : ''}`}>
          {lanes.map((lane) => {
            const inLane = shown.filter((c) => grp === 'none' || laneOf(c) === lane);
            const closed = !!shut[lane];
            return (
              <div key={lane || 'all'} className={grp !== 'none' ? 'mb-3 rounded-lg border border-border bg-surface/40' : ''}>
                {grp !== 'none' && (
                  <button onClick={() => setShut((s) => ({ ...s, [lane]: !s[lane] }))} className="flex w-full items-center gap-2 px-3 py-2 text-start text-[13px] font-semibold">
                    <ChevronDown size={14} className={`transition ${closed ? '-rotate-90' : ''}`} />
                    {(grp === 'assignee' || grp === 'lane:assignee') && <Av n={lane.startsWith('￿') ? null : lane} size={20} />}
                    {laneLabel(lane)} <span className="font-normal text-muted">{inLane.length}</span>
                  </button>)}
                {!closed && (
                  <div className={`grid grid-flow-col gap-3 overflow-x-auto pb-2 ${view.size === 'flex' ? 'auto-cols-[minmax(220px,1fr)]' : 'auto-cols-[272px]'} ${grp !== 'none' ? 'px-3' : ''}`}>
                    {cols.map((col, ci) => {
                      const list = inLane.filter((c) => colOf(c.status) === ci).sort((a, b) => a.rank - b.rank);
                      const ws = wipState(ci);
                      const id = `${lane}|${ci}`;
                      return (
                        <section key={ci} onDragOver={(e) => { e.preventDefault(); setOver(id); }} onDragLeave={() => setOver((o) => (o === id ? null : o))}
                          onDrop={(e) => { e.preventDefault(); setOver(null); drop(e.dataTransfer.getData('text/plain'), ci); }}
                          className={`flex flex-col rounded-lg ${grp === 'none' ? 'min-h-[calc(100vh-260px)]' : 'min-h-[120px]'} ${ws === 'over' ? 'bg-danger/10' : ws === 'under' ? 'bg-warn/10' : 'bg-surface'} ${over === id ? 'outline-dashed outline-2 outline-gold' : ''}`}>
                          {(grp === 'none' || lane === lanes[0]) && (
                            <div className="flex items-center gap-1.5 px-3 py-2.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-muted" title={col.names.join(', ')}>
                              <span className="truncate">{col.name}</span>
                              <span className={`font-normal ${ws ? 'text-danger' : ''}`}>{count(ci)}</span>
                              {ci === doneCol && <Check size={13} className="text-ok" />}
                              {board.constraint !== 'none' && (col.min != null || col.max != null) && <span className={`ms-auto rounded px-1.5 text-[10px] normal-case tracking-normal ${ws === 'over' ? 'bg-danger text-white' : ws === 'under' ? 'bg-warn text-black' : 'border border-border'}`}>{col.min != null ? `Min ${col.min}` : ''}{col.min != null && col.max != null ? ' · ' : ''}{col.max != null ? `Max ${col.max}` : ''}</span>}
                            </div>)}
                          <div className={`flex flex-1 flex-col gap-1.5 px-1.5 pb-2 ${view.scroll === 'col' && grp === 'none' ? 'max-h-[calc(100vh-280px)] overflow-y-auto' : ''}`}>
                            {list.map((c) => <CardV key={c.key} c={c} ci={ci} />)}
                          </div>
                        </section>);
                    })}
                  </div>)}
              </div>);
          })}
          {!shown.length && <p className="py-10 text-center text-[13px] text-muted">{cards.length ? tx('No items match the filter.') : tx('No items on this board. Start with “Create” in the top bar.')}</p>}
          <p className="mt-2 text-[11px] text-muted">{board.hideDone ? tx('Done items drop off the board after {n} days.', { n: board.hideDone }) : tx('Done items stay on the board.')} {tx('Items in statuses not mapped to a column are hidden.')}</p>
        </div>

        {panel && (
          <aside className="w-72 shrink-0 self-start rounded-xl border border-border bg-surface p-4 text-[13px]">
            <div className="mb-3 flex items-center justify-between"><p className="font-semibold">{tx('View settings')}</p><button onClick={() => setPanel(false)} aria-label={tx('Close')}><X size={15} /></button></div>
            <p className="label">{tx('Column width')}</p>
            <div className="mb-3 grid grid-cols-2 gap-1">{([['fixed', tx('Fixed')], ['flex', tx('Flexible')]] as const).map(([v, l]) => <button key={v} onClick={() => saveView({ ...view, size: v })} className={`rounded-md border px-2 py-1.5 ${view.size === v ? 'border-gold bg-gold/10 text-gold' : 'border-border'}`}>{l}</button>)}</div>
            <p className="label">{tx('Scrolling')}</p>
            <div className="mb-3 grid grid-cols-2 gap-1">{([['col', tx('Within column')], ['board', tx('Whole board')]] as const).map(([v, l]) => <button key={v} onClick={() => saveView({ ...view, scroll: v })} className={`rounded-md border px-2 py-1.5 ${view.scroll === v ? 'border-gold bg-gold/10 text-gold' : 'border-border'}`}>{l}</button>)}</div>
            <p className="label">{tx('Fields shown on cards')}</p>
            <div className="space-y-1">{CARD_FIELDS.map(([f, l]) => (
              <label key={f} className="flex items-center gap-2"><input type="checkbox" checked={fields.includes(f)} onChange={() => saveView({ ...view, fields: fields.includes(f) ? fields.filter((x) => x !== f) : [...fields, f] })} />{l}</label>))}</div>
            <button onClick={() => saveView({ size: 'fixed', scroll: 'col', fields: null })} className="mt-3 text-[12px] text-muted underline">{tx('Reset to board default')}</button>
            <p className="mt-3 border-t border-border pt-2 text-[11px] text-muted">{tx('These settings only change your own view. The card layout for everyone is in Board settings › Card layout.')}</p>
          </aside>)}
      </div>

      {ask && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setAsk(null)}>
          <form className="card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; const a = ask; setAsk(null); run(a.card, a.tr, note.trim()); }}>
            <p className="kicker">{ask.card.key}</p>
            <h3 className="mt-1 text-[17px] font-semibold">{ask.tr.name} → {statusName[ask.tr.to_status]}</h3>
            <label className="mt-3 block"><span className="label">{ask.tr.screen === 'hold' ? tx('Hold reason') : ask.tr.screen === 'resolve' ? tx('Resolution note') : tx('Reason')} *</span>
              <textarea autoFocus required rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="input" /></label>
            <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setAsk(null)}>{tx('Cancel')}</button><button className="btn-gold">{ask.tr.name}</button></div>
          </form>
        </div>)}
      {toast && <div role="status" className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg px-4 py-2.5 text-[13px] shadow-lg ${toast.bad ? 'bg-danger text-white' : 'bg-ink text-canvas'}`}>{toast.t}</div>}
    </div>
  );
}
