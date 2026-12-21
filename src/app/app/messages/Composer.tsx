'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Send } from 'lucide-react';
import { tx } from '@/lib/tx';
import { sendMessage } from './actions';

/** Message box: Enter sends, Shift+Enter starts a new line. Sent without a form submit, so quick messages are not held back. */
export default function Composer({ channel, readOnly }: { channel: string; readOnly?: boolean }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); setText(''); setErr(null); }, [channel]);
  const send = () => {
    const body = text.trim();
    if (!body || busy) return;
    start(async () => {
      const e = await sendMessage(channel, body);
      if (e) { setErr(e); return; }
      setText(''); setErr(null); router.refresh();
    });
  };
  return (
    <div className="border-t border-border bg-surface px-3 py-2">
      {err && <p role="alert" className="pb-1 text-[12px] text-danger">{err}</p>}
      <div className="flex items-end gap-2">
        <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={4000} disabled={readOnly}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
          placeholder={readOnly ? tx('Read-only account: you cannot write.') : tx('Write a message…')} aria-label={tx('Message')}
          className="max-h-40 min-h-[40px] flex-1 resize-none rounded-2xl border border-border bg-canvas px-3 py-2 text-[14px] outline-none focus:border-gold/70" />
        <button type="button" onClick={send} disabled={busy || !text.trim() || readOnly} title={tx('Send')} aria-label={tx('Send')}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold text-on-gold disabled:opacity-40"><Send size={17} /></button>
      </div>
    </div>
  );
}

/** Keeps the conversation scrolled to the newest message when it opens and when new messages arrive. */
export function StickBottom({ id, n }: { id: string; n: number }) {
  useEffect(() => { const el = document.getElementById(id); if (el) el.scrollTop = el.scrollHeight; }, [id, n]);
  return null;
}
