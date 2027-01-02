import { loadMarketPrices } from '@/lib/auction-links-server';
import { loadPrices } from '@/lib/procurement-server';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { NotReady } from '../../supply-chain/parts';
import PriceTracking from './PriceTracking';

export default async function Page() {
  const { supabase } = await requireActive();
  const [d, market] = await Promise.all([loadPrices(supabase), loadMarketPrices(supabase)]);
  return d ? <PriceTracking {...d} market={market} today={todayIst()} /> : <NotReady />;
}
