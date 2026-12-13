import Link from 'next/link';
import { ShieldAlert, AtSign, Clock, ArrowUp, CheckCircle2, Users, MessageSquare, Layers } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDateTime, ago } from '@/lib/format';
import { markRead } from './actions';

const ICON: Record<string, any> = { assigned: ShieldAlert, pending: ShieldAlert, approval: CheckCircle2, mention: AtSign, due: Clock, overdue: ArrowUp, entry: MessageSquare, stage: Layers, closed: CheckCircle2 };
const F: [string, string, string[] | null][] = [['tum', 'Tümü', null], ['bende', 'Bende bekleyen', ['assigned', 'pending', 'approval', 'due', 'overdue']], ['bahs', 'Bahsedilen', ['mention']], ['okunmamis', 'Okunmamış', null]];

/** Bildirim merkezi: tüm cihazlarda aynı liste; telefonda tam ekran, masaüstünde ortalı. */
export default async function Bildirimler({ searchParams }: { searchParams: { f?: string } }) {
  const { supabase, user } = await requireActive();
  const f = F.find(([k]) => k === searchParams.f) ?? F[0];
  let q: any = supabase.from('notifications').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(200);
  if (f[2]) q = q.in('event', f[2]);
  if (f[0] === 'okunmamis') q = q.is('read_at', null);
  const [{ data: rows }, { count: unread }] = await Promise.all([q, supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('read_at', null)]);
  const day = (d: string) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const today = day(new Date().toISOString()), yest = day(new Date(Date.now() - 86400000).toISOString());
  const groups: string[] = Array.from(new Set<string>((rows ?? []).map((r: any) => day(r.created_at))));
  return (
    <div>
      <PageHead title="Bildirimler" kicker={`${unread ?? 0} okunmamış`}>
        <form action={markRead}><button className="btn-ghost">Tümünü okundu say</button></form>
        <Link href="/app/account/notifications" className="btn-ghost">Tercihlerim</Link>
      </PageHead>
      <div className="mx-auto max-w-3xl">
        <div className="flex gap-1.5 overflow-x-auto border-b border-border px-4 py-3">
          {F.map(([k, l]) => <Link key={k} href={`?f=${k}`} className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] ${f[0] === k ? 'bg-ink text-canvas' : 'bg-surface-2 hover:bg-border'}`}>{l}</Link>)}
        </div>
        {groups.map((g) => (
          <section key={g}>
            <p className="kicker px-4 pb-1 pt-4">{g === today ? 'Bugün' : g === yest ? 'Dün' : new Date(g).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}</p>
            {(rows ?? []).filter((r: any) => day(r.created_at) === g).map((r: any) => {
              const Ic = ICON[r.event] ?? ShieldAlert;
              const col = r.critical ? 'text-danger' : r.event === 'mention' ? 'text-gold' : ['due', 'overdue'].includes(r.event) ? 'text-warn' : r.event === 'closed' ? 'text-ok' : 'text-muted';
              return (
                <div key={r.id} className={`relative flex gap-3 border-b border-border/60 px-4 py-3 ${r.read_at ? '' : 'bg-surface'}`}>
                  {!r.read_at && <span aria-label="okunmamış" className="absolute start-1.5 top-6 h-2 w-2 rounded-full bg-gold" />}
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 ${col}`}><Ic size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2"><a href={`/app/notifications/open/${r.id}`} className={`text-[14px] hover:text-gold ${r.read_at ? '' : 'font-semibold'}`}>{r.title}</a><span className="shrink-0 text-[11px] text-muted" title={fmtDateTime(r.created_at)}>{ago(r.created_at)}</span></div>
                    {r.body && <p className="mt-0.5 text-[13px] text-muted">{r.body}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <a href={`/app/notifications/open/${r.id}`} className="btn-gold h-8 px-3 py-0 text-[13px]">Aç</a>
                      {r.ncr_id && ['pending', 'due', 'overdue'].includes(r.event) && <a href={`/app/site/ncr/${r.ncr_id}?sekme=genel`} className="btn-ghost h-8 px-3 py-0 text-[13px]">Kanıt / işlem</a>}
                      {r.ncr_id && r.event === 'mention' && <a href={`/app/site/ncr/${r.ncr_id}?sekme=sohbet`} className="btn-ghost h-8 px-3 py-0 text-[13px]">Yanıtla</a>}
                      {!r.read_at && <form action={markRead}><input type="hidden" name="id" value={r.id} /><button className="h-8 px-2 text-[12px] text-muted hover:text-ink">Okundu</button></form>}
                    </div>
                  </div>
                </div>);
            })}
          </section>))}
        {!rows?.length && <div className="px-4 py-16 text-center text-sm text-muted"><Users className="mx-auto mb-2 opacity-60" size={22} />Bu süzgeçte bildirim yok.</div>}
      </div>
    </div>
  );
}
