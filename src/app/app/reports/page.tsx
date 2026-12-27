import { redirect } from 'next/navigation';
import DataGrid from '@/components/grid/DataGrid';
import { PageHead } from '@/components/Shell';
import { fmtDay, fmtNum } from '@/lib/format';
import { openPages } from '@/lib/open-pages';
import { sourceOf } from '@/lib/report-builder';
import { REPORT_GRIDS, REPORT_KEYS } from '@/lib/report-defs';
import { aboutReport, ASKED, GROUPS, MODULE_REPORTS, reportHref, reportLines, SAME } from '@/lib/report-list';
import { REPORTS } from '@/lib/reports';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { PageTitle } from '../supply-chain/PageTitle';
import Finder, { type Line } from './Finder';
import ProjectFilter from './ProjectFilter';
import ReportNav, { allReports } from './ReportNav';

/** Rows drawn on the page; a report can have thousands, the CSV file gives them all. */
const SHOWN = 500;
/** The analyses give a date as 2026-12-09, as the CSV file needs it. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** All reports: search, the questions asked most, and the groups. */
async function Start() {
  const { supabase, user, profile } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [pages, { data: seesAll }, { data: own }] = await Promise.all([
    openPages(supabase, user.id, profile.role), supabase.rpc('has_perm', { p_org: org, p_key: 'rapor.approvals.view' }), supabase.from('saved_reports').select('id, name, source').order('name').limit(200),
  ]);
  const names = Object.fromEntries(GROUPS.map(([k, l]) => [k, l]));
  const reports = reportLines(tx('RFQ report designer'));
  const mine: Line[] = (own ?? []).map((r) => ({ key: `own-${r.id}`, href: `/app/reports/builder?id=${r.id}`, title: r.name, about: sourceOf(r.source).title, place: tx('Reports we built') }));
  const pageLines: Line[] = MODULE_REPORTS.flatMap((h) => { const p = pages.find((x) => x.href === h); return p ? [{ key: h, href: h, title: p.label, about: p.app, place: '' }] : []; });
  const can = (href: string) => (href.startsWith('/app/reports?') ? true : href.startsWith('/app/approvals') ? !!seesAll : pages.some((p) => p.href === href));
  return (
    <div>
      <PageTitle title={tx('Reports')} sub={tx('Write what you want to know, or take one of the questions below.')} />
      <Finder
        lines={[...mine, ...reports.map((r) => ({ key: r.key, href: reportHref(r.key), title: r.title, about: r.about, place: names[r.group] })), ...pageLines]}
        groups={[
          { name: tx('Reports we built'), keys: mine.map((l) => l.key) }, ...GROUPS.map(([k, l]) => ({ name: l, keys: reports.filter((r) => r.group === k).map((r) => r.key) })),
          { name: tx('Summaries inside the modules'), keys: pageLines.map((l) => l.key) },
        ].filter((g) => g.keys.length)}
        asked={ASKED.filter((a) => can(a.href)).map((a) => ({ href: a.href, title: a.q, about: a.about }))} />
    </div>
  );
}

export default async function Raporlar(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const key = searchParams.r ?? '';
  if (SAME[key]) redirect(reportHref(SAME[key], searchParams.prj));
  if (key === 'rp_rfq_vendor_suggest') redirect(reportHref(key));
  if (REPORT_KEYS.includes(key)) {
    const def = REPORT_GRIDS[key];
    const sp: Record<string, string | undefined> = { ...searchParams, r: key };
    return (
      <div>
        <PageHead title={def.title} back={allReports()} kicker={aboutReport(key)}><ReportNav current={key} prj={sp.prj} /></PageHead>
        <div className="space-y-3 p-4 sm:p-6">
          <ProjectFilter supabase={supabase} sp={sp} />
          <DataGrid supabase={supabase} def={def} sp={sp} statusKey={false} />
        </div>
      </div>
    );
  }
  const rep = REPORTS.find((r) => r.key === key);
  if (!rep) return <Start />;
  const full = await rep.run(supabase);
  // Site version: price and amount columns are hidden (team and site versions of the same report)
  const hide = searchParams.fiyatsiz === '1' ? full.cols.map((c, i) => (/fiyat|tutar|toplam|bedel|ortalama|kdv|price|amount|total|average|vat|value/i.test(c) ? i : -1)).filter((i) => i >= 0) : [];
  const cols = full.cols.filter((_, i) => !hide.includes(i));
  const rows = full.rows.map((r) => r.filter((_, i) => !hide.includes(i)));
  return (
    <div>
      <PageHead title={rep.title} back={allReports()} kicker={rep.desc}>
        <ReportNav current={rep.key} />
        <a href={`?r=${rep.key}${searchParams.fiyatsiz === '1' ? '' : '&fiyatsiz=1'}`} className="btn-ghost">{searchParams.fiyatsiz === '1' ? tx('Team version (priced)') : tx('Site version (unpriced)')}</a>
        <a href={`/api/report?r=${rep.key}`} className="btn-ghost">{tx('Download CSV (Excel)')}</a>
      </PageHead>
      <div className="p-4 sm:p-6">
        <section className="card overflow-x-auto p-2">
          <p className="px-3 py-2 text-[12px] text-muted">{tx('{n} rows', { n: fmtNum(rows.length, 0) })}</p>
          <table className="tbl"><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{rows.slice(0, SHOWN).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === 'number' ? 'text-end' : ''}>{typeof v === 'number' ? fmtNum(v, 3) : v && DAY.test(v) ? fmtDay(v) : v ?? '—'}</td>)}</tr>)}</tbody></table>
          {!rows.length && <p className="p-3 text-sm text-muted">{tx('No data.')}</p>}
          {rows.length > SHOWN && <p className="p-3 text-[12px] text-muted">{tx('Showing the first {n} of {total} rows. The CSV file holds all of them.', { n: SHOWN, total: fmtNum(rows.length, 0) })}</p>}
        </section>
      </div>
    </div>
  );
}
