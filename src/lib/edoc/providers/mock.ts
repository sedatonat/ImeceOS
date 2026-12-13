// Mock provider: imitates a real integrator's full flow and makes no outside requests. Stateless across requests: the provider reference carries what later status calls need,
// so a cron run on another server instance still answers consistently.
//
// Flow: send → "sent" → (after acceptAfterMs) TEMEL/e-archive/e-despatch "accepted", TICARI "accepted" or "rejected"
// by the buyer's reply. A buyer listed in rejectReceivers rejects the commercial invoice.
import { tx } from '../../tx';
import type { EdocKind, EdocProvider, InboxItem, SendRequest, SendResult, StatusResult, TaxpayerInfo } from '../port';

export type MockOptions = {
  testMode?: boolean;
  /** The first N sends fail temporarily (to test the queue's retries). */
  failSends?: number;
  /** These buyers reject the commercial invoice. */
  rejectReceivers?: string[];
  /** Time after sending before acceptance (ms). */
  acceptAfterMs?: number;
  /** VKN/TCKNs treated as e-invoice users; if omitted a 10-digit VKN is a user and an 11-digit TCKN is not. */
  einvoiceUsers?: string[];
  inbox?: InboxItem[];
  now?: () => number;
};

const err = (message: string, retryable: boolean, code?: string) => Object.assign(new Error(message), { name: 'EdocError', retryable, code });

const pick = (xml: string, tagName: string) => xml.match(new RegExp(`<cbc:${tagName}[^>]*>([^<]*)</cbc:${tagName}>`))?.[1];

type Ref = { kind: EdocKind; scenario: string; receiver: string; at: number; ettn: string };
const encode = (r: Ref) => ['MOCK', r.kind, r.scenario, r.receiver, String(r.at), r.ettn].join('|');
function decode(ref: string | undefined): Ref | null {
  const p = (ref ?? '').split('|');
  if (p[0] !== 'MOCK' || p.length !== 6) return null;
  return { kind: p[1] as EdocKind, scenario: p[2], receiver: p[3], at: Number(p[4]), ettn: p[5] };
}

/** Sample incoming commercial invoice (so the inbox is not empty in test mode). */
export function sampleInbox(today: string): InboxItem[] {
  const ettn = `00000000-0000-4000-8000-${today.replace(/-/g, '').padStart(12, '0')}`;
  const number = `ABC${today.slice(0, 4)}${today.replace(/-/g, '').slice(4).padStart(9, '0')}`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice><cbc:ProfileID>TICARIFATURA</cbc:ProfileID><cbc:ID>${number}</cbc:ID><cbc:UUID>${ettn}</cbc:UUID><cbc:IssueDate>${today}</cbc:IssueDate><cbc:PayableAmount currencyID="TRY">1200.00</cbc:PayableAmount></Invoice>`;
  return [{ kind: 'efatura', scenario: 'TICARI', ettn, number, senderId: '1234567890', senderName: tx('Sample Vendor Inc. (test)'), issueDate: today, currency: 'TRY', payableAmount: 1200, xml, providerRef: `MOCK-IN-${ettn}` }];
}

export function createMockProvider(o: MockOptions = {}): EdocProvider {
  const now = o.now ?? (() => Date.now());
  const sent = new Map<string, SendResult>();
  let failures = o.failSends ?? 0;
  const acceptAfter = o.acceptAfterMs ?? 0;
  const taxpayer = async (id: string): Promise<TaxpayerInfo> => {
    const user = o.einvoiceUsers ? o.einvoiceUsers.includes(id) : id.length === 10;
    return { id, isEinvoiceUser: user, isEdespatchUser: user, title: user ? tx('Test taxpayer') : undefined, aliases: user ? [`urn:mail:defaultpk@${id}.test`] : [] };
  };

  return {
    name: 'mock',
    testMode: o.testMode ?? true,

    async send(req: SendRequest): Promise<SendResult> {
      const prev = sent.get(req.idempotencyKey);
      if (prev) return prev;
      if (failures > 0) { failures--; throw err(tx('Test: the provider is temporarily not responding.'), true, 'TIMEOUT'); }
      if (pick(req.xml, 'UUID') !== req.ettn) throw err(tx('The ETTN in the XML differs from the ETTN being sent.'), false, 'ETTN_MISMATCH');
      if (pick(req.xml, 'ID') !== req.number) throw err(tx('The document number in the XML is different.'), false, 'NUMBER_MISMATCH');
      const profile = pick(req.xml, 'ProfileID') ?? '';
      if (req.kind === 'efatura' && profile === 'EARSIVFATURA') throw err(tx('It must be sent with an e-invoice profile.'), false, 'PROFILE');
      if (req.kind === 'efatura' && !(await taxpayer(req.receiverId)).isEinvoiceUser) {
        throw err(tx('The buyer is not an e-invoice user: issue an e-Archive invoice.'), false, 'NOT_EINVOICE_USER');
      }
      const r: SendResult = {
        providerRef: encode({ kind: req.kind, scenario: profile === 'TICARIFATURA' ? 'TICARI' : 'TEMEL', receiver: req.receiverId, at: now(), ettn: req.ettn }),
        status: 'sent',
        message: o.testMode === false ? tx('Sent to provider') : tx('Test: sent (not sent to GİB)'),
      };
      sent.set(req.idempotencyKey, r);
      return r;
    },

    async status(_kind: EdocKind, ettn: string, providerRef?: string): Promise<StatusResult> {
      const r = decode(providerRef);
      if (!r || r.ettn !== ettn) return { status: 'error', code: 'NOT_FOUND', message: tx('The test provider does not have this document.') };
      if (now() - r.at < acceptAfter) return { status: 'sent', message: tx('Delivered to the buyer, awaiting a reply.') };
      const at = new Date(r.at + acceptAfter).toISOString();
      if (r.kind === 'efatura' && r.scenario === 'TICARI' && (o.rejectReceivers ?? []).includes(r.receiver)) {
        return { status: 'rejected', code: 'RED', message: tx('Test: the buyer rejected the invoice.'), answeredAt: at };
      }
      return { status: 'accepted', code: 'OK', message: r.kind === 'earsiv' ? tx('Test: added to the e-Archive report.') : tx('Test: reached the buyer.'), answeredAt: at };
    },

    async fetchInbox(since?: string): Promise<InboxItem[]> {
      const items = o.inbox ?? sampleInbox(new Date(now()).toISOString().slice(0, 10));
      return since ? items.filter((i) => i.issueDate >= since.slice(0, 10)) : items;
    },

    async cancel(kind: EdocKind, ettn: string, reason: string): Promise<StatusResult> {
      if (!reason.trim()) throw err(tx('A cancellation reason is required.'), false, 'REASON');
      return { status: 'cancelled', message: kind === 'earsiv' ? tx('Test: e-Archive invoice cancelled.') : tx('Test: cancel/objection recorded for {ettn}.', { ettn }) };
    },

    async answer(_ettn: string, accept: boolean, note?: string): Promise<StatusResult> {
      if (!accept && !note?.trim()) throw err(tx('A rejection reason is required.'), false, 'REASON');
      return { status: accept ? 'accepted' : 'rejected', message: accept ? tx('Test: acceptance reply sent.') : tx('Test: rejection reply sent.') };
    },

    queryTaxpayer: taxpayer,
  };
}
