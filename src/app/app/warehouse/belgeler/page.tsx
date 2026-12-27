import Link from 'next/link';
import { tx, uiLocale } from '@/lib/tx';
import { DOC } from '../meta';
import GridScreen from '../GridScreen';

const GRID: Record<string, string> = { receipt: 'doc_receipt', withdrawal: 'doc_issue', debit: 'doc_issue', return: 'doc_return', vendor_return: 'doc_vendor_return', transfer: 'doc_transfer' };
const ITEMS: Record<string, string> = { receipt: 'receipt', withdrawal: 'issue', debit: 'issue', return: 'return', transfer: 'transfer' };

/** Warehouse document searches: one list per document type. */
export default async function Belgeler(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const tur = searchParams.tur && DOC[searchParams.tur] ? searchParams.tur : undefined;
  // "Issue / custody" share one list; the type filter narrows it to one of them.
  const sp = tur === 'withdrawal' || tur === 'debit' ? { f_doc_type: tur, ...searchParams } : searchParams;
  return <GridScreen grid={(tur && GRID[tur]) || 'doc_all'} sp={sp} title={tx('Warehouse documents')} kicker={tur ? DOC[tur].label : tx('Receipt · issue · custody · return · transfer')}
    actions={<>{tur && ITEMS[tur] && <Link href={`/app/warehouse/items?tur=${ITEMS[tur]}`} className="btn-ghost">{tx('Search items')}</Link>}
      <Link href={tur === 'transfer' ? '/app/warehouse/transfer' : `/app/warehouse/new${tur ? `?tur=${tur}` : ''}`} className="btn-gold">+ {tx('New {doc}', { doc: tur ? DOC[tur].label.toLocaleLowerCase(uiLocale()) : tx('document') })}</Link></>}
    above={<div className="flex flex-wrap gap-1.5" aria-label={tx('Document type')}>
      <Link href="/app/warehouse/belgeler" className={`rounded-lg border px-3 py-1 text-[12px] ${!tur ? 'border-gold text-gold' : 'border-border text-muted hover:text-ink'}`}>{tx('All types')}</Link>
      {Object.entries(DOC).map(([k, v]) => <Link key={k} href={`/app/warehouse/belgeler?tur=${k}`} className={`rounded-lg border px-3 py-1 text-[12px] ${tur === k ? 'border-gold text-gold' : 'border-border text-muted hover:text-ink'}`}>{v.label}</Link>)}
    </div>} />;
}
