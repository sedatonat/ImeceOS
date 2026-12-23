'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { KanbanSquare, Send } from 'lucide-react';
import { tx } from '@/lib/tx';
import { sendCardComment, sendMessage } from './actions';

/** Message box: Enter sends, Shift+Enter starts a new line. Sent without a form submit, so quick messages are not held back. */
export default function Composer({ channel, card, cards = [], readOnly }: { channel: string; card?: string; cards?: { key: string; title: string }[]; readOnly?: boolean }) {
  const [pick, setPick] = useState<string | null>(null); // text typed in the card picker; null = closed
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); setText(''); setErr(null); setPick(null); }, [channel]);
  const q = (pick ?? '').toLocaleLowerCase('tr-TR');
  const hits = cards.filter((c) => `${c.key} ${c.title}`.toLocaleLowerCase('tr-TR').includes(q)).slice(0, 8);
  const attach = (key: string) => { setText((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}${key} `); setPick(null); box.current?.focus(); };
  const send = () => {
    const body = text.trim();
    if (!body || busy) return;
    start(async () => {
      const e = await (card ? sendCardComment(card, body) : sendMessage(channel, body));
      if (e) { setErr(e); return; }
      setText(''); setErr(null); router.refresh();
    });
  };
  return (
    <div className="border-t border-border bg-surface px-3 py-2">
      {err && <p role="alert" className="pb-1 text-[12px] text-danger">{err}</p>}
      {pick !== null && (
        <div className="mb-2 rounded-xl border border-border bg-canvas p-2">
          <input autoFocus value={pick} onChange={(e) => setPick(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setPick(null); if (e.key === 'Enter' && hits[0]) attach(hits[0].key); }} placeholder={tx('Find a card by number or name')} aria-label={tx('Find a card by number or name')} className="input !py-1.5 text-[13px]" />
          <ul className="mt-1">{hits.map((c) => <li key={c.key}><button type="button" onClick={() => attach(c.key)} className="flex w-full gap-2 rounded-lg px-2 py-1.5 text-start text-[13px] hover:bg-surface-2"><span className="shrink-0 font-mono text-muted">{c.key}</span><span className="truncate">{c.title}</span></button></li>)}</ul>
          {!hits.length && <p className="px-2 py-1.5 text-[12px] text-muted">{tx('No card found.')}</p>}
        </div>)}
      <div className="flex items-end gap-2">
        {!readOnly && <button type="button" onClick={() => setPick(pick === null ? '' : null)} aria-expanded={pick !== null} title={tx('Attach a card')} aria-label={tx('Attach a card')} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border text-muted hover:text-ink"><KanbanSquare size={17} /></button>}
        <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={4000} disabled={readOnly}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
          placeholder={readOnly ? tx('Read-only account: you cannot write.') : tx('Write a message…')} aria-label={tx('Message')}
          className="max-h-40 min-h-[40px] flex-1 resize-none rounded-2xl border border-border bg-canvas px-3 py-2 text-[14px] outline-none focus:border-gold/70" />
        <button type="button" onClick={send} disabled={busy || !text.trim() || readOnly} title={tx('Send')} aria-label={tx('Send')}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-gold text-on-gold disabled:opacity-40"><Send size={17} /></button>
      </div>
    </div>
  );
}

/** Keeps the conversation scrolled to the newest message when it opens and when new messages arrive. */
export function StickBottom({ id, n }: { id: string; n: number }) {
  useEffect(() => { const el = document.getElementById(id); if (el) el.scrollTop = el.scrollHeight; }, [id, n]);
  return null;
}
