import { loadBuyerWork } from '@/lib/procurement-server';
import { NotReady } from '../../supply-chain/parts';
import BuyerDesks from './BuyerDesks';

export default async function Page() {
  const d = await loadBuyerWork();
  return d.ready ? <BuyerDesks {...d} /> : <NotReady />;
}
