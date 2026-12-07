import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { ESCALATION } from '@/lib/notify';
import { saveRules } from './actions';

/** NCR bildirim kuralları: olay × kanal. Kişiler kendi tercihlerinde kanalı kapatabilir. */
export default async function Kurallar() {
  const { supabase } = await requireAdmin();
  const { data: rules } = await supabase.from('notify_rules').select('*').order('sort');
  const cron = !!process.env.CRON_SECRET, mail = !!process.env.RESEND_API_KEY, svc = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const vapid = !!(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY), inDom = process.env.INBOUND_EMAIL_DOMAIN, whs = !!process.env.RESEND_WEBHOOK_SECRET;
  const Box = ({ name, on, label }: { name: string; on: boolean; label: string }) => <input type="checkbox" name={name} defaultChecked={on} aria-label={label} className="h-5 w-5 accent-[rgb(var(--c-gold))]" />;
  return (
    <div>
      <PageHead title="Bildirim kuralları" kicker="NCR · tüm projeler · uygulama içi bildirim her zaman açık" />
      <div className="grid gap-4 p-4 md:p-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <form action={saveRules} className="card overflow-x-auto p-3">
          <table className="tbl min-w-[720px]">
            <thead><tr><th>Olay</th><th>Kime</th><th>Ne zaman</th><th className="text-center">E-posta</th><th className="text-center">Anlık</th><th className="text-center">Günlük özet</th></tr></thead>
            <tbody>{(rules ?? []).map((r) => (
              <tr key={r.event}><td>{r.label}</td><td className="text-[13px] text-muted">{r.recipients}</td><td className="text-[13px] text-muted">{r.timing}</td>
                <td className="text-center"><Box name={`${r.event}_email`} on={r.email} label={`${r.label} e-posta`} /></td>
                <td className="text-center"><Box name={`${r.event}_push`} on={r.push} label={`${r.label} anlık`} /></td>
                <td className="text-center"><Box name={`${r.event}_digest`} on={r.digest} label={`${r.label} günlük özet`} /></td></tr>))}</tbody>
          </table>
          {!rules?.length && <p className="p-3 text-[13px] text-warn">Kural tablosu boş: 0014 migration’ını çalıştırın.</p>}
          <div className="flex items-center justify-between gap-3 p-2"><p className="text-[12px] text-muted">Kritik NCR açılışı kişisel tercihten bağımsız e-postayla gider.</p><button className="btn-gold">Kaydet</button></div>
        </form>
        <div className="space-y-4">
          <section className="card p-4">
            <p className="kicker">Gecikme eskalasyonu</p>
            <ol className="mt-3 space-y-3">{ESCALATION.map((e, i) => <li key={i} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-warn text-[11px] font-bold text-warn">{i + 1}</span><span><span className="block text-[14px] font-semibold">{e.label}</span><span className="block text-[12px] text-muted">{e.to}</span></span></li>)}</ol>
            <p className="mt-3 border-t border-border pt-3 text-[12px] text-muted">Kritik NCR’da süreler yarıya iner (1 · 2 · 4 gün). Proje ekipleri departman adıyla bulunur: “Kalite”, “Proje yönetimi”.</p>
          </section>
          <section className="card space-y-1 p-4 text-[13px]">
            <p className="kicker mb-2">Zamanlanmış görev ve e-posta</p>
            <p className={cron ? 'text-ok' : 'text-warn'}>{cron ? '●' : '▲'} CRON_SECRET {cron ? 'tanımlı' : 'eksik: hatırlatma, eskalasyon ve özet çalışmaz'}</p>
            <p className={svc ? 'text-ok' : 'text-warn'}>{svc ? '●' : '▲'} SUPABASE_SERVICE_ROLE_KEY {svc ? 'tanımlı' : 'eksik'}</p>
            <p className={mail ? 'text-ok' : 'text-warn'}>{mail ? '●' : '▲'} RESEND_API_KEY {mail ? 'tanımlı' : 'eksik: e-posta gitmez, uygulama içi çalışır'}</p>
            <p className={vapid ? 'text-ok' : 'text-warn'}>{vapid ? '●' : '▲'} VAPID anahtarları {vapid ? 'tanımlı · anlık bildirim açık' : 'eksik: anlık bildirim gitmez (npx web-push generate-vapid-keys)'}</p>
            <p className={inDom && whs ? 'text-ok' : 'text-warn'}>{inDom && whs ? '●' : '▲'} E-posta yanıtı {inDom && whs ? `açık · ncr+…@${inDom} → /api/inbound/email` : 'kapalı: INBOUND_EMAIL_DOMAIN ve RESEND_WEBHOOK_SECRET gerekli'}</p>
            <p className="pt-1 text-muted">Görev saatte bir çalışır: termin hatırlatması (2 ve 1 gün kala), gecikme ve eskalasyon (09:00), lider 24 saatte okumazsa tüm ekibe, sessiz saatte bekleyen e-posta ve anlık bildirimler, günlük özet (08:30).</p>
          </section>
        </div>
      </div>
    </div>
  );
}
