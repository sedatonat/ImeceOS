'use client';
import { useState } from 'react';
import { tx } from '@/lib/tx';

type F = { key: string; label: string; type: string; sensitive?: boolean };

/** Field access for one role + module. A field is picked from the list and given a rule; without one it follows the module permission. */
export default function FieldPerms({ fields, init, base, role, module, action }: { fields: F[]; init: Record<string, string>; base: string; role: string; module: string; action: (f: FormData) => void }) {
  const [rules, setRules] = useState<Record<string, string>>(init);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(Object.keys(init).length > 0);
  const [pick, setPick] = useState('');
  const shown = fields.filter((f) => (!only || rules[f.key] !== undefined) && (!q || (f.label + ' ' + f.key).toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))));
  const free = fields.filter((f) => rules[f.key] === undefined);
  const put = (k: string, v: string) => setRules((r) => { const n = { ...r }; if (v === '') delete n[k]; else n[k] = v; return n; });
  const bulk = (v: string) => setRules((r) => { const n = { ...r }; shown.forEach((f) => (v === '' ? delete n[f.key] : (n[f.key] = v))); return n; });
  const baseL = base === 'write' ? tx('View + edit') : base === 'read' ? tx('Can only view') : tx('Hidden (module off)');
  return (
    <form action={action} className="card p-3">
      <input type="hidden" name="role" value={role} /><input type="hidden" name="module" value={module} />
      {Object.entries(rules).map(([k, v]) => <input key={k} type="hidden" name={`f:${k}`} value={v} />)}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={pick} onChange={(e) => { setPick(''); if (e.target.value) { put(e.target.value, 'read'); setOnly(true); } }} className="input !w-72">
          <option value="">{tx('+ Pick a field and add a rule…')}</option>
          {free.map((f) => <option key={f.key} value={f.key}>{f.label}{f.sensitive ? ` · ${tx('sensitive')}` : ''}</option>)}
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search fields…')} className="input !w-48" />
        <label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> {tx('only fields with rules')}</label>
        <button className="btn-gold ms-auto">{tx('Save ({n} rules)', { n: Object.keys(rules).length })}</button>
      </div>
      <p className="mb-2 text-[12px] text-muted">{tx('Without a rule the field follows the module permission:')} <b className="text-ink">{baseL}</b>. {tx('A rule only narrows; if the module has no write access the field stays read-only even with “view + edit”.')}</p>
      <div className="mb-2 flex flex-wrap gap-2 text-[11px]"><span className="text-muted">{tx('All listed:')}</span>
        <button type="button" onClick={() => bulk('hidden')} className="text-danger">{tx('hidden')}</button><button type="button" onClick={() => bulk('read')} className="text-warn">{tx('view only')}</button><button type="button" onClick={() => bulk('write')} className="text-ok">{tx('view + edit')}</button><button type="button" onClick={() => bulk('')} className="text-muted">{tx('remove rule')}</button></div>
      <div className="overflow-x-auto"><table className="tbl">
        <thead><tr><th>{tx('Field')}</th><th>{tx('Technical name')}</th><th>{tx('Data type')}</th>{[['', tx('From module')], ['hidden', tx('Hidden')], ['read', tx('Can only view')], ['write', tx('View + edit')]].map(([k, l]) => <th key={k} className="text-center">{l}</th>)}</tr></thead>
        <tbody>{shown.map((f) => {
          const v = rules[f.key] ?? '';
          return (
            <tr key={f.key} className={v === 'hidden' ? 'text-danger' : v === 'read' ? 'text-warn' : ''}>
              <td>{f.label}{f.sensitive && <span className="ms-2 rounded border border-warn px-1 text-[10px] text-warn">{tx('sensitive')}</span>}</td>
              <td className="font-mono text-[11px] text-muted">{f.key}</td><td className="text-[11px] text-muted">{f.type}</td>
              {['', 'hidden', 'read', 'write'].map((k) => <td key={k} className="text-center"><input type="radio" checked={v === k} onChange={() => put(f.key, k)} className="h-4 w-4" /></td>)}
            </tr>);
        })}</tbody>
      </table></div>
      {!shown.length && <p className="p-3 text-sm text-muted">{only ? tx('No rules in this module. Add one by picking a field from the list above, or turn off “only fields with rules”.') : tx('No matching field.')}</p>}
    </form>
  );
}
