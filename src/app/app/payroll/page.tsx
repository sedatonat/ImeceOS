import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { openRun } from './actions';
import { PayNav, RUN_ST, tl } from './nav';

/** Bordro dönemleri: aç, hesapla, onayla. Onaylı dönem değiştirilemez. */
export default async function Payroll({ searchParams }: { searchParams: { durum?: string } }) {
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
      <PageHead title="Bordro" kicker="Dönemler · brüt-net · SGK" />
      <PayNav at="/app/payroll" />
      <div className="space-y-4 p-4 sm:p-6">
        {!canView ? (
          <Empty title="Bordroyu görme yetkiniz yok" text="Kuruluş yöneticisi size “Bordro” profilini vermeli. Standart profil bordro ve ücret bilgisi içermez." />
        ) : (
          <>
            {canCalc && (
              <Section title="Yeni dönem">
                <form action={openRun} className="flex flex-wrap items-end gap-3">
                  <Field label="Dönem (YYYY-AA)" required><input name="period" type="month" defaultValue={next} required className="input" /></Field>
                  <button className="btn-gold">Dönem aç</button>
                </form>
              </Section>
            )}
            <StatusTabs cur={durum} href={(k) => `/app/payroll?durum=${k}`} tabs={[
              { k: 'hepsi', l: 'Hepsi' }, { k: 'draft', l: 'Taslak', n: (runs ?? []).filter((r) => r.status === 'draft').length },
              { k: 'calculated', l: 'Onay bekliyor', n: (runs ?? []).filter((r) => r.status === 'calculated').length, tone: 'warn' }, { k: 'approved', l: 'Onaylı', tone: 'ok' }]} />
            <div className="card overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Dönem</th><th>Durum</th><th className="num">Kişi</th><th className="num">Brüt</th><th className="num">Net ödenecek</th><th className="num">İşveren maliyeti</th><th>Son işlem</th></tr></thead>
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
              {!list.length && <Empty compact title="Bordro dönemi yok" />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
