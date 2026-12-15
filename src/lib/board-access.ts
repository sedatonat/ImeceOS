import type { SupabaseClient } from '@supabase/supabase-js';
import { shellData } from './shell-data';

/**
 * Dashboard levels: 1) Top Management all projects · 2) Project manager own project · 3) Procurement manager own department.
 * This only decides which dashboard opens; the data itself is protected by RLS.
 */
const TOP = ['top_management', 'general_manager'];
const DEPT = ['procurement_manager', 'materials_manager'];

export async function boardAccess(s: SupabaseClient, userId: string, admin: boolean) {
  const d = await shellData(s);
  const { data } = d?.uid === userId ? { data: d.user_roles } : await s.from('user_roles').select('role_name, project_id').eq('user_id', userId);
  const rows = (data ?? []) as { role_name: string; project_id: string | null }[];
  const top = admin || rows.some((r) => TOP.includes(r.role_name));
  const of = (roles: string[], projectId: string) => rows.some((r) => roles.includes(r.role_name) && (!r.project_id || r.project_id === projectId));
  return {
    top,
    project: (projectId: string) => top || of(['project_manager'], projectId),
    procurement: (projectId: string) => top || of(['project_manager', ...DEPT], projectId),
    /** Dashboard to open at sign-in; null if none (module screen). A role without a project is not redirected. */
    home: (() => {
      if (rows.some((r) => r.role_name === 'top_management')) return '/app/management';
      const pm = rows.find((r) => r.role_name === 'project_manager' && r.project_id);
      if (pm) return `/app/management/${pm.project_id}`;
      const dm = rows.find((r) => r.role_name === 'procurement_manager' && r.project_id);
      return dm ? `/app/management/${dm.project_id}/purchasing` : null;
    })(),
  };
}
