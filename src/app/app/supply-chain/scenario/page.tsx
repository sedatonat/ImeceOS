import { loadSupply } from '@/lib/supply-chain-server';
import { OPEN_STATIONS } from '@/lib/supply-chain';
import { NotReady } from '../parts';
import ScenarioDesk from './ScenarioDesk';

/** What if the port closes, vendors slow down or approvals speed up: which lines and which projects are hit. */
export default async function SupplyScenario() {
  const d = await loadSupply(OPEN_STATIONS);
  return d.ready ? <ScenarioDesk {...d} /> : <NotReady />;
}
