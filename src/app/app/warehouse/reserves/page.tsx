import Link from 'next/link';
import { tx } from '@/lib/tx';
import GridScreen from '../GridScreen';

/** Search reserve. */
export default async function Reserves(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  return <GridScreen grid="reserves" sp={searchParams} statusKey={false} title={tx('Search reserve')} kicker={tx('All reserves with their order, stock and classification')}
    actions={<><Link href="/app/warehouse/envanter" className="btn-ghost">{tx('Inventory')}</Link><Link href="/app/warehouse/reserves/new" className="btn-gold">+ {tx('New reserve item')}</Link></>} />;
}
