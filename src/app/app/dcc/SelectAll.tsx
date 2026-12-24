'use client';
import { tx } from '@/lib/tx';
import { useEffect, useRef, useState } from 'react';

/** Number of checked boxes in a list + select all. Manages the name="…" checkboxes of the same form. */
export default function SelectAll({ name }: { name: string }) {
  const ref = useRef<HTMLLabelElement>(null);
  const [{ n, of }, set] = useState({ n: 0, of: 0 });
  const boxes = () => Array.from(ref.current?.closest('form')?.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"]`) ?? []);
  const count = () => { const b = boxes(), on = b.filter((x) => x.checked).length; set((was) => (was.n === on && was.of === b.length ? was : { n: on, of: b.length })); };
  useEffect(() => {
    const f = ref.current?.closest('form'), later = () => setTimeout(count); // a form is emptied after its reset event
    f?.addEventListener('change', count);
    f?.addEventListener('reset', later);
    return () => { f?.removeEventListener('change', count); f?.removeEventListener('reset', later); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(count); // after a save the list is another one
  return (
    <label ref={ref} className="flex items-center gap-2 text-[13px]">
      <input type="checkbox" aria-label={tx('Select all')} checked={n > 0 && n === of} onChange={(e) => { boxes().forEach((b) => { b.checked = e.target.checked; }); count(); }} />
      {n ? <b>{tx('{n} selected', { n })}</b> : <span className="text-muted">{tx('Select')}</span>}
    </label>
  );
}
