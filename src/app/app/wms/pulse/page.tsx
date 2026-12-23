import { todayIst } from '@/lib/supply-chain-server';
import { loadMoves } from '@/lib/wms-pages-server';
import { NotReady } from '../../supply-chain/parts';
import Pulse from './Pulse';

export default async function Page() {
  const { ready, moves, warehouses } = await loadMoves();
  return ready ? <Pulse moves={moves} warehouses={warehouses} today={todayIst()} /> : <NotReady />;
}
