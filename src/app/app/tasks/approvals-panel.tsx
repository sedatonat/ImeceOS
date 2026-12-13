import Link from 'next/link';
import { requireActive } from '@/lib/session';
import type { Item } from '@/lib/tasks';
import { fmtDateTime } from '@/lib/format';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import { transition } from './actions';
import { Empty, KeyLink, NotInstalled, StatusPill, TypeBadge } from './ui';
import { tx } from '@/lib/tx';

/** My approvals: steps where you are the next approver (delegation included) + your recent decisions. One-click approve; rejection needs a reason. */
export default async function ApprovalsPanel() {
  const { supabase, user } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const [{ data: mine }, { data: done }, { P }] = await Promise.all([
    supabase.from('tm_approvals').select('*').eq('approver_id', user.id).eq('decision', 'pending').order('created_at'),
    supabase.from('tm_approvals').select('*').eq('approver_id', user.id).in('decision', ['approved', 'rejected']).order('decided_at', { ascending: false }).limit(30),
    loadPeople(supabase),
  ]);
  const ids = Array.from(new Set([...(mine ?? []), ...(done ?? [])].map((a: any) => a.item_id)));
  const { data: its } = ids.length ? await supabase.from('tm_items').select('*').in('id', ids) : { data: [] as any[] };
  const I = Object.fromEntries((its ?? []).map((i: any) => [i.id, i])) as Record<string, Item>;
    // A decision is possible only if the current step is yours (earlier steps done)
  const { data: allPend } = ids.length ? await supabase.from('tm_approvals').select('item_id, step, id').in('item_id', ids).eq('decision', 'pending') : { data: [] as any[] };
  const isTurn = (a: any) => !(allPend ?? []).some((p: any) => p.item_id === a.item_id && p.step < a.step);
  const tr = (i: Item, kind: 'ok' | 'no') => cat.transitions.find((t) => t.workflow_code === cat.T[i.type_code]?.workflow_code && t.from_status === 'IN_REVIEW' && t.conditions.includes('current_approver') && (kind === 'ok' ? cat.S[t.to_status]?.category === 'DONE' : cat.S[t.to_status]?.category !== 'DONE'));

  return (
    <div className="min-w-0">
      <div className="space-y-5">
        {(mine ?? []).length ? (
          <ul className="space-y-2">{(mine ?? []).map((a: any) => { const i = I[a.item_id]; if (!i) return null; const ok = tr(i, 'ok'), no = tr(i, 'no'); const turn = isTurn(a); return (
            <li key={a.id} className="card flex flex-wrap items-center gap-3 p-3">
              <TypeBadge t={i.type_code} /><KeyLink k={i.key} />
              <Link href={`/app/tasks/i/${i.key}`} className="min-w-0 flex-1 font-medium hover:text-gold">{i.title}</Link>
              <span className="text-[12px] text-muted">{a.step}. {a.label}{a.delegated_from ? ` · ${tx('delegate (original: {name})', { name: P[a.delegated_from] })}` : ''} · {tx('requested {d}', { d: fmtDateTime(a.created_at) })}</span>
              {!turn ? <span className="text-[12px] text-muted">{tx('Waiting for the previous step')}</span> : (
                <span className="flex gap-2">
                  {ok && <form action={transition}><input type="hidden" name="key" value={i.key} /><input type="hidden" name="transition" value={ok.id} /><input type="hidden" name="back" value="/app/tasks?tab=approvals" /><button className="btn-gold !py-1.5">{tx('Approve')}</button></form>}
                  {no && <details><summary className="btn-ghost cursor-pointer list-none !py-1.5">{tx('Reject …')}</summary>
                    <form action={transition} className="card absolute z-10 mt-2 w-72 space-y-2 p-3"><input type="hidden" name="key" value={i.key} /><input type="hidden" name="transition" value={no.id} /><input type="hidden" name="back" value="/app/tasks?tab=approvals" />
                      <textarea name="comment" required rows={3} placeholder={tx('Reason for rejection')} className="input" /><button className="btn-danger w-full">{tx('Reject')}</button></form></details>}
                </span>)}
            </li>); })}</ul>
        ) : <Empty t={tx('No step is waiting for your approval.')} />}
        <section>
          <p className="kicker mb-2">{tx('My recent decisions')}</p>
          <table className="tbl"><thead><tr><th>{tx('Task')}</th><th>{tx('Step')}</th><th>{tx('Decision')}</th><th>{tx('Reason')}</th><th>{tx('Date')}</th><th>{tx('Current status')}</th></tr></thead>
            <tbody>{(done ?? []).map((a: any) => { const i = I[a.item_id]; return (
              <tr key={a.id}><td>{i && <KeyLink k={i.key} />} {i?.title}</td><td>{a.label}</td><td className={a.decision === 'approved' ? 'text-ok' : 'text-danger'}>{a.decision === 'approved' ? tx('Gave approval') : tx('Turned down')}</td><td className="text-muted">{a.reason ?? ''}</td><td className="text-[12px] text-muted">{fmtDateTime(a.decided_at)}</td><td>{i && <StatusPill s={cat.S[i.status]} />}</td></tr>); })}</tbody></table>
        </section>
      </div>
    </div>
  );
}
