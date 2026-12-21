import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { REPORT_GRIDS } from '@/lib/report-defs';
import { tx } from '@/lib/tx';
import ReportNav from '../ReportNav';
import PrintButton from './PrintButton';

/** Vendor Suggest: the parameters first, then the report with pages, export and printing. */
export default async function VendorSuggest({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  const sp = searchParams;
  const def = REPORT_GRIDS.rp_rfq_vendor_suggest;
  const text = (name: string, label: string, value = '') => (
    <label><span className="label">{label}</span><input name={name} defaultValue={sp[name] ?? value} className="input" /></label>
  );
  const nullable = (name: string, box: string, label: string) => (
    <div><span className="label">{label}</span><div className="flex items-center gap-2"><input name={name} defaultValue={sp[name] ?? ''} className="input" />
      <label className="flex items-center gap-1 text-[12px]"><input type="checkbox" name={box} value="1" defaultChecked={sp.view ? sp[box] === '1' : true} />NULL</label></div></div>
  );
  return (
    <div>
      <PageHead title={def.title} kicker={tx('Reports')}><PrintButton label={tx('Print')} /></PageHead>
      <div className="flex flex-col gap-4 p-4 sm:p-6 lg:flex-row">
        <ReportNav current="rp_rfq_vendor_suggest" />
        <section className="min-w-0 flex-1 space-y-3">
          <form method="get" className="card grid gap-3 p-4 sm:grid-cols-2 print:hidden">
            {text('p_code', tx('Category Code'), 'null')}
            {text('p_name', tx('Category Code Name'))}
            {nullable('p_city', 'city_null', tx('City Name'))}
            {text('p_vendor', tx('Vendor Name'))}
            {nullable('p_country', 'country_null', tx('Country Code'))}
            <div className="flex items-end"><button name="view" value="1" className="btn-gold">{tx('View Report')}</button></div>
          </form>
          {sp.view ? <DataGrid supabase={supabase} def={def} sp={sp} statusKey={false} />
            : <p className="card p-4 text-sm text-muted">{tx('Fill in the parameters and choose View Report.')}</p>}
        </section>
      </div>
    </div>
  );
}
