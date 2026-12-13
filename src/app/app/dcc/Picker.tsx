'use client';
import { tx } from '@/lib/tx';
import { useMemo, useRef, useState } from 'react';
import { X, Building2, User, Users } from 'lucide-react';

export type Opt = { v: string; label: string; sub?: string; group?: string };

/** Person / company / team picker: search by typing, selections become chips and are submitted as hidden fields (u:… o:… t:…). */
export default function Picker({ name, options, initial = [], placeholder = tx('Search person, company or team…'), single = false, label, id, onChange }: { name: string; options: Opt[]; initial?: string[]; placeholder?: string; single?: boolean; label?: string; id?: string; onChange?: (v: string[]) => void }) {
  const [sel, setSel0] = useState<string[]>(initial.filter((v) => options.some((o) => o.v === v)));
  const setSel = (f: (s: string[]) => string[]) => setSel0((s) => { const n = f(s); onChange?.(n); return n; });
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const norm = (s: string) => s.toLocaleLowerCase('tr');
  const list = useMemo(() => {
    const t = norm(q.trim());
    return options.filter((o) => !sel.includes(o.v) && (!t || norm(`${o.label} ${o.sub ?? ''}`).includes(t))).slice(0, 40);
  }, [q, sel, options]);
  const add = (v: string) => { setSel((s) => (single ? [v] : [...s, v])); setQ(''); setHi(0); if (single) setOpen(false); box.current?.focus(); };
  const del = (v: string) => setSel((s) => s.filter((x) => x !== v));
  const icon = (v: string) => (v.startsWith('o:') ? <Building2 size={12} /> : v.startsWith('t:') ? <Users size={12} /> : <User size={12} />);
  return (
    <div className="relative">
      {label && <label htmlFor={id ?? `pk-${name}`} className="label">{label}</label>}
      {sel.map((v) => <input key={v} type="hidden" name={name} value={v} />)}
      <div className="input flex min-h-[40px] flex-wrap items-center gap-1 py-1" onClick={() => box.current?.focus()}>
        {sel.map((v) => {
          const o = options.find((x) => x.v === v);
          return (
            <span key={v} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[12px]" title={o?.sub}>
              {icon(v)}{o?.label ?? v}
              <button type="button" aria-label={tx('Remove {name}', { name: o?.label })} onClick={() => del(v)} className="text-muted hover:text-danger"><X size={12} /></button>
            </span>
          );
        })}
        <input
          ref={box} id={id ?? `pk-${name}`} value={q} placeholder={sel.length ? '' : placeholder} autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            if (e.key === 'Enter' && open && list[hi]) { e.preventDefault(); add(list[hi].v); }
            if (e.key === 'Backspace' && !q && sel.length) del(sel[sel.length - 1]);
          }}
          className="min-w-[8rem] flex-1 bg-transparent text-sm outline-none"
        />
      </div>
      {open && list.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-border bg-surface p-1 shadow-xl" role="listbox">
          {list.map((o, i) => (
            <li key={o.v} role="option" aria-selected={i === hi}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(o.v)} onMouseEnter={() => setHi(i)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[13px] ${i === hi ? 'bg-surface-2' : ''}`}>
                <span className="text-muted">{icon(o.v)}</span>
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.sub && <span className="truncate text-[11px] text-muted">{o.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
