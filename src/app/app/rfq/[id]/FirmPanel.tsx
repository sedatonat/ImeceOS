import Link from 'next/link';
import { Eye, FileText, Mail, PencilLine, Phone } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SidePanel } from '@/components/ui';
import ConfirmButton from '@/components/ConfirmButton';
import RfqTalk from '@/components/RfqTalk';
import { fmtDay, fmtTime } from '@/lib/format';
import { gone, NO_BID, noBid, reached, standingOf, STEPS, type Board, type BoardFirm, type BoardLine } from '@/lib/invite-board';
import { money, type Said } from '@/lib/supplier';
import { tx } from '@/lib/tx';
import { setBidderPassive } from '../actions';
import { saveNoBid } from '../tender-actions';
import { closePerson, inviteAddress, inviteFirms, remindFirms, sayToFirm } from '../invite-actions';
import { Word } from './InviteTable';

const at = (v?: string | null) => (v ? `${fmtDay(v)} ${fmtTime(v)}` : '');
const MAIL: Record<string, () => string> = {
  opened: () => tx('opened'), delivered: () => tx('arrived'), sent: () => tx('sent, not confirmed yet'), waiting: () => tx('on its way'), bounced: () => tx('came back'), failed: () => tx('could not be sent'),
};

const PAPER: Record<string, () => string> = { technical: () => tx('Technical'), price: () => tx('With prices') };

