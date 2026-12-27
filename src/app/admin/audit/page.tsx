import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { tx } from '@/lib/tx';

export default async function Audit(props: { searchParams: Promise<{ islem?: string; sayfa?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireAdmin();
  const page = Math.max(0, Number(searchParams.sayfa ?? 0));
  let q = supabase.from('audit_log').select('*', { count: 'exact' }).order('at', { ascending: false }).range(page * 50, page * 50 + 49);
  if (searchParams.islem) q = q.eq('action', searchParams.islem);
  const { data, count } = await q;
  const actions = ['signup', 'approve', 'reject', 'suspend', 'reactivate', 'role', 'create_mr', 'issue_mr', 'mr_approved', 'create_po', 'po_approved'];
  return (
    <div>
      <PageHead title={tx('Audit trail')} kicker={tx('Admin · {a} records', { a: count ?? 0 })} />
      <div className="flex flex-wrap gap-1.5 px-6 pt-4">
        <Link href="/admin/audit" className={`pill ${!searchParams.islem ? 'border-gold text-gold' : 'border-border text-muted'}`}>{tx('All')}</Link>
        {actions.map((a) => <Link key={a} href={`?islem=${a}`} className={`pill font-mono ${searchParams.islem === a ? 'border-gold text-gold' : 'border-border text-muted'}`}>{a}</Link>)}
      </div>
      <div className="overflow-x-auto p-6">
        <table className="tbl">
          <thead><tr><th>{tx('Date & time')}</th><th>{tx('Who')}</th><th>{tx('Action')}</th><th>{tx('Target')}</th><th>{tx('Details')}</th></tr></thead>
          <tbody>{(data ?? []).map((l) => (
            <tr key={l.id}><td className="whitespace-nowrap text-muted">{fmtDateTime(l.at)}</td><td>{l.actor_email}</td><td className="font-mono text-[12px] text-gold">{l.action}</td><td className="text-muted">{l.target}</td><td className="font-mono text-[11px] text-muted">{l.detail ? JSON.stringify(l.detail) : ''}</td></tr>
          ))}</tbody>
        </table>
        <div className="mt-3 flex gap-2">
          {page > 0 && <Link href={`?sayfa=${page - 1}${searchParams.islem ? `&islem=${searchParams.islem}` : ''}`} className="btn-ghost">{tx('← Previous')}</Link>}
          {(count ?? 0) > (page + 1) * 50 && <Link href={`?sayfa=${page + 1}${searchParams.islem ? `&islem=${searchParams.islem}` : ''}`} className="btn-ghost">{tx('Next →')}</Link>}
        </div>
      </div>
    </div>
  );
}
