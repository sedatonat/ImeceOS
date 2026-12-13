'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ADMIN_LINKS } from '@/lib/admin-links';
import { tx } from '@/lib/tx';

/** Admin sections: opened from the user card, shown as tabs on top. */
export default function AdminTabs({ pending }: { pending?: number | null }) {
  const path = usePathname();
  const tabs = ADMIN_LINKS.map(([h, l]) => [h, l, h === '/admin/approvals' ? pending ?? 0 : null] as const);
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-border px-4 sm:px-6">
      <Link href="/app" className="me-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-muted hover:text-ink" title={tx('Back to module picker')}>‹</Link>
      <span className="me-3 shrink-0 text-[14px] font-semibold">Admin</span>
      {tabs.map(([h, l, n]) => {
        const a = h === '/admin' ? path === h : path.startsWith(h);
        return <Link key={h} href={h} className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] transition ${a ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}{n !== null && n !== undefined && n > 0 ? <span className="rounded-full bg-gold px-1.5 text-[11px] text-on-gold">{n}</span> : null}</Link>;
      })}
    </div>
  );
}
