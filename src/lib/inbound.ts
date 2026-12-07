import { createHmac, timingSafeEqual } from 'crypto';

// E-posta yanıtı → NCR sohbeti.
// Bildirim e-postasının Reply-To adresi: ncr+<ncr-id>.<imza>@<INBOUND_EMAIL_DOMAIN>
// İmza, adresin tahmin edilip başka NCR'a yazılmasını önler (yalnız e-postayı alan bilir).

const domain = () => process.env.INBOUND_EMAIL_DOMAIN?.trim().replace(/^@/, '') || '';
const key = () => process.env.INBOUND_SECRET || process.env.RESEND_WEBHOOK_SECRET || process.env.CRON_SECRET || '';
export const inboundReady = () => !!(domain() && process.env.RESEND_WEBHOOK_SECRET && process.env.RESEND_API_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);

const sig = (ncrId: string) => createHmac('sha256', key()).update(`ncr:${ncrId}`).digest('hex').slice(0, 12);

/** Bildirim e-postasına konacak yanıt adresi; kurulum yoksa undefined. */
export function ncrReplyTo(ncrId?: string | null) {
  if (!ncrId || !domain() || !key()) return undefined;
  return `ncr+${ncrId}.${sig(ncrId)}@${domain()}`;
}

/** Alıcı adresinden NCR kimliğini çıkarır ve imzayı doğrular. */
export function parseReplyTo(addrs: string[]): string | null {
  for (const raw of addrs) {
    const a = (raw.match(/<([^>]+)>/)?.[1] ?? raw).trim().toLowerCase();
    const m = a.match(/^ncr\+([0-9a-f-]{36})\.([0-9a-f]{12})@(.+)$/);
    if (!m || (domain() && m[3] !== domain().toLowerCase())) continue;
    const want = Buffer.from(sig(m[1])), got = Buffer.from(m[2]);
    if (want.length === got.length && timingSafeEqual(want, got)) return m[1];
  }
  return null;
}

/** Resend (Svix) webhook imzası: HMAC-SHA256( `${id}.${timestamp}.${gövde}` ), anahtar whsec_ sonrası base64. */
export function verifySvix(body: string, h: Headers, secret = process.env.RESEND_WEBHOOK_SECRET || '') {
  const id = h.get('svix-id'), ts = h.get('svix-timestamp'), sigs = h.get('svix-signature');
  if (!secret || !id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // 5 dk tolerans (tekrar oynatma koruması)
  const k = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  const exp = Buffer.from(createHmac('sha256', k).update(`${id}.${ts}.${body}`).digest('base64'));
  return sigs.split(' ').some((p) => {
    const [v, s] = p.split(',');
    const b = Buffer.from(s ?? '');
    return v === 'v1' && b.length === exp.length && timingSafeEqual(b, exp);
  });
}

const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
export function htmlToText(html: string) {
  return decode(html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, '\n> alıntı\n')     // alıntı bloğu (Gmail/Apple Mail)
    .replace(/<div[^>]*class="?gmail_quote[\s\S]*$/i, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ''));
}

/** Yanıttaki alıntılanmış eski mesajı, imzayı ve mobil "gönderildi" satırını atar. */
export function stripReply(text: string) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const stop = [
    /^\s*>/,                                                  // > alıntı
    /^\s*On .+wrote:\s*$/i,                // Gmail EN
    /^.+tarihinde .+(yazdı|şunu yazdı)\s*:?\s*$/i,             // Gmail / Apple TR
    /^\s*Le .+a écrit\s*:\s*$/i, /^\s*Am .+schrieb.+:\s*$/i,
    /^\s*-{2,}\s*(Original Message|Orijinal İleti|Özgün İleti|Forwarded message|İletilen ileti)/i,
    /^\s*_{8,}\s*$/,                                          // Outlook ayıracı
    /^\s*(From|Kimden|Gönderen)\s*:\s*.+/i,                   // Outlook başlık bloğu
    /^\s*--\s*$/,                                             // imza
    /^\s*(Sent from|iPhone'umdan gönderildi|iPad'imden gönderildi|Get Outlook for)/i,
  ];
  const out: string[] = [];
  for (const l of lines) {
    if (stop.some((r) => r.test(l))) break;
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** "Ad Soyad <a@b.com>" → a@b.com */
export const bareEmail = (s?: string | null) => ((s ?? '').match(/<([^>]+)>/)?.[1] ?? s ?? '').trim().toLowerCase();
