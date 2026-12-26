'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { tx } from '@/lib/tx';

/**
 * Button for irreversible actions (close, cancel, delete, reject…): opens a small confirmation window
 * and submits the surrounding form on "Yes". Never place it outside a form; `name`/`value` are sent like a submitter's.
 * With `reason` the window shows a reason box, added to the form under that name (e.g. closing reason).
 */
export default function ConfirmButton({
  children, className = 'btn-danger', title, message, confirmLabel, name, value, reason, formAction, label, hint, unchecked, good,
}: {
  children: ReactNode;
  className?: string;
  /** Window title, e.g. "Close the requisition?" */
  title: string;
  /** A sentence saying what will happen and whether it can be undone. */
  message?: ReactNode;
  confirmLabel?: string;
  name?: string;
  value?: string;
  reason?: { name: string; label: string; required?: boolean; placeholder?: string };
  /** Its own server action, when the form around it saves. */
  formAction?: (f: FormData) => void | Promise<void>;
  /** What a button without words does (for screen readers), and the text shown when the pointer rests on it. */
  label?: string;
  hint?: string;
  /** Fields that are empty or wrong do not hold it back: the record is deleted, not saved. */
  unchecked?: boolean;
  /** The answer is not a loss (many approvals at once): the button that confirms is not red. */
  good?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const dlg = useRef<HTMLDialogElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const pressed = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const go = () => {
    const btn = submit.current;
    if (!btn?.form) return;
    if (reason?.required && !why.trim()) return;
    setOpen(false);
    const said = pressed.current;
    if (said) { said.disabled = false; setTimeout(() => { said.disabled = true; }); } // the form is sent right after this line
    btn.form.requestSubmit(btn);
  };

  return (
    <>
      {/* A field left empty is shown at once, not after the question. */}
      <button type="button" className={className} onClick={() => { if (unchecked || submit.current?.form?.reportValidity() !== false) setOpen(true); }} aria-haspopup="dialog" aria-label={label} title={hint}>{children}</button>
      {/* The real submitter is hidden; name/value go with it. React does not send the value of a button with an action of its own (see ActionButton). */}
      {formAction
        ? <>{name && <input ref={pressed} type="hidden" name={name} value={value} disabled />}<button ref={submit} type="submit" formAction={formAction} formNoValidate={unchecked} hidden tabIndex={-1} aria-hidden /></>
        : <button ref={submit} type="submit" name={name} value={value} formNoValidate={unchecked} hidden tabIndex={-1} aria-hidden />}
      {reason && <input type="hidden" name={reason.name} value={why} />}
      <dialog ref={dlg} aria-labelledby={`${id}-t`} aria-describedby={message ? `${id}-m` : undefined} onClose={() => setOpen(false)} onCancel={() => setOpen(false)}
        className="w-[min(92vw,420px)] rounded-2xl whitespace-normal border border-border bg-surface p-0 text-start text-ink shadow-2xl backdrop:bg-black/50">
        <div className="p-5">
          <p id={`${id}-t`} className="text-[16px] font-semibold">{title}</p>
          {message && <div id={`${id}-m`} className="mt-2 text-[13px] text-muted">{message}</div>}
          {reason && (
            <label className="mt-4 block">
              <span className="label">{reason.label}{reason.required && <span className="text-danger"> *</span>}</span>
              <textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={3} placeholder={reason.placeholder} className="input" autoFocus />
            </label>)}
        </div>
        <div className="flex justify-end gap-2 border-t border-border bg-canvas/60 px-5 py-3">
          <button type="button" className="btn-ghost" onClick={() => setOpen(false)} autoFocus={!reason}>{tx('Cancel')}</button>
          <button type="button" className={good ? 'btn-gold' : 'btn-danger'} onClick={go} disabled={!!reason?.required && !why.trim()}>{confirmLabel ?? tx('Yes, continue')}</button>
        </div>
      </dialog>
    </>
  );
}
