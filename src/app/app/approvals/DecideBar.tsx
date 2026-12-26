'use client';
import { useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { tx } from '@/lib/tx';
import { decideHere } from './actions';

/** The note and the answers, always in sight. A reason is asked for only when the record is refused or put on hold. */
export default function DecideBar({ kind, id, name, next, hold }: { kind: string; id: string; name: string; next: string; hold: boolean }) {
  const note = useRef<HTMLTextAreaElement>(null);
  const reason = (on: boolean) => () => { if (note.current) note.current.required = on; };
  return (
    <form action={decideHere} className="card sticky bottom-[calc(64px_+_env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center gap-2 p-3 md:bottom-3">
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><input type="hidden" name="name" value={name} /><input type="hidden" name="next" value={next} />
      <textarea ref={note} name="remarks" rows={1} maxLength={500} placeholder={hold ? tx('Note (required to reject or put on hold)') : tx('Note (required to reject)')} aria-label={tx('Note')} className="input min-h-[40px] min-w-0 flex-[1_1_18rem] resize-none" />
      <Answers hold={hold} reason={reason} />
    </form>
  );
}

function Answers({ hold, reason }: { hold: boolean; reason: (on: boolean) => () => void }) {
  const busy = useFormStatus().pending; // no second answer while the first is being saved
  return (
    <div className="flex flex-1 flex-wrap justify-end gap-2 sm:flex-none">
      <button name="decision" value="declined" disabled={busy} onClick={reason(true)} className="btn-danger">{tx('Reject')}</button>
      {hold && <button name="decision" value="suspended" disabled={busy} onClick={reason(true)} className="btn-ghost">{tx('Put on hold')}</button>}
      <button name="decision" value="approved" disabled={busy} onClick={reason(false)} className="btn-gold">{tx('Approve')}</button>
    </div>
  );
}
