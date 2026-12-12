// E-belge sağlayıcı portu (hexagonal: dışa açılan kapı). Uygulama yalnız bu arayüzü bilir;
// deneme sağlayıcısı (providers/mock.ts) ve gerçek entegratör bağdaştırıcıları bunu uygular.
// Outbound port for e-document providers (GİB special integrators). No framework imports here.

export type EdocKind = 'efatura' | 'earsiv' | 'eirsaliye';

/** Sağlayıcıdan gelen belge durumu, uygulamanın durum adlarına çevrilmiş hâli. */
export type RemoteStatus = 'processing' | 'sent' | 'accepted' | 'rejected' | 'cancelled' | 'error';

export type SendRequest = {
  kind: EdocKind;
  ettn: string;
  number: string;
  xml: string;
  receiverId: string;
  /** Alıcının GİB posta kutusu etiketi (e-fatura). Boşsa sağlayıcı varsayılanı seçer. */
  receiverAlias?: string;
  /** Aynı isteğin ikinci kez gönderilmesini sağlayıcı tarafında da engeller. */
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
  /** e-fatura kayıtlı kullanıcısı mı? Değilse e-arşiv kesilir. */
  isEinvoiceUser: boolean;
  isEdespatchUser: boolean;
  title?: string;
  /** GİB posta kutusu etiketleri (urn:mail:...). */
  aliases: string[];
};

export interface EdocProvider {
  readonly name: string;
  readonly testMode: boolean;
  /** Belgeyi gönderir. Aynı idempotencyKey ile ikinci çağrı aynı sonucu döner. */
  send(req: SendRequest): Promise<SendResult>;
  /** Gönderilmiş belgenin güncel durumu. */
  status(kind: EdocKind, ettn: string, providerRef?: string): Promise<StatusResult>;
  /** Gelen kutusundaki yeni belgeler (since sonrası). */
  fetchInbox(since?: string): Promise<InboxItem[]>;
  /** e-Arşiv iptali ya da e-faturada iptal/itiraz talebi. */
  cancel(kind: EdocKind, ettn: string, reason: string): Promise<StatusResult>;
  /** Gelen ticari faturaya kabul / red yanıtı. */
  answer(ettn: string, accept: boolean, note?: string): Promise<StatusResult>;
  /** Mükellef sorgusu: e-fatura / e-irsaliye kullanıcısı mı? */
  queryTaxpayer(id: string): Promise<TaxpayerInfo>;
}

/** Sağlayıcı hatası: retryable ise kuyruk sonra yeniden dener; değilse belge reddedilmiş sayılır. */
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

/** Kuruluşun e-belge ayarı (edoc_settings satırı). Anahtar yok: yalnız ortam değişkeni ön eki. */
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

/** Gerçek sağlayıcının sunucu ortamından okuduğu bilgiler. */
export type ProviderCredentials = { url: string; username: string; password: string; extra: Record<string, string> };
