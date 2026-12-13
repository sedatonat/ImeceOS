import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, WizardSteps } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { completeTransfer } from '../actions';

/** Ambarlar arası transfer sihirbazı: 1 ambarlar + transfer eden → 2 kalem seç → 3 miktar + hedef lokasyon → 4 onay. */
export default async function Transfer({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const { supabase } = await requireActive();
  const g = (k: string) => (typeof searchParams[k] === 'string' ? (searchParams[k] as string) : '');
  const step = Number(g('adim') || 1);
  const sel = ([] as string[]).concat(searchParams.k ?? []);
  const { data: whs } = await supabase.from('warehouses').select('id, code, name').eq('is_active', true).order('code');
  const wn = (id: string) => { const w = whs?.find((x) => x.id === id); return w ? `${w.code} · ${w.name}` : '—'; };
  const Steps = () => <div className="mb-5 max-w-3xl"><WizardSteps steps={['Ambarlar', 'Kalem seç', 'Miktar ve hedef', 'Onay']} cur={step - 1} /></div>;
  const Hidden = () => <><input type="hidden" name="from" value={g('from')} /><input type="hidden" name="to" value={g('to')} /><input type="hidden" name="by" value={g('by')} /><input type="hidden" name="notes" value={g('notes')} /><input type="hidden" name="pallets" value={g('pallets')} /></>;

  if (step === 1) return (
    <div><PageHead title="Ambar transferi" back={{ href: '/app/warehouse', label: 'Ambar' }} kicker="Adım 1 · çıkış ve hedef ambar" /><div className="p-4 sm:p-6"><Steps />
      <form className="card grid max-w-3xl gap-3 p-5 sm:grid-cols-2"><input type="hidden" name="adim" value="2" />
        <div><label className="label">Çıkış ambarı</label><select name="from" required className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></div>
        <div><label className="label">Hedef ambar</label><select name="to" required className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></div>
        <div><label className="label">Transfer eden</label><input name="by" required className="input" /></div>
        <div><label className="label">Not</label><input name="notes" className="input" /></div>
        <div><label className="label">Palet / koli sayısı</label><input name="pallets" defaultValue="1" inputMode="numeric" className="input" /><p className="mt-1 text-[11px] text-muted">Her palet için etiket basılır: şantiye, PO, kalem, tanım, miktar.</p></div>
        <button className="btn-gold sm:col-span-2 sm:w-32">İleri →</button></form></div></div>
  );
  const { data: stock } = await supabase.from('v_stock').select('*').eq('warehouse_id', g('from')).gt('qty', 0).order('description');
  const key = (s: any) => `${s.inventory_item_id}|${s.location_id ?? ''}`;
  if (step === 2) return (
    <div><PageHead title="Ambar transferi" back={{ href: '/app/warehouse', label: 'Ambar' }} kicker={`Adım 2 · ${wn(g('from'))} → ${wn(g('to'))}`} /><div className="p-4 sm:p-6"><Steps />
      <form className="card overflow-x-auto p-2"><input type="hidden" name="adim" value="3" /><Hidden />
        <table className="tbl min-w-full"><thead><tr><th>Seç</th><th>Env.</th><th>Tanım</th><th>Lokasyon</th><th className="text-end">Stok</th><th>PO</th></tr></thead>
          <tbody>{(stock ?? []).map((s: any) => <tr key={key(s)}><td><input type="checkbox" name="k" value={key(s)} /></td><td className="font-mono">{s.inv_no}</td><td>{s.description}</td><td>{s.location_code ?? '—'}</td><td className="text-end">{fmtNum(s.qty, 3)} {s.unit}</td><td className="font-mono text-[11px]">{s.po_number ?? '—'}</td></tr>)}</tbody></table>
        {!stock?.length && <Empty compact title="Çıkış ambarında stok yok" text="Başka bir çıkış ambarı seçin." action={<Link href="?adim=1" className="btn-ghost">← Ambarları değiştir</Link>} />}
        <div className="flex justify-end gap-2 border-t border-border p-3"><Link href="?adim=1" className="btn-ghost">← Geri</Link><button className="btn-gold">İleri →</button></div></form></div></div>
  );
  const { data: locs } = await supabase.from('locations').select('id, code').eq('warehouse_id', g('to')).order('code');
  const chosen = (stock ?? []).filter((s: any) => sel.includes(key(s)));
  if (step === 3) return (
    <div><PageHead title="Ambar transferi" back={{ href: '/app/warehouse', label: 'Ambar' }} kicker="Adım 3 · miktar, hedef lokasyon, not" /><div className="p-4 sm:p-6"><Steps />
      <form className="card overflow-x-auto p-2"><input type="hidden" name="adim" value="4" /><Hidden />{sel.map((k) => <input key={k} type="hidden" name="k" value={k} />)}
        <table className="tbl"><thead><tr><th>Tanım</th><th>Mevcut lokasyon</th><th className="text-end">Stok</th><th>Transfer miktarı</th><th>Hedef lokasyon</th><th>Not</th></tr></thead>
          <tbody>{chosen.map((s: any) => <tr key={key(s)}><td>{s.description}</td><td>{s.location_code ?? '—'}</td><td className="text-end">{fmtNum(s.qty, 3)} {s.unit}</td>
            <td><input name={'q_' + key(s)} defaultValue={s.qty} className="input !w-24 !py-1" /></td><td><select name={'tl_' + key(s)} className="input !py-1"><option value="">—</option>{(locs ?? []).map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</select></td><td><input name={'n_' + key(s)} className="input !py-1" /></td></tr>)}</tbody></table>
        <div className="flex justify-end gap-2 border-t border-border p-3"><button className="btn-gold">İleri →</button></div></form></div></div>
  );
  return (
    <div><PageHead title="Ambar transferi" back={{ href: '/app/warehouse', label: 'Ambar' }} kicker="Adım 4 · gözden geçirin ve onaylayın" /><div className="p-4 sm:p-6"><Steps />
      <form action={completeTransfer} className="card overflow-x-auto p-2"><Hidden />{sel.map((k) => <input key={k} type="hidden" name="k" value={k} />)}
        <p className="flex flex-wrap items-center gap-2 p-3 text-sm"><Pill tone="gold">{wn(g('from'))}</Pill><span className="text-muted">→</span><Pill tone="ok">{wn(g('to'))}</Pill> · transfer eden {g('by')} {g('notes') && `· ${g('notes')}`}</p>
        <table className="tbl"><thead><tr><th>Tanım</th><th>Mevcut lokasyon</th><th className="text-end">Stok</th><th className="text-end">Transfer</th><th>Hedef lokasyon</th><th>Not</th></tr></thead>
          <tbody>{chosen.map((s: any) => { const k = key(s); return <tr key={k}><td>{s.description}<input type="hidden" name={'q_' + k} value={g('q_' + k)} /><input type="hidden" name={'tl_' + k} value={g('tl_' + k)} /><input type="hidden" name={'n_' + k} value={g('n_' + k)} /></td><td>{s.location_code ?? '—'}</td><td className="text-end">{fmtNum(s.qty, 3)}</td><td className="text-end">{g('q_' + k)}</td><td>{locs?.find((l) => l.id === g('tl_' + k))?.code ?? '—'}</td><td>{g('n_' + k)}</td></tr>; })}</tbody></table>
        <div className="flex justify-end border-t border-border p-3"><button className="btn-gold">Onayla ve transferi tamamla</button></div></form></div></div>
  );
}
