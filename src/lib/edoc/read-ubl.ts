// Reads the few fields the desk for incoming invoices needs from a UBL-TR file (invoice or despatch note).
// The text is only searched: nothing inside the file is run, and no address in it is opened.

export type UblHead = { kind: 'efatura' | 'eirsaliye'; scenario: 'TEMEL' | 'TICARI'; ettn: string; number: string; issue: string; currency: string; vkn: string; name: string; to: string | null; order_ref: string | null; net: number | null; vat: number | null; payable: number | null };

// The file comes from outside: every search runs once through the text, so that a broken or hostile file cannot hold the server.
const letter = (n: number) => (n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ' ');
const plain = (s: string) => s.slice(0, 4000).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^<>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d{1,7});/g, (_, n) => letter(Number(n))).replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => letter(parseInt(n, 16))).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const open = (tag: string) => new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^<>]*)?>`, 'g'), close = (tag: string) => new RegExp(`</(?:[\\w-]+:)?${tag}\\s*>`, 'g');
/** The text without everything from one mark to the next other mark. */
function cut(xml: string, from: RegExp, to: RegExp): string {
  let out = '', at = 0;
  for (let m = from.exec(xml); m; m = from.exec(xml)) {
    to.lastIndex = from.lastIndex;
    if (!to.exec(xml)) break;
    out += xml.slice(at, m.index);
    at = from.lastIndex = to.lastIndex;
  }
  return out + xml.slice(at);
}
function block(xml: string, tag: string): string | null {
  const from = open(tag), to = close(tag);
  if (!from.exec(xml)) return null;
  to.lastIndex = from.lastIndex;
  const end = to.exec(xml);
  return end ? xml.slice(from.lastIndex, end.index) : null;
}
const text = (xml: string | null, tag: string) => { const b = xml && block(xml, tag); return b ? plain(b) || null : null; };
const amount = (xml: string | null, tag: string) => { const t = text(xml, tag); return t !== null && /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const taxId = (party: string | null) => party && (/<(?:[\w-]+:)?ID\s[^<>]*schemeID="(?:VKN|TCKN)"[^<>]*>\s*(\d{10,11})\s*</.exec(party.slice(0, 20000))?.[1] ?? null);

export function readUbl(raw: string): UblHead | null {
  let xml = cut(raw, /<!--/g, /-->/g);
  const root = /<(?:[\w-]+:)?(Invoice|DespatchAdvice)[\s>]/.exec(xml)?.[1];
  if (!root) return null;
  for (const t of ['UBLExtensions', 'Signature', 'AdditionalDocumentReference', 'InvoiceLine', 'DespatchLine']) xml = cut(xml, open(t), close(t));
  const out = root === 'DespatchAdvice', from = block(xml, out ? 'DespatchSupplierParty' : 'AccountingSupplierParty'), to = block(xml, out ? 'DeliveryCustomerParty' : 'AccountingCustomerParty');
  const person = block(from ?? '', 'Person'), name = text(block(from ?? '', 'PartyName'), 'Name') ?? ([text(person, 'FirstName'), text(person, 'FamilyName')].filter(Boolean).join(' ') || null);
  const ettn = text(xml, 'UUID')?.toLowerCase(), number = text(xml, 'ID'), issue = text(xml, 'IssueDate'), vkn = taxId(from);
  if (!ettn || !/^[0-9a-f-]{36}$/.test(ettn) || !number || !issue || !/^\d{4}-\d\d-\d\d$/.test(issue) || !vkn) return null;
  const total = block(xml, 'LegalMonetaryTotal'), net = amount(total, 'TaxExclusiveAmount'), payable = amount(total, 'PayableAmount');
  // With withheld VAT the supplier is paid less than net + VAT: what counts for us is the payable amount
  const vat = net !== null && payable !== null ? Math.round((payable - net) * 100) / 100 : amount(block(xml, 'TaxTotal'), 'TaxAmount');
  return { kind: out ? 'eirsaliye' : 'efatura', scenario: /TICARI/i.test(text(xml, 'ProfileID') ?? '') ? 'TICARI' : 'TEMEL', ettn, number, issue, currency: text(xml, 'DocumentCurrencyCode') ?? 'TRY', vkn, name: name ?? vkn, to: taxId(to), order_ref: text(block(xml, 'OrderReference'), 'ID'), net, vat: vat !== null && vat < 0 ? 0 : vat, payable };
}
