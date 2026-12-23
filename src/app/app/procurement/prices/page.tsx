import { loadPrices } from '@/lib/procurement-server';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import { NotReady } from '../../supply-chain/parts';
import PriceTracking from './PriceTracking';

export default async function Page() {
  const { supabase } = await requireActive();
  const d = await loadPrices(supabase);
  return d ? <PriceTracking {...d} today={todayIst()} /> : <NotReady />;
}
