import { canWrite } from '@/lib/rights';
import { Lock, Unlock } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import { Empty, Pill, Section, Select, StatusPill, StatusTabs, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { needsOther } from '@/lib/approval';
import { amountInput, fmtDateTime, decimalInput } from '@/lib/format';
import { BCH_KIND_TR, COST_TYPES, ctName, loadProjects, STATUS_TR } from '@/lib/finance';
import { Help, N0, ProjectBar } from '../nav';
import { saveBudgetLine, deleteBudgetLine } from '../actions';
import { createBudgetChange, setBudgetChangeStatus, setBudgetLock } from '../fin-actions';
import { tx, sys } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';
import ConfirmButton from '@/components/ConfirmButton';
import { Cols, FORM_ROW, rowStyle } from '@/components/FormTable';

/** Widths of the columns: WPS, type, cost code, budget item, description, original, old changes, currency, buttons. */
const LINE = [78, 84, 106, 112, null, 146, 116, 66, 118];

export default async function Butce(props: { searchParams: Promise<{ p?: string; sekme?: string; durum?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['fin_settings', 'budget_lines', 'fin_budget_change_lines']);
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const sekme = searchParams.sekme === 'degisiklik' ? 'degisiklik' : 'satirlar';
  const [{ data: rows }, { data: wps }, { data: bi }, { data: cc }, { data: wis }, { data: st }, { data: chg }] = await Promise.all([
    supabase.from('budget_lines').select('*').eq('project_id', pid).order('wps_code'),
    supabase.from('wps_nodes').select('code, name').order('code'), supabase.from('budget_items').select('code, name').order('code'), supabase.from('cost_codes').select('code, name').order('code').limit(1000),
    supabase.from('work_items').select('code, name').order('code'),
    supabase.from('fin_settings').select('*').eq('project_id', pid).maybeSingle(),
    supabase.from('fin_budget_changes').select('*, fin_budget_change_lines(*)').eq('project_id', pid).order('created_at', { ascending: false }).order('wps_code', { referencedTable: 'fin_budget_change_lines' }).order('id', { referencedTable: 'fin_budget_change_lines' }),
  ]);
  const locked = !!st?.budget_locked;
  const tot = (rows ?? []).reduce((a, r) => a + Number(r.original_amount), 0);
  const durum = searchParams.durum ?? 'all';
  const list = (chg ?? []).filter((c) => durum === 'all' || c.status === durum);
  const own = await needsOther(supabase, user.id, list.filter((c) => c.status === 'pending').map((c) => c.created_by), 'maliyet.fin_budget_changes.change');
  const cnt = (s: string) => (chg ?? []).filter((c) => c.status === s).length;
  const lines = Array.from({ length: 6 });
  return (
    <div>
      <PageHead title={tx('Budget')} kicker={tx('Project control budget · WPS × cost type × cost code · lock · budget changes (BCH)')} status={locked ? <Pill tone="ok">{tx('Locked')}</Pill> : <Pill tone="warn">{tx('Open (draft budget)')}</Pill>}>
        <May write={may('fin_settings')}><form action={setBudgetLock}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="lock" value={locked ? '0' : '1'} /><button className="btn-ghost">{locked ? <><Unlock size={15} /> {tx('Unlock (admin)')}</> : <><Lock size={15} /> {tx('Lock budget')}</>}</button></form></May>
      </PageHead>
      <Tabs base="/app/cost/budget" cur={sekme} keep={{ p: pid }} tabs={[['satirlar', tx('Budget lines')], ['degisiklik', tx('Budget changes ({length})', { length: (chg ?? []).length })]]} />
      <div className="space-y-4 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} keep={{ sekme }} />
        <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{sys(w.name)}</option>)}</datalist>
        <datalist id="wi">{(wis ?? []).map((w: any) => <option key={w.code} value={w.code}>{sys(w.name)}</option>)}</datalist>
        <datalist id="cc">{(cc ?? []).map((w) => <option key={w.code} value={w.code}>{sys(w.name)}</option>)}</datalist>

        {sekme === 'satirlar' && <>
          {locked
            ? <div className="card flex items-center gap-3 border-ok/40 p-3 text-[13px]"><Lock size={16} className="text-ok" /><span>{tx('The budget was locked on {locked_at}. Original amounts do not change; changes', { locked_at: fmtDateTime(st?.locked_at) })} <a className="text-gold underline" href={`/app/cost/budget?p=${pid}&sekme=degisiklik`}>{tx('budget change (BCH)')}</a> {tx('are entered with (C-03).')}</span></div>
            : <May write={may('budget_lines')}><form action={saveBudgetLine} className="card grid gap-2 p-4 sm:grid-cols-9">
                <input type="hidden" name="project_id" value={pid} />
                <input name="wps_code" list="wps" required placeholder={tx('WPS *')} className="input" />
                <select name="cost_type" className="input"><option value="">{tx('Cost type')}</option>{COST_TYPES.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select>
                <input name="cost_code" list="cc" placeholder={tx('Cost code')} className="input" />
                <select name="budget_item" className="input"><option value="">{tx('Budget item')}</option>{(bi ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {sys(b.name)}</option>)}</select>
                <input name="description" placeholder={tx('Description')} className="input sm:col-span-2" /><input name="work_code" list="wi" placeholder={tx('Work item (BOQ)')} className="input font-mono" />
                <input name="original_amount" placeholder={tx('Original budget')} className="input" /><input name="currency" defaultValue="TRY" className="input" />
                <input name="qty" placeholder={tx('Quantity')} className="input" /><input name="unit" placeholder={tx('Unit')} className="input" /><button className="btn-gold">{tx('Add')}</button>
              </form></May>}
          <div className="card overflow-x-auto">
            <table className={`tbl ${locked ? 'min-w-full' : 'min-w-[950px] table-fixed'}`}>{!locked && <Cols w={LINE} />}<thead><tr><th>WPS</th><th>{tx('Type')}</th><th>{tx('Cost code')}</th><th>{tx('Budget item')}</th><th>{tx('Description')}</th><th className="text-end">{tx('Original budget')}</th><th className="text-end">{tx('Old approved chg.')}</th><th>{tx('Curr.')}</th><th></th></tr></thead>
              <tbody>{(rows ?? []).map((r) => locked ? (
                <tr key={r.id}><td className="code">{r.wps_code}</td><td>{ctName(r.cost_type)}</td><td>{r.cost_code ?? '—'}</td><td>{r.budget_item ?? '—'}</td><td>{r.description}</td><td className="text-end tabular-nums">{N0(Number(r.original_amount))}</td><td className="text-end tabular-nums">{Number(r.approved_changes) ? N0(Number(r.approved_changes)) : '—'}</td><td>{r.currency}</td><td /></tr>
              ) : (
                <tr key={r.id}><td colSpan={9} className="!p-0">
                  <May write={may('budget_lines')}><form action={saveBudgetLine} className={FORM_ROW} style={rowStyle(LINE)}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="project_id" value={pid} />
                    <input name="wps_code" defaultValue={r.wps_code} list="wps" className="input !py-1 font-mono text-[12px]" />
                    <Select name="cost_type" defaultValue={r.cost_type ?? ''} className="input !py-1"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</Select>
                    <input name="cost_code" defaultValue={r.cost_code ?? ''} list="cc" className="input !py-1" /><input name="budget_item" defaultValue={r.budget_item ?? ''} className="input !py-1" />
                    <input name="description" defaultValue={r.description ?? ''} title={r.description ?? ''} className="input !py-1" /><input type="hidden" name="work_code" value={r.work_code ?? ''} /><input type="hidden" name="qty" value={decimalInput(r.qty)} /><input type="hidden" name="unit" value={r.unit ?? ''} />
                    <input inputMode="decimal" name="original_amount" defaultValue={amountInput(r.original_amount)} className="input !py-1 text-end" /><input inputMode="decimal" name="approved_changes" defaultValue={amountInput(r.approved_changes)} className="input !py-1 text-end" title={tx('Old field; new changes go through BCH')} />
                    <input name="currency" defaultValue={r.currency} className="input !py-1" /><div className="flex items-center gap-2 px-1"><button className="btn-ghost !py-1 text-[12px]">{tx('Save')}</button><DeleteButton what={[r.wps_code, r.description].filter(Boolean).join(' · ')} className="text-[12px] text-danger" formAction={deleteBudgetLine}>{tx('Delete')}</DeleteButton></div>
                  </form></May></td></tr>))}</tbody>
              <tfoot><tr className="font-semibold"><td colSpan={5}>{tx('Total original (currencies may be mixed)')}</td><td className="text-end tabular-nums">{N0(tot)}</td><td colSpan={3} /></tr></tfoot></table>
            {!rows?.length && <Empty title={tx('No budget lines')} text={tx('The won bid\'s WPS becomes the project budget (B-03). Enter the lines above, then lock the budget.')} />}
          </div>
          <Help><p>{tx('Until the budget is locked, lines are edited freely (draft budget). After locking, the original amount is protected at database level; every change is posted to column B of the report as a numbered, justified and approved')} <b>{tx('budget change (BCH)')}</b> {tx('. Only an admin can unlock.')}</p></Help>
        </>}

        {sekme === 'degisiklik' && <>
          <Section title={tx('New budget change')} sub={tx('For transfers and contingency use the line total must be 0 · a scope change grows/shrinks the budget')}>
            <May write={may('fin_budget_change_lines')} hide><form action={createBudgetChange} className="space-y-3">
              <input type="hidden" name="project_id" value={pid} />
              <div className="grid gap-2 sm:grid-cols-4">
                <input name="title" required placeholder={tx('Title *')} className="input sm:col-span-2" />
                <select name="kind" className="input">{Object.entries(BCH_KIND_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <input name="reason" placeholder={tx('Reason')} className="input" />
              </div>
              <div className="grid gap-1.5">
                {lines.map((_, i) => <div key={i} className="grid grid-cols-2 gap-1.5 border-b border-border/60 pb-2 last:border-0 sm:grid-cols-[1fr_140px_160px_2fr] sm:border-0 sm:pb-0">
                  <input name={`wps_code_${i}`} list="wps" placeholder={i === 0 ? tx('Source WPS (−)') : i === 1 ? tx('Target WPS (+)') : 'WPS'} className="input !py-1.5 font-mono text-[12px]" />
                  <select name={`cost_type_${i}`} className="input !py-1.5"><option value="">{tx('Type')}</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select>
                  <input name={`amount_${i}`} placeholder={i === 0 ? '-1.000.000' : tx('Amount (±)')} className="input !py-1.5 text-end" />
                  <input name={`note_${i}`} placeholder={tx('Note')} className="input !py-1.5" />
                </div>)}
              </div>
              <div className="flex gap-2"><button className="btn-ghost">{tx('Save draft')}</button><button name="submit" value="1" className="btn-gold">{tx('Send for approval')}</button></div>
            </form></May>
          </Section>
          <StatusTabs cur={durum} href={(k) => `/app/cost/budget?p=${pid}&sekme=degisiklik&durum=${k}`} tabs={[{ k: 'all', l: tx('All'), n: chg?.length }, { k: 'pending', l: tx('Pending approval'), n: cnt('pending'), tone: 'warn' }, { k: 'draft', l: tx('Draft'), n: cnt('draft') }, { k: 'approved', l: tx('Approved'), n: cnt('approved'), tone: 'ok' }, { k: 'rejected', l: tx('Rejected'), n: cnt('rejected'), tone: 'danger' }]} />
          <div className="space-y-3">
            {list.map((c) => { const ls = (c.fin_budget_change_lines ?? []) as any[]; const sum = ls.reduce((a, l) => a + Number(l.amount), 0); const mine = own && c.created_by === user.id; return (
              <div key={c.id} className="card">
                <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-3">
                  <span className="code text-gold">{c.number}</span><span className="font-semibold">{c.title}</span><StatusPill s={c.status} label={STATUS_TR[c.status]} /><span className="chip">{BCH_KIND_TR[c.kind]}</span>
                  <span className="ms-auto text-[12px] text-muted">{tx('{created_at} · net', { created_at: fmtDateTime(c.created_at) })} <b className="tabular-nums text-ink">{N0(sum)}</b></span>
                </div>
                <div className="overflow-x-auto"><table className="tbl min-w-full"><tbody>{ls.map((l) => <tr key={l.id}><td className="code w-32">{l.wps_code}</td><td className="w-24">{l.cost_type ?? '—'}</td><td>{l.note ?? ''}</td><td className={`text-end tabular-nums ${Number(l.amount) < 0 ? 'text-danger' : 'text-ok'}`}>{N0(Number(l.amount))}</td></tr>)}</tbody></table></div>
                <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[12px]">
                  {c.reason && <span className="me-auto text-muted">{tx('Reason:')} {c.reason}</span>}
                  {c.status === 'draft' && <form action={setBudgetChangeStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="pending" /><button className="btn-ghost !py-1 text-[12px]">{tx('Send for approval')}</button></form>}
                  {c.status === 'pending' && <>
                    <form action={setBudgetChangeStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold !py-1 text-[12px]" disabled={mine} title={mine ? tx('The preparer cannot approve') : ''}>{tx('Approve')}</button></form>
                    <form action={setBudgetChangeStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="rejected" /><button className="btn-danger !py-1 text-[12px]">{tx('Reject')}</button></form></>}
                  {['draft', 'pending'].includes(c.status) && <form action={setBudgetChangeStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="void" /><ConfirmButton title={tx('Cancel “{a}”?', { a: c.number })} message={tx('It stays in the list as cancelled.')} confirmLabel={tx('Yes, cancel it')} className="text-muted hover:text-danger">{tx('Cancel record')}</ConfirmButton></form>}
                </div>
              </div>); })}
            {!list.length && <div className="card"><Empty title={tx('No budget changes')} text={tx('Transfers, contingency use and scope changes are tracked here; they can also be generated from a change event.')} /></div>}
          </div>
        </>}
      </div>
    </div>
  );
}
