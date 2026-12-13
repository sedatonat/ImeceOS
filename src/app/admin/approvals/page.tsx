import { CheckCircle2 } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty } from '@/components/ui';
import { Avatar } from '@/app/app/tasks/ui';
import Status from '@/components/Status';
import { requireAdmin, displayName, type Profile } from '@/lib/session';
import { fmtDateTime, ago } from '@/lib/format';
import { approve, reject } from '../actions';

const PROV: Record<string, string> = { email: 'E-posta', google: 'Google', apple: 'Apple' };

export default async function Approvals() {
  const { supabase } = await requireAdmin();
  const [{ data: pending }, { data: decided }] = await Promise.all([
    supabase.from('profiles').select('*').eq('status', 'pending').order('created_at'),
    supabase.from('profiles').select('*').in('status', ['active', 'rejected']).not('decided_at', 'is', null).order('decided_at', { ascending: false }).limit(15),
  ]);
  return (
    <div>
      <PageHead title="Kayıt onayları" kicker={`Admin · ${pending?.length ?? 0} kişi bekliyor`} />
      <div className="space-y-3 p-4 sm:p-6">
        {(pending ?? []).length === 0 && (
          <div className="card"><Empty icon={CheckCircle2} title="Bekleyen kayıt yok" text="Yeni kayıtlar buraya düşer; onaylayana kadar sisteme giremezler." /></div>
        )}
        {(pending as Profile[] ?? []).map((p) => (
          <section key={p.id} className="card p-4">
            <div className="flex flex-wrap items-start gap-4">
              <Avatar name={displayName(p)} size={44} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold">{displayName(p)}</p>
                <p className="text-sm text-muted">{p.email} · {PROV[p.provider ?? 'email'] ?? p.provider} · {fmtDateTime(p.created_at)} ({ago(p.created_at)})</p>
                {p.note && <p className="mt-2 rounded-lg bg-canvas p-2 text-sm"><span className="text-muted">Not: </span>{p.note}</p>}
              </div>
            </div>
            <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto]">
              <form action={approve} className="grid gap-2 sm:grid-cols-5">
                <input type="hidden" name="id" value={p.id} />
                <input name="company" defaultValue={p.company ?? ''} placeholder="Firma" className="input" />
                <input name="department" placeholder="Departman" className="input" />
                <input name="title" placeholder="Unvan" className="input" />
                <select name="role" className="input"><option value="user">Kullanıcı</option><option value="manager">Yönetici</option><option value="admin">Admin</option></select>
                <button className="btn-gold">Onayla</button>
              </form>
              <form action={reject} className="flex gap-2">
                <input type="hidden" name="id" value={p.id} />
                <input name="reason" placeholder="Ret gerekçesi (isteğe bağlı)" className="input w-56" />
                <button className="btn-danger">Reddet</button>
              </form>
            </div>
          </section>
        ))}

        <section className="card mt-6 p-4">
          <p className="kicker">Son kararlar</p>
          <table className="tbl mt-2">
            <thead><tr><th>Kişi</th><th>E-posta</th><th>Karar</th><th>Rol</th><th>Tarih</th></tr></thead>
            <tbody>{(decided as Profile[] ?? []).map((p) => (
              <tr key={p.id}><td>{displayName(p)}</td><td className="text-muted">{p.email}</td><td><Status s={p.status} /></td><td>{p.role}</td><td className="text-muted">{fmtDateTime(p.decided_at)}</td></tr>
            ))}</tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
