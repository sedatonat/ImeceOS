import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { addAdminEmail, removeAdminEmail, setOrgApps } from '../actions';
import { APPS, orgApps } from '@/lib/apps-server';

export default async function Settings() {
  const { supabase } = await requireAdmin();
  const { data: admins } = await supabase.from('admin_emails').select('email').order('email');
  const on = await orgApps(supabase);
  const env = {
    service: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    resend: !!process.env.RESEND_API_KEY,
    site: process.env.NEXT_PUBLIC_SITE_URL || '—',
  };
  const Row = ({ ok, title, text }: { ok: boolean | null; title: string; text: string }) => (
    <li className="flex gap-3 py-2">
      <span className={ok === null ? 'text-muted' : ok ? 'text-ok' : 'text-warn'}>{ok === null ? '○' : ok ? '●' : '▲'}</span>
      <span><span className="font-medium">{title}</span><span className="block text-[12px] text-muted">{text}</span></span>
    </li>
  );
  return (
    <div>
      <PageHead title="Ayarlar" kicker="Admin" />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
        <form action={setOrgApps} className="card p-4 lg:col-span-2">
          <div className="flex items-baseline justify-between"><p className="kicker">Modüller · firma kurulumu</p><button className="btn-gold !py-1 text-[12px]">Kaydet</button></div>
          <p className="mt-1 text-[12px] text-muted">Firmanın kullanacağı modülleri seçin. Kapalı modül giriş ekranında görünmez ve sayfaları açılmaz; kayıtları silinmez.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {APPS.map((a) => (
              <label key={a.key} className="flex items-start gap-2 rounded-lg border border-border p-3 hover:border-gold/50">
                <input type="checkbox" name="app" value={a.key} defaultChecked={on.includes(a.key)} className="mt-1" />
                <span><span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 rounded-full" style={{ background: a.tone }} />{a.name}</span><span className="block text-[12px] text-muted">{a.desc}</span></span>
              </label>))}
          </div>
        </form>
        <section className="card p-4">
          <p className="kicker">Giriş yöntemleri</p>
          <ul className="mt-2 divide-y divide-border/60 text-sm">
            <Row ok title="E-posta ve şifre" text="Açık. Kayıtta e-posta doğrulaması istenir, sonra hesap admin onayına düşer." />
            <Row ok={null} title="Google ile giriş" text="Google Cloud’da OAuth istemcisi oluşturup Supabase › Authentication › Sign In / Providers › Google’a girin." />
            <Row ok={null} title="Apple ile giriş" text="Apple Developer’da Services ID ve anahtar oluşturup Supabase › Sign In / Providers › Apple’a girin." />
            <Row ok={false} title="Misafir girişi" text="Kapalı (kurul kararı). Hesapsız hiçbir sayfa açılmaz." />
          </ul>
        </section>
        <section className="card p-4">
          <p className="kicker">Sunucu ayarları</p>
          <ul className="mt-2 divide-y divide-border/60 text-sm">
            <Row ok={env.resend} title="Onay e-postaları (Resend)" text={env.resend ? 'Açık: onay ve ret e-postaları gider.' : 'Kapalı: onay yine çalışır, yalnız kullanıcıya e-posta gitmez. RESEND_API_KEY ekleyin.'} />
            <Row ok={env.service} title="Sunucu anahtarı" text={env.service ? 'Tanımlı.' : 'Tanımlı değil; şu an gerekmiyor (onaylar admin oturumuyla yapılır).'} />
            <Row ok title="Site adresi" text={env.site} />
          </ul>
        </section>
        <section className="card p-4 lg:col-span-2">
          <p className="kicker">Otomatik admin e-postaları</p>
          <p className="mt-1 text-[12px] text-muted">Bu adreslerle kayıt olan hesap onay beklemeden admin olarak açılır.</p>
          <ul className="mt-3 divide-y divide-border/60 text-sm">
            {(admins ?? []).map((a) => (
              <li key={a.email} className="flex items-center justify-between py-2"><span>{a.email}</span>
                <form action={removeAdminEmail}><input type="hidden" name="email" value={a.email} /><button className="text-[12px] text-danger">Kaldır</button></form></li>
            ))}
          </ul>
          <form action={addAdminEmail} className="mt-3 flex gap-2"><input name="email" placeholder="ornek@firma.com" className="input w-72" /><button className="btn-ghost">+ Ekle</button></form>
        </section>
      </div>
    </div>
  );
}
