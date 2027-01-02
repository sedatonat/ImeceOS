import { loadAuctions } from '@/lib/auction-links-server';
import { loadVendors } from '@/lib/procurement-server';
import { requireActive } from '@/lib/session';
import { loadOverview } from '@/lib/supply-chain-server';
import { NotReady } from '../../supply-chain/parts';
import CategoryStrategy from './CategoryStrategy';

export default async function Page() {
  const { supabase } = await requireActive();
  const [d, s, auctions] = await Promise.all([loadVendors(supabase), loadOverview(), loadAuctions(supabase, 730)]);
  if (!d) return <NotReady />;
  return <CategoryStrategy {...d} open={s.vendors} auctions={auctions} />;
}
