import { loadVendors } from '@/lib/procurement-server';
import { requireActive } from '@/lib/session';
import { NotReady } from '../../supply-chain/parts';
import VendorLeague from './VendorLeague';

export default async function Page() {
  const { supabase } = await requireActive();
  const d = await loadVendors(supabase);
  return d ? <VendorLeague {...d} /> : <NotReady />;
}
