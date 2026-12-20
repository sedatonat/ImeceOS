'use client';
import { useRef } from 'react';
import { X } from 'lucide-react';
import { tx } from '@/lib/tx';

/** A code chosen from a list: type to search by code or name, ✕ clears it. */
export default function CodePicker({ name, codes, defaultValue }: { name: string; codes: { code: string; name: string }[]; defaultValue?: string | null }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <span className="flex items-center gap-1">
      <input ref={ref} name={name} list={`dl-${name}`} defaultValue={defaultValue ?? ''} placeholder={tx('Search by code or name')} autoComplete="off" className="input font-mono uppercase" />
      <button type="button" className="btn-ghost !px-2" title={tx('Clear')} aria-label={tx('Clear')} onClick={() => { if (ref.current) { ref.current.value = ''; ref.current.focus(); } }}><X size={14} /></button>
      <datalist id={`dl-${name}`}>{codes.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</datalist>
    </span>
  );
}
