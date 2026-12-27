import Link from 'next/link';
import { tx } from '@/lib/tx';
import GridScreen from '../../warehouse/GridScreen';

export default async function Waybills(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  return <GridScreen grid="waybills" sp={searchParams} statusKey={false} title={tx('Search waybill')} kicker={tx('Waybills / bills of lading of all voyages')}
    actions={<><Link href="/app/shipments" className="btn-ghost">{tx('Shipments')}</Link><Link href="/app/shipments/voyages" className="btn-ghost">{tx('Voyages')}</Link></>} />;
}
