// The header terms of a request for quotation: one reader for the new form and the edit form.
import { str } from './form';
import { zonedToUtc, TIME_ZONES } from './tz';

export function rfqTerms(f: FormData) {
  const zone = TIME_ZONES().includes(str(f, 'time_zone') ?? '') ? str(f, 'time_zone')! : 'Europe/Istanbul';
  const out: Record<string, any> = { time_zone: zone };
  for (const k of ['company_id', 'job_number_id', 'division', 'commodity', 'originator', 'contact_to', 'incoterm_code', 'country', 'city', 'delivery_address',
    'latest_delivery_date', 'instructions', 'payment_terms', 'pricing_type', 'price_validity', 'currency', 'bonds_warranties'])
    if (f.has(k)) out[k] = str(f, k);
  if (f.has('contact_cc_on')) out.contact_cc = f.getAll('contact_cc').map(String).filter(Boolean);
  if (f.has('allow_partial_delivery_on')) out.allow_partial_delivery = f.get('allow_partial_delivery') === 'on';
  if (f.has('sealed_bid_on')) out.sealed_bid = f.get('sealed_bid') === 'on';
  // The date columns are written with the instants, so the rules on them run as before.
  if (f.has('bid_close_at')) { out.bid_close_at = zonedToUtc(str(f, 'bid_close_at'), zone); out.due_date = str(f, 'bid_close_at')?.slice(0, 10) ?? null; }
  if (f.has('qa_close_at')) { out.qa_close_at = zonedToUtc(str(f, 'qa_close_at'), zone); out.qa_deadline = str(f, 'qa_close_at')?.slice(0, 10) ?? null; }
  return out;
}
