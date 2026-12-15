import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { chronicRule } from '@/lib/ncr-ageing';
import { saveChronicRule } from '../chronic-actions';
import { tx } from '@/lib/tx';

/** When does a repeating nonconformity count as chronic (0099). Used by NCR ageing, the alert centre and the red-flag board. */
export default async function ChronicPolicy() {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: can }, rule] = await Promise.all([supabase.rpc('has_perm', { p_org: org, p_key: 'qaqc.chronic_policy.manage' }), chronicRule(supabase)]);
  return (
    <div>
      <PageHead title={tx('Chronic rule')} kicker={tx('Quality')}>
        <Link href="/app/qaqc/ncr-ageing?durum=chronic" className="btn-ghost">{tx('NCR ageing')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {!can && <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-[13px] text-muted">{tx('You can read this rule. Changing it needs the chronic rule right.')}</p>}
        <Section title={tx('Chronic nonconformity')} sub={tx('A group of repeating nonconformities is listed as "Chronic" on the red-flag board.')}>
          <form action={saveChronicRule} className="grid gap-3 sm:grid-cols-4">
            <label className="text-[11px] text-muted">{tx('Count')}<input name="min_count" type="number" min={2} max={50} defaultValue={rule.min_count} disabled={!can} className="input mt-1" /></label>
            <label className="text-[11px] text-muted">{tx('Within (days)')}<input name="window_days" type="number" min={7} max={730} defaultValue={rule.window_days} disabled={!can} className="input mt-1" /></label>
            <label className="text-[11px] text-muted">{tx('"Same" means')}<select name="same_by" defaultValue={rule.same_by} disabled={!can} className="input mt-1">
              <option value="cause_vendor">{tx('Same cause and same vendor')}</option><option value="cause">{tx('Same cause only')}</option><option value="vendor">{tx('Same vendor only')}</option></select></label>
            <div className="flex items-end justify-end">{can && <button className="btn-gold">{tx('Save')}</button>}</div>
            <p className="text-[11px] text-muted sm:col-span-4">{tx('With "cause and vendor", a nonconformity without a vendor is compared within its project.')}</p>
          </form>
        </Section>
      </div>
    </div>
  );
}
