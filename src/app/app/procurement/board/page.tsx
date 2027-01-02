import { inAuction } from '@/lib/auction-links';
import { loadAuctions } from '@/lib/auction-links-server';
import { BOARD } from '@/lib/procurement';
import { loadBuyerWork } from '@/lib/procurement-server';
import { requireActive } from '@/lib/session';
import { NotReady } from '../../supply-chain/parts';
import FlowBoard from './FlowBoard';

export default async function Page() {
  const { supabase } = await requireActive(), [d, auctions] = await Promise.all([loadBuyerWork(BOARD), loadAuctions(supabase, 90)]);
  return d.ready ? <FlowBoard {...d} auctions={auctions.filter(inAuction)} /> : <NotReady />;
}
