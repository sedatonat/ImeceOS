import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import { countEvery } from '@/lib/wms-pages';
import { loadStock } from '@/lib/wms-pages-server';
import { NotReady } from '../../supply-chain/parts';
import CountProgramme from './CountProgramme';

export default async function Page() {
  const { supabase } = await requireActive();
  const [{ ready, stock, warehouses }, { data: cfg }] = await Promise.all([loadStock(), supabase.from('wh_stock_settings').select('count_days_a, count_days_b, count_days_c').maybeSingle()]);
  return ready ? <CountProgramme stock={stock} warehouses={warehouses} every={countEvery(cfg)} today={todayIst()} /> : <NotReady />;
}
