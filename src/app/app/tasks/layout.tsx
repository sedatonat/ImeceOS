import { sys } from '@/lib/tx';
import { requireActive } from '@/lib/session';
import TopBar from './TopBar';

export const dynamic = 'force-dynamic';

/** Task Management shell: the Jira top bar (search · + Create · gear) stays on all task pages. */
export default async function TasksLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, profile } = await requireActive();
  const [{ data: sp }, { data: ty }, { data: pe }] = await Promise.all([
    supabase.from('tm_spaces').select('id, key, name').is('archived_at', null).order('key'),
    supabase.from('tm_work_types').select('code, name, level').order('sort'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name'),
  ]);
  return (
    <div className="min-w-0">
      <TopBar
        spaces={(sp ?? []).map((s: any) => ({ v: s.id, l: `${s.key} · ${sys(s.name)}` }))}
        types={(ty ?? []).filter((t: any) => t.level >= 0).map((t: any) => ({ v: t.code, l: `${t.code} · ${sys(t.name)}` }))}
        people={(pe ?? []).map((p: any) => ({ v: p.id, l: [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email }))}
        admin={profile.role === 'admin'}
        me={user.id}
      />
      {children}
    </div>
  );
}
