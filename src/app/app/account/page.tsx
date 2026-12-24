import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { Avatar } from '../tasks/ui';
import { requireActive, displayName } from '@/lib/session';
import { fmtDateTime, fmtDay } from '@/lib/format';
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
  const rl = (k?: string | null) => (k ? ROLES.find(([a]) => a === k)?.[1] ?? k : tx('All my roles'));
  return (
    <div>
      <div className="antet bg-canvas flex flex-wrap items-center gap-4 border-b border-border px-4 py-6 sm:px-6">
        <Avatar name={displayName(profile)} size={56} />
        <div className="min-w-0"><p className="kicker">{tx('My account')}</p><h1 className="tracking-[-0.01em] text-[22px] font-semibold leading-tight">{displayName(profile)}</h1><p className="text-[13px] text-muted">{profile.email} · {[profile.company, profile.department].filter(Boolean).join(' · ') || tx('no company entered')}</p></div>
        <span className="flex-1" /><Link href="/app/account/notifications" className="btn-ghost">{tx('Notification preferences')}</Link>
      </div>
      <div className="mx-auto grid max-w-5xl gap-4 p-4 sm:grid-cols-2 sm:p-6">
        <section className="card p-4 text-sm">
          <p className="text-[14px] font-semibold">{tx('Your account details')}</p>
          <dl className="mt-3 grid grid-cols-[130px_1fr] gap-x-3 gap-y-2 [&>div]:contents">
            <div><dt className="text-muted">{tx('E-mail')}</dt><dd>{profile.email}</dd></div>
            <div><dt className="text-muted">{tx('Sign-in method')}</dt><dd>{profile.provider}</dd></div>
            <div><dt className="text-muted">{tx('Account role')}</dt><dd>{({ admin: 'Admin', manager: tx('Manager'), user: tx('User') } as any)[profile.role] ?? profile.role}</dd></div>
            <div><dt className="text-muted">{tx('Company / department')}</dt><dd>{[profile.company, profile.department].filter(Boolean).join(' · ') || '—'}</dd></div>
            <div><dt className="text-muted">{tx('Approval date')}</dt><dd>{fmtDateTime(profile.decided_at)}</dd></div>
          </dl>
        </section>
        <section className="card p-4">
          <p className="text-[14px] font-semibold">{tx('Password')}</p>
          <PasswordForm />
        </section>
        <section className="card p-4 text-sm">
          <p className="text-[14px] font-semibold">{tx('My access roles')}</p>
          <div className="mt-2 flex flex-wrap gap-1">{(myRoles ?? []).map((r) => <span key={r.role_name} className="pill border-gold/50 text-gold">{rl(r.role_name)}</span>)}{!myRoles?.length && <span className="text-muted">{tx('No approval role assigned.')}</span>}</div>
        </section>
        <section className="card p-4 text-sm">
          <p className="text-[14px] font-semibold">{tx('Delegations')}</p><p className="text-[12px] text-muted">{tx('Someone else approves for you while you are on leave')}</p>
          <ul className="mt-2 space-y-1">{(dels ?? []).map((d) => <li key={d.id} className="flex gap-2"><span className="flex-1">{d.from_user === user.id ? `${tx('Me')} → ${who(d.to_user)}` : `${who(d.from_user)} → ${tx('Me')}`} · {rl(d.role_name)} · {fmtDay(d.start_date)} – {fmtDay(d.end_date)}</span>{d.from_user === user.id && <form action={removeDelegation}><input type="hidden" name="id" value={d.id} /><button className="text-[12px] text-danger">{tx('Remove')}</button></form>}</li>)}</ul>
          <form action={addDelegation} className="mt-3 grid gap-2">
            <select name="to_user" required className="input"><option value="">{tx('Choose a delegate')}</option>{(people ?? []).filter((p) => p.id !== user.id).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select>
            <select name="role_name" className="input"><option value="">{tx('All my roles')}</option>{(myRoles ?? []).map((r) => <option key={r.role_name} value={r.role_name}>{rl(r.role_name)}</option>)}</select>
            <div className="grid grid-cols-2 gap-2"><DateField name="start_date" className="input" /><DateField name="end_date" required className="input" /></div>
            <input name="reason" placeholder={tx('Reason (leave, site duty…)')} className="input" />
            <button className="btn-gold">{tx('Delegate')}</button>
          </form>
        </section>
      </div>
    </div>
  );
}
