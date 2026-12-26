import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { procLookups } from '@/lib/lookups';
import { createBa } from '../actions';
import BaFields from '../Fields';
import { tx } from '@/lib/tx';

export default async function NewAgreement() {
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['procurement.ba.create']);
  const [lk, { data: projects }, { data: vendors }, { data: coms }] = await Promise.all([
    procLookups(supabase),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('vendors').select('id, name').eq('status', 'active').order('name'),
    supabase.from('commodity_codes').select('code, name').eq('is_active', true).order('code'),
  ]);
  return (
    <div>
      <PageHead title={tx('New blanket agreement')} back={{ href: '/app/agreements', label: tx('Blanket agreements') }} />
      <May write={may('procurement.ba.create')}><form action={createBa} className="mx-auto grid max-w-5xl gap-3 p-4 sm:grid-cols-3 sm:p-6">
        <BaFields lk={lk} projects={projects ?? []} vendors={vendors ?? []} commodities={coms ?? []} a={{ originator: user.id }} registered={[]} />
        <div className="flex justify-end gap-2 sm:col-span-full"><a href="/app/agreements" className="btn-ghost">{tx('Cancel')}</a><button className="btn-gold">{tx('Create new')}</button></div>
      </form></May>
    </div>
  );
}
