import { dbMessage } from '@/lib/db-message';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import type { Item, Space } from '@/lib/tasks';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import ApprovalsPanel from './approvals-panel';
import { Empty, NotInstalled, Row } from './ui';
import { tx, L, sys } from '@/lib/tx';

export const dynamic = 'force-dynamic';

const TABS: [string, string][] = L([['assigned', 'Assigned to me'], ['approvals', 'My approvals'], ['worked', 'Worked on'], ['watching', 'Watched by me'], ['viewed', 'Viewed'], ['starred', 'Starred']]);

/** For you (Jira "For you"): suggested spaces + tabs. The list is grouped by status. */
export default async function ForYou(props: { searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const tab = TABS.some((t) => t[0] === searchParams.tab) ? searchParams.tab! : 'assigned';
  const [{ P }, sp, st, vw, apc, sv] = await Promise.all([
    loadPeople(supabase),
    supabase.from('tm_spaces').select('*').is('archived_at', null).order('key'),
    supabase.from('tm_stars').select('kind, ref').eq('user_id', user.id),
    supabase.from('tm_views').select('kind, ref, at').eq('user_id', user.id).order('at', { ascending: false }).limit(60),
    supabase.from('tm_approvals').select('id', { count: 'exact', head: true }).eq('approver_id', user.id).eq('decision', 'pending'),
    supabase.from('tm_items').select('space_id').or(`assignee_id.eq.${user.id},reporter_id.eq.${user.id}`).is('resolved_at', null).limit(2000),
  ]);
  const spaces = (sp.data ?? []) as Space[];
  const SP = Object.fromEntries(spaces.map((s) => [s.id, s]));
  const stars = st.data ?? [], views = vw.data ?? [];
    // Suggested spaces: starred, then recently visited, then those where I have the most work
  const mineCount: Record<string, number> = {};
  for (const r of sv.data ?? []) mineCount[r.space_id] = (mineCount[r.space_id] ?? 0) + 1;
  const recKeys = Array.from(new Set([
    ...stars.filter((x: any) => x.kind === 'space').map((x: any) => x.ref),
    ...views.filter((x: any) => x.kind === 'space').map((x: any) => x.ref),
    ...Object.entries(mineCount).sort((a, b) => b[1] - a[1]).map(([id]) => SP[id]?.key).filter(Boolean),
  ])).slice(0, 4);
  const rec = recKeys.map((k) => spaces.find((s) => s.key === k)).filter(Boolean) as Space[];

  let items: Item[] = [];
  let extra: React.ReactNode = null;
  if (tab === 'assigned') {
    const [{ data: a }, { data: co }] = await Promise.all([
      supabase.from('tm_items').select('*').eq('assignee_id', user.id).is('resolved_at', null).order('due_date', { nullsFirst: false }).limit(500),
      supabase.from('tm_item_assignees').select('item_id').eq('user_id', user.id),
    ]);
    const ids = (co ?? []).map((x: any) => x.item_id);
    const { data: c2 } = ids.length ? await supabase.from('tm_items').select('*').in('id', ids).is('resolved_at', null) : { data: [] as any[] };
    items = [...((a ?? []) as Item[]), ...((c2 ?? []) as Item[]).filter((x) => !(a ?? []).some((y: any) => y.id === x.id))];
  } else if (tab === 'worked') {
    const { data: h } = await supabase.from('tm_history').select('item_id, at').eq('actor_id', user.id).order('at', { ascending: false }).limit(300);
    const ids = Array.from(new Set((h ?? []).map((x: any) => x.item_id))).slice(0, 100);
    const { data } = ids.length ? await supabase.from('tm_items').select('*').in('id', ids) : { data: [] as any[] };
    items = ids.map((id) => (data ?? []).find((x: any) => x.id === id)).filter(Boolean) as Item[];
  } else if (tab === 'watching') {
    const { data: w } = await supabase.from('tm_watchers').select('item_id').eq('user_id', user.id);
    const ids = (w ?? []).map((x: any) => x.item_id);
    const { data } = ids.length ? await supabase.from('tm_items').select('*').in('id', ids).is('resolved_at', null) : { data: [] as any[] };
    items = (data ?? []) as Item[];
  } else if (tab === 'viewed') {
    const keys = views.filter((x: any) => x.kind === 'item').map((x: any) => x.ref).slice(0, 50);
    const { data } = keys.length ? await supabase.from('tm_items').select('*').in('key', keys) : { data: [] as any[] };
    items = keys.map((k: string) => (data ?? []).find((x: any) => x.key === k)).filter(Boolean) as Item[];
    const vs = views.filter((x: any) => x.kind === 'space').map((x: any) => spaces.find((s) => s.key === x.ref)).filter(Boolean) as Space[];
    if (vs.length) extra = <div className="mb-4"><p className="label">{tx('Spaces')}</p><div className="flex flex-wrap gap-2">{vs.map((s) => <Link key={s.id} href={`/app/tasks/s/${s.key}`} className="btn-ghost !py-1.5"><span className="font-mono text-[12px]">{s.key}</span> {sys(s.name)}</Link>)}</div></div>;
  } else if (tab === 'starred') {
    const ik = stars.filter((x: any) => x.kind === 'item').map((x: any) => x.ref);
    const { data } = ik.length ? await supabase.from('tm_items').select('*').in('key', ik) : { data: [] as any[] };
    items = (data ?? []) as Item[];
    const ss = stars.filter((x: any) => x.kind === 'space').map((x: any) => spaces.find((s) => s.key === x.ref)).filter(Boolean) as Space[];
    const fi = stars.filter((x: any) => x.kind === 'filter').map((x: any) => x.ref);
    const { data: fl } = fi.length ? await supabase.from('tm_filters').select('id, name, tql').in('id', fi) : { data: [] as any[] };
    extra = (
      <div className="mb-4 grid gap-4 md:grid-cols-2">
        <div><p className="label">{tx('Spaces')}</p>{ss.length ? <ul className="space-y-1">{ss.map((s) => <li key={s.id}><Link href={`/app/tasks/s/${s.key}`} className="hover:text-gold"><span className="font-mono text-[12px] text-muted">{s.key}</span> {sys(s.name)}</Link></li>)}</ul> : <p className="text-[13px] text-muted">{tx('Star with the ☆ in the space header.')}</p>}</div>
        <div><p className="label">{tx('Filters')}</p>{(fl ?? []).length ? <ul className="space-y-1">{(fl ?? []).map((f: any) => <li key={f.id}><Link href={`/app/tasks/search?filter=${f.id}`} className="hover:text-gold">{dbMessage(f.name)}</Link></li>)}</ul> : <p className="text-[13px] text-muted">{tx('Star with the ☆ on the Filters page.')}</p>}</div>
      </div>);
  }
    // Group by status (Jira For you list)
  const groups = cat.statuses.map((s) => ({ s, list: items.filter((i) => i.status === s.code) })).filter((g) => g.list.length);

  return (
    <div className="min-w-0 px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-baseline justify-between"><h2 className="text-[16px] font-semibold">{tx('Suggested spaces')}</h2><Link href="/app/tasks/spaces" className="text-[13px] text-gold">{tx('All spaces')}</Link></div>
        {rec.length ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {rec.map((s) => (
              <Link key={s.id} href={`/app/tasks/s/${s.key}`} className="card block p-4 hover:border-layer/60">
                <span className="flex h-8 w-8 items-center justify-center rounded-md bg-surface-2 font-mono text-[13px] font-bold text-gold">{s.key.split('-').pop()?.slice(0, 2)}</span>
                <p className="mt-2 truncate font-semibold">{sys(s.name)}</p><p className="text-[12px] text-muted">{s.key} · {mineCount[s.id] ? tx('{n} open items of mine', { n: mineCount[s.id] }) : tx('space')}</p>
              </Link>))}
          </div>) : <div className="mt-3"><Empty t={tx('No spaces yet. Create a project × department space from the All spaces page.')} /></div>}

        <div className="mt-8 flex flex-wrap items-center gap-2">
          <h2 className="me-auto text-[16px] font-semibold">{tx('For you')}</h2>
          <div className="flex flex-wrap gap-0.5 rounded-lg border border-border bg-surface p-0.5 text-[13px]">
            {TABS.map(([k, l]) => <Link key={k} href={`/app/tasks?tab=${k}`} className={`rounded-md px-2.5 py-1 ${tab === k ? 'bg-surface-2 font-semibold text-ink' : 'text-muted hover:text-ink'}`}>{l}{k === 'approvals' && apc.count ? <span className="ms-1 rounded bg-gold px-1 text-[10px] text-on-gold">{apc.count}</span> : null}</Link>)}
          </div>
        </div>
        <div className="mt-4">
          {tab === 'approvals' ? <ApprovalsPanel /> : (
            <>
              {extra}
              {groups.length ? groups.map((g) => (
                <section key={g.s.code} className="mb-5">
                  <p className="mb-1 text-[13px] font-semibold">{sys(g.s.name)} <span className="font-normal text-muted">{g.list.length}</span></p>
                  <ul className="divide-y divide-border/60 rounded-lg border border-border bg-surface px-3">{g.list.map((i) => <Row key={i.id} i={i} s={cat.S[i.status]} who={P[i.assignee_id ?? '']} space={SP[i.space_id]?.key} />)}</ul>
                </section>)) : !extra && <Empty t={tab === 'assigned' ? tx('No open items assigned to you.') : tab === 'worked' ? tx('You have not worked on any item yet.') : tab === 'watching' ? tx('You are not watching any open item (“Watch” on the item page).') : tab === 'viewed' ? tx('You have not viewed any item yet.') : tx('No starred items.')} />}
            </>)}
        </div>
      </div>
    </div>
  );
}
