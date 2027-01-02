import { canWrite } from '@/lib/rights';
import { Details, Empty, Field, MoreFields, Section, Select, May } from '@/components/ui';
import { tx, L as labels } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { amountInput, fmtDay, fmtNum } from '@/lib/format';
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
export default async function MinStock(props: { searchParams: Promise<{ w?: string; e?: string; new?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['min_stock', '@org_admin', 'min_stock']);
  const [{ data: whs }, { data: rules }, { data: nums }] = await Promise.all([
    supabase.from('warehouses').select('id, code, name').order('code'),
    supabase.from('min_stock').select('*, warehouses(code), mr:last_mr_id(id, number)').order('material_group').order('description'),
    supabase.from('v_min_stock').select('id, on_hand, on_order, open_req, held_qty'),
  ]);
  const wid = searchParams.w ?? whs?.[0]?.id;
  const [{ data: usage }, { data: cfg }] = await Promise.all([supabase.rpc('min_stock_usage', { p_warehouse: wid ?? null }), supabase.from('wh_stock_settings').select('*').maybeSingle()]);
  const use = (id: string) => (usage ?? []).find((u: any) => u.id === id) ?? ({} as any);
  const calc = (r: any) => { const u = use(r.id); return minStockPlan(r, (nums ?? []).find((n: any) => n.id === r.id) ?? {}, { S: u.ordering_cost, H: holdingCost(u.unit_cost, u.holding_pct, r.holding_cost) }); };
  // Suggestions only (never written automatically): derived daily usage and min = safety stock z·sqrt(L·σd² + d²·σL²).
  const sug = (r: any) => { const u = use(r.id); return { u, s: suggestMin({ d: u.d_avg, sd: u.d_sd, L: r.lead_days, sL: Number(u.lt_n) > 1 ? u.lt_sd : 0, abc: u.abc_class, levels: { A: u.service_a, B: u.service_b, C: u.service_c } }) }; };
  const L = (rules ?? []).filter((r: any) => !wid || r.warehouse_id === wid).map((r: any) => ({ r, c: calc(r), g: sug(r) }));
  const ap = (id: string, field: string, v: number) => <ActionButton formAction={applyMinSuggestion} name="apply" value={`${id}|${field}|${v}`} formNoValidate className="ms-1 text-[11px] text-gold" title={tx('Apply suggestion (rule goes back to cost approval)')}>{tx('apply')}</ActionButton>;
  const due = L.filter((x) => x.c.state !== 'ok' && x.r.status === 'approved');
  const groups = Array.from(new Set(L.map((x) => x.r.material_group ?? tx('(no group)'))));
  const edit = (rules ?? []).find((r: any) => r.id === searchParams.e);
  const C = { under: 'text-danger', reorder: 'text-warn', ok: '' } as const;
  const held = (id: string) => Number((nums ?? []).find((n: any) => n.id === id)?.held_qty ?? 0);
  const open = !!edit || searchParams.new === '1';
  const waiting = (rules ?? []).filter((r: any) => r.status !== 'approved');
  return (
    <div>
      <PageHead title={tx('Minimum stock')} kicker={tx('Base stock · reorder point = min + lead time × daily usage · order policy · cost approval · grouped MR')}>
        <form className="flex flex-wrap gap-2"><select name="w" defaultValue={wid} className="input !w-56">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>
        {!open && <May write={may('min_stock')} hide><Link href={`?w=${wid ?? ''}&new=1`} className="btn-gold">{tx('Add rule')}</Link></May>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {open && (
          <Section title={edit ? tx('Edit rule') : tx('Add rule')} sub={tx('Reorder point = base + lead time × daily usage. The decision uses on hand + on the way + requested quantity; what is on the way is not ordered twice.')} action={<Link href={`?w=${wid ?? ''}`} className="text-[12px] text-muted hover:text-ink">{tx('Close')}</Link>}>
            <May key={edit?.id ?? 'new'} write={may('min_stock')}><form action={saveMinStock} key={edit?.id ?? 'new'} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
              {edit && <input type="hidden" name="id" value={edit.id} />}
              <Field label={tx('Item name (e.g. welding electrode 3.25)')} required wide><input name="description" defaultValue={edit?.description ?? ''} required className="input" /></Field>
              <Field label={tx('Stock code')}><input name="stock_code" defaultValue={edit?.stock_code ?? ''} className="input" /></Field>
              <Field label={tx('Warehouse')} required><Select name="warehouse_id" defaultValue={edit?.warehouse_id ?? wid} className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</Select></Field>
              <Field label={tx('Base (min)')} required><input name="min_qty" required inputMode="decimal" defaultValue={amountInput(edit?.min_qty, 6)} className="input" /></Field>
              <Field label={tx('Unit')}><input name="unit" defaultValue={edit?.unit ?? 'EA'} className="input" /></Field>
              <Field label={tx('Lead time (days)')}><input name="lead_days" inputMode="numeric" defaultValue={numberInput(edit?.lead_days ?? 14)} className="input" /></Field>
              <Field label={tx('Daily consumption')}><input name="daily_usage" inputMode="decimal" defaultValue={amountInput(edit?.daily_usage ?? 0, 6)} className="input" /></Field>
              <Field label={tx('Policy')}><select name="policy" defaultValue={edit?.policy ?? 'fixed'} className="input">{POLICY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label={tx('Fixed order')}><input name="reorder_qty" inputMode="decimal" defaultValue={amountInput(edit?.reorder_qty, 6)} className="input" /></Field>
              <Field label={tx('Cover (days)')}><input name="cover_days" inputMode="numeric" defaultValue={numberInput(edit?.cover_days ?? 30)} className="input" /></Field>
              <Field label={tx('Material group (collected into one MR)')}><input name="material_group" defaultValue={edit?.material_group ?? ''} className="input" /></Field>
              <MoreFields what={[tx('Ordering cost / order'), tx('Holding % / year'), tx('ABC class (manual override)')].join(', ')} cols={3}>
                <Field label={<>{tx('Ordering cost / order')} (TRY)</>}><input name="ordering_cost" inputMode="decimal" defaultValue={amountInput(edit?.ordering_cost)} placeholder={amountInput(cfg?.ordering_cost)} className="input" /></Field>
                <Field label={tx('Holding % / year')}><input name="holding_pct" inputMode="decimal" defaultValue={amountInput(edit?.holding_pct, 6)} placeholder={numberInput(cfg?.holding_pct)} className="input" /></Field>
                <Field label={tx('Holding cost / unit')}><input name="holding_cost" inputMode="decimal" defaultValue={amountInput(edit?.holding_cost, 6)} className="input" /></Field>
                <Field label={tx('ABC class (manual override)')}><select name="abc_override" defaultValue={edit?.abc_override ?? ''} className="input"><option value="">{tx('Automatic (annual consumption value)')}</option>{['A', 'B', 'C'].map((k) => <option key={k} value={k}>{k}</option>)}</select></Field>
              </MoreFields>
              <label className="flex items-center gap-2 text-[12px] sm:col-span-2"><input type="checkbox" name="auto_mr" defaultChecked={edit?.auto_mr} /> {tx('Automatic MR (a draft requisition opens every morning for an approved rule)')}</label>
              <div className="flex items-center gap-4"><button className="btn-gold">{edit ? tx('Save (needs re-approval)') : tx('Add')}</button>
                {edit && <DeleteButton what={edit.stock_code ?? edit.description} className="text-[12px] text-danger" formAction={deleteMinStock}>{tx('Delete rule')}</DeleteButton>}</div>
            </form></May>
          </Section>)}
        <div className="grid grid-cols-3 gap-3">
          <div className="card p-3"><p className="kicker">{tx('Rule count')}</p><p className="font-mono text-xl">{L.length}</p></div>
          <div className="card p-3"><p className="kicker">{tx('At reorder point')}</p><p className="font-mono text-xl text-warn">{L.filter((x) => x.c.state === 'reorder').length}</p></div>
          <div className="card p-3"><p className="kicker">{tx('Below base stock')}</p><p className="font-mono text-xl text-danger">{L.filter((x) => x.c.state === 'under').length}</p></div>
        </div>
        <May write={may('min_stock')}><form action={createReorderMr} className="card overflow-x-auto p-2">
          <input type="hidden" name="warehouse_id" value={wid} />
          <div className="flex flex-wrap items-center gap-3 p-2"><p className="min-w-[12rem] flex-1 font-semibold">{tx('Rules · by material group')}</p>{due.length > 0 && <button className="btn-gold">{tx('Open MR from selected ({n} suggestions)', { n: due.length })}</button>}</div>
          <table className="tbl min-w-full"><thead><tr><th></th><th>{tx('Item name')}</th><th className="text-end">{tx('Stock')}</th><th className="text-end" title={tx('Suggested min = safety stock by ABC service level; suggested reorder point in brackets')}>Min</th><th className="text-end">{tx('Reorder point')}</th><th className="text-end" title={tx('Manual value / suggested from the last 90 days of issues to site (transfers, returns, custody and count adjustments excluded)')}>{tx('Daily usage')}</th><th className="text-end">{tx('Days left')}</th><th className="text-end">{tx('Suggested order')}</th><th>{tx('Approval')}</th><th></th></tr></thead>
            {groups.map((g) => (
              <tbody key={g}><tr><td colSpan={10} className="bg-surface-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{g}</td></tr>
                {L.filter((x) => (x.r.material_group ?? tx('(no group)')) === g).map(({ r, c, g: { u, s } }) => (
                  <tr key={r.id} className={C[c.state as keyof typeof C]}>
                    <td>{c.state !== 'ok' && r.status === 'approved' && <input type="checkbox" name="rid" value={r.id} defaultChecked />}</td>
                    <td className="min-w-[200px]"><AbcBadge cls={u.abc_class} /> {r.description}{r.auto_mr && <span className="ms-1 pill border-gold text-gold">{tx('auto MR')}</span>}
                      <span className="block text-[11px] text-muted">{[r.stock_code, POLICY.find((x) => x[0] === r.policy)?.[1]].filter(Boolean).join(' · ')}{c.eoqFallback && <span className="ms-1 text-warn" title={tx('EOQ uses a fixed ordering cost of 50 and no holding cost because the ordering cost or holding rate / unit cost is missing. Enter them on the rule or in the company defaults.')}>ⓘ</span>}</span></td>
                    <td className="num">{fmtNum(c.h)} {r.unit}{held(r.id) > 0 && <a href="/app/warehouse/qc-hold" className="block text-[11px] text-warn" title={tx('Received, waiting for quality acceptance; not counted')}>+{fmtNum(held(r.id))} {tx('on QC hold')}</a>}
                      {c.onOrder > 0 && <span className="block text-[11px] text-muted" title={tx('Still open on approved orders')}>{tx('On the way')} {fmtNum(c.onOrder)}</span>}{c.openReq > 0 && <span className="block text-[11px] text-muted" title={tx('Requisitions not yet ordered + unapproved orders')}>{tx('On requisition')} {fmtNum(c.openReq)}</span>}</td>
                    <td className="num">{fmtNum(c.min)}{s && s.ss !== c.min && <span className="block text-[11px] text-muted">{tx('suggested {n}', { n: fmtNum(s.ss) })}{ap(r.id, 'min_qty', s.ss)}</span>}</td>
                    <td className="num">{fmtNum(c.rop)}{s && s.rop !== c.rop && <span className="block text-[11px] text-muted" title={tx('Suggested reorder point')}>({fmtNum(s.rop)})</span>}</td>
                    <td className="num">{fmtNum(r.daily_usage, 2)}{u.d_avg != null && Number(u.d_avg) > 0 && Math.abs(Number(u.d_avg) - Number(r.daily_usage)) > 0.005 && <span className="block text-[11px] text-muted">{tx('suggested {n}', { n: fmtNum(u.d_avg, 2) })}{ap(r.id, 'daily_usage', Math.round(Number(u.d_avg) * 100) / 100)}</span>}</td>
                    <td className="num">{c.days === null ? '—' : fmtNum(c.days, 0)}</td>
                    <td className="text-end"><input inputMode="decimal" name={`q_${r.id}`} defaultValue={amountInput(c.q, 6)} aria-label={tx('Suggested order')} className="input !w-20 !py-0.5 text-end" /></td>
                    <td className="text-[12px]">{r.status === 'approved' ? <span className="whitespace-nowrap text-ok">{tx('approved')} {fmtDay(r.approved_at)}</span> : <span className="text-warn">{tx('awaiting cost approval')}</span>}{r.mr && <Link href={`/app/requisitions/${r.mr.id}`} title={tx('Last MR')} className="block font-mono text-[11px] text-gold">{r.mr.number}</Link>}</td>
                    <td className="whitespace-nowrap text-[11px]"><Link href={`?w=${wid}&e=${r.id}`} className="text-gold">{tx('edit')}</Link></td>
                  </tr>))}</tbody>))}
          </table>
          {!L.length && <Empty compact title={tx('No rules for this warehouse.')} text={tx('To avoid forgetting and late ordering of consumables bought at long intervals, to stop work halting for project material such as welding electrodes, to cut transaction cost and purchasing load with fewer POs, and to tender more efficiently with economies of scale. Approval is given by the cost unit from the list below, not by clicking in the table.')} />}
        </form></May>
        {waiting.length > 0 && (
          <Details title={tx('Rules awaiting cost approval')} sub={fmtNum(waiting.length, 0)} open={waiting.length <= 10}>
            {waiting.map((r: any) => <div key={r.id} className="flex flex-wrap items-center gap-3 border-b border-border/60 py-1.5 text-[12px] last:border-0"><span className="min-w-[12rem] flex-1">{r.warehouses?.code} · {r.description} · min {fmtNum(r.min_qty)} · {tx('{u}/day · {d} days lead time', { u: fmtNum(r.daily_usage, 2), d: r.lead_days })}</span>
              {['approved', 'draft'].map((t) => <May key={t} write={may('min_stock')}><form key={t} action={approveMinStock}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={t} /><button className={t === 'approved' ? 'text-ok' : 'text-muted'}>{t === 'approved' ? tx('Approve') : tx('Send back')}</button></form></May>)}</div>)}
          </Details>)}
        <Details title={tx('Company planning defaults')} sub={tx('Organisation admins only. EOQ = √(2·D·S/H), H = holding % × latest unit cost.')}>
          <May write={may('@org_admin')}><form action={saveStockSettings} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:items-end">
            <Field label={<>{tx('Ordering cost / order')} (TRY)</>}><input name="ordering_cost" inputMode="decimal" defaultValue={amountInput(cfg?.ordering_cost)} className="input" /></Field>
            <Field label={tx('Holding % / year')}><input name="holding_pct" inputMode="decimal" defaultValue={amountInput(cfg?.holding_pct, 6)} className="input" /></Field>
            <Field label={tx('Dead stock after N days without consumption')}><input name="dead_days" inputMode="numeric" defaultValue={numberInput(cfg?.dead_days ?? 180)} className="input" /></Field>
            <Field label={tx('Service level % by ABC class (safety stock)')}><span className="grid grid-cols-3 gap-2">{(['a', 'b', 'c'] as const).map((k) => <input key={k} name={`service_${k}`} aria-label={k.toUpperCase()} title={k.toUpperCase()} inputMode="decimal" defaultValue={amountInput(cfg?.[`service_${k}`] ?? { a: 98, b: 95, c: 90 }[k], 6)} className="input" />)}</span></Field>
            <Field label={tx('Count every N days by ABC class')}><span className="grid grid-cols-3 gap-2">{(['a', 'b', 'c'] as const).map((k) => <input key={k} name={`count_days_${k}`} aria-label={k.toUpperCase()} title={k.toUpperCase()} inputMode="numeric" defaultValue={numberInput(cfg?.[`count_days_${k}`] ?? { a: 30, b: 91, c: 365 }[k])} className="input" />)}</span></Field>
            <button className="btn-ghost">{tx('Save defaults')}</button>
          </form></May>
        </Details>
      </div>
    </div>
  );
}
