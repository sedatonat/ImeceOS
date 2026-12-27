import Link from 'next/link';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { Star } from 'lucide-react';
import { requireActive } from '@/lib/session';
import type { Space } from '@/lib/tasks';
import { isLeadRole, spaceRole, touchView } from '@/lib/tasks-server';
import { toggleStar } from '../../actions';
import { SpaceMore, SpaceTabs } from './SpaceNav';
import { tx, sys } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Space header (Jira: Spaces / <name> · star · •••) and view tabs. Hidden on settings pages (they have their own menu). */
export default async function SpaceLayout(props: { params: Promise<{ key: string }>; children: React.ReactNode }) {
  const params = await props.params, { children } = props;
  const { supabase, user, profile } = await requireActive();
  const key = decodeURIComponent(params.key).toUpperCase();
  const { data } = await supabase.from('tm_spaces').select('*').eq('key', key).maybeSingle();
  if (!data) notFound();
  const sp = data as Space;
  const path = (await headers()).get('x-pathname') ?? '';
  const settings = /\/settings(\/|$)/.test(path);
  const [role, { data: star }] = await Promise.all([
    spaceRole(supabase, sp, user.id, profile.role),
    supabase.from('tm_stars').select('ref').eq('user_id', user.id).eq('kind', 'space').eq('ref', sp.key).maybeSingle(),
    touchView(supabase, 'space', sp.key),
  ]);
  if (settings) return <>{children}</>;
  return (
    <div className="min-w-0">
      <div className="border-b border-border pt-3">
        <p className="px-4 text-[12px] text-muted sm:px-6"><Link href="/app/tasks/spaces" className="hover:text-ink">{tx('Spaces')}</Link> /</p>
        <div className="flex items-center gap-2 px-4 pb-1 pt-0.5 sm:px-6">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-surface-2 font-mono text-[12px] font-bold text-gold">{sp.key.split('-').pop()?.slice(0, 2)}</span>
          <h1 className="tracking-[-0.01em] truncate text-[20px] font-semibold leading-tight">{sys(sp.name)}</h1>
          <span className="font-mono text-[12px] text-muted">{sp.key}</span>
          <form action={toggleStar}><input type="hidden" name="kind" value="space" /><input type="hidden" name="ref" value={sp.key} /><input type="hidden" name="back" value={path || `/app/tasks/s/${sp.key}`} />
            <button title={star ? tx('Remove star') : tx('Star')} className={`flex h-7 w-7 items-center justify-center rounded-md hover:bg-surface ${star ? 'text-gold' : 'text-muted'}`}><Star size={15} fill={star ? 'currentColor' : 'none'} /></button></form>
          <SpaceMore k={sp.key} canAdmin={isLeadRole(role)} />
        </div>
        <SpaceTabs k={sp.key} />
      </div>
      {children}
    </div>
  );
}
