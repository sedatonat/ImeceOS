import { canWrite } from '@/lib/rights';
import { PageHead } from '@/components/Shell';
import { Field, FormSection, Pill, Section, Select, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDateTime, fmtDay, fmtRate, amountInput } from '@/lib/format';
import { COST_TYPES, loadProjects } from '@/lib/finance';
import { ProjectBar } from '../nav';
import { saveCompanyCurrency, saveFinSettings } from '../fin-actions';
import { deleteMatchTolerance, saveMatchTolerance } from '../procure-fin-actions';
import { tx, sys } from '@/lib/tx';
import { numberInput } from '@/lib/number';
import { Cols, FORM_ROW, rowStyle } from '@/components/FormTable';

/** Widths of the tolerances: scope, price and quantity in percent and absolute, button. */
const TOL = [null, 130, 130, 130, 130, 110];

/** Project finance settings: reporting currency, contingency WPS, default retention/advance/VAT, budget lock state; cost types. */
export default async function Ayarlar(props: { searchParams: Promise<{ p?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, profile } = await requireActive();
  const may = await canWrite(supabase, ['fin_settings', '@admin', '@org_admin']);
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const [{ data: st }, { data: wps }, { data: ct }, { data: co }, { data: rates }] = await Promise.all([
    supabase.from('fin_settings').select('*').eq('project_id', pid).maybeSingle(),
    supabase.from('wps_nodes').select('code, name').order('code'),
    supabase.from('fin_cost_types').select('*').order('sort'),
    supabase.from('fin_company_settings').select('*').maybeSingle(),
    supabase.from('exchange_rates').select('currency, rate_try, rate_date').order('rate_date', { ascending: false }).limit(200),
  ]);
  const { data: tol } = await supabase.from('match_tolerance').select('*').order('scope').order('category');
  const curs = Array.from(new Set(['TRY', 'EUR', 'USD', ...(rates ?? []).map((r) => r.currency)]));
  const last = new Map<string, any>(); for (const r of rates ?? []) if (!last.has(r.currency)) last.set(r.currency, r);
  const noRate = (c?: string | null) => !!c && c !== 'TRY' && !last.has(c);
  return (
    <div>
      <PageHead title={tx('Finance settings')} kicker={tx('Per project · contingency · default deductions · cost types')} />
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} />
        <May write={may('fin_settings')}><form action={saveFinSettings} className="card px-5">
          <input type="hidden" name="project_id" value={pid} />
          <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{sys(w.name)}</option>)}</datalist>
          <FormSection n={1} title={tx('General')} hint={tx('Reports open in the project currency by default; each report can be switched to the company reporting currency or TRY (C-17). Conversion uses the latest entered rate.')}>
            <Field label={tx('Project currency')} hint={noRate(st?.currency) ? tx('No rate entered for this currency; reports show TRY.') : undefined}><Select name="currency" defaultValue={st?.currency ?? 'TRY'} className="input">{curs.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
            <Field label={tx('Client')}><input name="client_name" defaultValue={st?.client_name ?? ''} className="input" /></Field>
          </FormSection>
          <FormSection n={2} title={tx('Contingency')} hint={tx('A budget change generated from an in-scope change event takes the cost from this WPS (transfer, total 0).')}>
            <Field label={tx('Contingency WPS')}><input name="contingency_wps" list="wps" defaultValue={st?.contingency_wps ?? ''} className="input font-mono" /></Field>
            <Field label={tx('Budget lock')}>{st?.budget_locked ? <Pill tone="ok">{tx('Locked · {locked_at}', { locked_at: fmtDateTime(st.locked_at) })}</Pill> : <Pill tone="warn">{tx('Open')}</Pill>}</Field>
          </FormSection>
          <FormSection n={3} title={tx('Default deductions')} hint={tx('Used as a suggestion on a new client contract.')} cols={3}>
            <Field label={tx('Retention %')}><input inputMode="decimal" name="retention_pct" defaultValue={amountInput(st?.retention_pct ?? 5, 6)} className="input" /></Field>
            <Field label={tx('Advance %')}><input inputMode="decimal" name="advance_pct" defaultValue={amountInput(st?.advance_pct ?? 0, 6)} className="input" /></Field>
            <Field label={tx('VAT %')}><input inputMode="decimal" name="vat_pct" defaultValue={amountInput(st?.vat_pct ?? 20, 6)} className="input" /></Field>
          </FormSection>
          <div className="py-4"><button className="btn-gold">{tx('Save')}</button></div>
        </form></May>
        <Section title={tx('Company reporting currency and rate method (C-17, C-20)')} sub={tx('Shared by all projects · closed period (CVR) and monthly forecast snapshots are converted with the chosen method; can be changed on each report')}>
          <May write={may('@admin')}><form action={saveCompanyCurrency} className="flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-muted">{tx('Currency')}<Select name="reporting_currency" defaultValue={co?.reporting_currency ?? 'EUR'} className="input !w-32" disabled={profile.role !== 'admin'}>{curs.map((c) => <option key={c} value={c}>{({ permanent: tx('Permanent material'), consumable: tx('Consumable'), service: tx('Service'), equipment: tx('Equipment') } as Record<string, string>)[c]}</option>)}</Select></label>
            <label className="text-[11px] text-muted">{tx('Past period figures (default)')}<select name="fx_mode" defaultValue={co?.fx_mode ?? 'current'} className="input !w-56" disabled={profile.role !== 'admin'}><option value="current">{tx('At today\'s rate')}</option><option value="period">{tx('At period-end rate')}</option></select></label>
            <label className="text-[11px] text-muted">{tx('Days to object to an invoice')}<input name="invoice_object_days" inputMode="numeric" defaultValue={numberInput(co?.invoice_object_days ?? 8)} className="input !w-28" disabled={profile.role !== 'admin'} /></label>
            <button className="btn-ghost" disabled={profile.role !== 'admin'}>{tx('Save{a}', { a: profile.role !== 'admin' ? ' (admin)' : '' })}</button>
            <span className="text-[12px] text-muted">{co?.reporting_currency && last.has(co.reporting_currency) ? tx('Latest rate: 1 {reporting_currency} = {b} TRY ({rate_date})', { reporting_currency: co.reporting_currency, b: fmtRate(last.get(co.reporting_currency).rate_try), rate_date: fmtDay(last.get(co.reporting_currency).rate_date) }) : tx('No rate entered: Definitions → Exchange rates')}</span>
          </form></May>
        </Section>
        <Section title={tx('3-way match tolerances')} sub={tx('Company-wide, optionally per item category (permanent, consumable, service, equipment) · price and quantity are checked separately; an invoice line is an exception if either limit is exceeded · when both % and absolute are set the stricter applies · empty = not used · organisation admins only')} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-[760px] table-fixed"><Cols w={TOL} /><thead><tr><th>{tx('Scope')}</th><th className="text-end">{tx('Price %')}</th><th className="text-end">{tx('Price (abs.)')}</th><th className="text-end">{tx('Quantity %')}</th><th className="text-end">{tx('Quantity (abs.)')}</th><th /></tr></thead>
            <tbody>
              {(tol ?? []).map((t: any) => (
                <tr key={t.id}><td colSpan={6} className="!p-0">
                  <May write={may('@org_admin')}><form action={saveMatchTolerance} className={FORM_ROW} style={rowStyle(TOL)}>
                    <input type="hidden" name="id" value={t.id} />{t.category && <input type="hidden" name="category" value={t.category} />}
                    <span className="px-3 text-[13px]">{t.scope === 'company' ? tx('Company default') : ({ permanent: tx('Permanent material'), consumable: tx('Consumable'), service: tx('Service'), equipment: tx('Equipment') } as Record<string, string>)[t.category] ?? t.category}</span>
                    {(['price_pct', 'price_abs', 'qty_pct', 'qty_abs'] as const).map((k) => <input key={k} name={k} inputMode="decimal" defaultValue={amountInput(t[k], 6)} className="input text-end" />)}
                    <span className="px-1"><button className="btn-ghost">{tx('Save')}</button></span>
                  </form></May>
                  {t.scope === 'category' && <May write={may('@org_admin')}><form action={deleteMatchTolerance} className="px-3 pb-1.5"><input type="hidden" name="id" value={t.id} /><button className="text-[11px] text-danger hover:underline">{tx('Remove')}</button></form></May>}
                </td></tr>))}
              {!(tol ?? []).some((t: any) => t.scope === 'company') && <tr><td colSpan={6} className="text-[12px] text-muted">{tx('No company row: the default applies (price 1 %, invoiced quantity may not exceed received).')}</td></tr>}
            </tbody></table></div>
          <May write={may('@org_admin')}><form action={saveMatchTolerance} className="flex flex-wrap items-end gap-2 border-t border-border px-3 py-3">
            <label className="text-[11px] text-muted">{tx('Category (empty = company)')}<select name="category" className="input !w-40"><option value="">—</option>{['permanent', 'consumable', 'service', 'equipment'].map((c) => <option key={c} value={c}>{({ permanent: tx('Permanent material'), consumable: tx('Consumable'), service: tx('Service'), equipment: tx('Equipment') } as Record<string, string>)[c]}</option>)}</select></label>
            <label className="text-[11px] text-muted">{tx('Price %')}<input name="price_pct" defaultValue="1" className="input !w-24" /></label>
            <label className="text-[11px] text-muted">{tx('Price (abs.)')}<input name="price_abs" className="input !w-24" /></label>
            <label className="text-[11px] text-muted">{tx('Quantity %')}<input name="qty_pct" defaultValue="0" className="input !w-24" /></label>
            <label className="text-[11px] text-muted">{tx('Quantity (abs.)')}<input name="qty_abs" className="input !w-24" /></label>
            <button className="btn-ghost">{tx('Add')}</button>
          </form></May>
        </Section>
        <Section title={tx('Cost types (C-02)')} sub={tx('The code is from the English base, the name is its translation · derived from PO type: SC → SUB, SO → SRV, other → MAT')} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('Code')}</th><th>{tx('Turkish')}</th><th>English</th></tr></thead>
            <tbody>{(ct?.length ? ct : COST_TYPES.map(([code, name]) => ({ code, name, name_en: '' }))).map((c: any) => <tr key={c.code}><td className="code text-gold">{c.code}</td><td>{sys(c.name)}</td><td className="text-muted">{c.name_en}</td></tr>)}</tbody></table></div>
        </Section>
      </div>
    </div>
  );
}
