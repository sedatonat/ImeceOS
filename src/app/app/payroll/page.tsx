import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { openRun } from './actions';
import { RUN_ST, tl } from './nav';
import { tx } from '@/lib/tx';

/** Payroll periods: open, calculate, approve. An approved period cannot be changed. */
export default async function Payroll(props: { searchParams: Promise<{ durum?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const [canView, canCalc, { data: runs }] = await Promise.all([
    has('payroll.runs.view'), has('payroll.runs.calculate'),
    supabase.from('pr_runs').select('id, period, status, totals, calculated_at, approved_at').order('period', { ascending: false }),
  ]);
  const durum = searchParams.durum ?? 'hepsi';
  const list = (runs ?? []).filter((r) => durum === 'hepsi' || r.status === durum);
  const next = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }).slice(0, 7);
  return (
    <div>
      <PageHead title={tx('Payroll')} kicker={tx('Periods · gross-net · SGK')} />
      <div className="space-y-4 p-4 sm:p-6">
        {!canView ? (
          <Empty title={tx('You do not have permission to view payroll')} text={tx('Your organisation admin must grant you the “Payroll” profile. The standard profile has no payroll or salary data.')} />
        ) : (
          <>
            {canCalc && (
              <Section title={tx('New period')}>
                <form action={openRun} className="flex flex-wrap items-end gap-3">
                  <Field label={tx('Period (YYYY-MM)')} required><input name="period" type="month" defaultValue={next} required className="input" /></Field>
                  <button className="btn-gold">{tx('Open the period')}</button>
                </form>
              </Section>
            )}
            <StatusTabs cur={durum} href={(k) => `/app/payroll?durum=${k}`} tabs={[
              { k: 'hepsi', l: tx('Everything') }, { k: 'draft', l: tx('Draft'), n: (runs ?? []).filter((r) => r.status === 'draft').length },
              { k: 'calculated', l: tx('Pending approval'), n: (runs ?? []).filter((r) => r.status === 'calculated').length, tone: 'warn' }, { k: 'approved', l: tx('Approved'), tone: 'ok' }]} />
            <div className="card overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>{tx('Period')}</th><th>{tx('Status')}</th><th className="num">{tx('People')}</th><th className="num">{tx('Gross')}</th><th className="num">{tx('Net payable')}</th><th className="num">{tx('Employer cost')}</th><th>{tx('Last action')}</th></tr></thead>
                <tbody>{list.map((r) => (
                  <tr key={r.id}>
                    <td className="code"><Link href={`/app/payroll/${r.id}`} className="text-gold hover:underline">{r.period}</Link></td>
                    <td><StatusPill s={r.status === 'calculated' ? 'pending' : r.status} label={RUN_ST[r.status]} /></td>
                    <td className="num">{(r.totals as any)?.people ?? '—'}</td>
                    <td className="num">{tl((r.totals as any)?.total_gross)}</td>
                    <td className="num">{tl((r.totals as any)?.payout)}</td>
                    <td className="num">{tl((r.totals as any)?.employer_cost)}</td>
                    <td className="text-muted">{fmtDateTime(r.approved_at ?? r.calculated_at)}</td>
                  </tr>))}</tbody>
              </table>
              {!list.length && <Empty compact title={tx('No payroll periods')} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
