import { CheckCircle2 } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty } from '@/components/ui';
import { Avatar } from '@/app/app/tasks/ui';
import Status from '@/components/Status';
import { requireAdmin, displayName, type Profile } from '@/lib/session';
import { fmtDateTime, ago } from '@/lib/format';
import { approve, reject } from '../actions';
import { tx } from '@/lib/tx';

const PROV: Record<string, string> = { get email() { return tx('Email'); }, google: 'Google', apple: 'Apple' };

export default async function Approvals() {
  const { supabase } = await requireAdmin();
  const [{ data: pending }, { data: decided }] = await Promise.all([
    supabase.from('profiles').select('*').eq('status', 'pending').eq('kind', 'staff').order('created_at'),
    supabase.from('profiles').select('*').in('status', ['active', 'rejected']).not('decided_at', 'is', null).order('decided_at', { ascending: false }).limit(15),
  ]);
  return (
    <div>
      <PageHead title={tx('Sign-up approvals')} kicker={tx('Admin · {a} people waiting', { a: pending?.length ?? 0 })} />
      <div className="space-y-3 p-4 sm:p-6">
        {(pending ?? []).length === 0 && (
          <div className="card"><Empty icon={CheckCircle2} title={tx('No pending sign-ups')} text={tx('New sign-ups land here; they cannot enter the system until you approve them.')} /></div>
        )}
        {(pending as Profile[] ?? []).map((p) => (
          <section key={p.id} className="card p-4">
            <div className="flex flex-wrap items-start gap-4">
              <Avatar name={displayName(p)} size={44} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold">{displayName(p)}</p>
                <p className="text-sm text-muted">{p.email} · {PROV[p.provider ?? 'email'] ?? p.provider} · {fmtDateTime(p.created_at)} ({ago(p.created_at)})</p>
                {p.note && <p className="mt-2 rounded-lg bg-canvas p-2 text-sm"><span className="text-muted">{tx('Note:')}{' '}</span>{p.note}</p>}
              </div>
            </div>
            <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto]">
              <form action={approve} className="grid gap-2 sm:grid-cols-5">
                <input type="hidden" name="id" value={p.id} />
                <input name="company" defaultValue={p.company ?? ''} placeholder={tx('Company')} className="input" />
                <input name="department" placeholder={tx('Department')} className="input" />
                <input name="title" placeholder={tx('Title / position')} className="input" />
                <select name="role" className="input"><option value="user">{tx('User')}</option><option value="manager">{tx('Manager')}</option><option value="admin">Admin</option></select>
                <button className="btn-gold">{tx('Approve')}</button>
              </form>
              <form action={reject} className="flex gap-2">
                <input type="hidden" name="id" value={p.id} />
                <input name="reason" placeholder={tx('Rejection reason (optional)')} className="input w-56" />
                <button className="btn-danger">{tx('Reject')}</button>
              </form>
            </div>
          </section>
        ))}

        <section className="card mt-6 p-4">
          <p className="kicker">{tx('Recent decisions')}</p>
          <div className="overflow-x-auto"><table className="tbl mt-2">
            <thead><tr><th>{tx('Person')}</th><th>{tx('E-mail')}</th><th>{tx('Decision')}</th><th>{tx('Role')}</th><th>{tx('Date')}</th></tr></thead>
            <tbody>{(decided as Profile[] ?? []).map((p) => (
              <tr key={p.id}><td>{displayName(p)}</td><td className="text-muted">{p.email}</td><td><Status s={p.status} /></td><td>{({ admin: tx('Admin'), manager: tx('Manager'), user: tx('User') } as Record<string, string>)[p.role] ?? p.role}</td><td className="text-muted">{fmtDateTime(p.decided_at)}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      </div>
    </div>
  );
}
