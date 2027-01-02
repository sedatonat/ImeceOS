'use client';
import { useState, useTransition } from 'react';
import { Bell, Check, Megaphone, PhoneCall, Send } from 'lucide-react';
import Link from 'next/link';
import DateField from '@/components/DateField';
import { SCOPES, scopeOf, type Scope } from '@/lib/invite-board';
import { tx } from '@/lib/tx';
import { inviteAll, keepChoice, openToAll, remindFirms } from '../invite-actions';
import { createFollowups } from '../tender-actions';

export type Waiting = { approved: number; known: number; unknown: number; noted: number };

/** The big button of the board. Whom it covers stands beside it, stays as chosen and can be changed at any time. */
export default function InviteHead({ rfq, left, asked, owing, late, scope: kept, everybody, may, mail, notice, suggest }: {
  rfq: string; /** not invited yet: approved firms, candidates with and without an address, bidders noted by hand */ left: Waiting; asked: number; /** firms a reminder would reach */ owing: number; /** firms that owe a price, reminded or not */ late: number;
  scope: string | null; everybody: boolean; may: boolean; /** the site can send e-mail */ mail: boolean; notice: string; /** the request has no last day yet: the one to offer */ suggest: string | null;
}) {
  const [scope, setScope] = useState<Scope>(scopeOf(kept)), [due, setDue] = useState(suggest ?? ''), [, keep] = useTransition();
  const n = left.approved + left.noted + (scope === 'all' ? left.known : 0), id = <input type="hidden" name="rfq_id" value={rfq} />;
  const say = [
    n > 0 ? (left.approved > 0 ? tx('{n} approved firms sell these items and get the invitation.', { n: left.approved }) : null) : asked > 0 ? tx('Everybody is invited. A firm approved later shows up here.') : tx('No firm was found for these items. Add one below, or set the category of the items.'),
    left.noted > 0 ? tx('{n} bidders noted earlier get it too.', { n: left.noted }) : null,
    scope === 'apart' ? tx('Candidates from TradeArtery stay below and are added one by one.') : scope === 'approved' ? tx('Candidates are not shown.') : left.known > 0 ? tx('{n} candidates with an e-mail address are invited as well.', { n: left.known }) : null,
    scope === 'all' && left.unknown > 0 ? tx('{n} candidates need an e-mail address first.', { n: left.unknown }) : null,
  ].filter(Boolean).join(' ');
  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3.5 px-4 py-4">
        {(n > 0 || (asked === 0 && may)) && may && <form action={inviteAll} className="max-sm:w-full">{id}<input type="hidden" name="scope" value={scope} />{suggest && <input type="hidden" name="due" value={due} />}<button disabled={n === 0} className="btn-gold min-h-[50px] px-5 text-[16px] disabled:opacity-50 max-sm:w-full"><Send size={18} aria-hidden />{n > 0 ? tx('Invite all firms ({n})', { n }) : tx('Invite all firms')}</button></form>}
        {asked > 0 && n === 0 && <span className="inline-flex min-h-[50px] items-center gap-2 rounded-lg bg-ok/15 px-4 text-[15px] font-medium text-ok"><Check size={18} aria-hidden />{tx('{n} firms invited', { n: asked })}</span>}
        {owing > 0 && may && <form action={remindFirms} className="max-sm:w-full">{id}<button className={`${n > 0 ? 'btn-ghost' : 'btn-gold'} min-h-[50px] px-5 text-[15px] max-sm:w-full`}><Bell size={17} aria-hidden />{tx('Remind those who have not quoted ({n})', { n: owing })}</button></form>}
        <label className="grid gap-1 max-sm:w-full"><span className="text-[12px] text-muted">{tx('Whom to invite')}</span>
          <select value={scope} onChange={(e) => { const v = e.target.value as Scope; setScope(v); keep(() => keepChoice('rfq.invite_scope', v)); }} className="input min-h-[40px] sm:w-[280px]">{SCOPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {suggest && n > 0 && may && <label className="grid gap-1 max-sm:w-full"><span className="text-[12px] text-muted">{tx('Last day for quotes')}</span><DateField value={due} onChange={(e) => setDue(e.target.value)} className="input min-h-[40px] sm:!w-[160px]" /></label>}
        <p className="min-w-0 flex-1 basis-64 text-muted" aria-live="polite">{say}</p>
      </div>
      {may && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t border-border/70 px-4 py-3">
          <form action={openToAll} className="min-w-0 flex-1 basis-80">{id}<input type="hidden" name="on" value={everybody ? '' : 'true'} />
            <button role="switch" aria-checked={everybody} className="flex items-center gap-2.5 text-start">
              <span aria-hidden className={`relative h-[22px] w-10 shrink-0 rounded-full border ${everybody ? 'border-ok bg-ok' : 'border-border bg-surface-2'}`}><i className={`absolute top-[2px] h-4 w-4 rounded-full shadow ${everybody ? 'start-[20px] bg-white' : 'start-[2px] bg-muted'}`} /></span>
              <span><b className="font-medium">{tx('Open to everybody')}</b><span className="ms-2 text-muted">{everybody ? tx('Firms with a sign-in that were not invited see it too and can join.') : tx('Only invited firms see it.')}</span></span>
            </button></form>
          {asked > 0 && <Link href={notice} scroll={false} className="btn-ghost"><Megaphone size={15} aria-hidden />{tx('Write to all firms')}</Link>}
          {late > 0 && <form action={createFollowups}>{id}<input type="hidden" name="days" value="2" /><button className="btn-ghost" title={tx('A task "call this firm" for each firm without a quote, when the RFQ closes within 2 days')}><PhoneCall size={15} aria-hidden />{tx('Create call tasks')}</button></form>}
        </div>)}
      {!mail && <p className="border-t border-border/70 px-4 py-2.5 text-[13px] text-warn">{tx('E-mail is not set up on this site. Invited firms see the RFQ when they sign in; send them the address of the page yourself.')}</p>}
    </section>
  );
}
