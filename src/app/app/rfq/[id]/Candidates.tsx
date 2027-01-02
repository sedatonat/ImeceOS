'use client';
import { useState } from 'react';
import { Mail, Search } from 'lucide-react';
import type { BoardLine, Offer } from '@/lib/invite-board';
import { tx } from '@/lib/tx';
import { inviteAddress, inviteFirms } from '../invite-actions';

const STEP = 8;
/** Firms of the directory that sell the items but are not approved yet. They may quote; an order needs the approval first. Most come without an e-mail address, so each is added with one. */
export default function Candidates({ rfq, list, lines, all }: { rfq: string; list: Offer[]; lines: BoardLine[]; /** "invite all" covers those with an address */ all: boolean }) {
  const [q, setQ] = useState(''), [shown, setShown] = useState(STEP), [edit, setEdit] = useState<string | null>(null), fold = (s: string) => s.toLocaleLowerCase('tr-TR');
  const hit = q.trim() ? list.filter((c) => fold(`${c.name} ${c.city ?? ''}`).includes(fold(q.trim()))) : list, what = (c: Offer) => (c.lines.length === lines.length ? tx('All {n} line items', { n: lines.length }) : lines.filter((l) => c.lines.includes(l.no)).slice(0, 3).map((l) => l.item).join(', ') + (c.lines.length > 3 ? '…' : ''));
  return (
    <section id="adaylar" className="card scroll-mt-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pb-2.5 pt-3.5">
        <h2 className="text-[15px]">{tx('Fitting firms on TradeArtery ({n})', { n: list.length })}</h2><p className="me-auto text-[12px] text-muted">{all ? tx('Those with an e-mail address are invited with the big button.') : tx('Candidates: they can quote, an order needs their approval first.')}</p>
        {list.length > STEP && <label className="relative"><Search size={14} aria-hidden className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" /><input value={q} onChange={(e) => { setQ(e.target.value); setShown(STEP); }} placeholder={tx('Name or city')} aria-label={tx('Name or city')} className="input w-52 ps-8" /></label>}
      </div>
      <ul className="divide-y divide-border/70 border-t border-border/70">
        {hit.slice(0, shown).map((c) => (
          <li key={c.vendor_id} className="px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p className="min-w-0 flex-1 basis-60"><b className="font-medium">{c.name}</b> <span className="text-muted">{[c.city, what(c)].filter(Boolean).join(', ')}</span></p>
              {c.has_mail ? <form action={inviteFirms}><input type="hidden" name="rfq_id" value={rfq} /><input type="hidden" name="vendor_id" value={c.vendor_id} /><button className="btn-ghost">{tx('Invite')}</button></form>
                : edit !== c.vendor_id && <button type="button" className="btn-ghost" onClick={() => setEdit(c.vendor_id)}><Mail size={15} aria-hidden />{tx('Add an e-mail address and invite')}</button>}</div>
            {edit === c.vendor_id && <form action={inviteAddress} className="mt-2.5 flex flex-wrap items-end gap-2.5"><input type="hidden" name="rfq_id" value={rfq} /><input type="hidden" name="vendor_id" value={c.vendor_id} />
              <label className="flex-1 basis-56 text-[12px] text-muted">{tx('E-mail')}<input name="email" type="email" required autoFocus className="input" /></label><label className="flex-1 basis-44 text-[12px] text-muted">{tx('Name of the person')}<input name="name" className="input" /></label>
              <button className="btn-gold">{tx('Save and invite')}</button><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>{tx('Cancel')}</button></form>}
          </li>))}
        {hit.length === 0 && <li className="px-4 py-5 text-muted">{tx('No firm with this name.')}</li>}
      </ul>
      {hit.length > shown && <div className="border-t border-border/70 px-4 py-2.5"><button type="button" className="btn-ghost" onClick={() => setShown((n) => n + 30)}>{tx('Show more ({n})', { n: hit.length - shown })}</button></div>}
    </section>
  );
}
