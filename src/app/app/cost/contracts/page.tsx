import { canWrite } from '@/lib/rights';
import { numberInput } from '@/lib/number';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import { Empty, MoreFields, Props, Section, Select, SidePanel, Stat, StatGrid, StatusPill, StatusTabs, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { needsOther } from '@/lib/approval';
import { amountInput, fmtDate, pctText } from '@/lib/format';
import { COST_TYPES, ctName, escWeights, fxTo, loadProjects, loadRevenue, resolveCur, STATUS_TR } from '@/lib/finance';
import { Help, N0, Nz, P0, ProjectBar } from '../nav';
import { createCco, createPco, saveCoLine, savePrimeContract, saveSovLine, setCcoStatus, setPcoStatus } from '../fin-actions';
import Negotiation from '../changes/Negotiation';
import { tx } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';
import ConfirmButton from '@/components/ConfirmButton';
import { Cols, FORM_ROW, rowStyle } from '@/components/FormTable';

/** Widths of the schedule: code, description, WPS, quantity, unit, unit price, amount, billed, buttons. */
const SOV = [100, null, 80, 90, 64, 134, 140, 84, 126];

/** Contracts: client contract + progress payment schedule (SOV) + client changes (PCO) · commitments (PO/SC) + commitment changes (CCO). */
export default async function Sozlesmeler(props: { searchParams: Promise<{ p?: string; sekme?: string; co?: string; cco?: string; durum?: string; pb?: string; kur?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['fin_prime_contracts', 'fin_prime_sov', 'fin_prime_cos', 'fin_commitment_cos']);
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const sekme = searchParams.sekme === 'taahhut' ? 'taahhut' : 'isveren';
  const rev = await loadRevenue(supabase, pid, C.cur);
  const { data: wps } = await supabase.from('wps_nodes').select('code, name').order('code');
  const base = `/app/cost/contracts?p=${pid}&sekme=${sekme}`;
  const k = rev.contracts[0];
  const sov = rev.sov.filter((s: any) => s.contract_id === k?.id);
  const billedPct = new Map<string, number>();
  const lastBill = rev.bills.filter((b: any) => b.contract_id === k?.id && ['certified', 'paid'].includes(b.status)).sort((a: any, b: any) => b.period_no - a.period_no)[0];
  for (const l of (lastBill?.fin_client_billing_lines ?? []) as any[]) billedPct.set(l.sov_id, Number(l.cum_pct));
  const coLine = (c: any) => ({ r: rev.coSum(c, 'revenue_amount'), c: rev.coSum(c, 'cost_amount') });

  // Commitment tab
  let commit: any[] = [], ccos: any[] = [];
  if (sekme === 'taahhut' || searchParams.cco) {
    const rate = (await fxTo(supabase, C.cur)).rate;
    const [{ data: pos }, { data: cc }] = await Promise.all([
      supabase.from('po').select('id, number, title, status, po_type, currency, retention_pct, vendors(name), po_lines:po_lines_r(qty, unit_price, deleted)').eq('project_id', pid).in('status', ['waiting', 'approved', 'closed']).order('number'),
      supabase.from('fin_commitment_cos').select('*, po(number, title, currency), fin_commitment_co_lines(*)').eq('project_id', pid).order('number', { ascending: false }).order('wps_code', { referencedTable: 'fin_commitment_co_lines' }).order('id', { referencedTable: 'fin_commitment_co_lines' }),
    ]);
    ccos = cc ?? [];
    const ids = (pos ?? []).map((p) => p.id);
    const [{ data: hks }, { data: hkl }, { data: inv }] = await Promise.all([
      ids.length ? supabase.from('hakedis').select('id, po_id, period_no, status').in('po_id', ids).in('status', ['approved', 'paid']) : Promise.resolve({ data: [] as any[] }),
      ids.length ? supabase.from('v_hakedis_lines').select('hakedis_id, po_id, cum_qty, unit_price').in('po_id', ids) : Promise.resolve({ data: [] as any[] }),
      ids.length ? supabase.from('invoices').select('po_id, net_amount, status').in('po_id', ids).in('status', ['approved', 'paid']) : Promise.resolve({ data: [] as any[] }),
    ]);
    commit = (pos ?? []).map((p: any) => {
      const r = rate(p.currency);
      const orig = (p.po_lines ?? []).filter((l: any) => !l.deleted).reduce((a: number, l: any) => a + Number(l.qty) * Number(l.unit_price), 0) * r;
      const my = ccos.filter((c) => c.po_id === p.id);
      const sumC = (st: string[]) => my.filter((c) => st.includes(c.status)).reduce((a, c) => a + (c.fin_commitment_co_lines ?? []).reduce((x: number, l: any) => x + Number(l.amount), 0), 0) * r;
      const last = ((hks ?? []) as any[]).filter((h) => h.po_id === p.id).sort((a, b) => b.period_no - a.period_no)[0];
      const done = last ? ((hkl ?? []) as any[]).filter((l) => l.hakedis_id === last.id).reduce((a, l) => a + Number(l.cum_qty) * Number(l.unit_price), 0) * r : ((inv ?? []) as any[]).filter((i) => i.po_id === p.id).reduce((a, i) => a + Number(i.net_amount), 0) * r;
      const revised = orig + sumC(['approved']);
      return { ...p, orig, appr: sumC(['approved']), pend: sumC(['pending']), revised, done, ret: last ? (done * Number(p.retention_pct ?? 0)) / 100 : 0, rem: revised - done, via: last ? tx('Progress payment #{period_no}', { period_no: last.period_no }) : tx('Invoice') };
    });
  }
  const openCo = searchParams.co ? rev.cos.find((c: any) => c.id === searchParams.co) : null;
  const openCoLines = openCo ? (await supabase.from('fin_prime_co_lines').select('*').eq('co_id', openCo.id).order('wps_code').order('id')).data ?? [] : [];
  const openCco = searchParams.cco ? (ccos.find((c) => c.id === searchParams.cco) ?? (await supabase.from('fin_commitment_cos').select('*, po(number, title, currency), fin_commitment_co_lines(*)').eq('id', searchParams.cco).order('wps_code', { referencedTable: 'fin_commitment_co_lines' }).order('id', { referencedTable: 'fin_commitment_co_lines' }).maybeSingle()).data) : null;
  const ownCco = await needsOther(supabase, user.id, [openCco?.created_by], 'maliyet.hakedis.decide');
  const pcoTabs = searchParams.durum ?? 'all';
  const pcoList = rev.cos.filter((c: any) => pcoTabs === 'all' || c.status === pcoTabs || (pcoTabs === 'open' && ['draft', 'submitted', 'pending'].includes(c.status)));

  return (
    <div>
      <PageHead title={tx('Contracts')} kicker={tx('Client contract · progress payment schedule (SOV) · PCO · commitments · CCO · {cur}', { cur: C.cur })} />
      <Tabs base="/app/cost/contracts" cur={sekme} keep={{ p: pid }} tabs={[['isveren', tx('Client contract')], ['taahhut', tx('Commitments (PO · subcontract)')]]} />
      <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} keep={{ sekme }} cur={C} />

        {sekme === 'isveren' && <>
          <StatGrid cols={4}>
            <Stat label={tx('Original contract')} value={N0(rev.original)} />
            <Stat label={tx('Approved change (PCO)')} value={N0(rev.approvedCo)} sub={rev.pendingCo ? tx('Pending {pendingCo}', { pendingCo: N0(rev.pendingCo) }) : undefined} tone={rev.approvedCo ? 'ok' : undefined} />
            <Stat label={tx('Revised contract')} value={N0(rev.revised)} sub={rev.escalation ? tx('incl. {n} price escalation', { n: N0(rev.escalation) }) : undefined} />
            <Stat label={tx('Certified progress payments (cumulative)')} value={N0(rev.billed)} sub={rev.revised ? tx('{a} · latest {billedAt}', { a: P0(rev.billed / rev.revised), billedAt: fmtDate(rev.billedAt) }) : undefined} bar={rev.revised ? { v: rev.billed, max: rev.revised } : undefined} />
          </StatGrid>

          <Section title={k ? `${k.number} · ${k.title}` : tx('Client contract')} sub={k ? tx('{a} · {currency} · retention {retention_pct}% · VAT {vat_pct}% · payment {payment_days} days{f}{g}{h}', { a: k.client_name ?? tx('Client'), currency: k.currency, retention_pct: k.retention_pct, vat_pct: k.vat_pct, payment_days: k.payment_days, f: k.escalation_enabled ? tx(' · price escalation on') : '', g: k.withholding_enabled ? tx(' · withholding tax {withholding_pct}%', { withholding_pct: k.withholding_pct }) : '', h: k.vat_wh_enabled ? tx(' · VAT withholding {vat_wh_num}/{vat_wh_den}', { vat_wh_num: k.vat_wh_num, vat_wh_den: k.vat_wh_den }) : '' }) : tx('Define the project\'s prime contract')}>
            <details open={!k}>
              <summary className="cursor-pointer text-[12px] text-gold">{k ? tx('Edit contract details') : tx('Create contract')}</summary>
              <May write={may('fin_prime_contracts')}><form action={savePrimeContract} className="mt-3 grid gap-2 sm:grid-cols-6">
                <input type="hidden" name="project_id" value={pid} />{k && <input type="hidden" name="id" value={k.id} />}
                <input name="number" defaultValue={k?.number ?? 'PC-01'} placeholder={tx('No.')} className="input" /><input name="title" defaultValue={k?.title ?? ''} placeholder={tx('Title')} className="input sm:col-span-2" /><input name="client_name" defaultValue={k?.client_name ?? ''} placeholder={tx('Client')} className="input sm:col-span-2" /><input name="currency" defaultValue={k?.currency ?? 'TRY'} className="input" />
                <label className="text-[11px] text-muted">{tx('Start')}<DateField name="start_date" defaultValue={k?.start_date ?? ''} className="input" /></label>
                <label className="text-[11px] text-muted">{tx('End')}<DateField name="end_date" defaultValue={k?.end_date ?? ''} className="input" /></label>
                <MoreFields what={tx('retention, advance, VAT, payment days, price escalation, withholding')} open={!!(k?.escalation_enabled || k?.withholding_enabled || k?.vat_wh_enabled)} cols={2}>
                <label className="text-[11px] text-muted">{tx('Retention %')}<input inputMode="decimal" name="retention_pct" defaultValue={amountInput(k?.retention_pct ?? 5, 6)} className="input" /></label>
                <label className="text-[11px] text-muted">{tx('Advance amount')}<input inputMode="decimal" name="advance_amount" defaultValue={amountInput(k?.advance_amount ?? 0, 6)} className="input" /></label>
                <label className="text-[11px] text-muted">{tx('VAT %')}<input inputMode="decimal" name="vat_pct" defaultValue={amountInput(k?.vat_pct ?? 20, 6)} className="input" /></label>
                <label className="text-[11px] text-muted">{tx('Payment days')}<input inputMode="numeric" name="payment_days" defaultValue={numberInput(k?.payment_days ?? 30)} className="input" /></label>
                <fieldset className="grid gap-2 rounded-xl border border-border p-3">
                  <label className="flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" name="escalation_enabled" defaultChecked={!!k?.escalation_enabled} /> {tx('Price escalation (index-based) applies')}</label>
                  <label className="text-[11px] text-muted">{tx('Fixed coefficient B (share subject to escalation)')}<input inputMode="decimal" name="escalation_b" defaultValue={amountInput(k?.escalation_b ?? 0.9, 6)} className="input" /></label>
                  <label className="text-[11px] text-muted">{tx('Indices · each line: code;name;weight;base index (weights total 1)')}
                    <textarea name="escalation_weights" rows={4} className="input font-mono text-[12px]" defaultValue={escWeights(k).map((w) => `${w.code};${w.name};${numberInput(w.weight)};${numberInput(w.base)}`).join('\n')} placeholder={tx('UFE;PPI general;0,40;3421,50\nIS;Minimum wage index;0,30;100\nDEM;Rebar;0,20;2985,10\nCIM;Cement;0,10;2710,30')} /></label>
                  <p className="text-[11px] text-muted">{tx('F = this period\'s work × B × (Pn − 1), Pn = Σ weight × (period index ÷ base index).')}</p>
                </fieldset>
                <fieldset className="grid content-start gap-2 rounded-xl border border-border p-3">
                  <label className="flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" name="withholding_enabled" defaultChecked={!!k?.withholding_enabled} /> {tx('Withholding tax (income/corporate tax deduction) applies')}</label>
                  <label className="text-[11px] text-muted">{tx('Withholding tax %')}<input inputMode="decimal" name="withholding_pct" defaultValue={amountInput(k?.withholding_pct ?? 3, 6)} className="input" /></label>
                  <p className="text-[11px] text-muted">{tx('Tax base: this period\'s work + price escalation. The rate is entered according to the contract and legislation.')}</p>
                  <label className="mt-2 flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" name="vat_wh_enabled" defaultChecked={!!k?.vat_wh_enabled} /> {tx('VAT withholding applies')}</label>
                  <span className="flex items-center gap-1 text-[11px] text-muted">{tx('Ratio')} <input inputMode="numeric" name="vat_wh_num" defaultValue={numberInput(k?.vat_wh_num ?? 4)} className="input !w-16 text-end" /> / <input inputMode="numeric" name="vat_wh_den" defaultValue={numberInput(k?.vat_wh_den ?? 10)} className="input !w-16 text-end" /> <span>{tx('(4/10 in construction work)')}</span></span>
                </fieldset>
                </MoreFields>
                <button className="btn-gold sm:col-span-6 sm:justify-self-start">{tx('Save')}</button>
              </form></May>
            </details>
          </Section>

          {k && <Section title={tx('Progress payment schedule (SOV)')} sub={tx('Items billed to the client · each line tied to a WPS · revenue lines are added automatically when a PCO is approved')} pad={false}>
            <div className="overflow-x-auto"><table className="tbl min-w-[950px] table-fixed"><Cols w={SOV} /><thead><tr><th>{tx('Code')}</th><th>{tx('Description')}</th><th>WPS</th><th className="text-end">{tx('Qty')}</th><th>{tx('Unit')}</th><th className="text-end">{tx('Unit price')}</th><th className="text-end">{tx('Amount')}</th><th className="text-end">{tx('Billed %')}</th><th></th></tr></thead>
              <tbody>{sov.map((s: any) => (
                <tr key={s.id}><td colSpan={9} className="!p-0">
                  <May write={may('fin_prime_sov')}><form action={saveSovLine} className={FORM_ROW} style={rowStyle(SOV)}>
                    <input type="hidden" name="id" value={s.id} /><input type="hidden" name="contract_id" value={k.id} /><input type="hidden" name="sort" value={s.sort} />
                    <input name="code" defaultValue={s.code} className="input !py-1 font-mono text-[12px]" readOnly={!!s.co_id} />
                    <input name="description" defaultValue={s.description} title={s.description} className="input !py-1 text-[12px]" />
                    <input name="wps_code" defaultValue={s.wps_code ?? ''} list="wps" className="input !py-1 font-mono text-[12px]" />
                    <input inputMode="decimal" name="qty" defaultValue={amountInput(s.qty, 6)} className="input !py-1 text-end text-[12px]" /><input name="unit" defaultValue={s.unit ?? ''} className="input !py-1 text-[12px]" />
                    <input inputMode="decimal" name="unit_price" defaultValue={amountInput(s.unit_price, 6)} className="input !py-1 text-end text-[12px]" />
                    <input inputMode="decimal" name="amount" defaultValue={amountInput(s.amount)} className="input !py-1 text-end text-[12px]" readOnly={!!s.co_id} />
                    <span className="px-3 text-end text-[12px] tabular-nums">{billedPct.has(s.id) ? pctText(billedPct.get(s.id)!) : '—'}{s.co_id && <span className="ms-1 chip">PCO</span>}</span>
                    <span className="flex items-center gap-2 px-1">{!s.co_id && <><button className="btn-ghost !py-1 text-[11px]">{tx('Save')}</button><DeleteButton what={[s.wps_code, s.description].filter(Boolean).join(' · ')} className="text-[11px] text-danger" name="delete" value="1">{tx('Delete')}</DeleteButton></>}</span>
                  </form></May></td></tr>))}
                <tr><td colSpan={9} className="!p-0 bg-surface-2/40">
                  <May write={may('fin_prime_sov')}><form action={saveSovLine} className={FORM_ROW} style={rowStyle(SOV)}>
                    <input type="hidden" name="contract_id" value={k.id} /><input type="hidden" name="sort" value={sov.length + 1} />
                    <input name="code" placeholder={tx('Code *')} className="input !py-1 font-mono text-[12px]" /><input name="description" placeholder={tx('Description *')} className="input !py-1 text-[12px]" /><input name="wps_code" list="wps" placeholder="WPS" className="input !py-1 font-mono text-[12px]" />
                    <input name="qty" placeholder={tx('Qty')} className="input !py-1 text-end text-[12px]" /><input name="unit" placeholder={tx('Unit')} className="input !py-1 text-[12px]" /><input name="unit_price" placeholder={tx('U. price')} className="input !py-1 text-end text-[12px]" /><input name="amount" placeholder={tx('or amount')} className="input !py-1 text-end text-[12px]" /><span /><button className="btn-gold mx-1 !py-1 text-[11px]">{tx('Add')}</button>
                  </form></May></td></tr>
              </tbody>
              <tfoot><tr className="font-semibold"><td colSpan={6}>{tx('Total (original + approved PCO)')}</td><td className="text-end tabular-nums">{N0(sov.reduce((a: number, s: any) => a + Number(s.amount), 0))}</td><td colSpan={2} /></tr></tfoot></table></div>
          </Section>}

          {k && <Section title={tx('Client changes (PCO)')} sub={tx('Draft → submitted to client → approved · an approved PCO is added to the revised budget (column C) and the contract')} pad={false} action={<a href={`${base}&co=new`} className="btn-ghost !py-1 text-[12px]">{tx('New PCO')}</a>}>
            <div className="px-3"><StatusTabs cur={pcoTabs} href={(x) => `${base}&durum=${x}`} tabs={[{ k: 'all', l: tx('All'), n: rev.cos.length }, { k: 'open', l: tx('Open'), n: rev.cos.filter((c: any) => ['draft', 'submitted', 'pending'].includes(c.status)).length, tone: 'warn' }, { k: 'approved', l: tx('Approved'), n: rev.cos.filter((c: any) => c.status === 'approved').length, tone: 'ok' }, { k: 'rejected', l: tx('Rejected'), n: rev.cos.filter((c: any) => c.status === 'rejected').length, tone: 'danger' }]} /></div>
            <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('No.')}</th><th>{tx('Title')}</th><th className="text-end">{tx('Revenue')}</th><th className="text-end">{tx('Cost (budget)')}</th><th className="text-end">{tx('Margin')}</th><th>{tx('Status')}</th><th>{tx('Event')}</th></tr></thead>
              <tbody>{pcoList.map((c: any) => { const x = coLine(c); return <tr key={c.id}><td><Link href={`${base}&co=${c.id}`} scroll={false} className="code text-gold">{c.number}</Link></td><td>{c.title}</td><td className="text-end tabular-nums">{N0(x.r)}</td><td className="text-end tabular-nums">{N0(x.c)}</td><td className={`text-end tabular-nums ${x.r - x.c < 0 ? 'text-danger' : ''}`}>{N0(x.r - x.c)}</td><td><StatusPill s={c.status} label={STATUS_TR[c.status]} /></td><td>{c.event_id ? <Link href={`/app/cost/changes/${c.event_id}`} className="text-[12px] text-gold">{tx('event →')}</Link> : '—'}</td></tr>; })}</tbody></table></div>
            {!pcoList.length && <Empty compact title={tx('No PCO')} text={tx('Created from a change event or with \'New PCO\'.')} />}
          </Section>}
        </>}

        {sekme === 'taahhut' && <>
          <div className="card overflow-x-auto">
            <table className="tbl tbl-sticky min-w-full"><thead><tr><th>{tx('Contract / order')}</th><th>{tx('Company')}</th><th>{tx('Type')}</th><th>{tx('Status')}</th><th className="text-end">{tx('Original')}</th><th className="text-end">{tx('Approved CCO')}</th><th className="text-end">{tx('Pending CCO')}</th><th className="text-end">{tx('Revised')}</th><th className="text-end">{tx('Actual')}</th><th className="text-end">%</th><th className="text-end">{tx('Retention held')}</th><th className="text-end">{tx('Remaining')}</th></tr></thead>
              <tbody>{commit.map((p) => <tr key={p.id}>
                <td><Link href={`/app/orders/${p.id}`} className="code text-gold">{p.number ?? 'PO'}</Link><span className="ms-1 text-[12px]">{p.title}</span></td><td className="text-[12px]">{p.vendors?.name ?? '—'}</td><td className="text-[12px]">{ctName(p.po_type === 'SC' ? 'SUB' : p.po_type === 'SO' ? 'SRV' : 'MAT')}</td><td><StatusPill s={p.status} /></td>
                <td className="text-end tabular-nums">{N0(p.orig)}</td><td className="text-end tabular-nums">{Nz(p.appr)}</td><td className="text-end tabular-nums text-warn">{Nz(p.pend)}</td><td className="text-end tabular-nums font-semibold">{N0(p.revised)}</td>
                <td className="text-end tabular-nums" title={p.via}>{Nz(p.done)}</td><td className="text-end tabular-nums">{P0(p.revised ? p.done / p.revised : null)}</td><td className="text-end tabular-nums">{Nz(p.ret)}</td><td className="text-end tabular-nums">{N0(p.rem)}</td></tr>)}</tbody>
              <tfoot><tr className="font-semibold"><td colSpan={4}>{tx('Total')}</td>{(['orig', 'appr', 'pend', 'revised', 'done'] as const).map((x) => <td key={x} className="text-end tabular-nums">{N0(commit.reduce((a, p) => a + p[x], 0))}</td>)}<td /><td className="text-end tabular-nums">{N0(commit.reduce((a, p) => a + p.ret, 0))}</td><td className="text-end tabular-nums">{N0(commit.reduce((a, p) => a + p.rem, 0))}</td></tr></tfoot></table>
            {!commit.length && <Empty title={tx('No commitments')} text={tx('Orders and subcontracts approved in Procurement appear here.')} />}
          </div>
          <Section title={tx('Commitment changes (CCO)')} sub={tx('Draft → pending approval → approved · an approved CCO is posted to the commitment (G), a pending CCO to \'pending cost change\' (I)')} pad={false} action={<a href={`${base}&cco=new`} className="btn-ghost !py-1 text-[12px]">{tx('New CCO')}</a>}>
            <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('No.')}</th><th>{tx('Contract')}</th><th>{tx('Title')}</th><th className="text-end">{tx('Amount')}</th><th>{tx('Status')}</th><th>{tx('Event')}</th></tr></thead>
              <tbody>{ccos.map((c) => <tr key={c.id}><td><Link href={`${base}&cco=${c.id}`} scroll={false} className="code text-gold">{c.number}</Link></td><td className="code">{c.po?.number}</td><td>{c.title}</td><td className="text-end tabular-nums">{N0((c.fin_commitment_co_lines ?? []).reduce((a: number, l: any) => a + Number(l.amount), 0))}</td><td><StatusPill s={c.status} label={STATUS_TR[c.status]} /></td><td>{c.event_id ? <Link href={`/app/cost/changes/${c.event_id}`} className="text-[12px] text-gold">{tx('event →')}</Link> : '—'}</td></tr>)}</tbody></table></div>
            {!ccos.length && <Empty compact title={tx('No CCO')} />}
          </Section>
        </>}
        <Help>
          <p><b>{tx('Client contract')}</b> {tx('(prime contract) is the revenue side: progress payment schedule (SOV) lines are billed by cumulative % on client progress payments.')} <b>PCO</b> {tx('is approved, the revenue line is added to the SOV and the cost line to the revised budget (Procore "Approved COs").')}</p>
          <p><b>{tx('Commitments')}</b>{tx(': approved orders and subcontracts in Procurement. Actual is the cumulative of the last approved progress payment for contracts with progress payments, approved invoices for others. Retention held = actual × contract retention %.')}</p>
        </Help>
      </div>

      {searchParams.co === 'new' && k && (
        <SidePanel title={tx('New client change (PCO)')} close={base}>
          <May write={may('fin_prime_cos')} hide><form action={createPco} className="space-y-3">
            <input type="hidden" name="project_id" value={pid} /><input type="hidden" name="contract_id" value={k.id} />
            <input name="title" required placeholder={tx('Title *')} className="input" /><input name="schedule_days" placeholder={tx('Time impact (days)')} className="input" />
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="grid grid-cols-2 gap-1.5 border-b border-border/60 pb-2 last:border-0 sm:grid-cols-[100px_96px_1fr] sm:border-0 sm:pb-0"><input name={`wps_code_${i}`} list="wps" placeholder="WPS" className="input !py-1.5 font-mono text-[12px]" /><select name={`cost_type_${i}`} className="input !py-1.5 text-[12px]"><option value="">{tx('Type')}</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name={`description_${i}`} placeholder={tx('Description')} className="input !py-1.5 text-[12px] max-sm:col-span-2" /><span className="max-sm:hidden" /><input name={`revenue_amount_${i}`} placeholder={tx('Revenue')} className="input !py-1.5 text-end text-[12px]" /><input name={`cost_amount_${i}`} placeholder={tx('Cost (budget)')} className="input !py-1.5 text-end text-[12px]" /></div>)}
            <button className="btn-gold">{tx('Create')}</button>
          </form></May>
        </SidePanel>)}
      {openCo && (
        <SidePanel wide title={<><span className="code text-gold">{openCo.number}</span> {openCo.title}</>} sub={<StatusPill s={openCo.status} label={STATUS_TR[openCo.status]} />} close={base}>
          <Props rows={[[tx('Revenue'), N0(coLine(openCo).r)], [tx('Cost (budget)'), N0(coLine(openCo).c)], [tx('Margin'), N0(coLine(openCo).r - coLine(openCo).c)], [tx('Created'), fmtDate(openCo.created_at)], [tx('Approval'), fmtDate(openCo.approved_at)]]} />
          <div className="mt-4 space-y-1">
            {openCoLines.map((l: any) => openCo.status === 'draft' ? (
              <form key={l.id} action={saveCoLine} className="grid grid-cols-2 gap-1 sm:grid-cols-[90px_84px_1fr_110px_110px_auto]"><input type="hidden" name="kind" value="pco" /><input type="hidden" name="co_id" value={openCo.id} /><input type="hidden" name="id" value={l.id} />
                <input name="wps_code" defaultValue={l.wps_code} list="wps" className="input !py-1 font-mono text-[12px]" /><Select name="cost_type" defaultValue={l.cost_type ?? ''} className="input !py-1 text-[11px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</Select><input name="description" defaultValue={l.description ?? ''} className="input col-span-2 !py-1 text-[12px] sm:col-span-1" /><input inputMode="decimal" name="revenue_amount" defaultValue={amountInput(l.revenue_amount, 6)} className="input !py-1 text-end text-[12px]" /><input inputMode="decimal" name="cost_amount" defaultValue={amountInput(l.cost_amount, 6)} className="input !py-1 text-end text-[12px]" /><span className="flex gap-1"><button className="btn-ghost !py-1 text-[11px]">✓</button><DeleteButton what={[l.wps_code, l.description].filter(Boolean).join(' · ')} className="text-[11px] text-danger" name="delete" value="1">{tx('Delete')}</DeleteButton></span></form>
            ) : <div key={l.id} className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2/50 px-2 py-1.5 text-[12px] sm:grid-cols-[90px_1fr_110px_110px]"><span className="code">{l.wps_code}</span><span>{l.description}</span><span className="text-end tabular-nums">{N0(Number(l.revenue_amount))}</span><span className="text-end tabular-nums">{N0(Number(l.cost_amount))}</span></div>)}
            {openCo.status === 'draft' && <form action={saveCoLine} className="grid grid-cols-2 gap-1 pt-1 sm:grid-cols-[90px_84px_1fr_110px_110px_auto]"><input type="hidden" name="kind" value="pco" /><input type="hidden" name="co_id" value={openCo.id} /><input name="wps_code" list="wps" placeholder="WPS" className="input !py-1 font-mono text-[12px]" /><select name="cost_type" className="input !py-1 text-[11px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name="description" placeholder={tx('Description')} className="input col-span-2 !py-1 text-[12px] sm:col-span-1" /><input name="revenue_amount" placeholder={tx('Revenue')} className="input !py-1 text-end text-[12px]" /><input name="cost_amount" placeholder={tx('Cost')} className="input !py-1 text-end text-[12px]" /><button className="btn-gold !py-1 text-[11px]">{tx('Add')}</button></form>}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {openCo.status === 'draft' && <May write={may('fin_prime_cos')}><form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="submitted" /><button className="btn-gold">{tx('Submit to client')}</button></form></May>}
            {openCo.status === 'submitted' && <May write={may('fin_prime_cos')}><form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="pending" /><button className="btn-ghost">{tx('In negotiation')}</button></form></May>}
            {['submitted', 'pending'].includes(openCo.status) && <><May write={may('fin_prime_cos')}><form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold">{tx('Client approved')}</button></form></May><May write={may('fin_prime_cos')}><form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="rejected" /><button className="btn-danger">{tx('Rejected')}</button></form></May></>}
            {['submitted', 'pending', 'rejected'].includes(openCo.status) && <May write={may('fin_prime_cos')}><form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="draft" /><button className="btn-ghost">{tx('Return to draft')}</button></form></May>}
            {openCo.status !== 'void' && openCo.status !== 'approved' && <May write={may('fin_prime_cos')}><form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="void" /><ConfirmButton title={tx('Cancel “{a}”?', { a: openCo.number })} message={tx('It stays in the list as cancelled.')} confirmLabel={tx('Yes, cancel it')} className="text-[12px] text-muted hover:text-danger">{tx('Cancel record')}</ConfirmButton></form></May>}
          </div>
          <Negotiation supabase={supabase} kind="pco" id={openCo.id} userId={user.id} currency={rev.contracts.find((x: any) => x.id === openCo.contract_id)?.currency ?? ''} base={base} />
        </SidePanel>)}
      {searchParams.cco === 'new' && (
        <SidePanel title={tx('New commitment change (CCO)')} close={base}>
          <May write={may('fin_commitment_cos')} hide><form action={createCco} className="space-y-3">
            <select name="po_id" required className="input"><option value="">{tx('Contract / order *')}</option>{commit.filter((p) => p.status !== 'waiting').map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select>
            <input name="title" required placeholder={tx('Title *')} className="input" />
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="grid grid-cols-2 gap-1.5 border-b border-border/60 pb-2 last:border-0 sm:grid-cols-[100px_96px_1fr_120px] sm:border-0 sm:pb-0"><input name={`wps_code_${i}`} list="wps" placeholder="WPS" className="input !py-1.5 font-mono text-[12px]" /><select name={`cost_type_${i}`} className="input !py-1.5 text-[12px]"><option value="">{tx('Type')}</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name={`description_${i}`} placeholder={tx('Description')} className="input !py-1.5 text-[12px]" /><input name={`amount_${i}`} placeholder={tx('Amount (±)')} className="input !py-1.5 text-end text-[12px]" /></div>)}
            <button className="btn-gold">{tx('Create')}</button>
          </form></May>
        </SidePanel>)}
      {openCco && searchParams.cco !== 'new' && (
        <SidePanel wide title={<><span className="code text-gold">{openCco.number}</span> {openCco.title}</>} sub={<>{openCco.po?.number} · <StatusPill s={openCco.status} label={STATUS_TR[openCco.status]} /></>} close={base}>
          <div className="space-y-1">
            {(openCco.fin_commitment_co_lines ?? []).map((l: any) => openCco.status === 'draft' ? (
              <form key={l.id} action={saveCoLine} className="grid grid-cols-2 gap-1 sm:grid-cols-[90px_84px_1fr_110px_auto]"><input type="hidden" name="kind" value="cco" /><input type="hidden" name="co_id" value={openCco.id} /><input type="hidden" name="id" value={l.id} />
                <input name="wps_code" defaultValue={l.wps_code} list="wps" className="input !py-1 font-mono text-[12px]" /><Select name="cost_type" defaultValue={l.cost_type ?? ''} className="input !py-1 text-[11px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</Select><input name="description" defaultValue={l.description ?? ''} className="input col-span-2 !py-1 text-[12px] sm:col-span-1" /><input inputMode="decimal" name="amount" defaultValue={amountInput(l.amount, 6)} className="input !py-1 text-end text-[12px]" /><span className="flex gap-1"><button className="btn-ghost !py-1 text-[11px]">✓</button><DeleteButton what={[l.wps_code, l.description].filter(Boolean).join(' · ')} className="text-[11px] text-danger" name="delete" value="1">{tx('Delete')}</DeleteButton></span></form>
            ) : <div key={l.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-2 rounded-lg bg-surface-2/50 px-2 py-1.5 text-[12px] sm:grid-cols-[90px_1fr_110px]"><span className="code">{l.wps_code}</span><span>{l.description}</span><span className="text-end tabular-nums">{N0(Number(l.amount))}</span></div>)}
            {openCco.status === 'draft' && <form action={saveCoLine} className="grid grid-cols-2 gap-1 pt-1 sm:grid-cols-[90px_84px_1fr_110px_auto]"><input type="hidden" name="kind" value="cco" /><input type="hidden" name="co_id" value={openCco.id} /><input name="wps_code" list="wps" placeholder="WPS" className="input !py-1 font-mono text-[12px]" /><select name="cost_type" className="input !py-1 text-[11px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name="description" placeholder={tx('Description')} className="input col-span-2 !py-1 text-[12px] sm:col-span-1" /><input name="amount" placeholder={tx('Amount')} className="input !py-1 text-end text-[12px]" /><button className="btn-gold !py-1 text-[11px]">{tx('Add')}</button></form>}
          </div>
          <p className="mt-3 text-end text-[13px]">{tx('Total')} <b className="tabular-nums">{N0((openCco.fin_commitment_co_lines ?? []).reduce((a: number, l: any) => a + Number(l.amount), 0))}</b> {openCco.po?.currency}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            {openCco.status === 'draft' && <May write={may('fin_commitment_cos')}><form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="pending" /><button className="btn-gold">{tx('Send for approval')}</button></form></May>}
            {openCco.status === 'pending' && <><May write={may('fin_commitment_cos')}><form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold" disabled={ownCco} title={ownCco ? tx('The preparer cannot approve') : ''}>{tx('Approve')}</button></form></May><May write={may('fin_commitment_cos')}><form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="rejected" /><button className="btn-danger">{tx('Reject')}</button></form></May></>}
            {['pending', 'rejected'].includes(openCco.status) && <May write={may('fin_commitment_cos')}><form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="draft" /><button className="btn-ghost">{tx('Return to draft')}</button></form></May>}
            {!['approved', 'void'].includes(openCco.status) && <May write={may('fin_commitment_cos')}><form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="void" /><ConfirmButton title={tx('Cancel “{a}”?', { a: openCco.number })} message={tx('It stays in the list as cancelled.')} confirmLabel={tx('Yes, cancel it')} className="text-[12px] text-muted hover:text-danger">{tx('Cancel record')}</ConfirmButton></form></May>}
          </div>
          <Negotiation supabase={supabase} kind="cco" id={openCco.id} userId={user.id} currency={openCco.po?.currency ?? ''} base={base} />
        </SidePanel>)}
    </div>
  );
}
