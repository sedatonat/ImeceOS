import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { REPORTS } from '@/lib/reports';
import { tx } from '@/lib/tx';

export default async function Raporlar({ searchParams }: { searchParams: { r?: string; fiyatsiz?: string } }) {
  const { supabase } = await requireActive();
  const rep = REPORTS.find((r) => r.key === searchParams.r) ?? REPORTS[0];
  const full = await rep.run(supabase);
  // Site version: price and amount columns are hidden (team and site versions of the same report)
  const hide = searchParams.fiyatsiz === '1' ? full.cols.map((c, i) => (/fiyat|tutar|toplam|bedel|ortalama|kdv|price|amount|total|average|vat|value/i.test(c) ? i : -1)).filter((i) => i >= 0) : [];
  const cols = full.cols.filter((_, i) => !hide.includes(i));
  const rows = full.rows.map((r) => r.filter((_, i) => !hide.includes(i)));
  const groups = Array.from(new Set(REPORTS.map((r) => r.group)));
  return (
    <div>
      <PageHead title={rep.title} kicker={tx('Reports · {group} · {length} rows', { group: rep.group, length: rows.length })}>
        <a href={`?r=${rep.key}${searchParams.fiyatsiz === '1' ? '' : '&fiyatsiz=1'}`} className="btn-ghost">{searchParams.fiyatsiz === '1' ? tx('Team version (priced)') : tx('Site version (unpriced)')}</a>
        <a href={`/api/report?r=${rep.key}`} className="btn-ghost">{tx('Download CSV (Excel)')}</a>
      </PageHead>
      <div className="flex flex-col gap-4 p-6 lg:flex-row">
        <nav className="space-y-3 lg:w-60">
          {groups.map((g) => (
            <div key={g}><p className="kicker">{g}</p>
              {REPORTS.filter((r) => r.group === g).map((r) => <Link key={r.key} href={`?r=${r.key}${searchParams.fiyatsiz === '1' ? '&fiyatsiz=1' : ''}`} className={`mt-1 block rounded-lg px-3 py-1.5 text-[13px] ${r.key === rep.key ? 'bg-gold text-on-gold' : 'hover:bg-surface'}`}>{r.title}</Link>)}
            </div>
          ))}
        </nav>
        <section className="card flex-1 overflow-x-auto p-2">
          <p className="px-3 py-2 text-[12px] text-muted">{rep.desc}</p>
          <table className="tbl"><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === 'number' ? 'text-end' : ''}>{typeof v === 'number' ? fmtNum(v, 3) : v ?? '—'}</td>)}</tr>)}</tbody></table>
          {!rows.length && <p className="p-3 text-sm text-muted">{tx('No data.')}</p>}
        </section>
      </div>
    </div>
  );
}
