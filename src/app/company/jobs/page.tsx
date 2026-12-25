import Link from 'next/link';
import { dbMessage } from '@/lib/db-message';
import { PageHead } from '@/components/Shell';
import { Empty, Section, Stat, StatGrid, StatusPill } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { OPEN_WORK, workStatus } from '@/lib/open-work';
import { requireOrg } from '@/lib/org';
import { tx, localName } from '@/lib/tx';

type Row = { record_type: string; module: string; label: string; status: string; n: number; oldest_days: number };

/** Shadow tracking: tracks the work, not the person. Open work by status and longest waiting time. */
export default async function OpenWork() {
  const { supabase, orgName } = await requireOrg();
  const [{ data, error }, { data: mods }, { data: steps }] = await Promise.all([supabase.rpc('work_overview'), supabase.from('modules').select('code, name_en, name_tr'), supabase.from('tm_statuses').select('code, name, name_en')]);
  const own = new Map((steps ?? []).map((x) => [x.code as string, localName({ name_en: x.name_en, name_tr: x.name })])), called = (r: Row) => workStatus(r.record_type, r.status, r.record_type === 'tm_items' ? own : undefined);
  const rows = ((data ?? []) as Row[]).sort((a, b) => b.oldest_days - a.oldest_days || Number(b.n) - Number(a.n));
  const total = rows.reduce((a, r) => a + Number(r.n), 0);
  const stale = rows.filter((r) => r.oldest_days >= 7);
  return (
    <div>
      <PageHead title={tx('Work tracking')} kicker={orgName} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label={tx('Open work')} value={error ? '?' : fmtNum(total, 0)} />
          <Stat label={tx('Groups waiting over 7 days')} value={error ? '?' : stale.length} tone={error ? undefined : stale.length ? 'warn' : 'ok'} />
          <Stat label={tx('Longest wait')} value={error ? '?' : tx('{a} days', { a: fmtNum(rows[0]?.oldest_days ?? 0, 0) })} sub={rows[0] ? `${dbMessage(rows[0].label)} · ${called(rows[0])}` : undefined} />
        </StatGrid>
        <Section title={tx('Where is it waiting?')} sub={tx('There is no per-person monitoring; only record statuses are counted')} pad={false}>
          {error && <Empty compact title={error.code === '42501' ? tx('You are not allowed to view this report') : tx('The figures could not be read this time. Open the page again in a few minutes.')} />}
          {!error && !rows.length && <Empty compact title={tx('No open work')} />}
          {!!rows.length && (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>{tx('Module')}</th><th>{tx('Record')}</th><th>{tx('Status')}</th><th className="num">{tx('Count')}</th><th className="num">{tx('Longest wait (days)')}</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={`${r.record_type}:${r.status}`}>
                    <td>{localName((mods ?? []).find((m) => m.code === r.module) ?? {}) || r.module}</td>
                    <td>{OPEN_WORK[r.record_type] ? <Link href={OPEN_WORK[r.record_type].href} className="text-gold hover:underline">{dbMessage(r.label)}</Link> : dbMessage(r.label)}</td>
                    <td><StatusPill s={r.status} label={called(r)} /></td>
                    <td className="num">{fmtNum(r.n, 0)}</td>
                    <td className={`num ${r.oldest_days >= 7 ? 'font-semibold text-warn' : ''}`}>{fmtNum(r.oldest_days, 0)}</td>
                  </tr>))}</tbody>
              </table>
            </div>)}
        </Section>
        <p className="text-[12px] text-muted">{tx('Waiting time is counted from the last status change; a record whose status never changed is counted from its opening day.')}</p>
      </div>
    </div>
  );
}
