import { dbMessage } from '@/lib/db-message';
import { tx, L, uiLocale } from '@/lib/tx';
import Link from 'next/link';
import { ShieldAlert, AtSign, Clock, ArrowUp, CheckCircle2, Users, MessageSquare, Layers } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDateTime, ago } from '@/lib/format';
import { markRead, dismissAll } from './actions';

const ICON: Record<string, any> = { assigned: ShieldAlert, pending: ShieldAlert, approval: CheckCircle2, mention: AtSign, due: Clock, overdue: ArrowUp, entry: MessageSquare, stage: Layers, closed: CheckCircle2 };
const F = L<[string, string, string[] | null][]>([['tum', 'All', null], ['bende', 'Waiting on me', ['assigned', 'pending', 'approval', 'due', 'overdue']], ['bahs', 'Mentions', ['mention']], ['okunmamis', 'Unread', null]]);

/** Notification centre: the same list on all devices; full screen on phones, centred on desktop. */
export default async function Bildirimler({ searchParams }: { searchParams: { f?: string } }) {
  const { supabase, user } = await requireActive();
  const f = F.find(([k]) => k === searchParams.f) ?? F[0];
  let q: any = supabase.from('notifications').select('*').eq('user_id', user.id).is('dismissed_at', null).order('created_at', { ascending: false }).limit(200);
  if (f[2]) q = q.in('event', f[2]);
  if (f[0] === 'okunmamis') q = q.is('read_at', null);
  const [{ data: rows }, { count: unread }] = await Promise.all([q, supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('read_at', null)]);
  const day = (d: string) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const today = day(new Date().toISOString()), yest = day(new Date(Date.now() - 86400000).toISOString());
  const groups: string[] = Array.from(new Set<string>((rows ?? []).map((r: any) => day(r.created_at))));
  return (
    <div>
      <PageHead title={tx('Notifications')} kicker={tx('{n} unread', { n: unread ?? 0 })}>
        <form action={markRead}><button className="btn-ghost">{tx('Mark all as read')}</button></form>
        <form action={dismissAll}><button className="btn-ghost">{tx('Dismiss all')}</button></form>
        <Link href="/app/account/notifications" className="btn-ghost">{tx('My preferences')}</Link>
      </PageHead>
      <div className="mx-auto max-w-3xl">
        <div className="flex gap-1.5 overflow-x-auto border-b border-border px-4 py-3">
          {F.map(([k, l]) => <Link key={k} href={`?f=${k}`} className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] ${f[0] === k ? 'bg-ink text-canvas' : 'bg-surface-2 hover:bg-border'}`}>{l}</Link>)}
        </div>
        {groups.map((g) => (
          <section key={g}>
            <p className="kicker px-4 pb-1 pt-4">{g === today ? tx('Today') : g === yest ? tx('Yesterday') : new Date(g).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long' })}</p>
            {(rows ?? []).filter((r: any) => day(r.created_at) === g).map((r: any) => {
              const Ic = ICON[r.event] ?? ShieldAlert;
              const col = r.critical ? 'text-danger' : r.event === 'mention' ? 'text-gold' : ['due', 'overdue'].includes(r.event) ? 'text-warn' : r.event === 'closed' ? 'text-ok' : 'text-muted';
              return (
                <div key={r.id} className={`relative flex gap-3 border-b border-border/60 px-4 py-3 ${r.read_at ? '' : 'bg-surface'}`}>
                  {!r.read_at && <span aria-label={tx('unread')} className="absolute start-1.5 top-6 h-2 w-2 rounded-full bg-gold" />}
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 ${col}`}><Ic size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2"><a href={`/app/notifications/open/${r.id}`} className={`text-[14px] hover:text-gold ${r.read_at ? '' : 'font-semibold'}`}>{dbMessage(r.title)}</a><span className="shrink-0 text-[11px] text-muted" title={fmtDateTime(r.created_at)}>{ago(r.created_at)}</span></div>
                    {r.body && <p className="mt-0.5 text-[13px] text-muted">{dbMessage(r.body)}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <a href={`/app/notifications/open/${r.id}`} className="btn-gold h-8 px-3 py-0 text-[13px]">{tx('Open item')}</a>
                      {r.ncr_id && ['pending', 'due', 'overdue'].includes(r.event) && <a href={`/app/site/ncr/${r.ncr_id}?sekme=genel`} className="btn-ghost h-8 px-3 py-0 text-[13px]">{tx('Evidence / action')}</a>}
                      {r.ncr_id && r.event === 'mention' && <a href={`/app/site/ncr/${r.ncr_id}?sekme=sohbet`} className="btn-ghost h-8 px-3 py-0 text-[13px]">{tx('Reply to notification')}</a>}
                      {!r.read_at && <form action={markRead}><input type="hidden" name="id" value={r.id} /><button className="h-8 px-2 text-[12px] text-muted hover:text-ink">{tx('Read')}</button></form>}
                    </div>
                  </div>
                </div>);
            })}
          </section>))}
        {!rows?.length && <div className="px-4 py-16 text-center text-sm text-muted"><Users className="mx-auto mb-2 opacity-60" size={22} />{tx('No notifications in this filter.')}</div>}
      </div>
    </div>
  );
}
