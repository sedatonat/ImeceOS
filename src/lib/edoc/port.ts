// e-document provider port (hexagonal). The application knows only this interface;
// the mock provider (providers/mock.ts) and real integrator adapters implement it.
// Outbound port for e-document providers (GİB special integrators). No framework imports here.

export type EdocKind = 'efatura' | 'earsiv' | 'eirsaliye';

/** Document status from the provider, mapped to the application's status names. */
export type RemoteStatus = 'processing' | 'sent' | 'accepted' | 'rejected' | 'cancelled' | 'error';

export type SendRequest = {
  kind: EdocKind;
  ettn: string;
  number: string;
  xml: string;
  receiverId: string;
  /** The buyer's GİB mailbox alias (e-invoice). When empty the provider picks the default. */
  receiverAlias?: string;
  /** Also prevents the provider from sending the same request twice. */
  idempotencyKey: string;
};

export type SendResult = { providerRef: string; status: RemoteStatus; message?: string };
export type StatusResult = { status: RemoteStatus; code?: string; message?: string; answeredAt?: string };

export type InboxItem = {
  kind: 'efatura' | 'eirsaliye';
  scenario: 'TEMEL' | 'TICARI';
  ettn: string;
  number: string;
  senderId: string;
  senderName: string;
  issueDate: string;
  currency: string;
  payableAmount: number;
  xml: string;
  providerRef: string;
};

export type TaxpayerInfo = {
  id: string;
  /** Registered e-invoice user? If not, an e-archive invoice is issued. */
  isEinvoiceUser: boolean;
  isEdespatchUser: boolean;
  title?: string;
  /** GİB mailbox aliases (urn:mail:...). */
  aliases: string[];
};

export interface EdocProvider {
  readonly name: string;
  readonly testMode: boolean;
  /** Sends the document. A second call with the same idempotencyKey returns the same result. */
  send(req: SendRequest): Promise<SendResult>;
  /** Current status of a sent document. */
  status(kind: EdocKind, ettn: string, providerRef?: string): Promise<StatusResult>;
  /** New documents in the inbox (after since). */
  fetchInbox(since?: string): Promise<InboxItem[]>;
  /** e-Archive cancellation, or a cancel/objection request for an e-invoice. */
  cancel(kind: EdocKind, ettn: string, reason: string): Promise<StatusResult>;
  /** Accept / reject reply to an incoming commercial invoice. */
  answer(ettn: string, accept: boolean, note?: string): Promise<StatusResult>;
  /** Taxpayer query: e-invoice / e-despatch user? */
  queryTaxpayer(id: string): Promise<TaxpayerInfo>;
}

/** Provider error: if retryable the queue tries again later; otherwise the document counts as rejected. */
export class EdocError extends Error {
  retryable: boolean;
  code?: string;
  constructor(message: string, retryable: boolean, code?: string) {
    super(message);
    this.name = 'EdocError';
    this.retryable = retryable;
    this.code = code;
  }
}

/** The organisation's e-document settings (edoc_settings row). No secrets: only the environment variable prefix. */
export type EdocSettings = {
  org_id: string;
  provider: string;
  test_mode: boolean;
  env_prefix: string | null;
  sender_vkn: string | null;
  sender_name: string | null;
  tax_office: string | null;
  street: string | null;
  district: string | null;
  city: string | null;
  invoice_prefix: string;
  archive_prefix: string;
  despatch_prefix: string;
};

/** What a real provider reads from the server environment. */
export type ProviderCredentials = { url: string; username: string; password: string; extra: Record<string, string> };
