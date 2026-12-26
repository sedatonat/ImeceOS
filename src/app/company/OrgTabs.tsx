'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { tx } from '@/lib/tx';

export default function OrgTabs({ name, users, events, work, exportAll }: { name: string; users: boolean; events: boolean; work: boolean; exportAll: boolean }) {
  const path = usePathname();
  const tabs = [['/company', tx('General')], ['/company/units', tx('Units')], ['/company/modules', tx('Modules')], ['/company/approvals', tx('Approval steps')],
    ...(users ? [['/company/members', tx('Members')]] : []), ['/company/profiles', tx('Permission profiles')], ...(work ? [['/company/jobs', tx('Work tracking')]] : []), ...(events ? [['/company/history', tx('History')]] : []), ...(exportAll ? [['/company/export', tx('Take out the data')]] : [])];
  return (
    <div className="tabrow items-center gap-1 border-b border-border px-4 sm:px-6">
      <Link href="/app" className="me-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border text-muted hover:text-ink" title={tx('Back to module selection')}>‹</Link>
      <span className="me-3 max-w-[220px] shrink-0 truncate text-[14px] font-semibold">{name}</span>
      {tabs.map(([h, l]) => {
        const on = h === '/company' ? path === h : path.startsWith(h);
        return <Link key={h} href={h} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] transition ${on ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>;
      })}
    </div>
  );
}
