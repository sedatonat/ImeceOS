import Link from 'next/link';
import { requireActive, displayName } from '@/lib/session';
import { cellText } from '@/lib/grid';
import { AGGS, behind, byCurrency, cleanChoice, GRAINS, groupLabel, opsFor, PERIODS, readChoice, runList, runSummary, sortRows, SOURCES, sourceOf } from '@/lib/report-builder';
import { todayIst } from '@/lib/day';
import { Empty } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { tx } from '@/lib/tx';
import Builder from './Builder';
import Totals from './Totals';
import Opened from '../Opened';

type SP = Record<string, string | string[] | undefined>;

/** Own report: pick the records, the columns or the totals, the rules and the period; keep it, share it, take it to Excel. */
export default async function Page(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const can = (k: string) => supabase.rpc('has_perm', { p_org: org, p_key: k }).then((r) => !!r.data);
  const [{ data: saved }, { data: projects }, canSave, canShare] = await Promise.all([
    supabase.from('saved_reports').select('id, name, source, config, shared, created_by').order('name').limit(500),
    supabase.from('projects').select('id, job_no, name').order('job_no').limit(1000), can('rapor.saved_reports.create'), can('rapor.saved_reports.share'),
  ]);
  const id = String([sp.id ?? ''].flat()[0]);
  const open = (saved ?? []).find((r: any) => r.id === id) as any;
  // An address with a record type is what is on screen; one with only the id opens the saved report as it was kept.
  const c = sp.src || !open ? readChoice(sp) : cleanChoice({ ...open.config, src: open.source });
  const def = sourceOf(c.src), today = todayIst(), page = Math.max(1, Number([sp.p ?? '1'].flat()[0]) || 1);
  const owners = Array.from(new Set((saved ?? []).filter((r: any) => r.created_by !== user.id).map((r: any) => r.created_by).filter(Boolean)));
  const [{ data: people }, list, sums] = await Promise.all([
    owners.length ? supabase.from('profiles').select('id, first_name, last_name, email').in('id', owners) : Promise.resolve({ data: [] as any[] }),
    c.view === 'list' ? runList(supabase, c, today, { p: String(page) }) : null,
    c.view === 'table' ? runSummary(supabase, c, today) : null,
  ]);
  const who = (u: string | null) => { const p = (people ?? []).find((x: any) => x.id === u); return p ? displayName(p) : ''; };
  const error = list?.error ?? sums?.error;
  const cols = c.cols.map((k) => def.columns.find((x) => x.key === k)!);
  const rows = sums?.data ? sortRows(c, sums.data.rows) : [];
  const plain = (o: readonly (readonly [string, string])[]) => o.map(([k, l]) => [k, l] as [string, string]);
  const pages = list ? Math.ceil(list.total / list.size) : 1;

  return (
    <Builder
      choice={c} page={page} pages={pages} openId={open?.id ?? ''} openName={open?.name ?? ''} openShared={!!open?.shared} mine={!!open && open.created_by === user.id} canSave={canSave} canShare={canShare}
      sources={SOURCES.map((x) => ({ key: x.key, title: x.title, about: x.about }))}
      columns={def.columns.map((x) => ({ key: x.key, label: x.label, type: x.type ?? 'text', options: x.options ? plain(x.options) : undefined, ops: plain(opsFor(x)) }))}
      saved={(saved ?? []).map((r: any) => ({ id: r.id, name: r.name, about: sourceOf(r.source).title, shared: r.shared, by: r.created_by === user.id ? '' : who(r.created_by) }))}
      projects={(projects ?? []).map((p: any) => ({ id: p.id, name: `${p.job_no} · ${p.name}` }))}
      periods={plain(PERIODS)} grains={plain(GRAINS)} aggs={plain(AGGS)}
    >
      {open && <Opened report={`own-${open.id}`} />}
      {error ? <p role="alert" className="p-4 text-danger">{tx('The report could not be read: {e}', { e: error })}</p>
        : c.view === 'table' ? (
          rows.length ? (
            <Totals
              c={{ time: def.columns.find((x) => x.key === c.by)?.type === 'date', by: def.columns.find((x) => x.key === c.by)!.label, split: c.split ? def.columns.find((x) => x.key === c.split)!.label : '', currency: byCurrency(c),
                measures: c.sum.map((k) => { const x = def.columns.find((y) => y.key === k)!; return { key: k, label: c.agg === 'sum' ? x.label : `${x.label} (${AGGS.find(([a]) => a === c.agg)![1].toLocaleLowerCase()})`, digits: x.digits ?? 2, money: x.money }; }) }}
              rows={rows.map((r) => ({ ...r, label: groupLabel(c, c.by, r.g), sub: c.split ? groupLabel(c, c.split, r.s) : '', href: behind(c, r) }))}
              totals={sums!.data!.totals} cut={sums!.data!.cut}
              // Averages of parts cannot be added up to the average of the whole.
              chart={!c.split || c.agg === 'sum' || !c.sum.length} />
          ) : <Empty title={tx('Nothing matches this report')} text={tx('Widen the period or take out a rule.')} />
        ) : list!.rows.length ? (
          <div>
            <p className="border-b border-border px-4 py-2 text-[12px] text-muted">{tx('{n} records', { n: fmtNum(list!.total, 0) })}{pages > 1 && ` · ${tx('page {a} of {b}', { a: page, b: pages })}`}</p>
            <div className="overflow-x-auto">
              <table className="tbl min-w-full">
                <thead><tr>{cols.map((x) => <th key={x.key} className={x.type === 'num' ? 'num text-end' : ''}>{x.label}</th>)}</tr></thead>
                <tbody>{list!.rows.map((r) => (
                  <tr key={r.id}>{cols.map((x) => {
                    const text = cellText(x, r[x.key]) || '—';
                    return <td key={x.key} className={x.type === 'num' ? 'num whitespace-nowrap' : 'max-w-[320px] truncate'} title={text.length > 40 ? text : undefined}>{x.href ? <Link className="text-gold hover:underline" href={x.href.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(r[k] ?? ''))}>{text}</Link> : text}</td>;
                  })}</tr>))}</tbody>
              </table>
            </div>
          </div>
        ) : <Empty title={tx('Nothing matches this report')} text={tx('Widen the period or take out a rule.')} />}
    </Builder>
  );
}
