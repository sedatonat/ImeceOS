import Link from 'next/link';
import type { Item, Space, Status } from '@/lib/tasks';
import { Empty as KitEmpty, HeadActions, Antet } from '@/components/ui';
import { GRADES, PRIO_MARK, TIME_CLASS, isLate, prioLabel, prioTone, statusTone } from '@/lib/tasks';
import { tx, sys, uiLocale } from '@/lib/tx';

export function Head({ kicker, title, sub, children }: { kicker: string; title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return <Antet kicker={`${tx('Task Management')} · ${kicker}`} title={title} meta={sub} actions={children} />;
}

/** The menu of a settings page: a column beside the page, one sliding row above it on the phone. */
export const SETTINGS = {
  page: 'flex min-h-[calc(100vh-49px)] min-w-0 flex-col md:flex-row',
  nav: 'shrink-0 border-b border-border bg-side/40 p-3 text-[13px] md:w-60 md:border-b-0 md:border-e',
  links: 'tabrow gap-1 max-md:mt-2 md:!block',
  link: (on: boolean) => `mb-0.5 block shrink-0 whitespace-nowrap rounded-md px-2 py-1.5 md:whitespace-normal ${on ? 'bg-gold text-on-gold' : 'hover:bg-surface'}`,
  body: 'min-w-0 flex-1 px-4 py-5 md:px-6',
};

export function Flash({ sp }: { sp: { ok?: string; err?: string } }) {
  return (
    <>
      {sp.ok && <p className="mx-4 mt-4 rounded-lg sm:mx-6 border border-ok/50 bg-ok/10 px-3 py-2 text-[13px]">{sp.ok}</p>}
      {sp.err && <p className="mx-4 mt-4 rounded-lg sm:mx-6 border border-danger/50 bg-danger/10 px-3 py-2 text-[13px]">{sp.err}</p>}
    </>
  );
}

export const Empty = ({ t }: { t: string }) => <div className="rounded-xl border border-dashed border-border"><KitEmpty compact title={t} /></div>;

export const NotInstalled = () => (
  <div className="p-10 text-sm text-muted">{tx('Task management tables are not installed yet; run this file:')} <code>supabase/migrations/0024_tasks.sql</code> ({tx('for demo data then:')} <code>seed_tasks.sql</code>)</div>
);

export const TypeBadge = ({ t }: { t: string }) => <span className="rounded border border-border bg-surface-2 px-1.5 py-px font-mono text-[10px] font-semibold">{t}</span>;
export const StatusPill = ({ s }: { s?: Status | null }) => <span className={`pill whitespace-nowrap ${statusTone(s)}`}>{s?.name ?? '—'}</span>;
export const Prio = ({ p }: { p: string }) => (p === 'normal' ? null : <span className={`text-[11px] ${prioTone(p)}`}>{PRIO_MARK[p]} {prioLabel(p)}</span>);

export function Avatar({ name, size = 22 }: { name?: string | null; size?: number }) {
  if (!name) return <span className="inline-flex shrink-0 items-center justify-center rounded-full border border-dashed border-border text-[10px] text-muted" style={{ width: size, height: size }} title={tx('Unassigned')}>?</span>;
  const ini = name.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toLocaleUpperCase('tr-TR');
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return <span title={name} className="inline-flex shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ width: size, height: size, background: `hsl(${h} 45% 42%)` }}>{ini}</span>;
}

export const Due = ({ i }: { i: Pick<Item, 'due_date' | 'resolved_at'> }) =>
  i.due_date ? <span className={`whitespace-nowrap text-[12px] ${isLate(i) ? 'font-semibold text-danger' : 'text-muted'}`}>{isLate(i) ? '⚠ ' : ''}{new Date(i.due_date + 'T00:00:00').toLocaleDateString(uiLocale(),  { day: '2-digit', month: 'short' })}</span> : null;

export const KeyLink = ({ k, className }: { k: string; className?: string }) => <Link href={`/app/tasks/i/${k}`} className={`font-mono text-[12px] text-muted hover:text-gold ${className ?? ''}`}>{k}</Link>;

/** Tabs inside a space (Jira: Board · List · Settings). */
export function SpaceTabs({ space, at }: { space: Space; at: 'board' | 'list' | 'settings' }) {
  const tabs: [typeof at, string, string][] = [['board', tx('Board'), `/app/tasks/s/${space.key}`], ['list', tx('List'), `/app/tasks/search?q=${encodeURIComponent(`space = ${space.key} ORDER BY rank`)}`], ['settings', tx('Settings · members'), `/app/tasks/s/${space.key}/settings`]];
  return (
    <div className="flex gap-1 border-b border-border px-6">
      {tabs.map(([k, l, h]) => <Link key={k} href={h} className={`-mb-px border-b-2 px-3 py-2 text-[13px] ${at === k ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </div>
  );
}

export const Field = ({ l, children, className }: { l: string; children: React.ReactNode; className?: string }) => (
  <label className={`block ${className ?? ''}`}><span className="label">{l}</span>{children}</label>
);

type Extra = Pick<Item, 'category' | 'time_class' | 'complexity' | 'impact' | 'routine_code' | 'related_ids'>;
/** Card fields taken over from Jira (0123): category, routine code, time class, complexity, impact, related people. Used on the card, the create form and the recurrence rule. */
export function ExtraFields({ v, categories, people }: { v?: Partial<Extra> | null; categories: string[]; people: { id: string; name: string }[] }) {
  const cats = v?.category && !categories.includes(v.category) ? [v.category, ...categories] : categories;
  const grade = (name: 'complexity' | 'impact', l: string) => <Field l={l}><select name={name} defaultValue={v?.[name] ?? ''} className="input"><option value="">—</option>{GRADES.map((g) => <option key={g} value={g}>{g}</option>)}</select></Field>;
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Field l={tx('Category')}>{cats.length
          ? <select name="category" defaultValue={v?.category ?? ''} className="input"><option value="">—</option>{cats.map((c) => <option key={c} value={c}>{sys(c)}</option>)}</select>
          : <input name="category" className="input" />}</Field>
        <Field l={tx('Routine code')}><input name="routine_code" defaultValue={v?.routine_code ?? ''} className="input font-mono" placeholder="R-001" /></Field>
      </div>
      <Field l={tx('Time class')}><select name="time_class" defaultValue={v?.time_class ?? ''} className="input"><option value="">—</option>{TIME_CLASS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-2">{grade('complexity', tx('Complexity'))}{grade('impact', tx('Impact'))}</div>
      <input type="hidden" name="related_set" value="1" />
      <Field l={tx('Related people')}><select name="related" multiple defaultValue={v?.related_ids ?? []} className="input h-24">{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
    </>
  );
}

/** Task row (list, my items). */
export function Row({ i, s, who, space }: { i: Item; s?: Status; who?: string | null; space?: string }) {
  return (
    <li className="flex items-center gap-2 py-1.5 text-[13px]">
      <TypeBadge t={i.type_code} />
      <KeyLink k={i.key} />
      <Link href={`/app/tasks/i/${i.key}`} className="min-w-0 flex-1 truncate hover:text-gold">{i.title}</Link>
      {space && <span className="hidden text-[11px] text-muted md:inline">{space}</span>}
      <Prio p={i.priority} />
      <Due i={i} />
      <StatusPill s={s} />
      <Avatar name={who} />
    </li>
  );
}
