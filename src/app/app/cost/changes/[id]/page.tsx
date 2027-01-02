import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Empty, Props, Section, StatusPill, Stepper, StatusMark, Select, type Step, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, amountInput } from '@/lib/format';
import { CE_TYPE_TR, COST_TYPES, ORIGIN_TR, SCOPE_TR, STATUS_TR } from '@/lib/finance';
import { N0, Nz } from '../../nav';
import { createBchFromEvent, createCcoFromEvent, createPcoFromEvent, saveEventLine, updateChangeEvent } from '../../fin-actions';
import { saveNotice } from '../actions';
import DateField from '@/components/DateField';
import { Pill } from '@/components/ui';
import { noticeState } from '@/lib/schedule';
import { tx, L } from '@/lib/tx';
import { todayIst } from '@/lib/day';
import { numberInput } from '@/lib/number';
import DeleteButton from '@/components/DeleteButton';
import ConfirmButton from '@/components/ConfirmButton';

const CLAIM: [string, string][] = L([['none', 'No claim'], ['notified', 'Notified'], ['submitted', 'Detailed claim submitted'], ['under_review', 'Under review'], ['agreed', 'Settled'], ['rejected', 'Rejected'], ['disputed', 'Dispute']]);

export default async function Olay(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['fin_change_events', 'fin_change_event_lines', 'fin_prime_cos', 'fin_commitment_cos', 'fin_budget_change_lines']);
  const { data: e } = await supabase.from('fin_change_events').select('*, fin_change_event_lines(*, po(number, title))').eq('id', params.id).order('wps_code', { referencedTable: 'fin_change_event_lines' }).order('id', { referencedTable: 'fin_change_event_lines' }).maybeSingle();
  if (!e) notFound();
  const [{ data: pcos }, { data: ccos }, { data: bchs }, { data: wps }, { data: pos }, { data: kont }] = await Promise.all([
    supabase.from('fin_prime_cos').select('id, number, title, status, fin_prime_co_lines(revenue_amount, cost_amount)').eq('event_id', e.id),
    supabase.from('fin_commitment_cos').select('id, number, title, status, po(number, title), fin_commitment_co_lines(amount)').eq('event_id', e.id),
    supabase.from('fin_budget_changes').select('id, number, title, status, fin_budget_change_lines(amount)').eq('event_id', e.id),
    supabase.from('wps_nodes').select('code, name').order('code'),
    supabase.from('po').select('id, number, title').eq('project_id', e.project_id).in('status', ['approved', 'closed']).order('number'),
    supabase.from('fin_prime_contracts').select('id, number, title').eq('project_id', e.project_id),
  ]);
  const lines = (e.fin_change_event_lines ?? []) as any[];
  const rc = lines.reduce((a, l) => a + Number(l.rom_cost), 0), rr = lines.reduce((a, l) => a + Number(l.rom_revenue), 0);
  const s = (xs: any[], k: string) => xs.reduce((a, x) => a + Number(x[k]), 0);
  const anyPco = (pcos ?? []).length > 0, anyCco = (ccos ?? []).length > 0;
  const pcoOk = (pcos ?? []).some((c) => c.status === 'approved'), ccoOk = (ccos ?? []).some((c) => c.status === 'approved');
  const steps: Step[] = [
    { label: tx('Event opened'), state: 'done', sub: fmtDate(e.created_at) },
    { label: tx('Rough estimate (ROM)'), state: lines.length ? 'done' : 'current' },
    { label: e.scope === 'in' ? tx('Not sent to client') : tx('Client PCO'), state: e.scope === 'in' ? 'skip' : pcoOk ? 'done' : anyPco ? 'current' : 'todo' },
    { label: tx('Subcontractor CCO / BCH'), state: ccoOk || (bchs ?? []).some((b) => b.status === 'approved') ? 'done' : anyCco || (bchs ?? []).length ? 'current' : 'todo' },
    { label: e.status === 'void' ? tx('Cancelled') : tx('Closed out'), state: e.status === 'closed' ? 'done' : e.status === 'void' ? 'bad' : 'todo' },
  ];
  const back = `/app/cost/changes?p=${e.project_id}`;
  return (
    <div>
      <PageHead title={e.title} back={{ href: back, label: tx('Changes') }} kicker={e.number} status={<StatusMark s={e.status} label={STATUS_TR[e.status]} />} meta={<><span>{ORIGIN_TR[e.origin]}{e.origin_ref ? ` · ${e.origin_ref}` : ''}</span><span>{SCOPE_TR[e.scope]}</span><span>{CE_TYPE_TR[e.ce_type]}</span></>}>
        {e.status === 'open' && <May write={may('fin_change_events')}><form action={updateChangeEvent}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="closed" /><button className="btn-ghost">{tx('Close event')}</button></form></May>}
        {e.status === 'open' && <May write={may('fin_change_events')}><form action={updateChangeEvent}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="void" /><ConfirmButton title={tx('Cancel “{a}”?', { a: e.number })} message={tx('It stays in the list as cancelled.')} confirmLabel={tx('Yes, cancel it')} className="btn-ghost">{tx('Cancel record')}</ConfirmButton></form></May>}
        {e.status !== 'open' && <May write={may('fin_change_events')}><form action={updateChangeEvent}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="open" /><button className="btn-ghost">{tx('Reopen')}</button></form></May>}
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={steps} /></div>
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <Section title={tx('Lines · rough estimate (ROM)')} sub={tx('Each line is tied to a WPS and optionally a contract')} pad={false}>
            <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
            <div className="divide-y divide-border/60">
              {lines.map((l) => (
                <May key={l.id} write={may('fin_change_event_lines')}><form key={l.id} action={saveEventLine} className="grid grid-cols-2 items-center gap-1.5 px-3 py-1.5 sm:grid-cols-[110px_90px_2fr_1.4fr_1fr_1fr_auto]">
                  <input type="hidden" name="id" value={l.id} /><input type="hidden" name="event_id" value={e.id} />
                  <input name="wps_code" defaultValue={l.wps_code} list="wps" className="input !py-1 font-mono text-[12px]" />
                  <Select name="cost_type" defaultValue={l.cost_type ?? ''} className="input !py-1 text-[12px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</Select>
                  <input name="description" defaultValue={l.description ?? ''} className="input !py-1 text-[12px]" />
                  <Select name="po_id" defaultValue={l.po_id ?? ''} className="input !py-1 text-[12px]"><option value="">{tx('— no contract —')}</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</Select>
                  <input inputMode="decimal" name="rom_cost" defaultValue={amountInput(l.rom_cost, 6)} className="input !py-1 text-end text-[12px]" title={tx('ROM cost')} />
                  <input inputMode="decimal" name="rom_revenue" defaultValue={amountInput(l.rom_revenue, 6)} className="input !py-1 text-end text-[12px]" title={tx('ROM revenue')} />
                  <span className="flex gap-1"><button className="btn-ghost !py-1 text-[12px]">{tx('Save')}</button><DeleteButton what={[l.wps_code, l.description].filter(Boolean).join(' · ')} className="text-[12px] text-danger" name="delete" value="1">{tx('Delete')}</DeleteButton></span>
                </form></May>))}
              <May write={may('fin_change_event_lines')}><form action={saveEventLine} className="grid grid-cols-2 items-center gap-1.5 bg-surface-2/40 px-3 py-2 sm:grid-cols-[110px_90px_2fr_1.4fr_1fr_1fr_auto]">
                <input type="hidden" name="event_id" value={e.id} />
                <input name="wps_code" list="wps" placeholder={tx('WPS *')} className="input !py-1 font-mono text-[12px]" />
                <select name="cost_type" className="input !py-1 text-[12px]"><option value="">{tx('Type')}</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select>
                <input name="description" placeholder={tx('Description')} className="input !py-1 text-[12px]" />
                <select name="po_id" className="input !py-1 text-[12px]"><option value="">{tx('— no contract —')}</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select>
                <input name="rom_cost" placeholder={tx('ROM cost')} className="input !py-1 text-end text-[12px]" /><input name="rom_revenue" placeholder={tx('ROM revenue')} className="input !py-1 text-end text-[12px]" />
                <button className="btn-gold !py-1 text-[12px]">{tx('Add')}</button>
              </form></May>
            </div>
            <div className="flex justify-end gap-6 px-4 py-2 text-[13px]"><span>{tx('ROM cost')} <b className="tabular-nums">{N0(rc)}</b></span><span>{tx('ROM revenue')} <b className="tabular-nums">{N0(rr)}</b></span>{e.scope === 'out' && <span>{tx('Margin')} <b className={`tabular-nums ${rr - rc < 0 ? 'text-danger' : 'text-ok'}`}>{N0(rr - rc)}</b></span>}</div>
          </Section>

          <div className="grid gap-5 lg:grid-cols-3">
            <Section title={tx('Client side (PCO)')} sub={tx('Revenue + budget')}>
              {(pcos ?? []).map((c) => <Link key={c.id} href={`/app/cost/contracts?p=${e.project_id}&co=${c.id}`} className="mb-2 flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] hover:border-layer/60"><span className="code text-gold">{c.number}</span><span className="flex-1 truncate">{N0(s(c.fin_prime_co_lines ?? [], 'revenue_amount'))}</span><StatusPill s={c.status} label={STATUS_TR[c.status]} /></Link>)}
              {e.scope === 'in' ? <p className="text-[12px] text-muted">{tx('An in-scope event is not priced to the client.')}</p> : (kont ?? []).length ? (
                <May write={may('fin_prime_cos')} hide><form action={createPcoFromEvent} className="mt-2 flex gap-2"><input type="hidden" name="event_id" value={e.id} /><select name="contract_id" className="input !py-1.5 text-[12px]">{(kont ?? []).map((k) => <option key={k.id} value={k.id}>{k.number} · {k.title}</option>)}</select><button className="btn-gold !py-1.5 text-[12px]">{tx('Create PCO')}</button></form></May>
              ) : <p className="text-[12px] text-muted">{tx('Earlier')} <a href={`/app/cost/contracts?p=${e.project_id}`} className="text-gold underline">{tx('client contract')}</a> {tx('define.')}</p>}
            </Section>
            <Section title={tx('Subcontractor / vendor (CCO)')} sub={tx('Added to commitment')}>
              {(ccos ?? []).map((c: any) => <Link key={c.id} href={`/app/cost/contracts?p=${e.project_id}&sekme=taahhut&cco=${c.id}`} className="mb-2 flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] hover:border-layer/60"><span className="code text-gold">{c.number}</span><span className="flex-1 truncate">{c.po?.number} · {N0(s(c.fin_commitment_co_lines ?? [], 'amount'))}</span><StatusPill s={c.status} label={STATUS_TR[c.status]} /></Link>)}
              {(pos ?? []).length ? <May write={may('fin_commitment_cos')} hide><form action={createCcoFromEvent} className="mt-2 flex gap-2"><input type="hidden" name="event_id" value={e.id} /><Select name="po_id" defaultValue={lines.find((l) => l.po_id)?.po_id ?? ''} className="input !py-1.5 text-[12px]"><option value="">{tx('Select contract')}</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</Select><button className="btn-gold !py-1.5 text-[12px]">{tx('Create CCO')}</button></form></May> : <p className="text-[12px] text-muted">{tx('The project has no approved contract.')}</p>}
            </Section>
            <Section title={tx('Budget (BCH)')} sub={tx('From contingency or scope')}>
              {(bchs ?? []).map((b) => <Link key={b.id} href={`/app/cost/budget?p=${e.project_id}&sekme=degisiklik`} className="mb-2 flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] hover:border-layer/60"><span className="code text-gold">{b.number}</span><span className="flex-1 truncate">{Nz(s((b.fin_budget_change_lines ?? []).filter((x: any) => Number(x.amount) > 0), 'amount'))}</span><StatusPill s={b.status} label={STATUS_TR[b.status]} /></Link>)}
              <May write={may('fin_budget_change_lines')} hide><form action={createBchFromEvent} className="mt-2"><input type="hidden" name="event_id" value={e.id} /><button className="btn-ghost !py-1.5 text-[12px]">{tx('Create BCH')}</button></form></May>
            </Section>
          </div>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          {(() => {
            const today = todayIst();
            const n = noticeState(e.aware_date, e.notice_days, e.notice_date, today);
            const red = e.status === 'open' && (n.state === 'late' || n.state === 'soon');
            return (
              <div className={`card p-4 ${red ? 'border-2 border-danger' : ''}`}>
                <div className="mb-3 flex items-center justify-between gap-2"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Notice and time limit (FIDIC 20.2)')}</p>
                  {n.state === 'late' ? <Pill tone="danger">{tx('{a} days overdue', { a: -n.left! })}</Pill> : n.state === 'soon' ? <Pill tone="danger">{tx('{left} days left', { left: n.left })}</Pill> : n.state === 'given' ? <Pill tone="ok">{tx('notified on time')}</Pill> : n.state === 'given_late' ? <Pill tone="warn">{tx('notified late')}</Pill> : n.state === 'ok' ? <Pill tone="muted">{tx('{left} days available', { left: n.left })}</Pill> : null}</div>
                {n.due && <p className={`mb-2 text-[13px] ${red ? 'font-semibold text-danger' : ''}`}>{tx('Latest notice date: {due}', { due: fmtDate(n.due) })}</p>}
                <May write={may('fin_change_events')}><form action={saveNotice} className="grid grid-cols-2 gap-2">
                  <input type="hidden" name="id" value={e.id} />
                  <label className="text-[12px] text-muted">{tx('Awareness')}<DateField name="aware_date" defaultValue={e.aware_date ?? ''} className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">{tx('Notice period (days)')}<input name="notice_days" defaultValue={numberInput(e.notice_days ?? 28)} inputMode="numeric" className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">{tx('Notice date')}<DateField name="notice_date" defaultValue={e.notice_date ?? ''} className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">{tx('Claim')}<select name="claim_status" defaultValue={e.claim_status ?? 'none'} className="input mt-1">{CLAIM.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                  <label className="text-[12px] text-muted">{tx('Extension of time claimed (days)')}<input name="eot_days" defaultValue={numberInput(e.eot_days)} inputMode="numeric" className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">{tx('Days granted')}<input name="eot_granted_days" defaultValue={numberInput(e.eot_granted_days)} inputMode="numeric" className="input mt-1" /></label>
                  <button className="btn-ghost col-span-2">{tx('Save')}</button>
                </form></May>
                <p className="mt-2 text-[11px] text-muted">{tx('If the contractor does not give notice within 28 days of becoming aware of the event, the right to extra time and payment may be lost. The period can be changed to match the contract.')}</p>
              </div>);
          })()}
          <Props title={tx('Event')} rows={[[tx('No.'), <span key="n" className="code">{e.number}</span>], [tx('Source'), ORIGIN_TR[e.origin]], [tx('Reference'), e.origin_ref ?? '—'], [tx('Scope'), SCOPE_TR[e.scope]], [tx('Kind'), CE_TYPE_TR[e.ce_type]], [tx('Opened'), fmtDate(e.created_at)], [tx('Description'), e.description ?? '—']]} />
          <div className="card p-4">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Edit')}</p>
            <May write={may('fin_change_events')}><form action={updateChangeEvent} className="grid gap-2">
              <input type="hidden" name="id" value={e.id} />
              <input name="title" defaultValue={e.title} className="input" />
              <Select name="scope" defaultValue={e.scope} className="input">{Object.entries(SCOPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
              <Select name="ce_type" defaultValue={e.ce_type} className="input">{Object.entries(CE_TYPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
              <input name="origin_ref" defaultValue={e.origin_ref ?? ''} placeholder={tx('Reference')} className="input" />
              <textarea name="description" defaultValue={e.description ?? ''} rows={3} className="input" />
              <button className="btn-ghost">{tx('Save')}</button>
            </form></May>
          </div>
          {!lines.length && <div className="card"><Empty compact title={tx('No lines')} text={tx('Add WPS and rough estimate lines.')} /></div>}
        </aside>
      </div>
    </div>
  );
}
