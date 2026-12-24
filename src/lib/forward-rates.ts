// Bulk upload of forward rates: header row, then stock code; PO number; date; from; to; rate.
import { tx } from './tx';
import { readDay } from './forward-date';
import { todayIst } from './day';

export function readRates(rows: string[][], poIds: Map<string, string>) {
  const records: Record<string, any>[] = [], errors: string[] = [];
  rows.slice(1).forEach((r, i) => {
    const [stock, po, day, from, to, rate] = [0, 1, 2, 3, 4, 5].map((j) => (r[j] ?? '').trim());
    const e: string[] = [];
    const date = day ? readDay(day) : todayIst();
    const value = rate ? Number(rate.replace(/\s/g, '').replace(',', '.')) : null;
    if (!date) e.push(tx('Date is not readable.'));
    if (!/^[A-Za-z]{3}$/.test(from) || !/^[A-Za-z]{3}$/.test(to)) e.push(tx('Currencies are three-letter codes.'));
    if (value !== null && !(value > 0)) e.push(tx('The rate must be a number above zero.'));
    if (po && !poIds.has(po)) e.push(tx('Order {po} was not found.', { po }));
    if (e.length) errors.push(tx('Row {n}: {errors}', { n: i + 2, errors: e.join(', ') }));
    else records.push({ stock_code: stock || null, po_id: po ? poIds.get(po) : null, rate_date: date, from_currency: from.toUpperCase(), to_currency: to.toUpperCase(), rate: value });
  });
  return { records, errors };
}
