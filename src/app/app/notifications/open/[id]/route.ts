import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** On notification click: mark as read, go to the related page. */
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  const origin = new URL(req.url).origin;
  if (!user) return NextResponse.redirect(`${origin}/`);
  const { data: n } = await s.from('notifications').select('link, subject').eq('id', params.id).eq('user_id', user.id).maybeSingle();
  const q = s.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null);
  await (n?.subject ? q.eq('subject', n.subject) : q.eq('id', params.id)); // the older notices of the same task are read with it
  const to = n?.link && n.link.startsWith('/') && !n.link.startsWith('//') ? n.link : '/app/notifications';
  return NextResponse.redirect(`${origin}${to}`);
}
