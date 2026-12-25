import Link from 'next/link';
import { BadgeAlert, Laptop, LogIn, LogOut } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import { Empty, Field, SDot, Section, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { DEPT_NAME, DEPTS, itemsOf, LAW, MOVE_NAME, type Dept, type IState, type Item, type MoveKind, type Mover } from '@/lib/people-plan';
import { loadMovers, loadRules } from '@/lib/people-plan-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { saveMoveRule, tickMove } from '../plan-actions';
import { numberInput } from '@/lib/number';

export type MovesParams = { k?: string; dept?: string; id?: string; rules?: string; done?: string };
const TONE: Record<IState, Tone> = { done: 'ok', late: 'danger', now: 'warn', later: 'muted' };
const WHO = () => ({ all: tx('Everybody'), office: tx('Office staff'), site: tx('Site trades') });
/** Where an item that ticks itself is settled. */
const WHERE: Record<string, (m: Mover) => string> = { safety: (m) => `/app/hr?id=${m.employee_id}`, device_in: (m) => `/app/it?q=${encodeURIComponent(m.name)}`, device_out: (m) => `/app/it?q=${encodeURIComponent(m.name)}`, bed_in: (m) => `/app/camp?place=own&q=${encodeURIComponent(m.reg_no)}`, bed_out: () => '/app/camp#check', tools_out: () => '/app/equipment/tools', account_in: () => '/company/members', account_out: () => '/company/members', tasks_out: () => '/app/tasks/search' };

/** One list for people who start and people who leave. Every department ticks its own part; what the records know ticks itself. */
export async function Moves({ base, own, sp }: { base: string; own?: Dept; sp: MovesParams }) {
  const { supabase } = await requireActive();
  const today = todayIst(), rights = await loadRights(supabase, 'hr'), kind: MoveKind = sp.k === 'leave' ? 'leave' : 'join', dept = sp.dept === 'all' ? undefined : DEPTS.find((d) => d === sp.dept) ?? own;
  const url = (o: Partial<MovesParams>) => { const x = new URLSearchParams(Object.entries({ k: sp.k, dept: sp.dept, done: sp.done, ...o }).filter(([, v]) => v) as [string, string][]); return `${base}${x.size ? `?${x}` : ''}`; };
  const head = <PageTitle title={tx('Joiners and leavers')} sub={tx('One list for everybody: what has to be ready on the first day, what must come back on the last')}>{rights.has('hr.move_rules.change') && <Link href={url({ rules: '1' })} scroll={false} className="btn-ghost">{tx('What is on the list')}</Link>}</PageTitle>;
  if (!rights.has('hr.moves.view')) return <div>{head}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('This list is not open to you')} text={tx('It needs the permission “Joiners and leavers: see the list”.')} /></div></div></div>;
  const [rules, joins, leaves, people] = await Promise.all([loadRules(supabase), loadMovers(supabase, 'join', addDays(today, -21), addDays(today, 21)), loadMovers(supabase, 'leave', addDays(today, -21), addDays(today, 30)), loadPeople(supabase)]);
  const by = new Map(rules.map((r) => [r.id, r])), rows = (list: Mover[]) => list.map((m) => ({ m, items: itemsOf(m, by, today, dept) })).filter((x) => x.items.length), J = rows(joins), L = rows(leaves), full = (x: { items: Item[] }) => x.items.every((i) => i.ok), cur = kind === 'join' ? J : L, can = rights.has('hr.moves.change');
  const open = cur.filter((x) => !full(x)), list = (sp.done ? cur : open).sort((a, b) => Number(b.items.some((i) => i.state === 'late')) - Number(a.items.some((i) => i.state === 'late')) || a.m.day.localeCompare(b.m.day)), law = [...rows(joins), ...rows(leaves)].flatMap((x) => itemsOf(x.m, by, today).filter((i) => LAW.includes(i.rule.code ?? '') && i.state === 'late'));
  const back = leaves.filter((m) => m.day <= today).flatMap((m) => itemsOf(m, by, today).filter((i) => ['device_out', 'tools_out', 'bed_out'].includes(i.rule.code ?? '') && !i.ok)), sel = [...joins, ...leaves].find((m) => m.employee_id === sp.id), all = sel ? itemsOf(sel, by, today) : [];
  const when = (d: string) => { const n = dayDiff(today, d); return n === 0 ? tx('today') : n > 0 ? tx('in {n} days', { n }) : tx('{n} days ago', { n: -n }); }, who = WHO();
  return (
    <div>{head}
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Starting')} value={J.filter((x) => !full(x)).length} icon={LogIn} sub={tx('something is still missing')} href={url({ k: undefined, id: undefined })} />
          <Stat label={tx('Leaving')} value={L.filter((x) => !full(x)).length} icon={LogOut} sub={tx('not closed yet')} href={url({ k: 'leave', id: undefined })} />
          <Stat label={tx('Still with people who left')} value={back.reduce((a, i) => a + (i.n ?? 0), 0)} icon={Laptop} tone={back.length ? 'danger' : undefined} sub={tx('devices, tools and beds')} href={url({ k: 'leave', id: undefined })} />
          <Stat label={tx('Social security, late')} value={law.length} icon={BadgeAlert} tone={law.length ? 'danger' : 'ok'} sub={law.length ? tx('a fine may follow') : tx('all reported in time')} />
        </StatGrid>
        <Section pad={false}>
          <StatusTabs cur={kind} href={(k) => url({ k: k === 'leave' ? 'leave' : undefined, id: undefined })} tabs={[{ k: 'join', l: tx('Starting'), n: J.filter((x) => !full(x)).length }, { k: 'leave', l: tx('Leaving'), n: L.filter((x) => !full(x)).length }]} />
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 px-4 py-2.5">{([undefined, ...DEPTS] as (Dept | undefined)[]).map((d) => <Link key={d ?? 'all'} href={url({ dept: d ?? (own ? 'all' : undefined), id: undefined })} scroll={false} aria-current={dept === d ? 'true' : undefined} className={`rounded-lg border px-2.5 py-1 text-[12px] ${dept === d ? 'border-gold bg-gold/10 font-semibold' : 'border-border text-muted hover:text-ink'}`}>{d ? DEPT_NAME[d] : tx('Everything')}</Link>)}
            <Link href={url({ done: sp.done ? undefined : '1' })} scroll={false} className="ms-auto text-[12px] text-gold hover:underline">{sp.done ? tx('Only open ones') : tx('Also the finished ones')}</Link></div>
          {list.length ? <ul className="divide-y divide-border/60">{list.map(({ m, items }) => { const late = items.filter((i) => i.state === 'late').length, done = items.filter((i) => i.ok).length; return (
            <li key={m.employee_id}><Link href={url({ id: m.employee_id })} scroll={false} className="grid grid-cols-1 items-center gap-x-5 gap-y-2 px-4 py-3 hover:bg-gold/5 lg:grid-cols-[minmax(0,1fr)_170px_minmax(0,1.5fr)_110px]">
              <span className="min-w-0"><span className="block text-[14px] font-medium">{m.name}</span><span className="block text-[12px] text-muted">{[m.title, m.unit, m.reg_no].filter(Boolean).join(' · ')}</span></span>
              <span className="text-[13px]">{fmtDay(m.day)}<span className="block text-[12px] text-muted">{when(m.day)}</span></span>
              <span className="flex flex-wrap gap-x-3 gap-y-1">{items.filter((i) => !i.ok).slice(0, 4).map((i) => <span key={i.r} className={`flex items-center gap-1.5 text-[12px] ${i.state === 'late' ? 'text-danger' : 'text-muted'}`}><SDot tone={TONE[i.state]} />{i.name}</span>)}{items.filter((i) => !i.ok).length > 4 && <span className="text-[12px] text-muted">+{items.filter((i) => !i.ok).length - 4}</span>}{done === items.length && <span className="flex items-center gap-1.5 text-[12px] text-ok"><SDot tone="ok" />{tx('all done')}</span>}</span>
              <span className={`text-[13px] tabular-nums lg:text-end ${late ? 'text-danger' : 'text-muted'}`}>{tx('{a} of {b} done', { a: done, b: items.length })}</span></Link></li>); })}</ul>
            : <Empty compact title={kind === 'join' ? tx('Everybody who starts is ready') : tx('Nobody who left has anything open')} text={tx('The list covers three weeks back and the weeks ahead.')} />}
        </Section>
      </div>

      {sel && <SidePanel title={sel.name} sub={[sel.title, sel.unit, sel.reg_no].filter(Boolean).join(' · ')} close={url({ id: undefined })} actions={<Link href={`/app/hr?id=${sel.employee_id}`} className="btn-ghost">{tx('Personnel card')}</Link>}>
        <p className="mb-4 text-[14px]">{joins.includes(sel) ? tx('Starts on {d}', { d: fmtDay(sel.day) }) : tx('Last day {d}', { d: fmtDay(sel.day) })} <span className="text-muted">({when(sel.day)})</span></p>
        <div className="space-y-5">{DEPTS.filter((d) => all.some((i) => i.rule.dept === d)).sort((a, b) => Number(b === dept) - Number(a === dept)).map((d) => (
          <div key={d}><p className="mb-1 text-[12px] font-semibold text-muted">{DEPT_NAME[d]}</p><ul className="divide-y divide-border/60">{all.filter((i) => i.rule.dept === d).map((i) => { const auto = i.rule.auto, where = auto && WHERE[i.rule.code ?? '']; return (
            <li key={i.r} className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 py-2"><SDot tone={TONE[i.state]} />
              <span className="min-w-0 flex-1"><span className="block text-[14px]">{i.name}{auto && !i.ok && (i.n ?? 0) > 0 && <span className="text-muted"> ({i.n})</span>}</span><span className={`block text-[12px] ${i.state === 'late' ? 'text-danger' : 'text-muted'}`}>{i.ok ? (i.on ? `${fmtDay(i.on)} · ${people.name(i.by)}${i.note ? ` · ${i.note}` : ''}` : tx('seen in the records')) : i.state === 'late' ? tx('should have been done by {d}', { d: fmtDay(i.due) }) : tx('by {d}', { d: fmtDay(i.due) })}</span></span>
              {!i.ok && where && <Link href={where(sel)} className="btn-ghost">{tx('Go there')}</Link>}
              {can && !i.ok && (!auto || i.rule.kind === 'join') && <form action={tickMove}><input type="hidden" name="employee_id" value={sel.employee_id} /><input type="hidden" name="rule_id" value={i.r} />{auto && <input type="hidden" name="note" value={tx('not needed')} />}<input type="hidden" name="back" value={url({ id: sel.employee_id })} /><button className={auto ? 'text-[12px] text-muted hover:text-ink hover:underline' : 'btn-ghost'}>{auto ? tx('Not for this person') : tx('Done')}</button></form>}
              {can && i.ok && i.on && <form action={tickMove}><input type="hidden" name="what" value="undo" /><input type="hidden" name="employee_id" value={sel.employee_id} /><input type="hidden" name="rule_id" value={i.r} /><input type="hidden" name="back" value={url({ id: sel.employee_id })} /><button className="text-[12px] text-muted hover:text-ink hover:underline">{tx('Undo')}</button></form>}</li>); })}</ul></div>))}</div>
        {!joins.includes(sel) && !sel.closed && <p className="mt-5 text-[12px] text-muted">{tx('When everything has come back, the exit itself is closed on the personnel card.')}</p>}
      </SidePanel>}

      {sp.rules && rights.has('hr.move_rules.change') && <SidePanel title={tx('What is on the list')} sub={tx('Days count from the first or the last day of work; minus means before.')} close={url({ rules: undefined })}>
        {(['join', 'leave'] as MoveKind[]).map((k) => <div key={k} className="mb-6"><p className="mb-1 text-[13px] font-semibold">{k === 'join' ? tx('Starting') : tx('Leaving')}</p>
          <ul className="divide-y divide-border/60">{rules.filter((r) => r.kind === k).sort((a, b) => a.sort - b.sort).map((r) => <li key={r.id}><details className="py-2"><summary className="flex min-h-[36px] cursor-pointer items-center justify-between gap-3 text-[13px]"><span>{r.title ?? MOVE_NAME[r.code ?? '']}</span><span className="text-[12px] text-muted">{DEPT_NAME[r.dept]} · {who[r.who]} · {r.days > 0 ? `+${r.days}` : r.days}</span></summary>
            <div className="mt-2 flex flex-wrap items-end gap-2"><form action={saveMoveRule} className="flex flex-1 flex-wrap items-end gap-2"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={url({ rules: '1' })} /><RuleFields dept={r.dept} who={r.who} days={r.days} names={who} /><button className="btn-ghost">{tx('Save')}</button></form>
              <form action={saveMoveRule}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="what" value="delete" /><input type="hidden" name="back" value={url({ rules: '1' })} /><ConfirmButton className="text-[12px] text-danger hover:underline" title={tx('Take it off the list?')} message={tx('Nobody is asked for it any more. What was ticked so far is deleted with it.')} confirmLabel={tx('Delete')}>{tx('Delete')}</ConfirmButton></form></div></details></li>)}</ul></div>)}
        <form action={saveMoveRule} className="grid grid-cols-1 gap-3 border-t border-border/60 pt-4 sm:grid-cols-2"><input type="hidden" name="back" value={url({ rules: '1' })} /><p className="text-[13px] font-semibold sm:col-span-2">{tx('Add your own item')}</p>
          <Field label={tx('What has to be done')} required wide><input name="title" required maxLength={160} className="input" /></Field><Field label={tx('When')}><select name="kind" className="input"><option value="join">{tx('Starting')}</option><option value="leave">{tx('Leaving')}</option></select></Field><RuleFields dept="hr" who="all" days={0} names={who} /><button className="btn-gold sm:col-span-2">{tx('Add')}</button></form>
      </SidePanel>}
    </div>
  );
}
const RuleFields = ({ dept, who, days, names }: { dept: Dept; who: 'all' | 'office' | 'site'; days: number; names: Record<string, string> }) => <>
  <Field label={tx('Department')}><select name="dept" defaultValue={dept} className="input">{DEPTS.map((d) => <option key={d} value={d}>{DEPT_NAME[d]}</option>)}</select></Field>
  <Field label={tx('For whom')}><select name="who" defaultValue={who} className="input">{Object.entries(names).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
  <Field label={tx('Days')}><input name="days" inputMode="numeric" defaultValue={numberInput(days)} className="input !w-20" /></Field></>;
