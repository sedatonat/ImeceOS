'use client';
import { useState } from 'react';

/** Field checkboxes with a search box; a field hidden by the search stays chosen. */
export default function FieldPicker({ fields, chosen, placeholder }: { fields: [string, string][]; chosen: string[]; placeholder: string }) {
  const [q, setQ] = useState('');
  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} placeholder={placeholder} className="input !py-1" />
      <div className="mt-2 grid max-h-56 gap-x-3 overflow-auto sm:grid-cols-3">
        {fields.map(([k, l]) => (
          <label key={k} className={`items-center gap-2 py-0.5 text-[13px] ${l.toLocaleLowerCase().includes(q.toLocaleLowerCase()) ? 'flex' : 'hidden'}`}>
            <input type="checkbox" name="col" value={k} defaultChecked={chosen.includes(k)} />{l}
          </label>
        ))}
      </div>
    </div>
  );
}
