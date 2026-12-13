import type { SupabaseClient } from '@supabase/supabase-js';

export type Loc = { id: string; project_id: string; parent_id: string | null; code: string; name: string; kind: string; qr_token: string };

/** Parent chain of the location (Block › Floor › Room) and the nearest current floor plan. */
export async function locContext(s: SupabaseClient, locId: string) {
  const { data: me } = await s.from('site_locations').select('*').eq('id', locId).maybeSingle<Loc>();
  if (!me) return null;
  const { data: all } = await s.from('site_locations').select('id, project_id, parent_id, code, name, kind, qr_token').eq('project_id', me.project_id);
  const byId = new Map((all ?? []).map((l: Loc) => [l.id, l]));
  const chain: Loc[] = [];
  for (let cur: Loc | undefined = me, i = 0; cur && i < 10; cur = cur.parent_id ? byId.get(cur.parent_id) : undefined, i++) chain.unshift(cur);
  const kids = (all ?? []).filter((l: Loc) => l.parent_id === me.id);
  const { data: plans } = await s.from('site_plans').select('id, title, rev, storage_path, location_id').in('location_id', chain.map((c) => c.id)).eq('is_current', true);
  const plan = [...chain].reverse().map((c) => (plans ?? []).find((p) => p.location_id === c.id)).find(Boolean) ?? null;
  return { me, chain, kids, plan, path: chain.map((c) => c.name).join(' › ') };
}

export async function signed(s: SupabaseClient, paths: string[]) {
  const uniq = Array.from(new Set(paths.filter(Boolean)));
  if (!uniq.length) return {} as Record<string, string>;
  const { data } = await s.storage.from('attachments').createSignedUrls(uniq, 3600);
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl])) as Record<string, string>;
}
