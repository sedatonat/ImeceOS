import { dbMessage } from '@/lib/db-message';
import { PageHead } from '@/components/Shell';
import { Empty, Section, Stat, StatGrid, StatusPill } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { tx, uiLocale, localName } from '@/lib/tx';

type Row = { record_type: string; module: string; label: string; status: string; n: number; oldest_days: number };

/** Shadow tracking: tracks the work, not the person. Open work by status and longest waiting time. */
export default async function OpenWork() {
  const { supabase, orgName } = await requireOrg();
  const [{ data, error }, { data: mods }] = await Promise.all([supabase.rpc('work_overview'), supabase.from('modules').select('code, name_en, name_tr')]);
  const rows = ((data ?? []) as Row[]).sort((a, b) => b.oldest_days - a.oldest_days || Number(b.n) - Number(a.n));
  const total = rows.reduce((a, r) => a + Number(r.n), 0);
  const stale = rows.filter((r) => r.oldest_days >= 7);
  return (
    <div>
      <PageHead title={tx('Work tracking')} kicker={orgName} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label={tx('Open work')} value={total.toLocaleString(uiLocale())} />
          <Stat label={tx('Groups waiting over 7 days')} value={stale.length} tone={stale.length ? 'warn' : 'ok'} />
          <Stat label={tx('Longest wait')} value={tx('{a} days', { a: rows[0]?.oldest_days ?? 0 })} sub={rows[0] ? `${dbMessage(rows[0].label)} · ${rows[0].status}` : undefined} />
        </StatGrid>
        <Section title={tx('Where is it waiting?')} sub={tx('There is no per-person monitoring; only record statuses are counted')} pad={false}>
          {error && <Empty compact title={tx('You are not allowed to view this report')} />}
          {!error && !rows.length && <Empty compact title={tx('No open work')} />}
          {!!rows.length && (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>{tx('Module')}</th><th>{tx('Record')}</th><th>{tx('Status')}</th><th className="num">{tx('Count')}</th><th className="num">{tx('Longest wait (days)')}</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={`${r.record_type}:${r.status}`}>
                    <td>{localName((mods ?? []).find((m) => m.code === r.module) ?? {}) || r.module}</td>
                    <td>{dbMessage(r.label)}</td>
                    <td><StatusPill s={r.status} /></td>
                    <td className="num">{Number(r.n).toLocaleString(uiLocale())}</td>
                    <td className={`num ${r.oldest_days >= 7 ? 'font-semibold text-warn' : ''}`}>{r.oldest_days}</td>
                  </tr>))}</tbody>
              </table>
            </div>)}
        </Section>
        <p className="text-[12px] text-muted">{tx('Waiting time is counted from the last status change; for records older than this feature it is counted from the opening date.')}</p>
      </div>
    </div>
  );
}
