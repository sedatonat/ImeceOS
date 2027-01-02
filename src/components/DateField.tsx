'use client';
import { useEffect, useRef, useState, type ChangeEvent, type InputHTMLAttributes } from 'react';
import { Calendar } from 'lucide-react';
import { isoToText, textToIso } from '@/lib/date-text';
import { tx } from '@/lib/tx';

/**
 * Date box: dd.mm.yyyy in every browser (e.g. 24.01.1996). The form still receives yyyy-mm-dd.
 * Used instead of <input type="date"> with the same props.
 */
export default function DateField({ name, value, defaultValue, onChange, className = 'input', required, disabled, form, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const initial = String(value ?? defaultValue ?? '').slice(0, 10);
  const [iso, setIso] = useState(initial);
  const [text, setText] = useState(isoToText(initial));
  const box = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => { if (value !== undefined && String(value) !== iso) { setIso(String(value)); setText(isoToText(String(value))); } }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { box.current?.setCustomValidity(text && !textToIso(text) ? tx('Type the date as dd.mm.yyyy (e.g. 24.01.1996).') : ''); }, [text]);
  useEffect(() => {
    const f = box.current?.form;
    if (!f) return;
    const reset = () => { setIso(initial); setText(isoToText(initial)); };
    f.addEventListener('reset', reset);
    return () => f.removeEventListener('reset', reset);
  }, [initial]);

  const commit = (next: string) => {
    setIso(next);
    onChange?.({ target: { value: next, name }, currentTarget: { value: next, name } } as unknown as ChangeEvent<HTMLInputElement>);
  };
  return (
    <span className={`relative inline-flex max-w-full align-middle ${/(^|\s)!?w-/.test(className) ? '' : 'w-full min-w-[8.5rem]'}`}>
      <input {...rest} ref={box} type="text" data-code inputMode="numeric" placeholder={tx('dd.mm.yyyy')} autoComplete="off" form={form} required={required} disabled={disabled} className={`${className} !pe-8`}
        value={text}
        onChange={(e) => { setText(e.target.value); commit(textToIso(e.target.value)); }}
        onBlur={() => { const v = textToIso(text); if (v) setText(isoToText(v)); }} />
      <button type="button" tabIndex={-1} disabled={disabled} aria-label={tx('Pick from calendar')} className="absolute end-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
        onClick={() => picker.current?.showPicker?.()}><Calendar size={14} /></button>
      <input ref={picker} type="date" tabIndex={-1} aria-hidden className="pointer-events-none absolute bottom-0 end-0 h-0 w-0 opacity-0" value={iso}
        onChange={(e) => { setText(isoToText(e.target.value)); commit(e.target.value); }} />
      {name && <input type="hidden" name={name} value={iso} form={form} disabled={disabled} />}
    </span>
  );
}
