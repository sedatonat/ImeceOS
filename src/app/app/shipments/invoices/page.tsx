import { tx } from '@/lib/tx';
import { requireActive } from '@/lib/session';
import { fmtMoney } from '@/lib/format';
import GridScreen from '../../warehouse/GridScreen';

export default async function Faturalar(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data } = await supabase.from('logistics_costs').select('amount, currency').limit(20000);
  const sums = new Map<string, number>();
  (data ?? []).forEach((c) => sums.set(c.currency, (sums.get(c.currency) ?? 0) + Number(c.amount)));
  return <GridScreen grid="ship_invoices" sp={searchParams} statusKey={false} title={tx('Invoice search')} kicker={Array.from(sums).map(([c, v]) => `${fmtMoney(v)} ${c}`).join(' · ') || tx('logistics invoices')} />;
}
