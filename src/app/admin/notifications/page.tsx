import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { jobName, type Job } from '@/lib/jobs';
import { ESCALATION } from '@/lib/notify';
import { saveRules } from './actions';
import { tx, sys } from '@/lib/tx';

/** NCR notification rules: event × channel. People can switch a channel off in their own preferences. */
export default async function Kurallar() {
  const { supabase } = await requireAdmin();
  const [{ data: rules }, { data: found }] = await Promise.all([supabase.from('notify_rules').select('*').order('sort'), supabase.rpc('core_jobs')]);
  const jobs = ((found ?? []) as Job[]).sort((a, b) => b.failed - a.failed || jobName(a.name).localeCompare(jobName(b.name), 'tr')), failed = jobs.filter((j) => j.ok === false).length;
  const cron = !!process.env.CRON_SECRET, mail = !!process.env.RESEND_API_KEY, svc = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const vapid = !!(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY), inDom = process.env.INBOUND_EMAIL_DOMAIN, whs = !!process.env.RESEND_WEBHOOK_SECRET;
  const Box = ({ name, on, label }: { name: string; on: boolean; label: string }) => <input type="checkbox" name={name} defaultChecked={on} aria-label={label} className="h-5 w-5 accent-[rgb(var(--c-gold))]" />;
  return (
    <div>
      <PageHead title={tx('Notification rules')} kicker={tx('NCR · all projects · in-app notification is always on')} />
      <div className="grid gap-4 p-4 md:p-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <form action={saveRules} className="card overflow-x-auto p-3">
          <table className="tbl min-w-[720px]">
            <thead><tr><th>{tx('Event')}</th><th>{tx('To whom')}</th><th>{tx('When')}</th><th className="text-center">{tx('E-mail')}</th><th className="text-center">{tx('Instant')}</th><th className="text-center">{tx('Daily summary')}</th></tr></thead>
            <tbody>{(rules ?? []).map((r) => (
              <tr key={r.event}><td>{sys(r.label)}</td><td className="text-[13px] text-muted">{sys(r.recipients)}</td><td className="text-[13px] text-muted">{sys(r.timing)}</td>
                <td className="text-center"><Box name={`${r.event}_email`} on={r.email} label={`${sys(r.label)} e-posta`} /></td>
                <td className="text-center"><Box name={`${r.event}_push`} on={r.push} label={tx('{label} instant', { label: r.label })} /></td>
                <td className="text-center"><Box name={`${r.event}_digest`} on={r.digest} label={tx('{label} daily summary', { label: r.label })} /></td></tr>))}</tbody>
          </table>
          {!rules?.length && <p className="p-3 text-[13px] text-warn">{tx('The rule table is empty: run migration 0014.')}</p>}
          <div className="flex items-center justify-between gap-3 p-2"><p className="text-[12px] text-muted">{tx('A critical NCR opening is e-mailed regardless of personal preference.')}</p><button className="btn-gold">{tx('Save')}</button></div>
        </form>
        <div className="space-y-4">
          <section className="card p-4">
            <p className="kicker">{tx('Delay escalation')}</p>
            <ol className="mt-3 space-y-3">{ESCALATION.map((e, i) => <li key={i} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-warn text-[11px] font-bold text-warn">{i + 1}</span><span><span className="block text-[14px] font-semibold">{e.label}</span><span className="block text-[12px] text-muted">{e.to}</span></span></li>)}</ol>
            <p className="mt-3 border-t border-border pt-3 text-[12px] text-muted">{tx('For critical NCRs the periods are halved (1 · 2 · 4 days). Project teams are found by the name of their department: “Quality”, “QC” or “Kalite”, and “Project” or “Proje”.')}</p>
          </section>
          <section className="card p-4 text-[13px]">
            <p className="kicker mb-2">{tx('What runs by itself')}</p>
            <p className={!jobs.length || failed ? 'text-warn' : 'text-ok'}>{!jobs.length ? tx('▲ The scheduler of the database (pg_cron) is not installed.') : failed ? tx('▲ {n} jobs, {f} failed the last time', { n: jobs.length, f: failed }) : tx('● {n} jobs run in the database, no key is needed', { n: jobs.length })}</p>
            {jobs.length > 0 && <details className="mt-2"><summary className="cursor-pointer select-none font-semibold">{tx('Show the jobs')}</summary>
              <ul className="mt-2 divide-y divide-border/60">{jobs.map((j) => (
                <li key={j.name} className="py-1.5"><span className={j.ok === false ? 'text-warn' : ''}>{jobName(j.name)}</span>
                  <span className="block text-[12px] text-muted">{j.last_at ? tx('Last run: {d}', { d: fmtDateTime(j.last_at) }) : tx('Has not run yet')}{j.failed > 0 && ` · ${tx('failed {n} times in 7 days', { n: j.failed })}`}{j.ok === false && j.message && ` · ${j.message}`}</span></li>))}</ul></details>}
          </section>
          <section className="card space-y-1 p-4 text-[13px]">
            <p className="kicker mb-2">{tx('E-mail and phone')}</p>
            <p className={cron ? 'text-ok' : 'text-warn'}>{tx('{a} CRON_SECRET {b}', { a: cron ? '●' : '▲', b: cron ? tx('set') : tx('missing: only needed for e-mails and phone notices') })}</p>
            <p className={svc ? 'text-ok' : 'text-warn'}>{tx('{a} SUPABASE_SERVICE_ROLE_KEY {b}', { a: svc ? '●' : '▲', b: svc ? tx('set') : tx('missing: only needed for e-mails and phone notices') })}</p>
            <p className={mail ? 'text-ok' : 'text-warn'}>{tx('{a} RESEND_API_KEY {b}', { a: mail ? '●' : '▲', b: mail ? tx('set') : tx('missing: no e-mail is sent, in-app works') })}</p>
            <p className={vapid ? 'text-ok' : 'text-warn'}>{tx('{a} VAPID keys {b}', { a: vapid ? '●' : '▲', b: vapid ? tx('set · push notifications on') : tx('missing: push notifications are not sent (npx web-push generate-vapid-keys)') })}</p>
            <p className={inDom && whs ? 'text-ok' : 'text-warn'}>{tx('{a} E-mail reply {b}', { a: inDom && whs ? '●' : '▲', b: inDom && whs ? tx('on · ncr+…@{inDom} → /api/inbound/email', { inDom }) : tx('off: INBOUND_EMAIL_DOMAIN and RESEND_WEBHOOK_SECRET are required') })}</p>
            <p className="pt-1 text-muted">{tx('Every working morning each person gets one line with what is due within two days, late or raised to them; on Mondays with everything that is open. A new record goes to the whole team when its lead has not opened it within 24 hours.')}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
