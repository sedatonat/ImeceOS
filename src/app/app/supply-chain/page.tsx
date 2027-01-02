import { loadOverview } from '@/lib/supply-chain-server';
import { TOP } from './top';
import MetroLine from './MetroLine';
import { NotReady } from './parts';

/** Supply Chain home: every project is a line, every stage of the chain a station. */
export default async function SupplyChainHome() {
  const d = await loadOverview(TOP);
  return d.ready ? <MetroLine cells={d.cells} lines={d.lines} projects={d.projects} today={d.today} /> : <NotReady />;
}
