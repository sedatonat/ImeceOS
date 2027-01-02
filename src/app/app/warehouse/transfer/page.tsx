import { tx } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, WizardSteps } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum, amountInput } from '@/lib/format';
import { completeTransfer } from '../actions';
import DateField from '@/components/DateField';
import { todayIst } from '@/lib/day';

/** Inter-warehouse transfer wizard: 1 warehouses + transferred by → 2 select items → 3 quantity + destination location → 4 approval. */
export default async function Transfer(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const g = (k: string) => (typeof searchParams[k] === 'string' ? (searchParams[k] as string) : '');
  const step = Number(g('adim') || 1);
  let sel = ([] as string[]).concat(searchParams.k ?? []);
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  const mass = g('mass') === '1';
  const { data: whs } = await supabase.from('warehouses').select('id, code, name').eq('is_active', true).order('code');
  const wn = (id: string) => { const w = whs?.find((x) => x.id === id); return w ? `${w.code} · ${w.name}` : '—'; };
  const Steps = () => <div className="mb-5 max-w-3xl"><WizardSteps steps={[tx('Warehouse list'), tx('Select items'), tx('Quantity and destination'), tx('Approval')]} cur={step - 1} /></div>;
  const Hidden = () => <><input type="hidden" name="from" value={g('from')} /><input type="hidden" name="to" value={g('to')} /><input type="hidden" name="by" value={g('by')} /><input type="hidden" name="notes" value={g('notes')} /><input type="hidden" name="pallets" value={g('pallets')} />{['project_id', 'mass', 'date', 'date_reason'].map((k) => <input key={k} type="hidden" name={k} value={g(k)} />)}</>;

  if (step === 1) return (
    <div><PageHead title={tx('Warehouse transfer')} back={{ href: '/app/warehouse', label: tx('Warehouse') }} kicker={tx('Step 1 · source and destination warehouse')} /><div className="p-4 sm:p-6"><Steps />
      <form className="card grid max-w-3xl gap-3 p-5 sm:grid-cols-2"><input type="hidden" name="adim" value="2" />
        <div><label className="label">{tx('Source warehouse')}</label><select name="from" required className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></div>
        <div><label className="label">{tx('Destination warehouse')}</label><select name="to" required className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></div>
        <div><label className="label">{tx('Project')}</label><select name="project_id" className="input"><option value="">—</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></div>
        <div><label className="label">{tx('Is it a mass process?')}</label><select name="mass" required className="input"><option value="0">{tx('No')}</option><option value="1">{tx('Yes (all stock lines selected)')}</option></select></div>
        <div><label className="label">{tx('Transfer date')}</label><DateField name="date" required defaultValue={todayIst()} className="input" /></div>
        <div><label className="label">{tx('Back-dating reason')}</label><input name="date_reason" placeholder={tx('only for past dates')} className="input" /></div>
        <div><label className="label">{tx('Transferred by')}</label><input name="by" required className="input" /></div>
        <div><label className="label">{tx('Note')}</label><input name="notes" className="input" /></div>
        <div><label className="label">{tx('Number of pallets / packages')}</label><input name="pallets" defaultValue="1" inputMode="numeric" className="input" /><p className="mt-1 text-[11px] text-muted">{tx('A label is printed for each pallet: site, PO, item, description, quantity.')}</p></div>
        <button className="btn-gold sm:col-span-2 sm:w-32">{tx('Continue')} →</button></form></div></div>
  );
  const { data: stock } = await supabase.from('v_stock').select('*').eq('warehouse_id', g('from')).gt('qty', 0).order('description');
  const key = (s: any) => `${s.inventory_item_id}|${s.location_id ?? ''}`;
  if (step === 2) return (
    <div><PageHead title={tx('Warehouse transfer')} back={{ href: '/app/warehouse', label: tx('Warehouse') }} kicker={`${tx('Step {n}', { n: 2 })} · ${wn(g('from'))} → ${wn(g('to'))}`} /><div className="p-4 sm:p-6"><Steps />
      <form className="card overflow-x-auto p-2"><input type="hidden" name="adim" value="3" /><Hidden />
        <table className="tbl min-w-full"><thead><tr><th>{tx('Select')}</th><th>{tx('Inv.')}</th><th>{tx('Item name')}</th><th>{tx('Location')}</th><th className="text-end">{tx('Stock')}</th><th>PO</th></tr></thead>
          <tbody>{(stock ?? []).map((s: any) => <tr key={key(s)}><td><input type="checkbox" name="k" value={key(s)} defaultChecked={mass} /></td><td className="font-mono">{s.inv_no}</td><td>{s.description}</td><td>{s.location_code ?? '—'}</td><td className="text-end">{fmtNum(s.qty, 3)} {s.unit}</td><td className="font-mono text-[11px]">{s.po_number ?? '—'}</td></tr>)}</tbody></table>
        {!stock?.length && <Empty compact title={tx('No stock in the source warehouse')} text={tx('Choose another source warehouse.')} action={<Link href="?adim=1" className="btn-ghost">← {tx('Change warehouses')}</Link>} />}
        <div className="flex justify-end gap-2 border-t border-border p-3"><Link href="?adim=1" className="btn-ghost">← {tx('Back')}</Link><button className="btn-gold">{tx('Continue')} →</button></div></form></div></div>
  );
  const { data: locs } = await supabase.from('locations').select('id, code').eq('warehouse_id', g('to')).order('code');
  const chosen = (stock ?? []).filter((s: any) => sel.includes(key(s)));
  if (step === 3) return (
    <div><PageHead title={tx('Warehouse transfer')} back={{ href: '/app/warehouse', label: tx('Warehouse') }} kicker={tx('Step 3 · quantity, destination location, note')} /><div className="p-4 sm:p-6"><Steps />
      <form className="card overflow-x-auto p-2"><input type="hidden" name="adim" value="4" /><Hidden />{sel.map((k) => <input key={k} type="hidden" name="k" value={k} />)}
        <table className="tbl"><thead><tr><th>{tx('Item name')}</th><th>{tx('Current location')}</th><th className="text-end">{tx('Stock')}</th><th className="text-end">{tx('Transfer quantity')}</th><th>{tx('Destination location')}</th><th>{tx('New lot #')}</th><th>{tx('New expiry date')}</th><th>{tx('Note')}</th></tr></thead>
          <tbody>{chosen.map((s: any) => <tr key={key(s)}><td>{s.description}</td><td>{s.location_code ?? '—'}</td><td className="text-end">{fmtNum(s.qty, 3)} {s.unit}</td>
            <td className="text-end"><input inputMode="decimal" name={'q_' + key(s)} defaultValue={amountInput(s.qty, 6)} className="input !w-24 !py-1" /></td><td><select name={'tl_' + key(s)} className="input !py-1"><option value="">—</option>{(locs ?? []).map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</select></td><td><input name={'lot_' + key(s)} placeholder={tx('same')} className="input !w-28 !py-1" /></td><td><DateField name={'exp_' + key(s)} className="input !py-1" /></td><td><input name={'n_' + key(s)} className="input !py-1" /></td></tr>)}</tbody></table>
        <div className="flex justify-end gap-2 border-t border-border p-3"><button className="btn-gold">{tx('Continue')} →</button></div></form></div></div>
  );
  return (
    <div><PageHead title={tx('Warehouse transfer')} back={{ href: '/app/warehouse', label: tx('Warehouse') }} kicker={tx('Step 4 · review and confirm')} /><div className="p-4 sm:p-6"><Steps />
      <form action={completeTransfer} className="card overflow-x-auto p-2"><Hidden />{sel.map((k) => <input key={k} type="hidden" name="k" value={k} />)}
        <p className="flex flex-wrap items-center gap-2 p-3 text-sm"><Pill tone="gold">{wn(g('from'))}</Pill><span className="text-muted">→</span><Pill tone="ok">{wn(g('to'))}</Pill> · {tx('transferred by')} {g('by')} {g('notes') && `· ${g('notes')}`}</p>
        <table className="tbl"><thead><tr><th>{tx('Item name')}</th><th>{tx('Current location')}</th><th className="text-end">{tx('Stock')}</th><th className="text-end">{tx('Transfer')}</th><th>{tx('Destination location')}</th><th>{tx('Note')}</th></tr></thead>
          <tbody>{chosen.map((s: any) => { const k = key(s); return <tr key={k}><td>{s.description}<input type="hidden" name={'q_' + k} value={g('q_' + k)} /><input type="hidden" name={'tl_' + k} value={g('tl_' + k)} /><input type="hidden" name={'n_' + k} value={g('n_' + k)} /><input type="hidden" name={'lot_' + k} value={g('lot_' + k)} /><input type="hidden" name={'exp_' + k} value={g('exp_' + k)} /></td><td>{s.location_code ?? '—'}</td><td className="text-end">{fmtNum(s.qty, 3)}</td><td className="text-end">{g('q_' + k)}</td><td>{locs?.find((l) => l.id === g('tl_' + k))?.code ?? '—'}</td><td>{g('n_' + k)}</td></tr>; })}</tbody></table>
        <div className="flex justify-end border-t border-border p-3"><button className="btn-gold">{tx('Confirm and complete transfer')}</button></div></form></div></div>
  );
}
