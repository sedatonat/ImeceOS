import Link from 'next/link';
import { FileWarning } from 'lucide-react';
import { docLine, gaps, type PayDoc } from '@/lib/payment-docs';
import { tx } from '@/lib/tx';

/** Warning beside a payment: what the company wants to have on file before it pays, and does not have. */
export default function PayDocs({ docs, vendorId, error }: { docs: PayDoc[]; vendorId?: string | null; error?: string }) {
  const bad = gaps(docs), soon = docs.filter((d) => d.state === 'soon');
  if (error) return <p role="alert" className="text-[12px] text-danger">{tx('The documents of this vendor could not be checked: {e}', { e: error })}</p>;
  if (!bad.length && !soon.length) return null;
  return (
    <div role="note" className={`flex w-full flex-wrap items-start gap-x-3 gap-y-1 rounded-lg border p-3 text-[13px] ${bad.length ? 'border-danger/50 bg-danger/5' : 'border-warn/40 bg-warn/10'}`}>
      <FileWarning aria-hidden className={`mt-0.5 h-4 w-4 shrink-0 ${bad.length ? 'text-danger' : 'text-warn'}`} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{bad.length ? tx('Documents are missing before this payment') : tx('A document expires within 30 days')}</p>
        <ul className="text-muted">{[...bad, ...soon].map((d) => <li key={d.kind}>{docLine(d)}</li>)}</ul>
        {bad.length > 0 && <p className="mt-1 text-[12px] text-muted">{tx('You can still pay. What was missing is kept on the payment.')}</p>}
      </div>
      {vendorId && <Link href={`/app/vendors/${vendorId}`} className="text-gold hover:underline">{tx('Open the vendor')}</Link>}
    </div>
  );
}
