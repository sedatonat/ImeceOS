import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { supplyControl } from '@/lib/supply-control';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';

/** Supply control centre: five questions with counts; a click opens the list. */
export default async function SupplyControl(props: { searchParams: Promise<{ all?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const qs = await supplyControl(supabase);
  const sel = qs.find((q) => q.key === searchParams.q) ?? qs.find((q) => q.rows.length) ?? qs[0];
  return (
    <div>
      <PageHead title={tx('Supply control centre')} kicker={tx('Late deliveries · vendor scorecard · supply risks · bonds and FX · reorder point')}>
        <Link href="/app/expediting" className="btn-ghost">{tx('Expediting')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={qs.length > 5 ? 4 : 5}>
          {qs.map((q) => <Stat key={q.key} label={q.title} value={q.rows.length} tone={q.rows.length ? q.tone : 'ok'} sub={q.extra ?? (q.error ? tx('could not be read') : undefined)} href={`?q=${q.key}`} />)}
        </StatGrid>
        {sel && (
          <Section title={sel.title} sub={sel.why} n={sel.rows.length} pad={false}>
            {sel.error && <p className="px-4 pt-3 text-[12px] text-warn">{tx('Part of this data could not be read (missing permission or table).')}</p>}
            {sel.extra && <p className="px-4 pt-3"><Pill tone="info" dot={false}>{sel.extra}</Pill></p>}
            <div className="overflow-x-auto">
              <table className="tbl min-w-full"><thead><tr><th>{tx('Record')}</th><th>{tx('Detail')}</th><th>{tx('Date')}</th>{sel.rows.some((r) => r.action) && <th />}</tr></thead>
                <tbody>{firstRows(sel.rows, searchParams).map((r, i) => (
                  <tr key={r.label + i}><td><Link href={r.href} className="code text-gold hover:underline">{r.label}</Link></td><td className="text-[12px]">{r.sub}</td><td className="whitespace-nowrap text-[12px]">{r.when ? fmtDate(r.when) : '—'}</td>{r.action && <td className="whitespace-nowrap"><Link href={r.action.href} className="text-[12px] text-gold hover:underline">{r.action.label}</Link></td>}</tr>))}</tbody></table><MoreRows of={sel.rows.length} />
              {!sel.rows.length && <Empty compact icon={CheckCircle2} title={tx('Nothing to act on')} />}
            </div>
          </Section>
        )}
      </div>
    </div>
  );
}
