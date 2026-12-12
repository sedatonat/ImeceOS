// Deneme sağlayıcısı: gerçek entegratörün tam akışını taklit eder, dışarıya hiçbir istek atmaz.
// Mock provider. Stateless across requests: the provider reference carries what later status calls need,
// so a cron run on another server instance still answers consistently.
//
// Akış: gönder → "sent" → (acceptAfterMs sonra) TEMEL/e-arşiv/e-irsaliye "accepted", TICARI alıcı yanıtına göre
// "accepted" ya da "rejected". rejectReceivers listesindeki alıcı ticari faturayı reddeder.
import type { EdocKind, EdocProvider, InboxItem, SendRequest, SendResult, StatusResult, TaxpayerInfo } from '../port';

export type MockOptions = {
  testMode?: boolean;
  /** İlk N gönderim geçici hata verir (kuyruğun yeniden denemesini sınamak için). */
  failSends?: number;
  /** Bu alıcılar ticari faturayı reddeder. */
  rejectReceivers?: string[];
  /** Gönderimden sonra kabul için geçmesi gereken süre (ms). */
  acceptAfterMs?: number;
  /** e-fatura kullanıcısı sayılacak VKN/TCKN'ler; verilmezse 10 haneli VKN kullanıcı, 11 haneli TCKN değil. */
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

/** Örnek gelen ticari fatura (deneme ekranında gelen kutusu boş görünmesin). */
export function sampleInbox(today: string): InboxItem[] {
  const ettn = `00000000-0000-4000-8000-${today.replace(/-/g, '').padStart(12, '0')}`;
  const number = `ABC${today.slice(0, 4)}${today.replace(/-/g, '').slice(4).padStart(9, '0')}`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice><cbc:ProfileID>TICARIFATURA</cbc:ProfileID><cbc:ID>${number}</cbc:ID><cbc:UUID>${ettn}</cbc:UUID><cbc:IssueDate>${today}</cbc:IssueDate><cbc:PayableAmount currencyID="TRY">1200.00</cbc:PayableAmount></Invoice>`;
  return [{ kind: 'efatura', scenario: 'TICARI', ettn, number, senderId: '1234567890', senderName: 'Örnek Tedarikçi A.Ş. (deneme)', issueDate: today, currency: 'TRY', payableAmount: 1200, xml, providerRef: `MOCK-IN-${ettn}` }];
}

export function createMockProvider(o: MockOptions = {}): EdocProvider {
  const now = o.now ?? (() => Date.now());
  const sent = new Map<string, SendResult>();
  let failures = o.failSends ?? 0;
  const acceptAfter = o.acceptAfterMs ?? 0;
  const taxpayer = async (id: string): Promise<TaxpayerInfo> => {
    const user = o.einvoiceUsers ? o.einvoiceUsers.includes(id) : id.length === 10;
    return { id, isEinvoiceUser: user, isEdespatchUser: user, title: user ? 'Deneme mükellefi' : undefined, aliases: user ? [`urn:mail:defaultpk@${id}.test`] : [] };
  };

  return {
    name: 'mock',
    testMode: o.testMode ?? true,

    async send(req: SendRequest): Promise<SendResult> {
      const prev = sent.get(req.idempotencyKey);
      if (prev) return prev;
      if (failures > 0) { failures--; throw err('Deneme: sağlayıcı geçici olarak yanıt vermiyor.', true, 'TIMEOUT'); }
      if (pick(req.xml, 'UUID') !== req.ettn) throw err('XML içindeki ETTN gönderilen ETTN ile aynı değil.', false, 'ETTN_MISMATCH');
      if (pick(req.xml, 'ID') !== req.number) throw err('XML içindeki belge numarası farklı.', false, 'NUMBER_MISMATCH');
      const profile = pick(req.xml, 'ProfileID') ?? '';
      if (req.kind === 'efatura' && profile === 'EARSIVFATURA') throw err('e-Fatura profiliyle gönderilmeli.', false, 'PROFILE');
      if (req.kind === 'efatura' && !(await taxpayer(req.receiverId)).isEinvoiceUser) {
        throw err('Alıcı e-fatura kullanıcısı değil: e-arşiv kesilmeli.', false, 'NOT_EINVOICE_USER');
      }
      const r: SendResult = {
        providerRef: encode({ kind: req.kind, scenario: profile === 'TICARIFATURA' ? 'TICARI' : 'TEMEL', receiver: req.receiverId, at: now(), ettn: req.ettn }),
        status: 'sent',
        message: o.testMode === false ? 'Gönderildi' : 'Deneme: gönderildi (GİB\'e gitmedi)',
      };
      sent.set(req.idempotencyKey, r);
      return r;
    },

    async status(_kind: EdocKind, ettn: string, providerRef?: string): Promise<StatusResult> {
      const r = decode(providerRef);
      if (!r || r.ettn !== ettn) return { status: 'error', code: 'NOT_FOUND', message: 'Deneme sağlayıcısında bu belge yok.' };
      if (now() - r.at < acceptAfter) return { status: 'sent', message: 'Alıcıya iletildi, yanıt bekleniyor.' };
      const at = new Date(r.at + acceptAfter).toISOString();
      if (r.kind === 'efatura' && r.scenario === 'TICARI' && (o.rejectReceivers ?? []).includes(r.receiver)) {
        return { status: 'rejected', code: 'RED', message: 'Deneme: alıcı faturayı reddetti.', answeredAt: at };
      }
      return { status: 'accepted', code: 'OK', message: r.kind === 'earsiv' ? 'Deneme: e-arşiv raporuna eklendi.' : 'Deneme: alıcıya ulaştı.', answeredAt: at };
    },

    async fetchInbox(since?: string): Promise<InboxItem[]> {
      const items = o.inbox ?? sampleInbox(new Date(now()).toISOString().slice(0, 10));
      return since ? items.filter((i) => i.issueDate >= since.slice(0, 10)) : items;
    },

    async cancel(kind: EdocKind, ettn: string, reason: string): Promise<StatusResult> {
      if (!reason.trim()) throw err('İptal gerekçesi gerekli.', false, 'REASON');
      return { status: 'cancelled', message: kind === 'earsiv' ? 'Deneme: e-arşiv fatura iptal edildi.' : `Deneme: ${ettn} için iptal/itiraz kaydedildi.` };
    },

    async answer(_ettn: string, accept: boolean, note?: string): Promise<StatusResult> {
      if (!accept && !note?.trim()) throw err('Red gerekçesi gerekli.', false, 'REASON');
      return { status: accept ? 'accepted' : 'rejected', message: accept ? 'Deneme: kabul yanıtı gönderildi.' : 'Deneme: red yanıtı gönderildi.' };
    },

    queryTaxpayer: taxpayer,
  };
}
