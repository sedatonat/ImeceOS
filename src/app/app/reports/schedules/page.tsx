import Link from '@/components/Link';
import { PageHead } from '@/components/Shell';
import ConfirmButton from '@/components/ConfirmButton';
import { requireActive, displayName } from '@/lib/session';
import { GROUPS, reportLines, SAME } from '@/lib/report-list';
import { fmtDateTimeS } from '@/lib/format';
import { tx } from '@/lib/tx';
import { saveSchedule, deleteSchedule, sendNow } from './actions';

export default async function Schedules({ searchParams }: { searchParams: { id?: string } }) {
  const { supabase } = await requireActive();
  const [{ data: rows }, { data: org }] = await Promise.all([supabase.from('report_schedules').select('*').order('report_key'), supabase.rpc('current_org')]);
  const { data: members } = await supabase.from('org_members').select('user_id').eq('org_id', org).eq('status', 'active');
  const { data: people } = await supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').in('id', (members ?? []).map((m: any) => m.user_id));
  const cur: any = (rows ?? []).find((r: any) => r.id === searchParams.id) ?? {};
  const all = reportLines('').filter((r) => r.key !== 'designer'), kept = (k?: string) => SAME[k ?? ''] ?? k ?? '';
  const title = (k: string) => all.find((r) => r.key === kept(k))?.title ?? k;
  const STATUS: Record<string, string> = { sent: tx('Sent'), failed: tx('Failed'), no_provider: tx('No mail provider'), no_recipient: tx('No recipient'), no_report: tx('Report not found') };
  return (
    <div>
      <PageHead title={tx('Scheduled report mails')} kicker={tx('A link to the report is mailed on the chosen days')} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card overflow-x-auto p-4 lg:col-span-2">
          <table className="tbl">
            <thead><tr><th>{tx('Report')}</th><th>{tx('Report template')}</th><th>{tx('Period')}</th><th>{tx('Is disabled?')}</th><th>{tx('Last mail send try date')}</th><th /></tr></thead>
            <tbody>
              {(rows ?? []).map((r: any) => (
                <tr key={r.id}>
                  <td><Link href={`?id=${r.id}`} className="text-gold">{title(r.report_key)}</Link></td>
                  <td>{r.report_template}</td>
                  <td className="font-mono">{r.period}</td>
                  <td>{r.is_disabled ? tx('Yes') : tx('No')}</td>
                  <td className="text-[12px]">{r.last_try_at ? `${fmtDateTimeS(r.last_try_at)} · ${STATUS[r.last_try_status] ?? ''}` : ''}</td>
                  <td className="whitespace-nowrap">
                    <form action={sendNow} className="inline"><input type="hidden" name="id" value={r.id} /><button className="text-[12px] text-gold">{tx('Send now')}</button></form>
                    <form action={deleteSchedule} className="ms-2 inline"><input type="hidden" name="id" value={r.id} /><ConfirmButton title={tx('Delete this scheduled mail?')} className="text-[12px] text-danger">{tx('Delete')}</ConfirmButton></form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card h-fit p-4">
          <p className="kicker">{cur.id ? tx('Edit scheduled mail') : tx('New scheduled mail')}</p>
          {cur.id && <Link href="/app/reports/schedules" className="text-[12px] text-gold">{tx('New scheduled mail')}</Link>}
          <form key={cur.id ?? 'new'} action={saveSchedule} className="mt-3 grid gap-2">
            {cur.id && <input type="hidden" name="id" value={cur.id} />}
            <label><span className="label">{tx('Report')} *</span><select name="report_key" required defaultValue={kept(cur.report_key)} className="input"><option value="">—</option>{GROUPS.map(([g, l]) => <optgroup key={g} label={l}>{all.filter((r) => r.group === g).map((r) => <option key={r.key} value={r.key}>{r.title}</option>)}</optgroup>)}</select></label>
            <label><span className="label">{tx('Report template')}</span><input name="report_template" defaultValue={cur.report_template ?? ''} className="input" /></label>
            <label><span className="label">{tx('Mail subject')}</span><input name="mail_subject" defaultValue={cur.mail_subject ?? ''} className="input" /></label>
            <label><span className="label">{tx('Content of mail')}</span><textarea name="mail_content" rows={4} defaultValue={cur.mail_content ?? ''} className="input" /></label>
            <label><span className="label">{tx('Period')} *</span><input name="period" required defaultValue={cur.period ?? '0 7 * * 1'} className="input font-mono" /><span className="text-[11px] text-muted">{tx('Cron expression: minute hour day month weekday. Mails go out once a day, in the morning.')}</span></label>
            <label><span className="label">{tx('Recipients')}</span><select multiple size={6} name="recipient_ids" defaultValue={cur.recipient_ids ?? []} className="input">{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select></label>
            <label className="flex items-center gap-2"><input type="checkbox" name="is_disabled" defaultChecked={!!cur.is_disabled} />{tx('Is disabled?')}</label>
            <button className="btn-gold">{tx('Save')}</button>
          </form>
        </section>
      </div>
    </div>
  );
}
