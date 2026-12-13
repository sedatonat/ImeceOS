import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { PREF_CATS } from '@/lib/notify';
import { savePrefs, removePushById } from '../../notifications/actions';
import PushToggle from './PushToggle';
import { inboundReady } from '@/lib/inbound';

/** Kişisel bildirim tercihleri. Uygulama içi kapatılamaz; kritik NCR açılışı her zaman e-postayla gider. */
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
      <PageHead title="Bildirim tercihlerim" kicker={`${profile.email} · sadece sizin için`}>
        <Link href="/app/notifications" className="btn-ghost">Bildirimler</Link>
      </PageHead>
      <form action={savePrefs} className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
        <section className="card p-4">
          <div className="grid grid-cols-[1fr_64px_64px_64px] items-end gap-1 pb-2 text-center text-[11px] text-muted"><span /><span>Uygulama</span><span>E-posta</span><span>Anlık</span></div>
          {PREF_CATS.map((c) => (
            <div key={c.key} className="grid grid-cols-[1fr_64px_64px_64px] items-center gap-1 border-t border-border/60 py-3">
              <span><span className="block text-[14px] font-semibold">{c.label}</span><span className="block text-[12px] text-muted">{c.desc}</span></span>
              <span className="flex justify-center"><input type="checkbox" checked disabled aria-label={`${c.label} · uygulama içi (kapatılamaz)`} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /></span>
              <span className="flex justify-center"><input type="checkbox" name={`${c.key}_email`} defaultChecked={p(c.key, 'email', c.email)} aria-label={`${c.label} · e-posta`} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /></span>
              <span className="flex justify-center"><input type="checkbox" name={`${c.key}_push`} defaultChecked={p(c.key, 'push', c.push)} aria-label={`${c.label} · anlık bildirim`} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /></span>
            </div>))}
          <p className="pt-2 text-[12px] text-muted">“Anlık” telefon ve masaüstü bildirimidir; aşağıdan her cihazda bir kez açılır. Kritik NCR ataması tercihten bağımsız gider.{reply ? ' NCR e-postalarını yanıtlarsanız yanıtınız (ve ekleri) NCR sohbetine sizin adınızla düşer.' : ''}</p>
        </section>
        <section className="card space-y-3 p-4">
          <PushToggle />
          {!!devs?.length && <div className="text-[13px]"><p className="pb-1 text-[12px] text-muted">Kayıtlı cihazlarım · {devs.length}</p>
            {devs.map((d) => <div key={d.id} className="flex items-center gap-2 border-t border-border/60 py-2"><span className="flex-1">{d.label || 'Cihaz'}<span className="block text-[11px] text-muted">eklendi {new Date(d.created_at).toLocaleDateString('tr-TR')}{d.last_ok_at ? ` · son gönderim ${new Date(d.last_ok_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}` : ''}</span></span><button formAction={removePushById} name="id" value={d.id} className="btn-ghost h-9 min-h-0 px-3 text-[12px]">Kaldır</button></div>)}
          </div>}
        </section>
        <section className="card space-y-3 p-4">
          <label className="flex items-center gap-3 text-[14px]"><input type="checkbox" name="quiet_on" defaultChecked={st?.quiet_on ?? true} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /><span className="flex-1"><span className="block font-semibold">Sessiz saatler</span><span className="block text-[12px] text-muted">Bu aralıkta e-posta ve anlık bildirim bekletilir, sabah gönderilir. Kritik NCR hariç.</span></span></label>
          <div className="flex items-center gap-2 ps-8 text-[13px]"><input type="time" name="quiet_from" defaultValue={(st?.quiet_from ?? '22:00').slice(0, 5)} aria-label="Başlangıç" className="input h-9 w-28 py-1" /> – <input type="time" name="quiet_to" defaultValue={(st?.quiet_to ?? '07:00').slice(0, 5)} aria-label="Bitiş" className="input h-9 w-28 py-1" /></div>
          <label className="flex items-center gap-3 border-t border-border pt-3 text-[14px]"><input type="checkbox" name="digest_on" defaultChecked={st?.digest_on ?? true} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /><span><span className="block font-semibold">Günlük özet e-postası</span><span className="block text-[12px] text-muted">İş günleri 08:30 · sizde bekleyenler, bugün termini dolanlar, gecikenler</span></span></label>
        </section>
        <button className="btn-gold">Kaydet</button>
      </form>
    </div>
  );
}
