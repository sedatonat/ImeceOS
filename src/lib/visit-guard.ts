import { createClient } from '@/lib/supabase/server';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Record numbers and codes in addresses are folded so that pages add up. */
export const foldPath = (p: string) => p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id').replace(/\/\d+(?=\/|$)/g, '/:id').replace(/^\/q\/.+/, '/q/:code');

/** True when the request is a real outside visit: not a robot, and not signed-in staff (read-only accounts count as visitors). */
export async function countable(request: Request): Promise<boolean> {
  if (/bot|crawl|spider|slurp|preview|headless|lighthouse|monitor/i.test(request.headers.get('user-agent') ?? '')) return false;
  const session = createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return true;
  const { data: profile } = await session.from('profiles').select('read_only').eq('id', user.id).maybeSingle();
  return !!profile?.read_only;
}
