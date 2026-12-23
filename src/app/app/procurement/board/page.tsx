import { loadBuyerWork } from '@/lib/procurement-server';
import { NotReady } from '../../supply-chain/parts';
import FlowBoard from './FlowBoard';

export default async function Page() {
  const d = await loadBuyerWork();
  return d.ready ? <FlowBoard {...d} /> : <NotReady />;
}
