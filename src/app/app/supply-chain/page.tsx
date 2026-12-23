import { loadSupply } from '@/lib/supply-chain-server';
import MetroLine from './MetroLine';
import { NotReady } from './parts';

/** Supply Chain home: every project is a line, every stage of the chain a station. */
export default async function SupplyChainHome() {
  const d = await loadSupply();
  return d.ready ? <MetroLine {...d} /> : <NotReady />;
}
