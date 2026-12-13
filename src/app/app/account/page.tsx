import DateField from '@/components/DateField';
import Link from 'next/link';
import { Avatar } from '../tasks/ui';
import { requireActive, displayName } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import PasswordForm from './PasswordForm';
import { ROLES } from '@/lib/master';
import { addDelegation, removeDelegation } from '@/app/admin/roles/actions';

export default async function Account() {
  const { profile, supabase, user } = await requireActive();
  const [{ data: myRoles }, { data: dels }, { data: people }] = await Promise.all([
    supabase.from('user_roles').select('role_name').eq('user_id', user.id),
    supabase.from('delegations').select('*').or(`from_user.eq.${user.id},to_user.eq.${user.id}`).order('end_date', { ascending: false }),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
  ]);
  const who = (id: string) => { const p = people?.find((x) => x.id === id); return p ? displayName(p) : '?'; };
  const rl = (k?: string | null) => (k ? ROLES.find(([a]) => a === k)?.[1] ?? k : 'Tüm rollerim');
  return (
    <div>
      <div className="antet bg-canvas flex flex-wrap items-center gap-4 border-b border-border px-4 py-6 sm:px-6">
        <Avatar name={displayName(profile)} size={56} />
        <div className="min-w-0"><p className="kicker">Hesabım</p><h1 className="tracking-[-0.01em] text-[22px] font-semibold leading-tight">{displayName(profile)}</h1><p className="text-[13px] text-muted">{profile.email} · {[profile.company, profile.department].filter(Boolean).join(' · ') || 'firma girilmemiş'}</p></div>
        <span className="flex-1" /><Link href="/app/account/notifications" className="btn-ghost">Bildirim tercihleri</Link>
      </div>
      <div className="mx-auto grid max-w-5xl gap-4 p-4 sm:grid-cols-2 sm:p-6">
        <section className="card p-4 text-sm">
          <p className="text-[14px] font-semibold">Bilgiler</p>
          <dl className="mt-3 grid grid-cols-[130px_1fr] gap-x-3 gap-y-2 [&>div]:contents">
            <div><dt className="text-muted">E-posta</dt><dd>{profile.email}</dd></div>
            <div><dt className="text-muted">Giriş yöntemi</dt><dd>{profile.provider}</dd></div>
            <div><dt className="text-muted">Hesap rolü</dt><dd>{({ admin: 'Admin', manager: 'Yönetici', user: 'Kullanıcı' } as any)[profile.role] ?? profile.role}</dd></div>
            <div><dt className="text-muted">Firma / departman</dt><dd>{[profile.company, profile.department].filter(Boolean).join(' · ') || '—'}</dd></div>
            <div><dt className="text-muted">Onay tarihi</dt><dd>{fmtDateTime(profile.decided_at)}</dd></div>
          </dl>
        </section>
        <section className="card p-4">
          <p className="text-[14px] font-semibold">Şifre</p>
          <PasswordForm />
        </section>
        <section className="card p-4 text-sm">
          <p className="text-[14px] font-semibold">Erişim rollerim</p>
          <div className="mt-2 flex flex-wrap gap-1">{(myRoles ?? []).map((r) => <span key={r.role_name} className="pill border-gold/50 text-gold">{rl(r.role_name)}</span>)}{!myRoles?.length && <span className="text-muted">Atanmış onay rolü yok.</span>}</div>
        </section>
        <section className="card p-4 text-sm">
          <p className="text-[14px] font-semibold">Vekâletler</p><p className="text-[12px] text-muted">İzindeyken onaylarınızı başkası verir</p>
          <ul className="mt-2 space-y-1">{(dels ?? []).map((d) => <li key={d.id} className="flex gap-2"><span className="flex-1">{d.from_user === user.id ? `Ben → ${who(d.to_user)}` : `${who(d.from_user)} → Ben`} · {rl(d.role_name)} · {d.start_date} – {d.end_date}</span>{d.from_user === user.id && <form action={removeDelegation}><input type="hidden" name="id" value={d.id} /><button className="text-[12px] text-danger">Kaldır</button></form>}</li>)}</ul>
          <form action={addDelegation} className="mt-3 grid gap-2">
            <select name="to_user" required className="input"><option value="">Vekil seçin</option>{(people ?? []).filter((p) => p.id !== user.id).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select>
            <select name="role_name" className="input"><option value="">Tüm rollerim</option>{(myRoles ?? []).map((r) => <option key={r.role_name} value={r.role_name}>{rl(r.role_name)}</option>)}</select>
            <div className="grid grid-cols-2 gap-2"><DateField name="start_date" className="input" /><DateField name="end_date" required className="input" /></div>
            <input name="reason" placeholder="Gerekçe (izin, saha görevi…)" className="input" />
            <button className="btn-gold">Vekâlet ver</button>
          </form>
        </section>
      </div>
    </div>
  );
}
