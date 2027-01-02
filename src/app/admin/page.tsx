import Link from 'next/link';
import { Activity, FilePlus2, FileQuestion, Settings, ShieldCheck, ShoppingCart, UserPlus, Users, UserX } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, More, QuickAction, Section, Stat, StatGrid } from '@/components/ui';
import { requireAdmin } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { tx } from '@/lib/tx';

export default async function AdminHome() {
  const { supabase } = await requireAdmin();
  const head = { count: 'exact' as const, head: true };
  const since7 = new Date(Date.now() - 7 * 864e5).toISOString();
  const since1 = new Date(Date.now() - 864e5).toISOString();
  const [pending, active, rejected, suspended, new7, seen1, mr, po, rfq, logs] = await Promise.all([
    supabase.from('profiles').select('id', head).eq('status', 'pending').eq('kind', 'staff'), // people of firms wait for nobody
    supabase.from('profiles').select('id', head).eq('status', 'active'),
    supabase.from('profiles').select('id', head).eq('status', 'rejected'),
    supabase.from('profiles').select('id', head).eq('status', 'suspended'),
    supabase.from('profiles').select('id', head).gte('created_at', since7),
    supabase.from('profiles').select('id', head).gte('last_seen_at', since1),
    supabase.from('mr').select('id', head),
    supabase.from('po').select('id', head),
    supabase.from('rfq_r').select('id', head),
    supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(12),
  ]);
  const tot = (active.count ?? 0) || 1;
  return (
    <div>
      <PageHead title={tx('General overview')} kicker={tx('Admin · users, records, audit trail')}>
        <Link href="/admin/users" className="btn-ghost">{tx('Users')}</Link>
        <Link href="/admin/approvals" className="btn-gold">{tx('Sign-up approvals{a}', { a: pending.count ? ` · ${pending.count}` : '' })}</Link>
      </PageHead>
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={4}>
          <Stat label={tx('Sign-ups awaiting approval')} value={pending.count ?? 0} icon={UserPlus} tone={pending.count ? 'warn' : 'ok'} href="/admin/approvals" sub={pending.count ? tx('Approve by assigning company, department and role') : tx('None pending')} />
          <Stat label={tx('Active users')} value={active.count ?? 0} icon={Users} href="/admin/users" sub={tx('{a} new (7 days)', { a: new7.count ?? 0 })} />
          <Stat label={tx('Seen in the last 24 hours')} value={seen1.count ?? 0} icon={Activity} ring={Math.round(((seen1.count ?? 0) / tot) * 100)} sub={tx('Share of active users')} />
          <Stat label={tx('Suspended / rejected')} value={`${suspended.count ?? 0} / ${rejected.count ?? 0}`} icon={UserX} />
        </StatGrid>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Section title={tx('Recent actions')} sub={tx('Audit trail · admins only')} action={<More href="/admin/audit" />} pad={false}>
            <ul className="divide-y divide-border/70">{(logs.data ?? []).map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]"><span className="code shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-gold">{l.action}</span><span className="min-w-0 flex-1 truncate">{l.target}<span className="block truncate text-[11px] text-muted">{l.actor_email}</span></span><span className="shrink-0 text-[11px] text-muted">{fmtDateTime(l.at)}</span></li>))}</ul>
            {!(logs.data ?? []).length && <Empty compact title={tx('No actions yet')} />}
          </Section>
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Record counts')}</p>
            <QuickAction href="/app/requisitions" icon={FilePlus2} label={tx('{a} requisitions (MR)', { a: mr.count ?? 0 })} sub={tx('All projects')} />
            <QuickAction href="/app/orders" icon={ShoppingCart} label={tx('{a} orders (PO)', { a: po.count ?? 0 })} sub={tx('All projects')} tone="info" />
            <QuickAction href="/app/rfq" icon={FileQuestion} label={tx('{a} RFQs', { a: rfq.count ?? 0 })} sub={tx('All projects')} tone="muted" />
            <QuickAction href="/admin/settings" icon={Settings} label={tx('Settings')} sub={tx('Modules, admin e-mails')} tone="muted" />
            <QuickAction href="/admin/data-protection" icon={ShieldCheck} label="KVKK" sub={tx('Requests, read log, consents, retention periods')} tone="muted" />
          </div>
        </div>
      </div>
    </div>
  );
}
