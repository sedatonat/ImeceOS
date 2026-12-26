import { MoreFields, Select } from '@/components/ui';
import { tx, L as labels } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { amountInput, fmtNum, fmtDate } from '@/lib/format';
import { saveMinStock, deleteMinStock, approveMinStock, createReorderMr, applyMinSuggestion, saveStockSettings } from '../actions';
import { minStockPlan, holdingCost, suggestMin } from '@/lib/minstock';
import { AbcBadge } from '@/components/AbcBadge';
import ActionButton from '@/components/ActionButton';
import { numberInput } from '@/lib/number';
import DeleteButton from '@/components/DeleteButton';

const POLICY = labels<[string, string][]>([['fixed', 'Fixed quantity'], ['cover', 'Cover N days'], ['eoq', 'Economic order (EOQ ≈)']]);

/**
 * Minimum stock (the site team's design): base stock + reorder point (min + lead time × daily usage) + order policy.
 * Suggestion is based on stock position: on hand + on the way (open on approved orders) + open requisitions (v_min_stock). Matches by stock code if the rule has one.
 * Warehouse chief defines → cost unit approves → the same material group is collected into one MR → MR opens (manually or automatically).
 */
export default async function MinStock({ searchParams }: { searchParams: { w?: string; e?: string } }) {
  const { supabase } = await requireActive();
  const [{ data: whs }, { data: rules }, { data: nums }] = await Promise.all([
    supabase.from('warehouses').select('id, code, name').order('code'),
    supabase.from('min_stock').select('*, warehouses(code), mr:last_mr_id(id, number)').order('material_group').order('description'),
    supabase.from('v_min_stock').select('id, on_hand, on_order, open_req, held_qty'),
  ]);
  const [{ data: usage }, { data: cfg }] = await Promise.all([supabase.from('v_min_stock_usage').select('*'), supabase.from('wh_stock_settings').select('*').maybeSingle()]);
  const use = (id: string) => (usage ?? []).find((u: any) => u.id === id) ?? ({} as any);
  const wid = searchParams.w ?? whs?.[0]?.id;
  const calc = (r: any) => { const u = use(r.id); return minStockPlan(r, (nums ?? []).find((n: any) => n.id === r.id) ?? {}, { S: u.ordering_cost, H: holdingCost(u.unit_cost, u.holding_pct, r.holding_cost) }); };
  // Suggestions only (never written automatically): derived daily usage and min = safety stock z·sqrt(L·σd² + d²·σL²).
  const sug = (r: any) => { const u = use(r.id); return { u, s: suggestMin({ d: u.d_avg, sd: u.d_sd, L: r.lead_days, sL: Number(u.lt_n) > 1 ? u.lt_sd : 0, abc: u.abc_class, levels: { A: u.service_a, B: u.service_b, C: u.service_c } }) }; };
  const L = (rules ?? []).filter((r: any) => !wid || r.warehouse_id === wid).map((r: any) => ({ r, c: calc(r), g: sug(r) }));
  const ap = (id: string, field: string, v: number) => <ActionButton formAction={applyMinSuggestion} name="apply" value={`${id}|${field}|${v}`} formNoValidate className="ms-1 text-[11px] text-gold" title={tx('Apply suggestion (rule goes back to cost approval)')}>{tx('apply')}</ActionButton>;
  const due = L.filter((x) => x.c.state !== 'ok' && x.r.status === 'approved');
  const groups = Array.from(new Set(L.map((x) => x.r.material_group ?? tx('(no group)'))));
  const edit = (rules ?? []).find((r: any) => r.id === searchParams.e);
  const C = { under: 'text-danger', reorder: 'text-warn', ok: '' } as const;
  return (
    <div>
      <PageHead title={tx('Minimum stock')} kicker={tx('Base stock · reorder point = min + lead time × daily usage · order policy · cost approval · grouped MR')}>
        <form className="flex gap-2"><select name="w" defaultValue={wid} className="input !w-56">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>
      </PageHead>
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="card p-3"><p className="kicker">{tx('Rule count')}</p><p className="font-mono text-xl">{L.length}</p></div>
            <div className="card p-3"><p className="kicker">{tx('At reorder point')}</p><p className="font-mono text-xl text-warn">{L.filter((x) => x.c.state === 'reorder').length}</p></div>
            <div className="card p-3"><p className="kicker">{tx('Below base stock')}</p><p className="font-mono text-xl text-danger">{L.filter((x) => x.c.state === 'under').length}</p></div>
          </div>
          <form action={createReorderMr} className="card overflow-x-auto p-2">
            <input type="hidden" name="warehouse_id" value={wid} />
            <div className="flex flex-wrap items-center gap-3 p-2"><p className="min-w-[12rem] flex-1 font-semibold">{tx('Rules · by material group')}</p>{due.length > 0 && <button className="btn-gold">{tx('Open MR from selected ({n} suggestions)', { n: due.length })}</button>}</div>
            <table className="tbl"><thead><tr><th></th><th>{tx('Stock code')}</th><th>{tx('Item name')}</th><th className="text-end">{tx('Stock')}</th><th className="text-end" title={tx('Still open on approved orders')}>{tx('On the way')}</th><th className="text-end" title={tx('Requisitions not yet ordered + unapproved orders')}>{tx('On requisition')}</th><th className="text-end">Min</th><th className="text-end" title={tx('Suggested min = safety stock by ABC service level; suggested reorder point in brackets')}>{tx('Suggested min')}</th><th className="text-end">{tx('Reorder point')}</th><th className="text-end">{tx('Days left')}</th><th className="text-end" title={tx('Manual value / suggested from the last 90 days of issues to site (transfers, returns, custody and count adjustments excluded)')}>{tx('Daily usage')}</th><th>{tx('Policy')}</th><th className="text-end">{tx('Suggested order')}</th><th>{tx('Approval')}</th><th>{tx('Last MR')}</th><th></th></tr></thead>
              {groups.map((g) => (
                <tbody key={g}><tr><td colSpan={16} className="bg-surface-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{g}</td></tr>
                  {L.filter((x) => (x.r.material_group ?? tx('(no group)')) === g).map(({ r, c, g: { u, s } }) => (
                    <tr key={r.id} className={C[c.state as keyof typeof C]}>
                      <td>{c.state !== 'ok' && r.status === 'approved' && <input type="checkbox" name="rid" value={r.id} defaultChecked />}</td>
                      <td className="font-mono text-[12px]">{r.stock_code ?? '—'}</td><td><AbcBadge cls={u.abc_class} /> {r.description}{r.auto_mr && <span className="ms-1 pill border-gold text-gold">{tx('auto MR')}</span>}</td>
                      <td className="text-end font-mono">{fmtNum(c.h, 0)} {r.unit}{(() => { const hq = Number((nums ?? []).find((n: any) => n.id === r.id)?.held_qty ?? 0); return hq > 0 ? <a href="/app/warehouse/qc-hold" className="block text-[11px] text-warn" title={tx('Received, waiting for quality acceptance; not counted')}>+{fmtNum(hq, 0)} {tx('on QC hold')}</a> : null; })()}</td><td className="text-end font-mono">{c.onOrder ? fmtNum(c.onOrder, 0) : '—'}</td><td className="text-end font-mono">{c.openReq ? fmtNum(c.openReq, 0) : '—'}</td><td className="text-end font-mono">{fmtNum(c.min, 0)}</td>
                      <td className="whitespace-nowrap text-end font-mono text-[12px] text-muted">{s ? <>{fmtNum(s.ss, 0)} <span title={tx('Suggested reorder point')}>({fmtNum(s.rop, 0)})</span>{s.ss !== c.min && ap(r.id, 'min_qty', s.ss)}</> : '—'}</td>
                      <td className="text-end font-mono">{fmtNum(c.rop, 0)}</td>
                      <td className="text-end font-mono">{c.days === null ? '—' : fmtNum(c.days, 0)}</td><td className="whitespace-nowrap text-end font-mono text-[12px]">{fmtNum(r.daily_usage, 2)}{u.d_avg != null && Number(u.d_avg) > 0 && <span className="text-muted"> / {fmtNum(u.d_avg, 2)}{Math.abs(Number(u.d_avg) - Number(r.daily_usage)) > 0.005 && ap(r.id, 'daily_usage', Math.round(Number(u.d_avg) * 100) / 100)}</span>}</td>
                      <td className="text-[12px]">{POLICY.find((p) => p[0] === r.policy)?.[1]}{c.eoqFallback && <span className="ms-1 text-warn" title={tx('EOQ uses a fixed ordering cost of 50 and no holding cost because the ordering cost or holding rate / unit cost is missing. Enter them on the rule or in the company defaults.')}>ⓘ</span>}</td>
                      <td className="text-end"><input name={`q_${r.id}`} defaultValue={numberInput(c.q)} className="input !w-20 !py-0.5 text-end" /></td>
                      <td className="text-[12px]">{r.status === 'approved' ? <span className="text-ok">{tx('approved')} {fmtDate(r.approved_at)}</span> : <span className="text-warn">{tx('awaiting cost approval')}</span>}</td>
                      <td>{r.mr ? <Link href={`/app/requisitions/${r.mr.id}`} className="font-mono text-[11px] text-gold">{r.mr.number}</Link> : '—'}</td>
                      <td className="whitespace-nowrap text-[11px]"><Link href={`?w=${wid}&e=${r.id}`} className="text-gold">{tx('edit')}</Link></td>
                    </tr>))}</tbody>))}
            </table>
            {!L.length && <p className="p-3 text-sm text-muted">{tx('No rules for this warehouse.')}</p>}
          </form>
          <div className="card p-3 text-[12px] text-muted"><b className="text-ink">{tx('Why?')}</b> {tx('To avoid forgetting and late ordering of consumables bought at long intervals, to stop work halting for project material such as welding electrodes, to cut transaction cost and purchasing load with fewer POs, and to tender more efficiently with economies of scale. Approval is given by the cost unit from the list below, not by clicking in the table.')}</div>
          <div className="card p-3"><p className="mb-2 font-semibold">{tx('Rules awaiting cost approval')}</p>
            {(rules ?? []).filter((r: any) => r.status !== 'approved').map((r: any) => <div key={r.id} className="flex items-center gap-2 border-b border-border/60 py-1 text-[12px]"><span className="flex-1">{r.warehouses?.code} · {r.description} · min {fmtNum(r.min_qty, 0)} · {tx('{u}/day · {d} days lead time', { u: r.daily_usage, d: r.lead_days })}</span>
              {['approved', 'draft'].map((t) => <form key={t} action={approveMinStock}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={t} /><button className={t === 'approved' ? 'text-ok' : 'text-muted'}>{t === 'approved' ? tx('Approve') : tx('Send back')}</button></form>)}</div>)}
            {!(rules ?? []).some((r: any) => r.status !== 'approved') && <p className="text-[12px] text-muted">{tx('Nothing pending.')}</p>}</div>
        </div>
        <form action={saveMinStock} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">{edit ? tx('Edit rule') : tx('Add rule')}</p>{edit && <input type="hidden" name="id" value={edit.id} />}
          <Select name="warehouse_id" defaultValue={edit?.warehouse_id ?? wid} className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}</Select>
          <input name="stock_code" defaultValue={edit?.stock_code ?? ''} placeholder={tx('Stock code')} className="input" />
          <input name="description" defaultValue={edit?.description ?? ''} required placeholder={tx('Item name (e.g. welding electrode 3.25)')} className="input" />
          <input name="material_group" defaultValue={edit?.material_group ?? ''} placeholder={tx('Material group (collected into one MR)')} className="input" />
          <div className="grid grid-cols-3 gap-2"><label className="text-[11px] text-muted">{tx('Unit')}<input name="unit" defaultValue={edit?.unit ?? 'EA'} className="input mt-1" /></label><label className="text-[11px] text-muted">{tx('Base (min)')}<input name="min_qty" required defaultValue={numberInput(edit?.min_qty)} className="input mt-1" /></label><label className="text-[11px] text-muted">{tx('Fixed order')}<input name="reorder_qty" defaultValue={numberInput(edit?.reorder_qty)} className="input mt-1" /></label></div>
          <div className="grid grid-cols-3 gap-2"><label className="text-[11px] text-muted">{tx('Lead time (days)')}<input name="lead_days" defaultValue={numberInput(edit?.lead_days ?? 14)} className="input mt-1" /></label><label className="text-[11px] text-muted">{tx('Daily consumption')}<input name="daily_usage" defaultValue={numberInput(edit?.daily_usage ?? 0)} className="input mt-1" /></label><label className="text-[11px] text-muted">{tx('Cover (days)')}<input name="cover_days" defaultValue={numberInput(edit?.cover_days ?? 30)} className="input mt-1" /></label></div>
          <MoreFields what={[tx('Ordering cost / order'), tx('Holding % / year'), tx('ABC class (manual override)')].join(', ')} cols={1}>
            <div className="grid grid-cols-3 gap-2"><label className="text-[11px] text-muted">{tx('Ordering cost / order')} (TRY)<input name="ordering_cost" defaultValue={amountInput(edit?.ordering_cost)} placeholder={cfg?.ordering_cost ?? ''} className="input mt-1" /></label><label className="text-[11px] text-muted">{tx('Holding % / year')}<input name="holding_pct" defaultValue={numberInput(edit?.holding_pct)} placeholder={cfg?.holding_pct ?? ''} className="input mt-1" /></label><label className="text-[11px] text-muted">{tx('Holding cost / unit')}<input name="holding_cost" defaultValue={numberInput(edit?.holding_cost)} className="input mt-1" /></label></div>
            <label className="text-[11px] text-muted">{tx('ABC class (manual override)')}<select name="abc_override" defaultValue={edit?.abc_override ?? ''} className="input mt-1"><option value="">{tx('Automatic (annual consumption value)')}</option>{['A', 'B', 'C'].map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
          </MoreFields>
          <select name="policy" defaultValue={edit?.policy ?? 'fixed'} className="input">{POLICY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="auto_mr" defaultChecked={edit?.auto_mr} /> {tx('Automatic MR (a draft requisition opens every morning for an approved rule)')}</label>
          <button className="btn-gold w-full">{edit ? tx('Save (needs re-approval)') : tx('Add')}</button>
          {edit && <DeleteButton what={edit.stock_code ?? edit.description} className="w-full text-[12px] text-danger" formAction={deleteMinStock}>{tx('Delete rule')}</DeleteButton>}
          <p className="text-[11px] text-muted">{tx('Reorder point = base + lead time × daily usage. The decision uses on hand + on the way + requested quantity; what is on the way is not ordered twice.')}</p>
        </form>
        <form action={saveStockSettings} className="card h-fit space-y-2 p-4 xl:col-start-2">
          <p className="font-semibold">{tx('Company planning defaults')}</p>
          <div className="grid grid-cols-2 gap-2"><label className="text-[11px] text-muted">{tx('Ordering cost / order')} (TRY)<input name="ordering_cost" defaultValue={amountInput(cfg?.ordering_cost)} className="input mt-1" /></label><label className="text-[11px] text-muted">{tx('Holding % / year')}<input name="holding_pct" defaultValue={numberInput(cfg?.holding_pct)} className="input mt-1" /></label></div>
          <p className="text-[11px] text-muted">{tx('Service level % by ABC class (safety stock)')}</p>
          <div className="grid grid-cols-3 gap-2">{(['a', 'b', 'c'] as const).map((k) => <label key={k} className="text-[11px] text-muted">{k.toUpperCase()}<input name={`service_${k}`} defaultValue={numberInput(cfg?.[`service_${k}`] ?? { a: 98, b: 95, c: 90 }[k])} className="input mt-1" /></label>)}</div>
          <p className="text-[11px] text-muted">{tx('Count every N days by ABC class')}</p>
          <div className="grid grid-cols-3 gap-2">{(['a', 'b', 'c'] as const).map((k) => <label key={k} className="text-[11px] text-muted">{k.toUpperCase()}<input name={`count_days_${k}`} defaultValue={numberInput(cfg?.[`count_days_${k}`] ?? { a: 30, b: 91, c: 365 }[k])} className="input mt-1" /></label>)}</div>
          <label className="text-[11px] text-muted">{tx('Dead stock after N days without consumption')}<input name="dead_days" defaultValue={numberInput(cfg?.dead_days ?? 180)} className="input mt-1" /></label>
          <button className="btn-ghost w-full">{tx('Save defaults')}</button>
          <p className="text-[11px] text-muted">{tx('Organisation admins only. EOQ = √(2·D·S/H), H = holding % × latest unit cost.')}</p>
        </form>
      </div>
    </div>
  );
}
