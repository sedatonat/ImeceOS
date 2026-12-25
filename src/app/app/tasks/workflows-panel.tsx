import Link from 'next/link';
import { requireActive } from '@/lib/session';
import type { Transition } from '@/lib/tasks';
import { CONDITION_TEXT, POST_TEXT, SCREEN_TEXT, VALIDATOR_TEXT } from '@/lib/tasks';
import { loadCatalog } from '@/lib/tasks-server';
import { NotInstalled } from './ui';
import { tx } from '@/lib/tx';

/** Workflows: statuses + transitions and each transition's rules (condition, validator, post-function, screen, approval steps). */
export default async function WorkflowsPanel({ searchParams, base }: { searchParams: { w?: string; t?: string; ok?: string; err?: string }; base: string }) {
  const { supabase } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const wf = cat.W[searchParams.w ?? 'STANDARD'] ?? cat.workflows[0];
  const trs = cat.transitions.filter((t) => t.workflow_code === wf.code);
  const sel = trs.find((t) => t.id === searchParams.t) ?? trs.find((t) => t.approval) ?? trs[0];
  const st = wf.statuses;
  const W = 150, GAP = 70, H = 46, Y = 150;
  const x = (s: string) => 20 + st.indexOf(s) * (W + GAP);
  const width = 40 + st.length * (W + GAP) - GAP;
  const edge = (t: Transition, i: number) => {
    if (!t.from_status || !st.includes(t.from_status) || !st.includes(t.to_status)) return null;
    const a = st.indexOf(t.from_status), b = st.indexOf(t.to_status);
    const fwd = b > a, span = Math.abs(b - a);
    const x1 = x(t.from_status) + W / 2 + (fwd ? 10 : -10), x2 = x(t.to_status) + W / 2 + (fwd ? -10 : 10);
    const twin = trs.slice(0, i).filter((o) => o.from_status === t.from_status && o.to_status === t.to_status).length; // each further transition between the same two gets an arc of its own
    const y = fwd ? Y : Y + H, k = fwd ? -1 : 1, h = (span === 1 ? 34 + (i % 2) * 10 : 30 + span * 26) + twin * 18;
    const d = `M${x1} ${y} C${x1} ${y + k * h}, ${x2} ${y + k * h}, ${x2} ${y}`;
    return { d, lx: (x1 + x2) / 2, ly: y + k * (h * 0.75) + (fwd ? -4 : 12) };
  };
  const height = Math.max(330, ...trs.flatMap((t, i) => { const e = edge(t, i); return e ? [e.ly + 14] : []; }));
  const tone = (s: string) => (cat.S[s]?.category === 'DONE' ? 'rgb(var(--c-ok))' : cat.S[s]?.color === 'gold' ? 'rgb(var(--c-gold))' : cat.S[s]?.color === 'warn' ? 'rgb(var(--c-warn))' : 'rgb(var(--c-border))');
  const RULE: Record<string, string> = {
    lead: tx('space lead / team lead'), space_admin: tx('space admin'), manager_1: tx('manager of the sender'), manager_2: tx('manager of that manager'),
  };
  const List = ({ title, items, map }: { title: string; items: string[]; map: Record<string, string> }) => (
    <div><p className="label">{title}</p>{items.length ? <ul className="space-y-1">{items.map((x) => <li key={x} className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-[13px]">{map[x] ?? x}</li>)}</ul> : <p className="text-[12px] text-muted">{tx('None')}</p>}</div>
  );

  return (
    <div className="min-w-0">
      <p className="max-w-3xl text-[13px] text-muted">{tx('The work type decides which workflow it uses. Click an arrow or row to see the rules of that transition on the right. Rule types are the same as Jira: restrict (who can), request input (form), validate (what must be filled), perform actions (what happens next).')}</p>
      <div className="flex flex-wrap gap-1.5 pt-4">{cat.workflows.map((w) => <Link key={w.code} href={`${base}&w=${w.code}`} className={w.code === wf.code ? 'btn-gold !py-1.5' : 'btn-ghost !py-1.5'}>{w.name}</Link>)}</div>
      <p className="pt-4 text-[13px] text-muted">{wf.note} · {tx('initial:')} <b className="text-ink">{cat.S[wf.initial]?.name}</b> · {tx('used by types:')} {cat.types.filter((t) => t.workflow_code === wf.code).map((t) => t.code).join(', ')}</p>
      <div className="card mt-3 overflow-x-auto p-2">
        <svg viewBox={`0 0 ${width} ${height}`} style={{ minWidth: Math.min(width, 900) }} className="h-auto w-full" role="img" aria-label={tx('{name} workflow', { name: wf.name })}>
          <defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="context-stroke" /></marker></defs>
          {trs.map((t, i) => { const e = edge(t, i); if (!e) return null; const on = sel?.id === t.id; return (
            <a key={t.id} href={`${base}&w=${wf.code}&t=${t.id}`}>
              <path d={e.d} fill="none" stroke={on ? 'rgb(var(--c-gold))' : 'rgb(var(--c-muted))'} strokeWidth={on ? 2.5 : 1.4} markerEnd="url(#ar)" />
              <text x={e.lx} y={e.ly} textAnchor="middle" fontSize="11" fill={on ? 'rgb(var(--c-gold))' : 'rgb(var(--c-muted))'} style={{ paintOrder: 'stroke', stroke: 'rgb(var(--c-surface))', strokeWidth: 4 }}>{t.name}{t.approval ? ' ✓✓' : ''}</text>
            </a>); })}
          {st.map((s) => (
            <g key={s}>
              <rect x={x(s)} y={Y} width={W} height={H} rx="9" fill="rgb(var(--c-surface-2))" stroke={tone(s)} strokeWidth="1.6" />
              <text x={x(s) + W / 2} y={Y + 20} textAnchor="middle" fontSize="13" fontWeight="600" fill="rgb(var(--c-ink))">{cat.S[s]?.name}</text>
              <text x={x(s) + W / 2} y={Y + 35} textAnchor="middle" fontSize="9" fill="rgb(var(--c-muted))">{({ TODO: tx('To do'), IN_PROGRESS: tx('Ongoing'), DONE: tx('Finished') } as Record<string, string>)[cat.S[s]?.category ?? ''] ?? cat.S[s]?.category}</text>
            </g>))}
        </svg>
      </div>
      <div className="grid grid-cols-1 gap-6 pt-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-3">
          {trs.some((t) => !t.from_status) && <p className="text-[12px] text-muted">{tx('From any status (global):')} {trs.filter((t) => !t.from_status).map((t) => <Link key={t.id} href={`${base}&w=${wf.code}&t=${t.id}`} className="ms-2 text-gold">{t.name} → {cat.S[t.to_status]?.name}</Link>)}</p>}
          <div className="card overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Transition')}</th><th>{tx('From → to')}</th><th>{tx('Restriction')}</th><th>{tx('Validation')}</th><th>{tx('Action')}</th></tr></thead>
            <tbody>{trs.map((t) => (
              <tr key={t.id} className={sel?.id === t.id ? 'bg-gold/5' : ''}><td><Link href={`${base}&w=${wf.code}&t=${t.id}`} className="hover:text-gold">{t.name}</Link></td><td className="whitespace-nowrap text-[12px]">{t.from_status ? cat.S[t.from_status]?.name : tx('Any state')} →  {cat.S[t.to_status]?.name}</td>
                <td className="text-[12px] text-muted">{t.conditions.map((c) => CONDITION_TEXT[c] ?? c).join(' · ') || '—'}</td><td className="text-[12px] text-muted">{t.validators.map((c) => VALIDATOR_TEXT[c] ?? c).join(' · ') || '—'}</td><td className="text-[12px] text-muted">{t.post.map((c) => POST_TEXT[c] ?? c).join(' · ') || '—'}</td></tr>))}</tbody></table></div>
        </div>
        {sel && (
          <aside className="card h-fit space-y-4 p-4">
            <div><p className="text-[12px] text-muted">{sel.from_status ? cat.S[sel.from_status]?.name : tx('Any state')} →  {cat.S[sel.to_status]?.name}</p><h3 className="text-[16px] font-semibold">{sel.name}</h3></div>
            <List title={tx('Restrict transition · who can')} items={sel.conditions} map={CONDITION_TEXT} />
            <List title={tx('Validate · what must be filled')} items={sel.validators} map={VALIDATOR_TEXT} />
            <List title={tx('Perform actions · what happens next')} items={sel.post} map={POST_TEXT} />
            <div><p className="label">{tx('Request input · form')}</p><p className="text-[13px]">{sel.screen ? tx('The {x} form opens', { x: SCREEN_TEXT[sel.screen] ?? sel.screen }) : tx('No form opens')}</p></div>
            <div><p className="label">{tx('Approval steps')}</p>{sel.approval?.length ? <ol className="space-y-1">{sel.approval.map((a, i) => <li key={i} className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-[13px]">{i + 1}. {a.label} <span className="text-muted">· {RULE[a.rule] ?? a.rule}</span></li>)}</ol> : <p className="text-[12px] text-muted">{tx('None')}</p>}
              {sel.approval?.length ? <p className="mt-2 text-[11px] text-muted">{tx('Sequential: step 1 first. If the approver is on leave it goes to the delegate. Rejection needs a reason and the task returns to To do.')}</p> : null}</div>
          </aside>)}
      </div>
    </div>
  );
}
