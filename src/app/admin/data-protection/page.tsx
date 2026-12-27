import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireAdmin } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { erasePrivacyRequest, handlePrivacyRequest, saveRetention } from './actions';
import { tx, L } from '@/lib/tx';
import { numberInput } from '@/lib/number';

const KIND: Record<string, string> = L({ access: 'Access', rectify: 'Rectification', erase: 'Erasure / anonymisation' });
const ST: Record<string, string> = L({ open: 'Received', in_progress: 'Being reviewed', done: 'Resolved', rejected: 'Rejected' });
const FIELD: Record<string, string> = L({ birth_date: 'date of birth', address: 'address', emergency_contact: 'next of kin' }, true);

/** Data protection (KVKK): data subject requests, personal data read log, consent records, retention periods. */
export default async function Kvkk(props: { searchParams: Promise<{ bolum?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireAdmin();
  const bolum = searchParams.bolum ?? 'talepler';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const [{ data: reqs }, { data: log }, { data: consents }, { data: rules }, { data: emps }] = await Promise.all([
    supabase.from('core_privacy_requests').select('*').order('created_at', { ascending: false }).limit(300),
    supabase.from('core_pii_access_log').select('*').order('at', { ascending: false }).limit(300),
    supabase.from('core_consents').select('*').order('accepted_at', { ascending: false }).limit(500),
    supabase.from('core_retention_rules').select('*').order('label'),
    supabase.from('hr_employees').select('id, first_name, last_name'),
  ]);
  const ids = Array.from(new Set([...(reqs ?? []).map((r) => r.user_id), ...(log ?? []).map((l) => l.actor), ...(consents ?? []).map((c) => c.user_id)]));
  const { data: ppl } = ids.length ? await supabase.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] as any[] };
  const person = (id: string) => { const p = (ppl ?? []).find((x) => x.id === id); return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email : '—'; };
  const subject = (id: string) => { const e = (emps ?? []).find((x) => x.id === id); return e ? `${e.first_name} ${e.last_name}` : tx('Personnel card'); };
  const open = (reqs ?? []).filter((r) => r.status === 'open' || r.status === 'in_progress');
  const late = open.filter((r) => r.due_on < today).length;

  return (
    <div>
      <PageHead title="KVKK" kicker={tx('Admin · protection of personal data')}>
        <Link href="/privacy" className="btn-ghost">{tx('Privacy notice')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={bolum} href={(k) => `/admin/data-protection?bolum=${k}`} tabs={[
          { k: 'talepler', l: tx('Requests'), n: open.length, tone: late ? 'danger' : 'warn' },
          { k: 'okuma', l: tx('Read log'), n: (log ?? []).length },
          { k: 'onaylar', l: tx('Consent records'), n: (consents ?? []).length },
          { k: 'saklama', l: tx('Retention periods') },
        ]} />

        {bolum === 'talepler' && (
          <Section title={tx('Data subject requests')} sub={tx('KVKK art. 13: reply within 30 days at the latest. Overdue ones are shown in red.')} pad={false}>
            <ul className="divide-y divide-border">{(reqs ?? []).map((r) => {
              const active = r.status === 'open' || r.status === 'in_progress';
              return (
                <li key={r.id} className="px-4 py-3 text-[13px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{person(r.user_id)}</span><Pill tone="muted" dot={false}>{KIND[r.kind]}</Pill><StatusPill s={r.status} label={ST[r.status]} />
                    <span className={`ms-auto num ${active && r.due_on < today ? 'font-semibold text-danger' : 'text-muted'}`}>{tx('Due date {a}', { a: fmtDate(r.due_on) })}</span>
                  </div>
                  {r.detail && <p className="mt-1 text-muted">{r.detail}</p>}
                  {r.answer && !active && <p className="mt-1 rounded-lg bg-surface-2 px-2 py-1">{r.answer}</p>}
                  {active && (
                    <form action={handlePrivacyRequest} className="mt-2 flex flex-wrap gap-2">
                      <input type="hidden" name="id" value={r.id} />
                      <input name="answer" defaultValue={r.answer ?? ''} placeholder={tx('Reply / action taken (required when rejecting)')} className="input min-w-0 flex-1" />
                      {r.status === 'open' && <button name="status" value="in_progress" className="btn-ghost">{tx('Start review')}</button>}
                      <button name="status" value="done" className="btn-gold">{tx('Resolve')}</button>
                      <button name="status" value="rejected" className="btn-danger">{tx('Reject')}</button>
                    </form>)}
                  {active && r.kind === 'erase' && (
                    <form action={erasePrivacyRequest} className="mt-2"><input type="hidden" name="id" value={r.id} />
                      <button className="btn-danger !py-1 text-[12px]">{tx('Anonymise personnel card and resolve')}</button>
                      <span className="ms-2 text-[11px] text-muted">{tx('This cannot be undone. Name, work e-mail, phone, notes and personal details are deleted; employee number and transaction records stay without a name.')}</span>
                    </form>)}
                </li>); })}</ul>
            {!(reqs ?? []).length && <Empty compact title={tx('No requests')} text={tx('Users file requests from the Privacy page.')} />}
          </Section>)}

        {bolum === 'okuma' && (
          <Section title={tx('Personal data read log')} sub={tx('Who opened the restricted part of a personnel card (date of birth, address, next of kin) and when. The person also sees their own record; entries cannot be deleted.')} pad={false}>
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{tx('Date & time')}</th><th>{tx('Opened by')}</th><th>{tx('Whose data')}</th><th>{tx('Fields')}</th></tr></thead>
              <tbody>{(log ?? []).map((l) => (
                <tr key={l.id}><td className="whitespace-nowrap text-muted">{fmtDateTime(l.at)}</td><td>{person(l.actor)}</td><td>{subject(l.subject_id)}</td><td className="text-muted">{(l.fields ?? []).map((f: string) => FIELD[f] ?? f).join(', ')}</td></tr>))}</tbody>
            </table></div>
            {!(log ?? []).length && <Empty compact title={tx('No read log entries')} />}
          </Section>)}

        {bolum === 'onaylar' && (
          <Section title={tx('Privacy notice and terms consents')} sub={tx('The two consents on the sign-up form and consents given later on the Privacy page. IP addresses are not stored.')} pad={false}>
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{tx('Date & time')}</th><th>{tx('Person')}</th><th>{tx('Text')}</th><th>{tx('Version')}</th></tr></thead>
              <tbody>{(consents ?? []).map((c) => (
                <tr key={c.id}><td className="whitespace-nowrap text-muted">{fmtDateTime(c.accepted_at)}</td><td>{person(c.user_id)}</td><td>{c.kind === 'terms' ? tx('Terms of use') : tx('Privacy notice')}</td><td className="code">{c.version}</td></tr>))}</tbody>
            </table></div>
            {!(consents ?? []).length && <Empty compact title={tx('No consent records')} />}
          </Section>)}

        {bolum === 'saklama' && (
          <Section title={tx('Retention periods')} sub={tx('These are sample values; the legal department must approve them. Records past their period are deleted or anonymised.')} pad={false}>
            <ul className="divide-y divide-border">{(rules ?? []).map((r) => (
              <li key={r.id} className="px-4 py-3 text-[13px]">
                <form action={saveRetention} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={r.id} />
                  <span className="min-w-[200px] flex-1 font-medium">{r.label}<span className="block text-[11px] font-normal text-muted">{tx('from {starts}', { starts: r.starts })}</span></span>
                  <input name="keep_years" defaultValue={numberInput(r.keep_years)} inputMode="numeric" className="input !w-20 text-end" aria-label={tx('Years')} /><span>{tx('years')}</span>
                  <input name="basis" defaultValue={r.basis ?? ''} className="input min-w-0 flex-1" aria-label={tx('Basis')} />
                  <button className="btn-ghost">{tx('Save')}</button>
                </form>
              </li>))}</ul>
            {!(rules ?? []).length && <Empty compact title={tx('No retention rules')} />}
          </Section>)}
      </div>
    </div>
  );
}
