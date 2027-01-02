'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { dbMessage } from '@/lib/db-message';
import { fmtDateTimeS, fmtDay } from '@/lib/format';
import { createClient } from '@/lib/supabase/client';
import type { OneRfq } from '@/lib/supplier';
import { tx } from '@/lib/tx';

/** Questions about the RFQ. The answer goes to every firm, without the name of the one that asked. */
export default function Ask({ rfq: r, may }: { rfq: OneRfq; may: boolean }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState(''), router = useRouter(), list = r.questions ?? [];
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setBad('');
    const { error } = await createClient().rpc('sp_say', { p_rfq: r.id, p_body: text, p_kind: 'question' });
    setBusy(false);
    if (error) setBad(dbMessage(error.message)); else { setText(''); router.refresh(); }
  }
  if (!list.length && !may) return null;
  return (
    <section className="card overflow-hidden">
      <div className="px-4 pb-2 pt-3.5"><h2 className="text-[15px]">{tx('Questions and answers')}</h2><p className="text-[12px] text-muted">{tx('The answer goes to all firms. Nobody sees who asked.')}{may && r.questions_until ? ` ${tx('Questions until {when}.', { when: fmtDateTimeS(r.questions_until) })}` : ''}</p></div>
      {list.length > 0 && <ul className="divide-y divide-border/70 border-t border-border/70">{list.map((q) => <li key={q.id} className="px-4 py-3"><p className="font-medium">{q.body}</p><p className="mt-1 whitespace-pre-wrap">{q.answer ?? <span className="text-muted">{tx('No answer yet.')}</span>}</p><span className="text-[12px] text-muted">{[q.mine && tx('Your question'), fmtDay(q.answered_at ?? q.at)].filter(Boolean).join(' · ')}</span></li>)}</ul>}
      {may && (
        <form onSubmit={go} data-nodraft className="flex flex-wrap items-center gap-2 border-t border-border/70 px-4 py-3"><input className="input flex-1 basis-56" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder={tx('What is not clear?')} aria-label={tx('Your question')} /><button className="btn-ghost" disabled={busy || !text.trim()}>{tx('Send the question')}</button>
          {bad && <p role="alert" className="basis-full text-danger">{bad}</p>}</form>)}
    </section>
  );
}
