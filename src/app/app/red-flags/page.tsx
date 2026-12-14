import Link from 'next/link';
import { CheckCircle2, Flag as FlagIcon } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Section, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { redFlagBoard } from '@/lib/red-flags';
import { tx } from '@/lib/tx';

/** Red-flag board: procurement irregularities on one screen. Tabs = flag type with counts; search narrows the rows. */
export default async function RedFlags({ searchParams }: { searchParams: { durum?: string; q?: string; level?: string } }) {
  const { supabase } = await requireActive();
  const flags = await redFlagBoard(supabase);
  const q = (searchParams.q ?? '').trim().toLowerCase();
  const lv = searchParams.level;
  const shown = flags.filter((f) => !lv || f.level === lv);
  const withRows = shown.filter((f) => f.rows.length);
  const cur = searchParams.durum ?? 'all';
  const href = (k: string) => `/app/red-flags?durum=${k}${q ? `&q=${encodeURIComponent(q)}` : ''}${lv ? `&level=${lv}` : ''}`;
  const sel = cur === 'all' ? withRows : shown.filter((f) => f.key === cur);
  const match = (r: { label: string; sub?: string }) => !q || `${r.label} ${r.sub ?? ''}`.toLowerCase().includes(q);
  const total = shown.reduce((a, f) => a + f.rows.length, 0);
  return (
    <div>
      <PageHead title={tx('Red-flag board')} kicker={tx('Procurement controls · irregularities on one screen')}>
        <Link href="/app/red-flags/sod" className="btn-ghost">{tx('Segregation of duties')}</Link>
        <Link href="/app/alerts" className="btn-ghost">{tx('Alert centre')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={cur} href={href} tabs={[{ k: 'all', l: tx('All flags'), n: total, tone: total ? 'danger' : 'ok' }, ...shown.map((f) => ({ k: f.key, l: f.title, n: f.rows.length, tone: (f.rows.length ? (f.level === 'r' ? 'danger' : 'warn') : undefined) as any }))]} />
        <form className="flex flex-wrap items-center gap-2"><input type="hidden" name="durum" value={cur} />
          <input name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('Search order, vendor or text')} className="input max-w-sm" />
          <select name="level" defaultValue={lv ?? ''} className="input !w-44"><option value="">{tx('All levels')}</option><option value="r">{tx('Red')}</option><option value="a">{tx('Amber')}</option></select>
          <button className="btn-ghost">{tx('Filter')}</button></form>
        <FilterChips chips={[...(q ? [{ label: `“${q}”`, href: href(cur).replace(/&q=[^&]*/, '') }] : []), ...(lv ? [{ label: lv === 'r' ? tx('Red') : tx('Amber'), href: href(cur).replace(/&level=\w+/, '') }] : [])]} clear={`/app/red-flags?durum=${cur}`} />
        {!sel.length || sel.every((f) => !f.rows.filter(match).length) ? <Empty compact icon={CheckCircle2} title={tx('No flags')} text={tx('Nothing on this board needs attention.')} /> : sel.map((f) => {
          const rows = f.rows.filter(match);
          if (!rows.length && cur === 'all') return null;
          return (
            <Section key={f.key} title={<span className="flex items-center gap-2"><FlagIcon size={15} className={f.level === 'r' ? 'text-danger' : 'text-warn'} />{f.title}</span>} sub={`${f.why} · ${tx('Owner: {name}', { name: f.owner })}`} n={rows.length} pad={false}>
              {f.error && <p className="px-4 pt-3 text-[12px] text-warn">{tx('Part of this data could not be read (missing permission or table).')}</p>}
              <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('Record')}</th><th>{tx('Detail')}</th><th>{tx('Date')}</th></tr></thead>
                <tbody>{rows.slice(0, 200).map((r, i) => <tr key={r.label + i}><td><Link href={r.href} className="code text-gold hover:underline">{r.label}</Link></td><td className="text-[12px]">{r.sub}</td><td className="whitespace-nowrap text-[12px]">{r.when ? fmtDate(r.when) : '—'}</td></tr>)}</tbody></table>
                {rows.length > 200 && <p className="p-3 text-[11px] text-muted">{tx('Showing the first {n} of {m}.', { n: 200, m: rows.length })}</p>}
                {!rows.length && <p className="p-4 text-[12px] text-muted">{tx('Nothing flagged.')}</p>}</div>
            </Section>);
        })}
        <p className="text-[11px] text-muted">{tx('Bank-account, round-invoice, own-approval and fast-payment flags need the red-flag right; without it they stay empty. Account numbers are never shown.')}</p>
      </div>
    </div>
  );
}
