import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { REPORT_GRIDS } from '@/lib/report-defs';
import { aboutReport } from '@/lib/report-list';
import { tx } from '@/lib/tx';
import ReportNav, { allReports } from '../ReportNav';
import PrintButton from './PrintButton';

/** Vendor Suggest: the parameters first, then the report with pages, export and printing. */
export default async function VendorSuggest(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const sp = searchParams;
  const def = REPORT_GRIDS.rp_rfq_vendor_suggest;
  const text = (name: string, label: string) => (
    <label><span className="label">{label}</span><input name={name} defaultValue={sp[name] ?? ''} className="input" /></label>
  );
  return (
    <div>
      <PageHead title={def.title} back={allReports()} kicker={aboutReport(def.key)}><ReportNav current={def.key} /><PrintButton label={tx('Print')} /></PageHead>
      <div className="space-y-3 p-4 sm:p-6">
          <form method="get" className="card grid gap-3 p-4 sm:grid-cols-2 print:hidden">
            {text('p_code', tx('Category Code'))}
            {text('p_name', tx('Category Code Name'))}
            {text('p_city', tx('City Name'))}
            {text('p_vendor', tx('Vendor Name'))}
            {text('p_country', tx('Country Code'))}
            <div className="flex items-end"><button name="view" value="1" className="btn-gold">{tx('View Report')}</button></div>
          </form>
          {sp.view ? <DataGrid supabase={supabase} def={def} sp={sp} statusKey={false} />
            : <p className="card p-4 text-sm text-muted">{tx('Write what you are looking for and leave the rest empty.')}</p>}
      </div>
    </div>
  );
}
