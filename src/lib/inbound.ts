import { createHmac, timingSafeEqual } from 'crypto';

// E-mail reply → NCR chat.
// Reply-To of a notification e-mail: ncr+<ncr-id>.<signature>@<INBOUND_EMAIL_DOMAIN>
// The signature is bound to the NCR AND to the recipient: HMAC(INBOUND_SECRET, ncr-id + user-id). For an incoming reply
// it is recomputed for whoever the sender (From) is; a reply written in someone else's name (spoofed From)
// does not match without knowing the address sent to that person. The key is INBOUND_SECRET only (no fallback).

const domain = () => process.env.INBOUND_EMAIL_DOMAIN?.trim().replace(/^@/, '') || '';
const key = () => process.env.INBOUND_SECRET || '';
export const inboundReady = () => !!(domain() && key() && process.env.RESEND_WEBHOOK_SECRET && process.env.RESEND_API_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);

const sig = (ncrId: string, userId: string) => createHmac('sha256', key()).update(`ncr:${ncrId}:user:${userId}`).digest('hex').slice(0, 16);

/** Reply address for a notification e-mail (per recipient); undefined without setup or recipient. */
export function ncrReplyTo(ncrId?: string | null, userId?: string | null) {
  if (!ncrId || !userId || !domain() || !key()) return undefined;
  return `ncr+${ncrId}.${sig(ncrId, userId)}@${domain()}`;
}

/** Extracts NCR reply addresses from the recipient addresses (signature not yet verified). */
export function parseReplyTo(addrs: string[]): { ncrId: string; sig: string }[] {
  const out: { ncrId: string; sig: string }[] = [];
  for (const raw of addrs) {
    const a = (raw.match(/<([^>]+)>/)?.[1] ?? raw).trim().toLowerCase();
    const m = a.match(/^ncr\+([0-9a-f-]{36})\.([0-9a-f]{16})@(.+)$/);
    if (!m || !domain() || m[3] !== domain().toLowerCase()) continue;
    out.push({ ncrId: m[1], sig: m[2] });
  }
  return out;
}

/** Is the signature for this NCR and this sending user? (constant time) */
export function replyMatches(r: { ncrId: string; sig: string }, userId: string) {
  if (!key()) return false;
  const want = Buffer.from(sig(r.ncrId, userId)), got = Buffer.from(r.sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/**
 * The provider's SPF / DKIM / DMARC result (if any) must pass. Returns null when there is none (the signature decides).
 * Source: the `authentication-results` header of the webhook or API, or the spf / dkim / dmarc fields.
 */
export function senderAuthOk(...sources: any[]): boolean | null {
  const found: string[] = [];
  for (const s of sources) {
    if (!s || typeof s !== 'object') continue;
    const h = s.headers;
    const hv = Array.isArray(h)
      ? h.filter((x: any) => /^(arc-)?authentication-results$/i.test(x?.name ?? x?.key ?? '')).map((x: any) => String(x.value ?? ''))
      : h && typeof h === 'object' ? Object.entries(h).filter(([k]) => /^authentication-results$/i.test(k)).map(([, v]) => String(v)) : [];
    found.push(...hv);
    for (const k of ['spf', 'dkim', 'dmarc']) {
      const v = s[k] ?? s.authentication?.[k];
      if (v != null) found.push(`${k}=${typeof v === 'object' ? v.result ?? v.status ?? '' : v}`);
    }
  }
  if (!found.length) return null;
  const all = found.join(';').toLowerCase();
  if (/dmarc=fail/.test(all)) return false;
  return /dkim=pass/.test(all) || /spf=pass/.test(all);
}

/** Resend (Svix) webhook signature: HMAC-SHA256( `${id}.${timestamp}.${body}` ), key is the base64 after whsec_. */
export function verifySvix(body: string, h: Headers, secret = process.env.RESEND_WEBHOOK_SECRET || '') {
  const id = h.get('svix-id'), ts = h.get('svix-timestamp'), sigs = h.get('svix-signature');
  if (!secret || !id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // 5 min tolerance (replay protection)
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
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, '\n> quote\n')       // quoted block (Gmail/Apple Mail)
    .replace(/<div[^>]*class="?gmail_quote[\s\S]*$/i, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ''));
}

/** Drops the quoted old message, the signature and the mobile "sent from" line from a reply. */
export function stripReply(text: string) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const stop = [
    /^\s*>/,                                                  // > quote
    /^\s*On .+wrote:\s*$/i,                // Gmail EN
    /^.+tarihinde .+(yazdı|şunu yazdı)\s*:?\s*$/i,             // Gmail / Apple TR
    /^\s*Le .+a écrit\s*:\s*$/i, /^\s*Am .+schrieb.+:\s*$/i,
    /^\s*-{2,}\s*(Original Message|Orijinal İleti|Özgün İleti|Forwarded message|İletilen ileti)/i,
    /^\s*_{8,}\s*$/,                                          // Outlook separator
    /^\s*(From|Kimden|Gönderen)\s*:\s*.+/i,                   // Outlook header block
    /^\s*--\s*$/,                                             // signature
    /^\s*(Sent from|iPhone'umdan gönderildi|iPad'imden gönderildi|Get Outlook for)/i,
  ];
  const out: string[] = [];
  for (const l of lines) {
    if (stop.some((r) => r.test(l))) break;
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** "Full Name <a@b.com>" → a@b.com */
export const bareEmail = (s?: string | null) => ((s ?? '').match(/<([^>]+)>/)?.[1] ?? s ?? '').trim().toLowerCase();
