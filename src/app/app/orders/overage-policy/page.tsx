import { amountInput } from '@/lib/format';
import { PageHead } from '@/components/Shell';
import { Section, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { APPROVERS, DEFAULT_TIERS, type Tier } from '@/lib/overage';
import { saveOveragePolicy } from '../overage-actions';
import { tx } from '@/lib/tx';

/** Over-quantity rules (0099): master switch and approval tiers. No row = switch on with the default tiers. */
export default async function OveragePolicy() {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: can }, { data: policy }] = await Promise.all([
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.overage_policy.manage' }),
    supabase.from('po_overage_policy').select('enabled, tiers').maybeSingle(),
  ]);
  const tiers: Tier[] = (policy?.tiers as Tier[] | undefined) ?? DEFAULT_TIERS;
  const rows = Array.from({ length: Math.min(6, tiers.length + 2) }, (_, i) => tiers[i]);
  return (
    <div>
      <PageHead title={tx('Over-quantity rules')} kicker={tx('Procurement')} />
      <div className="space-y-4 p-4 sm:p-6">
        {!can && <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-[13px] text-muted">{tx('You can read these rules. Changing them needs the over-quantity rules right.')}</p>}
        <form action={saveOveragePolicy} className="space-y-4">
          <Section title={tx('Ordering more than the approved requisition')}>
            <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" name="enabled" defaultChecked={policy?.enabled ?? true} disabled={!can} className="mt-1" /><span><b>{tx('Allow overage with tiered approval')}</b><span className="block text-[12px] text-muted">{tx('When off, an order line cannot exceed the approved requisition at all (only an approved procedure deviation).')}</span></span></label>
          </Section>
          <Section title={tx('Approval tiers')} sub={tx('Percent is measured per line; the highest tier among the lines applies to the order.')}>
            <div className="-mx-4 overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>#</th><th className="text-end">{tx('Overage up to (%)')}</th><th>{tx('Approver')}</th></tr></thead>
              <tbody>{rows.map((t, i) => (
                <tr key={i}><td>{i + 1}</td>
                  <td className="text-end"><input name={`upto_${i}`} defaultValue={amountInput(t?.upto, 6)} inputMode="decimal" disabled={!can} className="input !w-28 !py-1" aria-label={tx('Overage up to (%)')} /></td>
                  <td><Select name={`approver_${i}`} defaultValue={t?.approver ?? ''} disabled={!can} className="input !py-1" aria-label={tx('Approver')}><option value="">—</option>{APPROVERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></td>
                </tr>))}</tbody></table></div>
            <p className="mt-2 text-[11px] text-muted">{tx('Limits must rise. Leave the limit of the last tier empty for "and above"; an overage above every limit is not allowed. The manager is the lead of a team the preparer belongs to; without one, an organisation administrator.')}</p>
            {can && <div className="mt-3 flex justify-end"><button className="btn-gold">{tx('Save rules')}</button></div>}
          </Section>
        </form>
      </div>
    </div>
  );
}
