'use client';
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Megaphone, Send } from 'lucide-react';
import { dbMessage } from '@/lib/db-message';
import { fmtDay, fmtTime } from '@/lib/format';
import { createClient } from '@/lib/supabase/client';
import type { Said } from '@/lib/supplier';
import { tx } from '@/lib/tx';

/** One talk between the buyer and one firm. Both sides use it, and new lines come in while the page is open.
 *  `send` is given on the side of the company, where a message may also leave as an e-mail; a firm writes straight to the database.
 *  With `firms` (name of each) and no `vendor` the company reads the talks with all firms in one list, and what it writes goes to all of them. */
export default function RfqTalk({ rfq, vendor = null, start, readAt = null, may = true, to, send, tall, firms, head, hint }: {
  rfq: string; vendor?: string | null; start: Said[]; readAt?: string | null; may?: boolean; to: string; send?: (rfq: string, vendor: string | null, body: string) => Promise<{ error?: string }>; tall?: boolean; firms?: Record<string, string>; /** stands in place of the title */ head?: ReactNode; /** what stands in the empty box */ hint?: string;
}) {
  const [list, setList] = useState(start), [read, setRead] = useState(readAt), [text, setText] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  const box = useRef<HTMLUListElement>(null), last = useRef(start[start.length - 1]?.at ?? null), low = useRef(true);

  const pull = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    const { data } = await createClient().rpc('rfq_talk', { p_rfq: rfq, p_vendor: vendor, p_after: last.current }), d = data as { talk: Said[]; read_at: string | null } | null;
    if (!d) return;
    setRead(d.read_at);
    if (!d.talk.length) return;
    last.current = d.talk[d.talk.length - 1].at;
    setList((l) => [...l, ...d.talk.filter((m) => !l.some((x) => x.id === m.id))]);
    if (may) for (const v of firms && !vendor ? new Set(d.talk.filter((m) => !m.mine).map((m) => m.vendor ?? null)) : d.talk.some((m) => !m.mine) ? [vendor] : []) void createClient().rpc('rfq_read', { p_rfq: rfq, p_vendor: v });
  }, [rfq, vendor, may, firms]);
  useEffect(() => {
    if (may && !(firms && !vendor)) void createClient().rpc('rfq_read', { p_rfq: rfq, p_vendor: vendor });
    if (!start.length) void pull();
    const t = setInterval(pull, 5000), seen = () => void pull();
    document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); };
  }, [rfq, vendor, may, pull]); // eslint-disable-line react-hooks/exhaustive-deps
  // The newest line stays in sight, unless the reader has scrolled up.
  useEffect(() => { const el = box.current; if (el && low.current) el.scrollTop = el.scrollHeight; }, [list]);

  async function go(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setBad('');
    const wrong = send ? (await send(rfq, vendor, body)).error : (await createClient().rpc('sp_say', { p_rfq: rfq, p_body: body, p_kind: 'chat' })).error?.message;
    setBusy(false);
    if (wrong) return setBad(dbMessage(wrong));
    setText(''); low.current = true; await pull();
  }
  const mine = [...list].reverse().find((m) => m.mine && m.kind === 'chat'), seen = !!mine && !!read && Date.parse(read) >= Date.parse(mine.at);
  return (
    <section id="talk" aria-label={tx('Messages')} className={`card flex scroll-mt-4 flex-col overflow-hidden ${tall ? 'h-[min(68vh,640px)]' : ''}`}>
      {head ?? <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-2 pt-3.5"><h2 className="text-[15px]">{tx('Messages')}</h2><span className="text-[12px] text-muted">{tx('With {name}. Other firms do not see this.', { name: to })}</span></div>}
      <ul ref={box} aria-live="polite" onScroll={(e) => { const el = e.currentTarget; low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }} className={`flex-1 space-y-2.5 overflow-y-auto px-4 pb-3 ${tall ? '' : 'max-h-[340px] min-h-[130px]'}`}>
        {list.length === 0 && <li className="py-6 text-center text-muted">{tx('No message yet.')}</li>}
        {list.map((m, i) => { const day = fmtDay(m.at), fresh = i === 0 || fmtDay(list[i - 1].at) !== day; return (
          <Fragment key={m.id}>
            {fresh && <li className="pt-1 text-center text-[12px] text-muted" suppressHydrationWarning>{day}</li>}
            {m.kind === 'notice' ? (
              <li className="rounded-lg bg-warn/15 px-3 py-2.5"><span className="flex items-center gap-1.5 text-[12px]"><Megaphone size={13} aria-hidden />{tx('To all firms')} · {fmtTime(m.at)}</span><p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p></li>
            ) : (
              <li className={`flex flex-col ${m.mine ? 'items-end' : 'items-start'}`}><span className="text-[12px] text-muted">{firms && m.vendor ? (m.mine ? tx('To {name}', { name: firms[m.vendor] ?? '—' }) : firms[m.vendor] ?? '—') : m.mine ? tx('You') : m.who ?? to}, {fmtTime(m.at)}</span>
                <p className={`mt-0.5 max-w-[86%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 ${m.mine ? 'ink bg-side text-ink' : 'bg-surface-2'}`}>{m.body}</p>{m.id === mine?.id && seen && <span className="mt-0.5 text-[11px] text-muted">{tx('Read')}</span>}</li>)}
          </Fragment>); })}
      </ul>
      {bad && <p role="alert" className="px-4 pb-2 text-danger">{bad}</p>}
      {may && (
        <form onSubmit={go} data-nodraft className="flex items-end gap-2 border-t border-border/70 px-3 py-3">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(5, Math.max(1, text.split('\n').length))} maxLength={4000} enterKeyHint="send" placeholder={hint ?? tx('Write to {name}', { name: to })} aria-label={tx('Message')} className="input min-h-[42px] flex-1 resize-none"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void go(); } }} />
          <button className="btn-ghost min-h-[42px] px-3" disabled={busy || !text.trim()} aria-label={tx('Send')}><Send size={17} aria-hidden /></button>
        </form>)}
    </section>
  );
}
