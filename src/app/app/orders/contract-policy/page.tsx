import { amountInput } from '@/lib/format';
import { canWrite } from '@/lib/rights';
import { PageHead } from '@/components/Shell';
import { Pill, Section, Select, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { STEP_ROLES, stepRoleLabel } from '@/lib/contract';
import { saveContractPolicy, saveStepTemplate, saveClauseTemplate, setCategoryCritical } from '../contract-actions';
import { sys, tx } from '@/lib/tx';
import { numberInput } from '@/lib/number';

/** Contract rules (0097): company switches, step list, clause library and critical categories. All default off. */
export default async function ContractPolicy() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['category_codes']);
  const { data: org } = await supabase.rpc('current_org');
  const { data: can } = await supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.contract_policy.change' });
  if (can) await supabase.rpc('contract_defaults_ensure');
  const [{ data: policy }, { data: steps }, { data: clauses }, { data: cats }] = await Promise.all([
    supabase.from('po_contract_policy').select('*').maybeSingle(),
    supabase.from('contract_step_templates').select('*').order('sort'),
    supabase.from('contract_clause_library').select('*').order('sort'),
    supabase.from('category_codes').select('code, name, critical_spec').order('code'),
  ]);
  const dis = !can;
  return (
    <div>
      <PageHead title={tx('Contract rules')} kicker={tx('Procurement')} />
      <div className="space-y-4 p-4 sm:p-6">
        {!can && <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-[13px] text-muted">{tx('You can read these rules. Changing them needs the contract rules right.')}</p>}

        <Section title={tx('Company rules')} sub={tx('All switches start off; nothing changes for existing orders until you turn one on.')}>
          <form action={saveContractPolicy} className="grid gap-3 sm:grid-cols-4">
            <label className="flex items-start gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="stages_enabled" defaultChecked={policy?.stages_enabled} disabled={dis} className="mt-1" /><span><b>{tx('Contract stages')}</b><span className="block text-[12px] text-muted">{tx('Required steps must be done before an order goes to approval, and orders without a signed copy are listed in the alert centre.')}</span></span></label>
            <label className="flex items-start gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="terms_enabled" defaultChecked={policy?.terms_enabled} disabled={dis} className="mt-1" /><span><b>{tx('Contract terms and clauses')}</b><span className="block text-[12px] text-muted">{tx('Delay damages, warranty, acceptance and the required clauses must be filled in before an order goes to approval.')}</span></span></label>
            <label className="text-[11px] text-muted">{tx('Applies from net order total')}<input name="gate_threshold" defaultValue={amountInput(policy?.gate_threshold ?? 0, 6)} inputMode="decimal" disabled={dis} className="input mt-1" /></label>
            <label className="text-[11px] text-muted">{tx('Currency')}<Select name="currency" defaultValue={policy?.currency ?? 'TRY'} disabled={dis} className="input mt-1"><option>TRY</option><option>USD</option><option>EUR</option></Select></label>
            <label className="text-[11px] text-muted">{tx('Alert: approved without signed copy after (days)')}<input name="unsigned_days" defaultValue={numberInput(policy?.unsigned_days ?? 30)} inputMode="numeric" disabled={dis} className="input mt-1" /></label>
            <div className="flex items-end justify-end">{can && <button className="btn-gold">{tx('Save rules')}</button>}</div>
            <p className="text-[11px] text-muted sm:col-span-4">{tx('A threshold of 0 applies the rules to every order. An approved procedure deviation of type "Contract rules not met" lets one order through.')}</p>
          </form>
        </Section>

        <Section title={tx('Contract step list')} sub={tx('Edit names and order; add steps your company needs.')}>
          <div className="-mx-4 overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th className="text-end">#</th><th>English</th><th>Türkçe</th><th>{tx('Responsible')}</th><th>{tx('Required')}</th><th>{tx('Before approval')}</th><th>{tx('Active')}</th><th /></tr></thead>
            <tbody>{(steps ?? []).map((t: any) => (
              <tr key={t.id}>
                <td className="text-end"><input inputMode="numeric" form={`st${t.id}`} name="sort" defaultValue={numberInput(t.sort)} disabled={dis} className="input !w-16 !py-1" aria-label={tx('Sort no.')} /></td>
                <td><input form={`st${t.id}`} name="name_en" defaultValue={t.name_en} disabled={dis} className="input !py-1" /></td>
                <td><input form={`st${t.id}`} name="name_tr" defaultValue={t.name_tr} disabled={dis} className="input !py-1" /></td>
                <td><Select form={`st${t.id}`} name="owner_role" defaultValue={t.owner_role} disabled={dis} className="input !py-1">{STEP_ROLES.map((r) => <option key={r} value={r}>{stepRoleLabel(r)}</option>)}</Select></td>
                <td><input form={`st${t.id}`} type="checkbox" name="required" defaultChecked={t.required} disabled={dis} aria-label={tx('Required')} /></td>
                <td><input form={`st${t.id}`} type="checkbox" name="before_approval" defaultChecked={t.before_approval} disabled={dis} aria-label={tx('Before approval')} /></td>
                <td><input form={`st${t.id}`} type="checkbox" name="active" defaultChecked={t.active} disabled={dis} aria-label={tx('Active')} /></td>
                <td><form id={`st${t.id}`} action={saveStepTemplate}><input type="hidden" name="id" value={t.id} />{can && <button className="text-[12px] text-gold">{tx('Save')}</button>}{t.is_signed_marker && <Pill tone="info">{tx('Signed copy')}</Pill>}</form></td>
              </tr>))}</tbody></table></div>
          {can && (
            <form action={saveStepTemplate} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-6">
              <input name="name_en" required placeholder={tx('New step (English)')} className="input sm:col-span-2" /><input name="name_tr" placeholder={tx('New step (Turkish)')} className="input sm:col-span-2" />
              <select name="owner_role" className="input">{STEP_ROLES.map((r) => <option key={r} value={r}>{stepRoleLabel(r)}</option>)}</select><input name="sort" placeholder={tx('Sort no.')} className="input" />
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="required" defaultChecked />{tx('Required')}</label>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="before_approval" defaultChecked />{tx('Before approval')}</label>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="active" defaultChecked />{tx('Active')}</label>
              <button className="btn-ghost sm:col-span-3">{tx('+ Step')}</button>
            </form>)}
        </Section>

        <Section title={tx('Clause library')} sub={tx('Required clauses must be ticked on the order (orders from the minimum amount up).')}>
          <div className="-mx-4 overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th className="text-end">#</th><th>English</th><th>Türkçe</th><th>{tx('Required')}</th><th className="text-end">{tx('From net amount')}</th><th>{tx('Active')}</th><th /></tr></thead>
            <tbody>{(clauses ?? []).map((c: any) => (
              <tr key={c.id}>
                <td className="text-end"><input inputMode="numeric" form={`cl${c.id}`} name="sort" defaultValue={numberInput(c.sort)} disabled={dis} className="input !w-16 !py-1" aria-label={tx('Sort no.')} /></td>
                <td><input form={`cl${c.id}`} name="title_en" defaultValue={c.title_en} disabled={dis} className="input !py-1" /></td>
                <td><input form={`cl${c.id}`} name="title_tr" defaultValue={c.title_tr} disabled={dis} className="input !py-1" /></td>
                <td><input form={`cl${c.id}`} type="checkbox" name="required" defaultChecked={c.required} disabled={dis} aria-label={tx('Required')} /></td>
                <td className="text-end"><input form={`cl${c.id}`} name="min_amount" defaultValue={amountInput(c.min_amount, 6)} inputMode="decimal" disabled={dis} className="input !w-28 !py-1" /></td>
                <td><input form={`cl${c.id}`} type="checkbox" name="active" defaultChecked={c.active} disabled={dis} aria-label={tx('Active')} /></td>
                <td><form id={`cl${c.id}`} action={saveClauseTemplate}><input type="hidden" name="id" value={c.id} />{can && <button className="text-[12px] text-gold">{tx('Save')}</button>}</form></td>
              </tr>))}</tbody></table></div>
          {can && (
            <form action={saveClauseTemplate} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-6">
              <input name="title_en" required placeholder={tx('New clause (English)')} className="input sm:col-span-2" /><input name="title_tr" placeholder={tx('New clause (Turkish)')} className="input sm:col-span-2" />
              <input name="min_amount" placeholder={tx('From net amount')} className="input" /><input name="sort" placeholder={tx('Sort no.')} className="input" />
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="required" />{tx('Required')}</label>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="active" defaultChecked />{tx('Active')}</label>
              <button className="btn-ghost sm:col-span-4">{tx('+ Clause')}</button>
            </form>)}
        </Section>

        <Section title={tx('Critical categories')} sub={tx('Requisitions in a critical category need a standard on every line, and their goods receipts need the originator\'s acceptance. Category codes are shared by the whole installation.')}>
          <ul className="divide-y divide-border/60 text-[13px]">{(cats ?? []).map((c: any) => (
            <li key={c.code} className="flex items-center gap-3 py-1.5"><span className="code w-16">{c.code}</span><span className="flex-1">{sys(c.name)}</span>
              {c.critical_spec ? <Pill tone="warn">{tx('Critical')}</Pill> : <span className="text-[12px] text-muted">—</span>}
              {can && <May write={may('category_codes')}><form action={setCategoryCritical}><input type="hidden" name="code" value={c.code} /><input type="hidden" name="on" value={c.critical_spec ? '0' : '1'} /><button className="btn-ghost !px-2 !py-1 text-[12px]">{c.critical_spec ? tx('Make not critical') : tx('Make critical')}</button></form></May>}
            </li>))}</ul>
        </Section>
      </div>
    </div>
  );
}
