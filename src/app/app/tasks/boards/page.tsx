import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { loadPeople } from '@/lib/tasks-server';
import { toggleStar } from '../actions';
import { Empty } from '../ui';
import { tx, sys } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Boards (Jira): each space's board; name, location, admins, filter. */
export default async function Boards() {
  const { supabase, user } = await requireActive();
  const [{ data: bs, error }, { data: sp }, { data: st }, { P }] = await Promise.all([
    supabase.from('tm_boards').select('id, name, space_id, admins, filter').order('name'),
    supabase.from('tm_spaces').select('id, key, name'),
    supabase.from('tm_stars').select('ref').eq('user_id', user.id).eq('kind', 'board'),
    loadPeople(supabase),
  ]);
  if (error) return <div className="p-10 text-sm text-muted">{tx('Board tables are not installed yet:')} <code>0027_tasks_boards.sql</code>.</div>;
  const SP = Object.fromEntries((sp ?? []).map((s: any) => [s.id, s]));
  const star = new Set((st ?? []).map((x: any) => x.ref));
  return (
    <div className="min-w-0 px-4 py-5 sm:px-6">
      <h1 className="tracking-[-0.01em] text-[22px] font-semibold">{tx('Boards')}</h1>
      <p className="mt-1 text-[13px] text-muted">{tx('Every space opens with a board. Its filter, columns and cards are changed in Board settings.')}</p>
      <div className="mt-4 min-w-0">
        {(bs ?? []).length ? <div className="card overflow-x-auto"><table className="tbl min-w-[760px]"><thead><tr><th className="w-8" /><th>{tx('Name')}</th><th>{tx('Located in')}</th><th>{tx('Admins')}</th><th>{tx('Filter view')}</th><th /></tr></thead>
          <tbody>{(bs ?? []).map((b: any) => { const s = SP[b.space_id]; return (
            <tr key={b.id}>
              <td><form action={toggleStar}><input type="hidden" name="kind" value="board" /><input type="hidden" name="ref" value={b.id} /><input type="hidden" name="back" value="/app/tasks/boards" /><button className={star.has(b.id) ? 'text-gold' : 'text-muted hover:text-ink'}>{star.has(b.id) ? '★' : '☆'}</button></form></td>
              <td>{s ? <Link href={`/app/tasks/s/${s.key}`} className="font-medium text-gold">{b.name}</Link> : b.name}</td>
              <td className="text-[13px]">{s ? `${s.key} · ${sys(s.name)}` : '—'}</td>
              <td className="text-[13px]">{(b.admins ?? []).map((a: string) => P[a] ?? '?').join(', ') || '—'}</td>
              <td className="max-w-sm truncate font-mono text-[12px] text-muted">{b.filter}</td>
              <td className="text-end">{s && <Link href={`/app/tasks/s/${s.key}/board/settings`} className="text-[12px] text-muted underline">{tx('settings')}</Link>}</td></tr>); })}</tbody></table></div>
          : <Empty t={tx('No boards.')} />}
      </div>
    </div>
  );
}
