import { loadStock } from '@/lib/wms-pages-server';
import { NotReady } from '../../supply-chain/parts';
import FloorPlan from './FloorPlan';

export default async function Page() {
  const { ready, stock, warehouses } = await loadStock();
  return ready ? <FloorPlan stock={stock} warehouses={warehouses} /> : <NotReady />;
}
