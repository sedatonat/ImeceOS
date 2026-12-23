import { loadStock } from '@/lib/wms-pages-server';
import { NotReady } from '../../supply-chain/parts';
import HealthMap from './HealthMap';

export default async function Page() {
  const { ready, stock, warehouses } = await loadStock();
  return ready ? <HealthMap stock={stock} warehouses={warehouses} /> : <NotReady />;
}
