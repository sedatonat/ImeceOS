import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { addAdminEmail, removeAdminEmail } from '../actions';
import Link from 'next/link';

export default async function Settings() {
  const { supabase } = await requireAdmin();
  const { data: admins } = await supabase.from('admin_emails').select('email').order('email');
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
        <section className="card p-4 lg:col-span-2">
          <p className="kicker">Modüller</p>
          <p className="mt-1 text-[12px] text-muted">Modüller artık kuruluş başına açılıp kapatılıyor. <Link href="/kurulus/moduller" className="text-gold hover:underline">Kuruluş › Modüller →</Link></p>
        </section>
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
