import Link from 'next/link';
import { REPORT_GRIDS, REPORT_GROUPS, REPORT_KEYS } from '@/lib/report-defs';
import { REPORTS } from '@/lib/reports';
import { tx, L } from '@/lib/tx';

const GROUPS = L<Record<string, string>>({ Cost: 'Cost reports', Requisition: 'MR reports', 'Blanket agreement': 'BA reports', RFQ: 'RFQ reports', 'Purchase order': 'PO reports', Shipment: 'Shipment reports', Warehouse: 'Warehouse reports' }, true);
export const reportHref = (key: string, prj?: string) => (key === 'rp_rfq_vendor_suggest' ? '/app/reports/vendor-suggest' : `/app/reports?r=${key}${prj ? `&prj=${prj}` : ''}`);
const item = (on: boolean) => `mt-1 block rounded-lg px-3 py-1.5 text-[13px] ${on ? 'bg-gold text-on-gold' : 'hover:bg-surface'}`;

/** The report menu: one folding group per area, then the analyses and the KPI screens. */
export default function ReportNav({ current, prj }: { current: string; prj?: string }) {
  return (
    <nav className="space-y-2 lg:w-64 lg:shrink-0 print:hidden">
      <Link href="/app/reports/builder" className="btn-gold w-full">{tx('Build your own report')}</Link>
      {REPORT_GROUPS.map((g) => {
        const keys = REPORT_KEYS.filter((k) => REPORT_GRIDS[k].group === g);
        return (
          <details key={g} open={keys.includes(current) || (g === 'RFQ' && current === 'designer')}>
            <summary className="kicker cursor-pointer">{GROUPS[g]} ({keys.length})</summary>
            {keys.map((k) => <Link key={k} href={reportHref(k, prj)} className={item(k === current)}>{REPORT_GRIDS[k].title}</Link>)}
            {g === 'RFQ' && <Link href="/app/reports/rfq-designer" className={item(current === 'designer')}>{tx('RFQ report designer')}</Link>}
          </details>
        );
      })}
      <details open={REPORTS.some((r) => r.key === current)}>
        <summary className="kicker cursor-pointer">{tx('Other analyses')} ({REPORTS.length})</summary>
        {REPORTS.map((r) => <Link key={r.key} href={`/app/reports?r=${r.key}`} className={item(r.key === current)}>{r.title}</Link>)}
      </details>
      <div><p className="kicker">{tx('KPI reports')}</p><Link href="/app/kpi" className={item(false)}>{tx('KPI centre')}</Link></div>
    </nav>
  );
}
