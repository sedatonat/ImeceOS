'use client';
import { useMemo, useState } from 'react';
import { tx } from '@/lib/tx';

type M = { key: string; label: string; group: string };
type A = [string, string, string];

/** Module × action matrix; bulk ticking by row, column and group. Form fields are p:<module>:<action>. */
export default function PermMatrix({ mods, acts, init, role, action }: { mods: M[]; acts: A[]; init: Record<string, string[]>; role: string; action: (f: FormData) => void }) {
  const [st, setSt] = useState<Record<string, Set<string>>>(() => Object.fromEntries(mods.map((m) => [m.key, new Set(init[m.key] ?? [])])));
  const [q, setQ] = useState('');
  const groups = useMemo(() => Array.from(new Set(mods.map((m) => m.group))), [mods]);
  const set = (keys: string[], a: string[], on: boolean) => setSt((p) => { const n = { ...p }; keys.forEach((k) => { const s = new Set(n[k]); a.forEach((x) => (on ? s.add(x) : s.delete(x))); if (on && a.some((x) => x !== 'view')) s.add('view'); if (!on && a.includes('view')) s.clear(); n[k] = s; }); return n; });
  const all = acts.map(([a]) => a);
  const shown = mods.filter((m) => !q || m.label.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')));
  const count = Object.values(st).filter((s) => s.size).length;
  return (
    <form action={action} className="card overflow-x-auto p-3">
      <input type="hidden" name="role" value={role} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search modules…')} className="input !w-56" />
        <span className="text-[12px] text-muted">{tx('{n} modules on', { n: count })}</span>
        <button type="button" onClick={() => set(mods.map((m) => m.key), ['view'], true)} className="btn-ghost !py-1 text-[12px]">{tx('View all')}</button>
        <button type="button" onClick={() => set(mods.map((m) => m.key), all, false)} className="btn-ghost !py-1 text-[12px]">{tx('Turn all off')}</button>
        <button className="btn-gold ms-auto">{tx('Save')}</button>
      </div>
      <table className="tbl">
        <thead><tr><th>{tx('Module')}</th>{acts.map(([a, l, d]) => <th key={a} title={d} className="text-center"><button type="button" onClick={() => set(shown.map((m) => m.key), [a], !shown.every((m) => st[m.key].has(a)))} className="hover:text-gold">{l}</button></th>)}<th className="text-center">{tx('Row')}</th></tr></thead>
        {groups.map((g) => {
          const gm = shown.filter((m) => m.group === g);
          if (!gm.length) return null;
          return (
            <tbody key={g}>
              <tr><td colSpan={acts.length + 2} className="!pt-4"><span className="kicker text-gold">{g}</span>
                <button type="button" onClick={() => set(gm.map((m) => m.key), all, true)} className="ms-3 text-[11px] text-muted hover:text-gold">{tx('full access')}</button>
                <button type="button" onClick={() => set(gm.map((m) => m.key), ['view', 'export'], true)} className="ms-2 text-[11px] text-muted hover:text-gold">{tx('read only')}</button>
                <button type="button" onClick={() => set(gm.map((m) => m.key), all, false)} className="ms-2 text-[11px] text-muted hover:text-danger">{tx('turn off')}</button></td></tr>
              {gm.map((m) => (
                <tr key={m.key} className={st[m.key].size ? '' : 'text-muted'}>
                  <td>{m.label}</td>
                  {acts.map(([a]) => <td key={a} className="text-center"><input type="checkbox" name={`p:${m.key}:${a}`} value="1" checked={st[m.key].has(a)} onChange={(e) => set([m.key], [a], e.target.checked)} className="h-4 w-4 accent-[rgb(var(--c-gold))]" /></td>)}
                  <td className="text-center text-[11px]"><button type="button" onClick={() => set([m.key], all, st[m.key].size < all.length)} className="hover:text-gold">{st[m.key].size === all.length ? tx('select none') : tx('select all')}</button></td>
                </tr>))}
            </tbody>);
        })}
      </table>
      {q && mods.filter((m) => !shown.includes(m) && st[m.key].size).map((m) => acts.filter(([a]) => st[m.key].has(a)).map(([a]) => <input key={m.key + a} type="hidden" name={`p:${m.key}:${a}`} value="1" />))}
    </form>
  );
}
