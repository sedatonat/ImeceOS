'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * Geri dönüşsüz işlem düğmesi (kapat, iptal, sil, reddet…): basınca küçük bir onay penceresi açılır,
 * "Evet" denince bulunduğu formu gönderir. Formun dışına konmaz; `name`/`value` gönderen düğme gibi iletilir.
 * `reason` verilirse pencerede gerekçe kutusu çıkar ve o adla forma eklenir (ör. kapatma gerekçesi).
 */
export default function ConfirmButton({
  children, className = 'btn-danger', title, message, confirmLabel, name, value, reason,
}: {
  children: ReactNode;
  className?: string;
  /** Pencere başlığı, ör. "Talep kapatılsın mı?" */
  title: string;
  /** Ne olacağını ve geri alınıp alınamayacağını söyleyen cümle. */
  message?: ReactNode;
  confirmLabel?: string;
  name?: string;
  value?: string;
  reason?: { name: string; label: string; required?: boolean; placeholder?: string };
}) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const dlg = useRef<HTMLDialogElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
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
    btn.form.requestSubmit(btn);
  };

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-haspopup="dialog">{children}</button>
      {/* Asıl gönderen düğme görünmez; name/value onunla gider. */}
      <button ref={submit} type="submit" name={name} value={value} hidden tabIndex={-1} aria-hidden />
      {reason && <input type="hidden" name={reason.name} value={why} />}
      <dialog ref={dlg} aria-labelledby={`${id}-t`} aria-describedby={message ? `${id}-m` : undefined} onClose={() => setOpen(false)} onCancel={() => setOpen(false)}
        className="w-[min(92vw,420px)] rounded-2xl border border-border bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/50">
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
          <button type="button" className="btn-ghost" onClick={() => setOpen(false)} autoFocus={!reason}>Vazgeç</button>
          <button type="button" className="btn-danger" onClick={go} disabled={!!reason?.required && !why.trim()}>{confirmLabel ?? 'Evet, devam et'}</button>
        </div>
      </dialog>
    </>
  );
}
