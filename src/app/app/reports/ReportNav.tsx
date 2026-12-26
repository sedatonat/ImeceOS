import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { groupOf, GROUPS, reportHref, reportLines } from '@/lib/report-list';
import { tx } from '@/lib/tx';
import Opened from './Opened';

/** For the head of an open report: the way back to all of them. */
export const allReports = () => ({ href: '/app/reports', label: tx('All reports') });

/** In the head of an open report: its neighbours in the same group. The table below keeps the full width. */
export default function ReportNav({ current, prj }: { current: string; prj?: string }) {
  const g = groupOf(current);
  return (
    <details className="relative print:hidden">
      <summary className="btn-ghost cursor-pointer list-none select-none">{GROUPS.find(([k]) => k === g)?.[1]}<ChevronDown size={15} aria-hidden /></summary>
      <nav className="absolute z-30 mt-1 max-h-[60vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-xl max-sm:start-0 sm:end-0">
        {reportLines(tx('RFQ report designer')).filter((r) => r.group === g).map((r) => (
          <Link key={r.key} href={reportHref(r.key, prj)} title={r.about} aria-current={r.key === current ? 'page' : undefined} className={`block rounded-lg px-3 py-1.5 text-[13px] ${r.key === current ? 'bg-gold text-on-gold' : 'hover:bg-surface-2'}`}>{r.title}</Link>))}
      </nav>
      <Opened report={current} />
    </details>
  );
}
