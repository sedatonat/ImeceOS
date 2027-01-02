import { deskJobs, type DeskJob } from '@/lib/auction-links';
import { loadAuctions, loadRfqWork } from '@/lib/auction-links-server';
import { buyersOf } from '@/lib/procurement';
import { loadBuyerWork } from '@/lib/procurement-server';
import { OPEN_STATIONS } from '@/lib/supply-chain';
import { requireActive } from '@/lib/session';
import { NotReady } from '../../supply-chain/parts';
import BuyerDesks from './BuyerDesks';

export default async function Page() {
  const { supabase } = await requireActive(), now = Date.now();
  const [d, auctions, work, { data: projects }] = await Promise.all([loadBuyerWork(OPEN_STATIONS), loadAuctions(supabase, 90), loadRfqWork(supabase), supabase.from('projects').select('id, job_no')]);
  if (!d.ready) return <NotReady />;
  const job = new Map((projects ?? []).map((p) => [p.id, p.job_no as string])), asked: Record<string, (DeskJob & { job: string | null })[]> = {};
  for (const b of buyersOf(d.lines)) asked[b.id] = deskJobs(b.id, auctions, work, d.today, now).map((j) => ({ ...j, job: job.get(j.project ?? '') ?? null }));
  return <BuyerDesks {...d} asked={asked} />;
}
