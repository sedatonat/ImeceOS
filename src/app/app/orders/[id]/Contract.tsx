import type { SupabaseClient } from '@supabase/supabase-js';
import Link from 'next/link';
import DateField from '@/components/DateField';
import { Bar, Pill, Section, Select } from '@/components/ui';
import { displayName } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtNum, fmtMoney, pctText, amountInput } from '@/lib/format';
import { STEP_ROLES, stepRoleLabel, stepProgress, missingSteps, PLAN_TRIGGERS, planTriggerLabel, planStatusLabel, planCondition, type StepTemplate } from '@/lib/contract';
import { toggleContractStep, savePoTerms, saveClauseChecks, savePlanTrigger, setPlanStatus, recordPlanAcceptance, refreshPlan } from '../contract-actions';
import { localName, tx } from '@/lib/tx';
import { payWay } from '@/lib/pay-way';
import { numberInput } from '@/lib/number';

const dueTone = (s: string) => (s === 'paid' ? 'ok' : s === 'due' || s === 'claimed' ? 'warn' : 'muted') as any;

/** Contract tab of an order (0097): stages checklist, terms and clause checklist, payment triggers. */
export default async function Contract({ supabase, po, org }: { supabase: SupabaseClient; po: any; org: string }) {
  const [{ data: tpl }, { data: done }, { data: policy }, { data: terms }, { data: clauses }, { data: checks }, { data: plan }, { data: ms }, { data: people }, { data: canSteps }, { data: canTerms }, { data: canAccept }, { data: delivered }] = await Promise.all([
    supabase.from('contract_step_templates').select('*').eq('active', true).order('sort'),
    supabase.from('po_contract_steps').select('*').eq('po_id', po.id),
    supabase.from('po_contract_policy').select('*').maybeSingle(),
    supabase.from('po_terms').select('*').eq('po_id', po.id).maybeSingle(),
    supabase.from('contract_clause_library').select('*').eq('active', true).order('sort'),
    supabase.from('po_clause_checks').select('*').eq('po_id', po.id),
    supabase.from('po_payment_plan').select('*').eq('po_id', po.id).order('due_date', { nullsFirst: false }),
    supabase.from('milestones').select('id, title, kind, planned_date, actual_date').eq('doc_type', 'po').eq('doc_id', po.id).order('planned_date'),
    supabase.from('profiles').select('id, first_name, last_name, email'),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.contract_steps.change' }),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.po_terms.change' }),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.payment_plan.accept' }),
    supabase.rpc('po_delivery_complete', { p_po: po.id }),
  ]);
  const who = (id?: string | null) => { const p = (people ?? []).find((x: any) => x.id === id); return p ? displayName(p) : '—'; };
  const templates = (tpl ?? []) as StepTemplate[];
  const doneMap = new Map((done ?? []).map((d: any) => [d.step_code, d]));
  const prog = stepProgress(templates, doneMap.keys());
  const missing = missingSteps(templates, doneMap.keys());
  const checkMap = new Map((checks ?? []).map((c: any) => [c.clause_code, c]));
  const locked = po.status === 'closed';
  const policyOn = !!(policy?.stages_enabled || policy?.terms_enabled);
  const msMap = new Map((ms ?? []).map((m: any) => [m.id, m]));
  const delivery = delivered === true;
  const hasDeliveryLine = (plan ?? []).some((p: any) => p.trigger_type === 'delivery' && p.status === 'not_due');

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <p className="text-[12px] text-muted">
        {policyOn
          ? <>{tx('Contract rules are on for this company.')}{policy?.stages_enabled ? ` ${tx('Steps marked "before approval" must be done before the order is sent for approval.')}` : ''}{policy?.terms_enabled ? ` ${tx('Terms and required clauses must be filled in before approval.')}` : ''}{Number(policy?.gate_threshold) > 0 ? ` ${tx('Applies from {a} {b} net.', { a: fmtMoney(policy.gate_threshold), b: policy.currency })}` : ''}</>
          : tx('Contract rules are off: the lists below are for tracking only. An administrator can switch them on in Contract rules.')}{' '}
        <Link href="/app/orders/contract-policy" className="text-gold hover:underline">{tx('Contract rules')}</Link>
      </p>

      <Section title={tx('Contract stages')} sub={tx('{a} of {b} required steps done', { a: prog.done, b: prog.total })}
        action={prog.signed ? <Pill tone="ok">{tx('Signed copy on file')}</Pill> : <Pill tone="warn">{tx('No signed copy yet')}</Pill>}>
        <Bar value={prog.done} max={Math.max(prog.total, 1)} tone={prog.done >= prog.total ? 'ok' : 'gold'} />
        {policy?.stages_enabled && missing.length > 0 && po.status === 'draft' && <p className="mt-2 text-[12px] text-warn">{tx('Still needed before approval: {a}', { a: missing.map((m) => localName(m)).join(', ') })}</p>}
        <div className="-mx-4 mt-3 overflow-x-auto">
          <table className="tbl min-w-full"><thead><tr><th>#</th><th>{tx('Step')}</th><th>{tx('Responsible')}</th><th>{tx('Before approval')}</th><th>{tx('Done')}</th><th /></tr></thead>
            <tbody>{templates.map((t, i) => {
              const d: any = doneMap.get(t.code);
              return (
                <tr key={t.code}>
                  <td className="font-mono text-[12px]">{i + 1}</td>
                  <td>{localName(t)}{!t.required && <span className="ms-2 text-[11px] text-muted">{tx('optional')}</span>}</td>
                  <td className="text-[12px]">{stepRoleLabel(t.owner_role)}</td>
                  <td className="text-[12px]">{t.before_approval ? tx('Yes') : '—'}</td>
                  <td className="text-[12px]">{d ? <><Pill tone="ok">{fmtDateTime(d.done_at)}</Pill><span className="ms-2 text-muted">{who(d.done_by)}</span></> : <span className="text-muted">—</span>}</td>
                  <td>{canSteps && !locked && (
                    <form action={toggleContractStep} className="flex gap-1"><input type="hidden" name="po_id" value={po.id} /><input type="hidden" name="step_code" value={t.code} /><input type="hidden" name="done" value={d ? '1' : '0'} />
                      <button className={d ? 'text-[12px] text-muted hover:text-danger' : 'btn-ghost !px-2 !py-1 text-[12px]'}>{d ? tx('Undo') : tx('Mark done')}</button></form>)}</td>
                </tr>);
            })}</tbody></table>
          {!templates.length && <p className="px-4 py-6 text-center text-[13px] text-muted">{tx('No step list yet. An administrator sets it up in Contract rules.')}</p>}
        </div>
      </Section>

      <Section title={tx('Contract terms')} sub={locked ? tx('The order is closed') : undefined}>
        <form action={savePoTerms} className="grid gap-3 text-sm sm:grid-cols-4"><input type="hidden" name="po_id" value={po.id} />
          <label className="text-[11px] text-muted">{tx('Delay damages, % per week')}<input name="ld_pct_per_week" defaultValue={amountInput(terms?.ld_pct_per_week, 6)} inputMode="decimal" disabled={!canTerms || locked} className="input mt-1" /></label>
          <label className="text-[11px] text-muted">{tx('Delay damages cap, %')}<input name="ld_cap_pct" defaultValue={amountInput(terms?.ld_cap_pct, 6)} inputMode="decimal" disabled={!canTerms || locked} className="input mt-1" /></label>
          <label className="text-[11px] text-muted">{tx('Warranty, months')}<input name="warranty_months" defaultValue={numberInput(terms?.warranty_months)} inputMode="numeric" disabled={!canTerms || locked} className="input mt-1" /></label>
          <label className="text-[11px] text-muted">{tx('Warranty starts at')}<select name="warranty_start" defaultValue={terms?.warranty_start ?? ''} disabled={!canTerms || locked} className="input mt-1"><option value="">—</option><option value="delivery">{tx('Delivery')}</option><option value="acceptance">{tx('Acceptance')}</option></select></label>
          <label className="text-[11px] text-muted sm:col-span-4">{tx('Acceptance criteria')}<textarea name="acceptance_criteria" defaultValue={terms?.acceptance_criteria ?? ''} rows={2} disabled={!canTerms || locked} className="input mt-1" /></label>
          <label className="text-[11px] text-muted">{tx('Price adjustment')}<select name="price_adjustment" defaultValue={terms?.price_adjustment ?? 'fixed'} disabled={!canTerms || locked} className="input mt-1"><option value="fixed">{tx('Fixed')}</option><option value="index">{tx('Index based')}</option><option value="formula">{tx('Formula')}</option></select></label>
          <label className="text-[11px] text-muted">{tx('Return freight paid by')}<select name="return_freight_by" defaultValue={terms?.return_freight_by ?? ''} disabled={!canTerms || locked} className="input mt-1"><option value="">—</option><option value="vendor">{tx('Vendor')}</option><option value="buyer">{tx('Buyer')}</option></select></label>
          <label className="text-[11px] text-muted">{tx('Governing law')}<input name="governing_law" defaultValue={terms?.governing_law ?? ''} disabled={!canTerms || locked} className="input mt-1" /></label>
          <label className="text-[11px] text-muted">{tx('Arbitration')}<input name="arbitration" defaultValue={terms?.arbitration ?? ''} disabled={!canTerms || locked} className="input mt-1" /></label>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="force_majeure" defaultChecked={terms?.force_majeure} disabled={!canTerms || locked} />{tx('Force majeure clause included')}</label>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="signed_by_authorised" defaultChecked={terms?.signed_by_authorised} disabled={!canTerms || locked} />{tx('Signatory authority checked')}</label>
          {canTerms && !locked && <div className="flex justify-end sm:col-span-4"><button className="btn-gold">{tx('Save terms')}</button></div>}
        </form>
      </Section>

      <Section title={tx('Clause checklist')} sub={tx('Required clauses are set in Contract rules')}>
        <form action={saveClauseChecks}><input type="hidden" name="po_id" value={po.id} />
          <ul className="divide-y divide-border/60 text-[13px]">{(clauses ?? []).map((c: any) => {
            const k: any = checkMap.get(c.code);
            return (
              <li key={c.code} className="flex flex-wrap items-center gap-2 py-1.5"><input type="hidden" name="clause" value={c.code} />
                <span className="min-w-[220px] flex-1">{localName({ name_en: c.title_en, name_tr: c.title_tr })}{c.required && <span className="ms-2"><Pill tone="warn">{tx('Required')}</Pill></span>}</span>
                <Select name={`clause_${c.code}`} defaultValue={k?.status ?? ''} disabled={!canTerms || locked} aria-label={localName({ name_en: c.title_en, name_tr: c.title_tr })} className="input !w-40 !py-1">
                  <option value="">{tx('Not checked')}</option><option value="ok">{tx('In the contract')}</option><option value="na">{tx('Not applicable')}</option></Select>
              </li>);
          })}</ul>
          {canTerms && !locked && <div className="mt-3 flex justify-end"><button className="btn-ghost">{tx('Save checklist')}</button></div>}
        </form>
      </Section>

      <Section title={tx('Payment triggers')} sub={tx('A line becomes due only when its trigger is met.')}
        action={hasDeliveryLine ? <form action={refreshPlan}><input type="hidden" name="po_id" value={po.id} /><button className="btn-ghost !py-1 text-[12px]">{tx('Check delivery')}</button></form> : undefined}>
        <div className="-mx-4 overflow-x-auto">
          <table className="tbl min-w-full"><thead><tr><th>{tx('Payment')}</th><th className="text-end">{tx('Amount')}</th><th>{tx('Trigger')}</th><th>{tx('Condition')}</th><th>{tx('Status')}</th><th /></tr></thead>
            <tbody>{(plan ?? []).map((p: any) => {
              const m: any = p.milestone_id ? msMap.get(p.milestone_id) : null;
              const why = p.status === 'not_due' ? planCondition({ trigger_type: p.trigger_type, milestone_id: p.milestone_id, milestone_actual: m?.actual_date, accepted_at: p.accepted_at }, delivery) : null;
              const plain = p.trigger_type === 'date';
              return (
                <tr key={p.id}>
                  <td>{p.description}<span className="block text-[11px] text-muted">{payWay(p.pay_type)} · {fmtDate(p.due_date)}{p.pct != null ? ` · ${pctText(fmtNum(p.pct))}` : ''}</span></td>
                  <td className="num">{fmtMoney(p.amount)}</td>
                  <td>
                    <form action={savePlanTrigger} className="flex flex-wrap gap-1"><input type="hidden" name="po_id" value={po.id} /><input type="hidden" name="id" value={p.id} />
                      <select name="trigger_type" defaultValue={p.trigger_type} disabled={p.status !== 'not_due' || locked} aria-label={tx('Trigger')} className="input !w-36 !py-1 text-[12px]">{PLAN_TRIGGERS.map((k) => <option key={k} value={k}>{planTriggerLabel(k)}</option>)}</select>
                      {p.trigger_type === 'milestone' && <Select name="milestone_id" defaultValue={p.milestone_id ?? ''} disabled={p.status !== 'not_due' || locked} aria-label={tx('Milestone')} className="input !w-44 !py-1 text-[12px]"><option value="">—</option>{(ms ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.title}{x.planned_date ? ` · ${fmtDate(x.planned_date)}` : ''}</option>)}</Select>}
                      {p.status === 'not_due' && !locked && <button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Save')}</button>}</form>
                  </td>
                  <td className="text-[12px]">
                    {plain ? <span className="text-muted">—</span> : p.trigger_type === 'milestone' ? (m ? <>{m.title}{m.actual_date ? <span className="text-ok"> · {fmtDate(m.actual_date)}</span> : <span className="text-muted"> · {tx('planned')} {fmtDate(m.planned_date)}</span>}</> : <span className="text-muted">{tx('No milestone is linked')}</span>)
                      : p.trigger_type === 'delivery' ? (delivery ? <span className="text-ok">{tx('Fully received')}</span> : <span className="text-muted">{tx('Not fully received')}</span>)
                      : p.accepted_at ? <span className="text-ok">{fmtDate(p.accepted_at)} · {who(p.accepted_by)}</span> : <span className="text-muted">{tx('Acceptance not recorded')}</span>}
                    {why && !plain && p.trigger_type !== 'acceptance' && <span className="block text-[11px] text-warn">{why}</span>}
                  </td>
                  <td><Pill tone={dueTone(p.status)}>{planStatusLabel(p.status)}</Pill></td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {p.trigger_type === 'acceptance' && canAccept && !locked && p.status !== 'paid' && (p.accepted_at
                        ? <form action={recordPlanAcceptance}><input type="hidden" name="po_id" value={po.id} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="clear" value="1" /><button className="text-[12px] text-muted hover:text-danger">{tx('Remove acceptance')}</button></form>
                        : <form action={recordPlanAcceptance} className="flex gap-1"><input type="hidden" name="po_id" value={po.id} /><input type="hidden" name="id" value={p.id} /><DateField name="accepted_at" className="input !w-36 !py-1 text-[12px]" /><button className="btn-gold !px-2 !py-1 text-[12px]">{tx('Record acceptance')}</button></form>)}
                      {!plain && p.status === 'not_due' && !why && !locked && <form action={setPlanStatus}><input type="hidden" name="po_id" value={po.id} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="status" value="due" /><button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Make due')}</button></form>}
                      {p.status === 'due' && !locked && <form action={setPlanStatus}><input type="hidden" name="po_id" value={po.id} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="status" value="claimed" /><button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Claimed')}</button></form>}
                      {(p.status === 'due' || p.status === 'claimed') && !locked && <form action={setPlanStatus}><input type="hidden" name="po_id" value={po.id} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="status" value="paid" /><button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Mark paid')}</button></form>}
                    </div>
                  </td>
                </tr>);
            })}</tbody></table>
          {!(plan ?? []).length && <p className="px-4 py-6 text-center text-[13px] text-muted">{tx('No payment plan lines. Add them on the main tab.')}</p>}
        </div>
      </Section>
    </div>
  );
}
