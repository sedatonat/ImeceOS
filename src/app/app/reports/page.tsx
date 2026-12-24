import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { REPORTS } from '@/lib/reports';
import { tx } from '@/lib/tx';
import { redirect } from 'next/navigation';
import DataGrid from '@/components/grid/DataGrid';
import { REPORT_GRIDS, REPORT_KEYS } from '@/lib/report-defs';
import ReportNav from './ReportNav';
import ProjectFilter from './ProjectFilter';

/** Rows drawn on the page; a report can have thousands, the CSV file gives them all. */
const SHOWN = 500;

export default async function Raporlar({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  const key = searchParams.r ?? REPORT_KEYS[0];
  if (key === 'rp_rfq_vendor_suggest') redirect('/app/reports/vendor-suggest');
  if (REPORT_KEYS.includes(key)) {
    const def = REPORT_GRIDS[key];
    const sp: Record<string, string | undefined> = { ...searchParams, r: key };
    return (
      <div>
        <PageHead title={def.title} kicker={def.guess ? tx('Columns chosen from the report name; there was no sample') : def.note ? tx(def.note) : tx('Reports')} />
        <div className="flex flex-col gap-4 p-4 sm:p-6 lg:flex-row">
          <ReportNav current={key} prj={sp.prj} />
          <section className="min-w-0 flex-1 space-y-3">
            <ProjectFilter supabase={supabase} sp={sp} />
            <DataGrid supabase={supabase} def={def} sp={sp} statusKey={false} />
          </section>
        </div>
      </div>
    );
  }
  const rep = REPORTS.find((r) => r.key === searchParams.r) ?? REPORTS[0];
  const full = await rep.run(supabase);
  // Site version: price and amount columns are hidden (team and site versions of the same report)
  const hide = searchParams.fiyatsiz === '1' ? full.cols.map((c, i) => (/fiyat|tutar|toplam|bedel|ortalama|kdv|price|amount|total|average|vat|value/i.test(c) ? i : -1)).filter((i) => i >= 0) : [];
  const cols = full.cols.filter((_, i) => !hide.includes(i));
  const rows = full.rows.map((r) => r.filter((_, i) => !hide.includes(i)));
  return (
    <div>
      <PageHead title={rep.title} kicker={tx('Reports · {group} · {length} rows', { group: rep.group, length: fmtNum(rows.length, 0) })}>
        <a href={`?r=${rep.key}${searchParams.fiyatsiz === '1' ? '' : '&fiyatsiz=1'}`} className="btn-ghost">{searchParams.fiyatsiz === '1' ? tx('Team version (priced)') : tx('Site version (unpriced)')}</a>
        <a href={`/api/report?r=${rep.key}`} className="btn-ghost">{tx('Download CSV (Excel)')}</a>
      </PageHead>
      <div className="flex flex-col gap-4 p-6 lg:flex-row">
        <ReportNav current={rep.key} />
        <section className="card flex-1 overflow-x-auto p-2">
          <p className="px-3 py-2 text-[12px] text-muted">{rep.desc}</p>
          <table className="tbl"><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{rows.slice(0, SHOWN).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === 'number' ? 'text-end' : ''}>{typeof v === 'number' ? fmtNum(v, 3) : v ?? '—'}</td>)}</tr>)}</tbody></table>
          {!rows.length && <p className="p-3 text-sm text-muted">{tx('No data.')}</p>}
          {rows.length > SHOWN && <p className="p-3 text-[12px] text-muted">{tx('Showing the first {n} of {total} rows. The CSV file holds all of them.', { n: SHOWN, total: fmtNum(rows.length, 0) })}</p>}
        </section>
      </div>
    </div>
  );
}
