'use client';
import { useEffect, useRef, useState } from 'react';

/** Listede seçili kutu sayısı + tümünü seç. Aynı formdaki name="…" onay kutularını yönetir. */
export default function SelectAll({ name }: { name: string }) {
  const ref = useRef<HTMLLabelElement>(null);
  const [n, setN] = useState(0);
  const boxes = () => Array.from(ref.current?.closest('form')?.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"]`) ?? []);
  useEffect(() => {
    const f = ref.current?.closest('form');
    const on = () => setN(boxes().filter((b) => b.checked).length);
    f?.addEventListener('change', on);
    return () => f?.removeEventListener('change', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <label ref={ref} className="flex items-center gap-2 text-[13px]">
      <input type="checkbox" aria-label="Tümünü seç" onChange={(e) => { boxes().forEach((b) => { b.checked = e.target.checked; }); setN(e.target.checked ? boxes().length : 0); }} />
      {n ? <b>{n} seçili</b> : <span className="text-muted">Seç</span>}
    </label>
  );
}
