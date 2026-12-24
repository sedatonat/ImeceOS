import { tx, uiLocale } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { PREF_CATS } from '@/lib/notify';
import { savePrefs, removePushById } from '../../notifications/actions';
import PushToggle from './PushToggle';
import { inboundReady } from '@/lib/inbound';
import ActionButton from '@/components/ActionButton';

/** Personal notification preferences. In-app cannot be turned off; the opening of a critical NCR is always e-mailed. */
export default async function Tercihler() {
  const { supabase, user, profile } = await requireActive();
  const [{ data: prefs }, { data: st }, { data: devs }] = await Promise.all([
    supabase.from('notify_prefs').select('*').eq('user_id', user.id),
    supabase.from('notify_settings').select('*').eq('user_id', user.id).maybeSingle(),
    supabase.from('push_subscriptions').select('id, label, created_at, last_ok_at').eq('user_id', user.id).order('created_at', { ascending: false }),
  ]);
  const reply = inboundReady();
  const p = (k: string, ch: 'email' | 'push', d: boolean) => prefs?.find((x) => x.category === k)?.[ch] ?? d;
  return (
    <div>
      <PageHead title={tx('My notification preferences')} kicker={`${profile.email} · ${tx('for you only')}`}>
        <Link href="/app/notifications" className="btn-ghost">{tx('Notifications')}</Link>
      </PageHead>
      <form action={savePrefs} className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
        <section className="card p-4">
          <div className="grid grid-cols-[1fr_64px_64px_64px] items-end gap-1 pb-2 text-center text-[11px] text-muted"><span /><span>{tx('App')}</span><span>{tx('E-mail')}</span><span>{tx('Push')}</span></div>
          {PREF_CATS.map((c) => (
            <div key={c.key} className="grid grid-cols-[1fr_64px_64px_64px] items-center gap-1 border-t border-border/60 py-3">
              <span><span className="block text-[14px] font-semibold">{c.label}</span><span className="block text-[12px] text-muted">{c.desc}</span></span>
              <span className="flex justify-center"><input type="checkbox" checked disabled aria-label={`${c.label} · ${tx('in app (cannot be turned off)')}`} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /></span>
              <span className="flex justify-center"><input type="checkbox" name={`${c.key}_email`} defaultChecked={p(c.key, 'email', c.email)} aria-label={`${c.label} · ${tx('e-mail')}`} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /></span>
              <span className="flex justify-center"><input type="checkbox" name={`${c.key}_push`} defaultChecked={p(c.key, 'push', c.push)} aria-label={`${c.label} · ${tx('push notification')}`} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /></span>
            </div>))}
          <p className="pt-2 text-[12px] text-muted">{tx('“Push” means phone and desktop notifications; turn it on once per device below. A critical NCR assignment is sent regardless of preferences.')}{reply ? ' ' + tx('If you reply to NCR e-mails, your reply (and attachments) goes into the NCR chat under your name.') : ''}</p>
        </section>
        <section className="card space-y-3 p-4">
          <PushToggle />
          {!!devs?.length && <div className="text-[13px]"><p className="pb-1 text-[12px] text-muted">{tx('My registered devices')} · {devs.length}</p>
            {devs.map((d) => <div key={d.id} className="flex items-center gap-2 border-t border-border/60 py-2"><span className="flex-1">{d.label || tx('Device')}<span className="block text-[11px] text-muted">{tx('added')} {new Date(d.created_at).toLocaleDateString(uiLocale())}{d.last_ok_at ? ` · ${tx('last sent')} ${new Date(d.last_ok_at).toLocaleString(uiLocale(), { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}` : ''}</span></span><ActionButton formAction={removePushById} name="id" value={d.id} className="btn-ghost h-9 min-h-0 px-3 text-[12px]">{tx('Remove')}</ActionButton></div>)}
          </div>}
        </section>
        <section className="card space-y-3 p-4">
          <label className="flex items-center gap-3 text-[14px]"><input type="checkbox" name="quiet_on" defaultChecked={st?.quiet_on ?? true} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /><span className="flex-1"><span className="block font-semibold">{tx('Quiet hours')}</span><span className="block text-[12px] text-muted">{tx('During this window e-mail and push notifications are held and sent in the morning. Critical NCRs excluded.')}</span></span></label>
          <div className="flex items-center gap-2 ps-8 text-[13px]"><input type="time" name="quiet_from" defaultValue={(st?.quiet_from ?? '22:00').slice(0, 5)} aria-label={tx('Start')} className="input h-9 w-28 py-1" /> – <input type="time" name="quiet_to" defaultValue={(st?.quiet_to ?? '07:00').slice(0, 5)} aria-label={tx('Finish')} className="input h-9 w-28 py-1" /></div>
          <label className="flex items-center gap-3 border-t border-border pt-3 text-[14px]"><input type="checkbox" name="digest_on" defaultChecked={st?.digest_on ?? true} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /><span><span className="block font-semibold">{tx('Daily digest e-mail')}</span><span className="block text-[12px] text-muted">{tx('Working days 08:30 · items waiting on you, due today, overdue')}</span></span></label>
        </section>
        <button className="btn-gold">{tx('Save')}</button>
      </form>
    </div>
  );
}
