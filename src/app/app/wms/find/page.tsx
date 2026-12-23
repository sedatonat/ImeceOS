import { loadSupply } from '@/lib/supply-chain-server';
import { loadStock } from '@/lib/wms-pages-server';
import { NotReady } from '../../supply-chain/parts';
import Find from './Find';

export default async function Page() {
  const [{ ready, items, stock, warehouses }, supply] = await Promise.all([loadStock(), loadSupply()]);
  // What is already in the warehouse is part of the stock, not of what is coming.
  return ready ? <Find items={items} stock={stock} warehouses={warehouses} lines={supply.lines.filter((l) => l.open)} projects={supply.projects} today={supply.today} /> : <NotReady />;
}
