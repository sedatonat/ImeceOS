import Link from 'next/link';
import { tx } from '@/lib/tx';
import GridScreen from '../GridScreen';

/** Line searches: receipt, issue / custody, return and transfer items. */
export default async function Items(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const tabs: [string, string, string][] = [['receipt', 'receipt_items', tx('Receipt items')], ['issue', 'issue_items', tx('Issue and custody items')], ['return', 'return_items', tx('Return items')], ['transfer', 'transfer_items', tx('Transfer items')]];
  const cur = tabs.find((x) => x[0] === searchParams.tur) ?? tabs[0];
  return <GridScreen grid={cur[1]} sp={searchParams} statusKey={false} title={cur[2]}
    actions={<><span className="seg">{tabs.map(([k, , l]) => <Link key={k} href={`/app/warehouse/items?tur=${k}`} className={cur[0] === k ? 'on' : ''}>{l}</Link>)}</span></>} />;
}
