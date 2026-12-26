import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { PageHead } from '@/components/Shell';
import RfqTerms from '@/components/RfqTerms';
import { requireActive, displayName } from '@/lib/session';
import { procLookups } from '@/lib/lookups';
import { RFQ_TYPE } from '@/lib/grids';
import { createRfq } from '../actions';
import { tx, sys } from '@/lib/tx';
import { only } from '@/lib/only';

export default async function NewRfq() {
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['rfq_members']);
  const [lk, { data: projects }, { data: divs }, { data: coms }] = await Promise.all([
    procLookups(supabase),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('divisions').select('code, name').order('code'),
    supabase.from('commodity_codes').select('code, name').eq('is_active', true).order('code'),
  ]);
  return (
    <div>
      <PageHead title={tx('New RFQ')} back={{ href: '/app/rfq', label: tx('RFQs') }} />
      <May write={may('rfq_members')} hide><form action={createRfq} className="mx-auto grid max-w-5xl gap-3 p-4 sm:grid-cols-3 sm:p-6">
        <label className="text-[11px] text-muted sm:col-span-full">{tx('Title')}<input name="title" required className="input" /></label>
        <label className="text-[11px] text-muted">{tx('Project')}<select name="project_id" required defaultValue={only(projects)} className="input"><option value="" disabled>{tx('Select project')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
        <label className="text-[11px] text-muted">{tx('Type')}<select name="rfq_type" className="input">{RFQ_TYPE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-[11px] text-muted">{tx('Category')}<select name="category_code" className="input"><option value="">—</option>{lk.categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {sys(c.name)}</option>)}</select></label>
        <label className="text-[11px] text-muted">{tx('Technical evaluator')}<select name="tech_admin" className="input"><option value="">—</option>{lk.people.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select></label>
        <RfqTerms lk={lk} divisions={divs ?? []} commodities={coms ?? []} r={{ originator: user.id }} />
        <div className="flex justify-end gap-2 sm:col-span-full"><a href="/app/rfq" className="btn-ghost">{tx('Cancel')}</a><button className="btn-gold">{tx('Create new')}</button></div>
      </form></May>
    </div>
  );
}
