import { loadAuctions } from '@/lib/auction-links-server';
import { loadVendors } from '@/lib/procurement-server';
import { requireActive } from '@/lib/session';
import { loadSupply } from '@/lib/supply-chain-server';
import { NotReady } from '../../supply-chain/parts';
import CategoryStrategy from './CategoryStrategy';

export default async function Page() {
  const { supabase } = await requireActive();
  const [d, s, auctions] = await Promise.all([loadVendors(supabase), loadSupply(), loadAuctions(supabase, 730)]);
  if (!d) return <NotReady />;
  const open: Record<string, { n: number; late: number }> = {}; // open lines per vendor
  for (const l of s.lines) if (l.open && l.vendor_id) { const o = (open[l.vendor_id] ??= { n: 0, late: 0 }); o.n++; if (l.late) o.late++; }
  return <CategoryStrategy {...d} open={open} auctions={auctions} />;
}
