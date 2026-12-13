'use client';
import { useRef } from 'react';
import { tx } from '@/lib/tx';

/** Stock code autocomplete: matches by code or description; picking one fills the unit and, if empty, the description. */
export default function StockPicker({ codes, name = 'stock_code', defaultValue }: { codes: { code: string; description: string; unit: string | null }[]; name?: string; defaultValue?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const onChange = () => {
    const v = ref.current?.value ?? '';
    const c = codes.find((x) => x.code === v);
    const form = ref.current?.form;
    if (!c || !form) return;
    const unit = form.elements.namedItem('unit') as HTMLInputElement | HTMLSelectElement | null;
    if (unit && c.unit) unit.value = c.unit;
    const d = form.elements.namedItem('description') as HTMLInputElement | null;
    if (d && !d.value) d.value = c.description;
  };
  return (
    <>
      <input ref={ref} name={name} list={`dl-${name}`} defaultValue={defaultValue} onChange={onChange} placeholder={tx('code or description')} className="input font-mono" autoComplete="off" />
      <datalist id={`dl-${name}`}>{codes.map((c) => <option key={c.code} value={c.code}>{c.description}{c.unit ? ` (${c.unit})` : ''}</option>)}</datalist>
    </>
  );
}
