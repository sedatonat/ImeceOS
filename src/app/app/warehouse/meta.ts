import { L } from '@/lib/tx';
export const DOC: Record<string, { label: string; prefix: string; sign: 1 | -1; who: string; desc: string }> = L({
  receipt: { label: 'Goods receipt', prefix: 'GR', sign: 1, who: 'received_by', desc: 'Taking material into the warehouse against an order line' },
  withdrawal: { label: 'Material issue', prefix: 'WD', sign: -1, who: 'issued_by', desc: 'Issuing consumables to a work order / site' },
  debit: { label: 'Custody', prefix: 'DB', sign: -1, who: 'issued_by', desc: 'Putting fixed assets and tools in a person’s custody' },
  return: { label: 'Return to warehouse', prefix: 'RT', sign: 1, who: 'returned_by', desc: 'Taking back an issue or custody' },
  transfer: { label: 'Transfer', prefix: 'TR', sign: -1, who: 'transferred_by', desc: 'Moving between warehouses' },
  vendor_return: { label: 'Return to vendor', prefix: 'VR', sign: -1, who: 'returned_by', desc: 'Sending non-conforming material back to the vendor' },
});
// The count adjustment is created only by count approval (0053): its name shows on the document screen, it does not appear in "new document" lists.
Object.defineProperty(DOC, 'adjust', { enumerable: false, configurable: true, value: { label: 'Count adjustment', prefix: 'ADJ', sign: 1, who: 'issued_by', desc: 'Writing the approved count difference to stock' } });
// Written only when material accepted from another project enters (0110).
Object.defineProperty(DOC, 'project_in', { enumerable: false, configurable: true, value: { label: 'Incoming from project', prefix: 'PIN', sign: 1, who: 'received_by', desc: 'Material accepted from another project' } });
export const UOSD: Record<string, string> = L({ unsatisfactory: 'Unsatisfactory', over: 'Over', short: 'Short', damaged: 'Damaged' });
