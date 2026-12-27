import { dbMessage } from '@/lib/db-message';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';
import { requireActive } from '@/lib/session';
import { Pill, Section } from '@/components/ui';
import { INVITE_STATUS, ORG_KIND, PARTY, QC, dt } from '@/lib/qaqc';
import { Chips, Empty, F, Head, NotInstalled } from '../ui';
import { cancelInvite, inviteBulk, resendInvite } from '../actions';

export const dynamic = 'force-dynamic';

const TABS: [string, string][] = L([['PENDING', 'Awaiting sign-up'], ['ACCEPTED', 'Account opened'], ['OTHER', 'Cancelled / skipped'], ['all', 'All']]);

/** External user invitation (Q-22): consultant, employer, subcontractor, vendor, authority. One by one or in bulk (paste list / CSV).
 *  An admin invitation is pre-approval (the account opens immediately); with a Quality team invitation the account opens after admin approval and is linked to the company and projects then. */
export default async function Invites(props: { searchParams: Promise<{ all?: string; s?: string; batch?: string; ok?: string; err?: string; warn?: string }> }) {
  const sp = await props.searchParams;
  const { supabase, profile } = await requireActive();
  const { data: can, error } = await supabase.rpc('user_invite_can');
  if (error) return <NotInstalled />;
  if (!can) return (
    <div className="min-w-0"><Head kicker={tx('invitations')} title={tx('External user invitations')} />
      <p className="p-6 text-[13px] text-muted">{tx('Invitations are sent only by admins and the Quality team.')}</p></div>);
  const admin = profile.role === 'admin';
  const [{ data: orgs }, { data: pjs }, { data: inv }] = await Promise.all([
    supabase.from('dc_orgs').select('id, code, name, kind, is_home').eq('is_active', true).order('name'),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('user_invites').select('*, org:org_id(name, kind)').order('invited_at', { ascending: false }).limit(500),
  ]);
  const rows = (inv ?? []) as any[];
  const pj = Object.fromEntries((pjs ?? []).map((p: any) => [p.id, p.job_no]));
  const tab = sp.batch ? 'batch' : sp.s ?? 'PENDING';
  const list = rows.filter((r) => tab === 'batch' ? r.batch_id === sp.batch : tab === 'all' ? true : tab === 'OTHER' ? ['CANCELLED', 'SKIPPED'].includes(r.status) : r.status === tab);
  const mail = !!process.env.SUPABASE_SERVICE_ROLE_KEY || !!process.env.RESEND_API_KEY;
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const expired = (r: any) => r.status === 'PENDING' && r.expires_at < new Date().toISOString();

  return (
    <div className="min-w-0">
      <Head kicker={tx('invitations')} title={tx('External user invitations')} sub={tx('Consultant, employer, subcontractor, vendor and authority users enter the system with their own accounts; inspection signatures, ITP decisions and handover signatures are made in their name. A person\'s QA/QC party comes from the type of the company they are linked to (consultant company → consultant).')} />
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,440px)_1fr]">
        <Section title={tx('Send invitation')} sub={tx('One person or a list. You can copy and paste columns from Excel.')}>
          <form action={inviteBulk} className="space-y-3">
            <F l={tx('Company')}>
              <select name="org_id" className="input" defaultValue="">
                <option value="">{tx('Select company…')}</option>
                {(orgs ?? []).filter((o: any) => admin || !o.is_home).map((o: any) => <option key={o.id} value={o.id}>{o.name} · {ORG_KIND[o.kind]?.l ?? o.kind} → {PARTY[ORG_KIND[o.kind]?.party] ?? ''}</option>)}
                <option value="new">{tx('+ New company…')}</option>
              </select>
            </F>
            <details className="rounded-lg border border-border/70 p-3"><summary className="cursor-pointer text-[13px]">{tx('If the company is not listed')}</summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_150px]">
                <F l={tx('Company name')}><input name="new_org_name" className="input" placeholder={tx('e.g. ABC Consulting')} /></F>
                <F l={tx('Type / kind')}><select name="new_org_kind" className="input">{Object.entries(ORG_KIND).filter(([k]) => k !== 'home').map(([k, x]) => <option key={k} value={k}>{x.l}</option>)}</select></F>
                <F l={tx('Short code (in numbers)')}><input name="new_org_code" className="input" placeholder={tx('automatic')} maxLength={6} /></F>
              </div>
              <p className="mt-1 text-[11px] text-muted">{tx('The company is added to the DCC companies; it is also used in correspondence and document codes.')}</p>
            </details>
            <div><p className="label">{tx('Projects')}</p>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-border/70 p-2">{(pjs ?? []).map((p: any) => <label key={p.id} className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="project" value={p.id} className="h-4 w-4" />{p.job_no} · {p.name}</label>)}</div>
              <p className="mt-1 text-[11px] text-muted">{tx('The company is linked to these projects (DCC project companies); notifications come from these projects.')}</p></div>
            <F l={tx('People · one person per line')}><textarea name="list" rows={7} className="input font-mono text-[12px]" placeholder={tx('jane.doe@abcconsulting.com; Jane Doe; Inspection engineer john@abcconsulting.com; John Smith; Project manager')} /></F>
            <F l={tx('or a CSV / text file')}><input type="file" name="file" accept=".csv,.txt,text/csv,text/plain" className="input !py-1.5 text-[12px]" /></F>
            <p className="text-[11px] text-muted">{tx('Columns: email · full name · job title (separated by tab, semicolon or comma). Header row and empty lines are skipped; at most 300 people at a time.')}</p>
            <F l={tx('Invitation note (added to the email)')}><input name="note" className="input" placeholder={tx('e.g. For Block A inspection signatures')} /></F>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="send" defaultChecked={mail} disabled={!mail} className="h-4 w-4" />{tx('Send invitation email')}</label>
            {!mail && <p className="text-[11px] text-warn">{tx('Email service is not configured (SUPABASE_SERVICE_ROLE_KEY or RESEND_API_KEY). The invitation is still saved; send this address to the person:')}{' '}<b>{site}</b>{' '}{tx('— when they sign up with the same email')}{' '}{admin ? tx('the account opens without waiting for approval') : tx('the account opens after admin approval')}.</p>}
            <button className="btn-gold w-full">{tx('Invite')}</button>
          </form>
        </Section>

        <Section title={tab === 'batch' ? tx('Rows of this bulk invitation') : tx('Invitations')} pad={false}
          action={<Chips items={TABS.map(([k, l]) => [k, l, k === 'all' ? rows.length : rows.filter((r) => (k === 'OTHER' ? ['CANCELLED', 'SKIPPED'].includes(r.status) : r.status === k)).length])} cur={tab} href={(k) => `${QC}/invites?s=${k}`} />}>
          {!list.length ? <div className="p-4"><Empty t={tx('No invitations')} text={tx('Invite one person or a list with the form on the left.')} /></div> : (
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{tx('Person')}</th><th>{tx('Company · party')}</th><th>{tx('Projects')}</th><th>{tx('Status')}</th><th>{tx('Invitation')}</th><th /></tr></thead>
              <tbody>{firstRows(list, sp).map((r) => (
                <tr key={r.id}>
                  <td><p className="font-medium">{[r.first_name, r.last_name].filter(Boolean).join(' ') || '—'}</p><p className="text-[12px] text-muted">{r.email}{r.title ? ` · ${r.title}` : ''}</p></td>
                  <td className="text-[13px]">{r.org?.name}<p className="text-[11px] text-muted">{PARTY[ORG_KIND[r.org?.kind]?.party] ?? ''}</p></td>
                  <td className="text-[12px] text-muted">{(r.project_ids ?? []).map((x: string) => pj[x]).filter(Boolean).join(', ') || '—'}</td>
                  <td><Pill tone={expired(r) ? 'danger' : INVITE_STATUS[r.status]?.tone}>{expired(r) ? tx('Expired') : INVITE_STATUS[r.status]?.l}</Pill>
                    {r.result_note && <p className="mt-0.5 text-[11px] text-muted">{dbMessage(r.result_note)}</p>}
                    {r.accepted_at && <p className="mt-0.5 text-[11px] text-muted">{dt(r.accepted_at)}</p>}</td>
                  <td className="text-[12px] text-muted">{dt(r.invited_at)}<br />{r.mailed_at ? tx('email sent') : tx('no email')}</td>
                  <td className="whitespace-nowrap text-end">{r.status === 'PENDING' && <>
                    <form action={resendInvite.bind(null, r.id)} className="inline"><button className="text-[12px] text-gold">{tx('Resend')}</button></form>
                    <form action={cancelInvite.bind(null, r.id)} className="ms-3 inline"><button className="text-[12px] text-muted hover:text-danger">{tx('Revoke')}</button></form></>}</td>
                </tr>))}</tbody>
            </table><MoreRows of={list.length} /></div>)}
        </Section>
      </div>
    </div>
  );
}
