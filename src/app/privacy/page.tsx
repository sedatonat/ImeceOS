import { createClient } from '@/lib/supabase/server';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { L, tx, uiLang } from '@/lib/tx';
import { PRIVACY_SECTIONS as PRIVACY_SECTIONS_TR } from '@/locales/tr/privacy-notice';
import { CONSENTS, PRIVACY_SECTIONS, PRIVACY_VERSION } from './metin';
import { giveConsent, openPrivacyRequest } from './actions';

export const dynamic = 'force-dynamic';

const KIND: Record<string, string> = L({ access: 'Access to my data', rectify: 'Correction', erase: 'Erasure / anonymization' });
const ST: Record<string, string> = L({ open: 'Received', in_progress: 'Being reviewed', done: 'Resolved', rejected: 'Rejected' });

/** KVKK privacy notice (versioned). A signed-in user also sees their consents and requests here. */
export default async function Privacy(props: { searchParams: Promise<{ ok?: string; hata?: string }> }) {
  const searchParams = await props.searchParams;
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [{ data: consents }, { data: requests }] = user
    ? await Promise.all([
      supabase.from('core_consents').select('kind, version, accepted_at').eq('user_id', user.id).order('accepted_at', { ascending: false }),
      supabase.from('core_privacy_requests').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
    ])
    : [{ data: null }, { data: null }];
  const missing = user ? CONSENTS.filter((c) => !(consents ?? []).some((x) => x.kind === c.kind && x.version === c.version)) : [];
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 text-[15px] leading-relaxed text-[#d8d2c6]">
      <a href={user ? '/app' : '/'} className="text-sm text-gold">← ImeceOS</a>
      <h1 className="mt-6 text-2xl font-semibold text-ink">{tx('Personal data protection privacy notice')}</h1>
      <p className="mt-1 text-sm text-muted">{tx('Version {v} · Draft: the legal department must approve it before release; parts in square brackets are filled in per organisation.', { v: fmtDate(PRIVACY_VERSION) })}</p>
      {searchParams.ok && <p className="mt-4 rounded-xl border border-ok/40 bg-ok/10 px-4 py-2 text-sm text-ok">{searchParams.ok}</p>}
      {searchParams.hata && <p className="mt-4 rounded-xl border border-danger/40 bg-danger/10 px-4 py-2 text-sm text-danger">{searchParams.hata}</p>}

      {(uiLang() === 'tr' ? PRIVACY_SECTIONS_TR : PRIVACY_SECTIONS).map((s) => (
        <section key={s.title} className="mt-6">
          <h2 className="text-[17px] font-semibold text-ink">{s.title}</h2>
          {s.body.map((p, i) => <p key={i} className="mt-2">{p}</p>)}
        </section>))}

      {user && (
        <section className="mt-10 rounded-2xl border border-border p-5">
          <h2 className="text-[17px] font-semibold text-ink">{tx('Your consents')}</h2>
          {(consents ?? []).length
            ? <ul className="mt-2 text-sm">{(consents ?? []).map((c, i) => <li key={i}>{c.kind === 'terms' ? tx('Terms of use') : tx('Privacy notice')} · {tx('version {v}', { v: c.version })} · {fmtDateTime(c.accepted_at)}</li>)}</ul>
            : <p className="mt-2 text-sm text-muted">{tx('No consent on record.')}</p>}
          {missing.length > 0 && (
            <form action={giveConsent} className="mt-3">
              <p className="text-sm">{tx('I have read the current version of this notice; I accept that my account is opened after admin approval and that my actions are written to the audit trail.')}</p>
              <button className="btn-gold mt-2">{tx('I have read it, I accept')}</button>
            </form>)}
        </section>)}

      {user && (
        <section className="mt-6 rounded-2xl border border-border p-5">
          <h2 className="text-[17px] font-semibold text-ink">{tx('Submit a request')}</h2>
          <form action={openPrivacyRequest} className="mt-3 grid gap-3 text-sm">
            <select name="kind" className="input" defaultValue="access">{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <textarea name="detail" rows={3} className="input" placeholder={tx('Briefly describe your request (e.g. which information is wrong)')} />
            <button className="btn-gold w-fit">{tx('Send request')}</button>
          </form>
          {(requests ?? []).length > 0 && (
            <ul className="mt-4 divide-y divide-border text-sm">{(requests ?? []).map((r) => (
              <li key={r.id} className="py-2">
                <span className="font-medium">{KIND[r.kind]}</span> · {ST[r.status]} · {tx('answer due {date}', { date: fmtDate(r.due_on) })}
                {r.answer && <span className="block text-muted">{r.answer}</span>}
              </li>))}</ul>)}
        </section>)}
    </main>
  );
}
