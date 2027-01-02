'use client';
import { useState } from 'react';
import RfqTalk from '@/components/RfqTalk';
import { tx } from '@/lib/tx';
import { sayToFirm } from '../invite-actions';

/** The talks with the firms of an RFQ in one box: all together, or one firm. What is written under "All firms" goes to every firm. */
export default function RfqMessages({ rfq, firms, may, first }: { rfq: string; firms: { id: string; name: string; unread: number }[]; may: boolean; first: string | null }) {
  const [to, setTo] = useState(first), names = Object.fromEntries(firms.map((f) => [f.id, f.name]));
  return (
    <RfqTalk key={to ?? 'all'} rfq={rfq} vendor={to} start={[]} may={may} to={to ? names[to] ?? '—' : tx('all firms')} send={sayToFirm} firms={names} hint={to ? undefined : tx('Write an announcement to all firms')}
      head={<div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 pt-3"><h2 className="text-[15px]">{tx('Messages')}</h2>
        <select value={to ?? ''} onChange={(e) => setTo(e.target.value || null)} aria-label={tx('With whom')} className="input w-auto max-w-[260px]"><option value="">{tx('All firms')}</option>{firms.map((f) => <option key={f.id} value={f.id}>{f.unread ? `${f.name} (${f.unread})` : f.name}</option>)}</select></div>} />
  );
}
