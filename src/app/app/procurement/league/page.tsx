import { loadInviteFacts } from '@/lib/auction-links-server';
import { loadVendors } from '@/lib/procurement-server';
import { requireActive } from '@/lib/session';
import { NotReady } from '../../supply-chain/parts';
import VendorLeague from './VendorLeague';

export default async function Page() {
  const { supabase } = await requireActive();
  const [d, asked] = await Promise.all([loadVendors(supabase), loadInviteFacts(supabase)]);
  return d ? <VendorLeague {...d} asked={Object.fromEntries(asked.map((f) => [f.vendor_id, f]))} /> : <NotReady />;
}