/** Everything about one firm of the RFQ: how far it is, the talk, its people, and what to do next. */
export default async function FirmPanel({ supabase, rfq, f, board, sells, open, may, people: keep, prices, close, nda, focus }: {
  supabase: SupabaseClient; rfq: string; f: BoardFirm; board: Board; sells: BoardLine[]; open: boolean; may: boolean; /** may change the people of a firm */ people: boolean; /** sees prices */ prices: boolean; close: string; nda: string | null; focus?: string;
}) {
  const [{ data: people }, { data: mails }, { data: talk }, { data: invite }] = await Promise.all([
    supabase.from('sp_accounts').select('id, email, name, phone, role, status, user_id').eq('vendor_id', f.vendor).neq('status', 'blocked').order('created_at').order('id'),
    supabase.from('rfq_mails').select('id, account_id, kind, status, error, created_at, opened_at').eq('rfq_id', rfq).eq('vendor_id', f.vendor).order('created_at', { ascending: false }).order('id').limit(100),
    f.sent_at ? supabase.rpc('rfq_talk', { p_rfq: rfq, p_vendor: f.vendor, p_after: null }) : Promise.resolve({ data: null }),
    supabase.from('rfq_invites').select('id').eq('rfq_id', rfq).eq('vendor_id', f.vendor).maybeSingle(),
  ]);
  const { data: papers } = invite ? await supabase.from('attachments').select('id, file_name, category, created_at').eq('doc_type', 'rfq_offer').eq('doc_id', invite.id).order('created_at').order('id') : { data: null };
  const s = standingOf(f, board, open), n = reached(f), when = [f.sent_at, f.mail === 'delivered' || f.mail === 'opened' ? f.mail_at : null, f.opened_at, f.entered_at, f.answer === 'yes' ? f.answered_at : null, f.quoted_at], t = talk as { talk: Said[]; read_at: string | null } | null;
  const ids = <><input type="hidden" name="rfq_id" value={rfq} /><input type="hidden" name="vendor_id" value={f.vendor} /></>, last = (id: string) => (mails ?? []).find((m) => m.account_id === id), h3 = 'mb-2 text-[14px] font-semibold';
  const talking = f.sent_at && <RfqTalk rfq={rfq} vendor={f.vendor} start={t?.talk ?? []} readAt={t?.read_at} may={may} to={f.name} send={sayToFirm} />;
  const persons = (
    <section id="kisiler" className="scroll-mt-4"><h3 className={h3}>{tx('People of the firm')}</h3>
      <ul className="divide-y divide-border/70">{(people ?? []).map((p) => { const m = last(p.id); return (
        <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"><div className="min-w-0 flex-1 basis-56"><b className="font-medium">{p.name ?? p.email}</b><span className="block break-all text-[12px] text-muted">{[p.name ? p.email : null, p.phone].filter(Boolean).join(' · ')}</span>
          <span className="block text-[12px] text-muted">{m ? <>{tx('Last mail {when}:', { when: at(m.created_at) })} <span className={m.status === 'bounced' || (m.status === 'failed' && m.error !== 'off') ? 'text-danger' : ''}>{m.error === 'off' ? tx('not sent, e-mail is switched off') : (m.opened_at ? MAIL.opened : MAIL[m.status])?.()}</span></> : tx('No mail for this RFQ yet')}{' · '}{p.user_id ? tx('has signed in before') : tx('never signed in')}</span></div>
          <a href={`mailto:${p.email}`} aria-label={tx('Write an e-mail to {name}', { name: p.name ?? p.email })} className="btn-ghost px-2.5"><Mail size={15} aria-hidden /></a>{p.phone && <a href={`tel:${p.phone.replace(/[^\d+]/g, '')}`} aria-label={tx('Call {name}', { name: p.name ?? p.email })} className="btn-ghost px-2.5"><Phone size={15} aria-hidden /></a>}
          {keep && <form action={closePerson}><input type="hidden" name="rfq_id" value={rfq} /><input type="hidden" name="id" value={p.id} /><ConfirmButton className="btn-ghost text-danger" title={tx('Remove this person?')} message={tx('{email} can no longer sign in for this firm. What was written and sent so far stays.', { email: p.email })}>{tx('Remove')}</ConfirmButton></form>}</li>); })}
        {!people?.length && <li className="py-2 text-muted">{f.sample ? tx('This is a sample record: nothing is ever sent to it.') : tx('Nobody can sign in for this firm yet. Add the e-mail address of a person.')}</li>}</ul>
      {keep && !f.sample && (f.closed ? <p className="mt-2 text-[12px] text-muted">{tx('While its closed envelope waits, nobody can be added to the firm.')}</p> : (
        <form action={inviteAddress} className="mt-2 grid gap-2 sm:grid-cols-2" data-reset>{ids}<label className="text-[12px] text-muted">{tx('E-mail')}<input name="email" type="email" required className="input" /></label><label className="text-[12px] text-muted">{tx('Name')}<input name="name" className="input" /></label><label className="text-[12px] text-muted">{tx('Phone')}<input name="phone" type="tel" className="input" /></label>
          <div className="flex items-end"><button className="btn-ghost w-full">{open && !gone(f) ? tx('Add and invite') : tx('Add')}</button></div></form>))}
    </section>);
  return (
    <SidePanel title={f.name} close={close} sub={[f.city, f.standing === 'candidate' ? tx('Candidate: an order needs its approval first') : tx('Approved firm'), nda].filter(Boolean).join(' · ')}>
      <div className="space-y-5 text-[13px]">
        <div className="flex flex-wrap items-center gap-2"><Word s={s} />{s.sub && <span className="text-muted">{s.sub}</span>}{f.total != null && !gone(f) && <b className="font-semibold tabular-nums">{money(f.total, f.currency)}</b>}{f.inside && <span className="inline-flex items-center gap-1.5 text-ok"><i aria-hidden className="h-2 w-2 rounded-full bg-ok" />{tx('On the page now')}</span>}
          {f.closed && !board.sealed && <Link href={`/app/rfq/${rfq}?sekme=teknik`} className="btn-ghost ms-auto">{tx('To the technical evaluation')}</Link>}
          {may && s.act === 'remind' && <form action={remindFirms} className="ms-auto">{ids}<button className="btn-gold">{tx('Remind')}</button></form>}{may && s.act === 'invite' && <form action={inviteFirms} className="ms-auto">{ids}<button className="btn-gold">{tx('Invite')}</button></form>}</div>
        <ol className="relative">{STEPS.map((x, i) => { const done = i < n && (n < 6 || !!f.sent_at || i === 5); return (
          <li key={x} className={`relative flex items-baseline justify-between gap-3 pb-2.5 ps-7 ${done ? '' : 'text-muted'}`}>{i < 5 && <i aria-hidden className={`absolute bottom-0 start-[6px] top-[10px] w-[3px] ${i < n - 1 && done ? 'bg-side' : 'bg-border'}`} />}<i aria-hidden className={`absolute start-0 top-[3px] h-[15px] w-[15px] rounded-full border-[3px] ${done ? 'border-side bg-side' : 'border-border bg-surface'}`} /><span>{x}</span><span className="tabular-nums text-muted">{done ? at(when[i]) : ''}</span></li>); })}</ol>
        {f.reminders > 0 && <p className="text-muted">{tx('Reminded {n} times, last on {when}.', { n: f.reminders, when: at(f.reminded_at) })}</p>}
        {focus === 'kisiler' && persons}
        {talking || <p className="text-muted">{tx('The talk with the firm opens with the invitation.')}</p>}
        {!!papers?.length && <section><h3 className={h3}>{tx('Documents of the firm')}</h3><ul className="divide-y divide-border/70">{papers.map((p) => <li key={p.id} className="flex items-center gap-2.5 py-1.5"><FileText size={16} aria-hidden className="shrink-0 text-muted" /><a href={`/api/file/${p.id}`} className="min-w-0 flex-1 truncate hover:underline">{p.file_name}</a><span className="shrink-0 text-[12px] text-muted">{[PAPER[p.category]?.(), fmtDay(p.created_at)].filter(Boolean).join(' · ')}</span></li>)}</ul></section>}
        {focus !== 'kisiler' && persons}
        {sells.length > 0 && <section><h3 className={h3}>{tx('Items it sells')}</h3><p className="text-muted">{sells.map((l) => l.item).join(', ')}</p></section>}
        {n < 6 && may && <section><h3 className={h3}>{tx('Why no quote?')}</h3>
          {f.answer === 'no' ? <p>{[noBid(f.reason), f.note].filter(Boolean).join(': ') || tx('The firm gave no reason.')}</p> : (
            <form action={saveNoBid} className="grid gap-2 sm:grid-cols-2">{ids}<select name="no_bid_reason" defaultValue={f.reason ?? ''} aria-label={tx('Reason')} className="input"><option value="">{tx('No reason recorded')}</option>{NO_BID.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><input name="no_bid_note" defaultValue={f.note ?? ''} placeholder={tx('Note')} aria-label={tx('Note')} className="input" />
              <label className="flex items-center gap-2"><input type="checkbox" name="called" />{f.called_at ? tx('Called again (last {when})', { when: at(f.called_at) }) : tx('I called the firm')}</label><button className="btn-ghost">{tx('Save')}</button></form>)}</section>}
        <div className="flex flex-wrap gap-2 border-t border-border/70 pt-4">
          {prices && f.sent_at && <Link href={`/supplier/rfq/${rfq}?as=${f.vendor}`} className="btn-ghost"><Eye size={15} aria-hidden />{tx('See what the firm sees')}</Link>}
          {may && open && !gone(f) && <Link href={`/app/rfq/${rfq}?sekme=teklif#v-${f.vendor}`} className="btn-ghost"><PencilLine size={15} aria-hidden />{tx('Enter its quote')}</Link>}
          <Link href={`/app/vendors/${f.vendor}`} className="btn-ghost">{tx('Card of the firm')}</Link>
          {may && open && f.answer !== 'no' && <form action={setBidderPassive}>{ids}<input type="hidden" name="on" value={f.out ? '0' : '1'} />{f.out ? <button className="btn-ghost">{tx('Put back on the list')}</button> : <ConfirmButton className="btn-ghost text-danger" title={tx('Take {name} off the list?', { name: f.name })} message={tx('The firm sees that this RFQ is closed for it and can no longer quote. You can put it back at any time.')}>{tx('Take off the list')}</ConfirmButton>}</form>}
        </div>
      </div>
    </SidePanel>
  );
}
