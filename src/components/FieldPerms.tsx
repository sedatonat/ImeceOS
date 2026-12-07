'use client';
import { useState } from 'react';

type F = { key: string; label: string; type: string; sensitive?: boolean };

/** Bir rol + modül için alan erişimleri. Listeden alan seçilip kurala eklenir; kural yoksa alan modül yetkisini izler. */
export default function FieldPerms({ fields, init, base, role, module, action }: { fields: F[]; init: Record<string, string>; base: string; role: string; module: string; action: (f: FormData) => void }) {
  const [rules, setRules] = useState<Record<string, string>>(init);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(Object.keys(init).length > 0);
  const [pick, setPick] = useState('');
  const shown = fields.filter((f) => (!only || rules[f.key] !== undefined) && (!q || (f.label + ' ' + f.key).toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))));
  const free = fields.filter((f) => rules[f.key] === undefined);
  const put = (k: string, v: string) => setRules((r) => { const n = { ...r }; if (v === '') delete n[k]; else n[k] = v; return n; });
  const bulk = (v: string) => setRules((r) => { const n = { ...r }; shown.forEach((f) => (v === '' ? delete n[f.key] : (n[f.key] = v))); return n; });
  const baseL = base === 'write' ? 'Görür + yazar' : base === 'read' ? 'Sadece görür' : 'Gizli (modül kapalı)';
  return (
    <form action={action} className="card p-3">
      <input type="hidden" name="role" value={role} /><input type="hidden" name="module" value={module} />
      {Object.entries(rules).map(([k, v]) => <input key={k} type="hidden" name={`f:${k}`} value={v} />)}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={pick} onChange={(e) => { setPick(''); if (e.target.value) { put(e.target.value, 'read'); setOnly(true); } }} className="input !w-72">
          <option value="">+ Listeden alan seç ve kural ekle…</option>
          {free.map((f) => <option key={f.key} value={f.key}>{f.label}{f.sensitive ? ' · hassas' : ''}</option>)}
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Alan ara…" className="input !w-48" />
        <label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> yalnız kurallı alanlar</label>
        <button className="btn-gold ms-auto">Kaydet ({Object.keys(rules).length} kural)</button>
      </div>
      <p className="mb-2 text-[12px] text-muted">Kural yoksa alan modül yetkisini izler: <b className="text-ink">{baseL}</b>. Kural yalnız daraltır; modülde yazma yoksa “görür + yazar” seçilse de alan okunur kalır.</p>
      <div className="mb-2 flex flex-wrap gap-2 text-[11px]"><span className="text-muted">Listelenenlerin hepsi:</span>
        <button type="button" onClick={() => bulk('hidden')} className="text-danger">gizli</button><button type="button" onClick={() => bulk('read')} className="text-warn">sadece görür</button><button type="button" onClick={() => bulk('write')} className="text-ok">görür + yazar</button><button type="button" onClick={() => bulk('')} className="text-muted">kuralı kaldır</button></div>
      <table className="tbl">
        <thead><tr><th>Alan</th><th>Teknik ad</th><th>Tip</th>{[['', 'Modülden'], ['hidden', 'Gizli'], ['read', 'Sadece görür'], ['write', 'Görür + yazar']].map(([k, l]) => <th key={k} className="text-center">{l}</th>)}</tr></thead>
        <tbody>{shown.map((f) => {
          const v = rules[f.key] ?? '';
          return (
            <tr key={f.key} className={v === 'hidden' ? 'text-danger' : v === 'read' ? 'text-warn' : ''}>
              <td>{f.label}{f.sensitive && <span className="ms-2 rounded border border-warn px-1 text-[10px] text-warn">hassas</span>}</td>
              <td className="font-mono text-[11px] text-muted">{f.key}</td><td className="text-[11px] text-muted">{f.type}</td>
              {['', 'hidden', 'read', 'write'].map((k) => <td key={k} className="text-center"><input type="radio" checked={v === k} onChange={() => put(f.key, k)} className="h-4 w-4" /></td>)}
            </tr>);
        })}</tbody>
      </table>
      {!shown.length && <p className="p-3 text-sm text-muted">{only ? 'Bu modülde kural yok. Üstteki listeden alan seçerek ekleyin ya da “yalnız kurallı alanlar”ı kapatın.' : 'Eşleşen alan yok.'}</p>}
    </form>
  );
}
