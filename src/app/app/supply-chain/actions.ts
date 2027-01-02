'use server';
import { loadSupply } from '@/lib/supply-chain-server';
import { STATIONS, type Station, type SupplyLine } from '@/lib/supply-chain';

/** All lines at one station, of one project or of all. */
export async function stationLines(station: Station, job?: string): Promise<SupplyLine[]> {
  return STATIONS.includes(station) ? (await loadSupply([station], job)).lines : [];
}
