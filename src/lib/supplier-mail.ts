// Mails to the firms of an RFQ. The database says who gets one and hands out the link (0189: rfq_invite, rfq_remind, rfq_say …);
// here each is written in the language of its reader, sent, and what became of it goes back to the board.
import type { SupabaseClient } from '@supabase/supabase-js';
import { fmtDay, fmtTime } from './format';
import { portal } from './supplier';
import { lastDay } from './supplier-dates';
import { tx, type Lang } from './tx';

export type FirmMail = { id: string; email: string; name: string | null; lang: Lang; firm: string; vendor: string; token: string };
export type MailKind = 'invite' | 'reminder' | 'round' | 'notice' | 'message' | 'auction' | 'result';
export type MailFacts = { id: string; number: string; title: string; company: string; project: string | null; closes_at: string | null; by_hour: boolean; round: number; lines: number; buyer: string | null };
/** What a notice is about when nobody wrote words of his own for it. */
export type News = 'answer' | 'addendum' | 'moved' | 'cancelled';
/** What a mail about an auction says, when it is not the first one. */
export type AuctionNews = 'changed' | 'soon' | 'round' | 'off' | 'gave_up';
/** `text`: the words of the buyer. `starts`: when the auction begins. */
export type MailMore = { text?: string | null; starts?: string | null; about?: News; auction?: AuctionNews };
type Fate = { id: string; ok: boolean; provider?: string; error?: string };

const esc = (x: unknown) => String(x ?? '').replace(/[<&>"]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' })[c]!);
const site = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
export const mailReady = () => !!process.env.RESEND_API_KEY;
export function firmMail(m: FirmMail, f: MailFacts, kind: MailKind, more: MailMore = {}): { subject: string; html: string } {
  const t = (en: string, v?: Record<string, string | number | null>) => tx(en, v, m.lang), day = lastDay(f), v = { company: f.company, firm: m.firm, title: f.title, number: f.number, day };
  const starts = more.starts ? `${fmtDay(more.starts)} ${fmtTime(more.starts)}` : null;
  const [subject, lead, button] = ({
    invite: [t('{company} asks for your quote: {title}', v), t('{company} invites {firm} to quote. You see the items, fill in your prices and write to the buyer on one page.', v), t('See the request and answer')],
    reminder: [day ? t('Your quote is awaited until {day}: {title}', v) : t('Your quote is awaited: {title}', v), t('{company} has not received the quote of {firm} yet. If you cannot quote this time, one press on the page is enough to say so.', v), t('Give the quote')],
    round: [t('New price round: {title}', v), t('{company} asks for your price once more. Your earlier prices are already filled in.', v), t('See the new round')],
    notice: ({
      answer: [t('A question was answered: {title}', v), t('A question on this request was answered. Every firm can read it.', v), t('Read the answer')],
      addendum: [t('The request has changed: {title}', v), t('{company} has changed something in this request. Please read it and confirm on the page.', v), t('Read the change')],
      moved: [day ? t('New last day {day}: {title}', v) : t('New last day: {title}', v), t('{company} has moved the last day for the quotes.', v), t('See the request')],
      cancelled: [t('The request was cancelled: {title}', v), t('{company} has cancelled this request. No quote is needed any more. Thank you for your time.', v), t('See the request')],
      own: [t('News on the request: {title}', v), t('{company} has an announcement on this request.', v), t('Read the announcement')],
    } satisfies Record<News | 'own', [string, string, string]>)[more.about ?? 'own'],
    message: [t('{company} has written to you: {title}', v), t('There is a new message for {firm}.', v), t('Read and answer')],
    auction: ({
      first: [starts ? t('Auction on {when}: {title}', { ...v, when: starts }) : t('Invitation to the auction: {title}', v), t('{company} invites {firm} to an auction on this request. Read the rules and accept them before it starts; a trial auction is there to practise.', v), t('See the rules of the auction')],
      changed: [t('The auction has a new plan: {title}', v), t('{company} has changed the time or the rules of the auction. Please read them and accept them once more before it starts.', v), t('See the rules of the auction')],
      soon: [starts ? t('Reminder, auction on {when}: {title}', { ...v, when: starts }) : t('Reminder of the auction: {title}', v), t('The auction of {company} starts soon. If you have not accepted its rules yet, please do it before the start.', v), t('Go to the auction')],
      round: [t('The next round has started: {title}', v), t('{company} asks {firm} for a new closed price. Your last price stays valid if you give no new one.', v), t('Go to the auction')],
      off: [t('The auction was cancelled: {title}', v), t('{company} has cancelled the auction. Your quote for this request stays as it is.', v), t('See the request')],
      gave_up: [t('The result no longer stands: {title}', v), t('{company} has given up the result of the auction. The price of {firm} there does not bind you any more, and the request goes on.', v), t('See the request')],
    } satisfies Record<AuctionNews | 'first', [string, string, string]>)[more.auction ?? 'first'],
    result: [t('The result is out: {title}', v), t('The evaluation of this request is finished. The result of {firm} is on the page.', v), t('See the result')],
  } satisfies Record<MailKind, [string, string, string]>)[kind];
  const row = (k: string, x: string) => `<tr><td style="padding:4px 18px 4px 0;color:#5B6660;font-size:13px;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:4px 0;font-size:14px;color:#171C1A">${esc(x)}</td></tr>`;
  const url = `${site()}/supplier/i/${m.token}`;
  return { subject, html: `<!doctype html><html lang="${m.lang}"><body style="margin:0;background:#D7DDDA;font-family:Arial,Helvetica,sans-serif"><div style="max-width:580px;margin:0 auto;padding:24px 16px">
<div style="background:#fff;border-radius:14px;overflow:hidden"><div style="background:#25292B;padding:14px 24px;color:#fff;font-size:14px;font-weight:bold">${esc(f.company)}</div>
<div style="padding:24px"><p style="margin:0 0 10px;font-size:14px;color:#171C1A">${esc(m.name ? t('Hello {name},', { name: m.name }) : t('Hello,'))}</p>
<h1 style="font-size:20px;line-height:1.3;color:#171C1A;margin:0 0 10px">${esc(f.title)}</h1><p style="font-size:15px;line-height:1.5;color:#36403B;margin:0 0 14px">${esc(lead)}</p>
${more.text ? `<p style="font-size:15px;line-height:1.5;color:#171C1A;margin:0 0 14px;padding:12px 14px;background:#EEF1EF;border-radius:10px">${esc(more.text.length > 600 ? `${more.text.slice(0, 600)}…` : more.text).replace(/\n/g, '<br>')}</p>` : ''}
<table style="border-collapse:collapse">${row(t('Request'), f.number)}${f.project ? row(t('Project'), f.project) : ''}${row(t('Items'), String(f.lines))}${starts ? row(t('Auction'), starts) : day && kind !== 'result' && kind !== 'auction' && more.about !== 'cancelled' ? row(t('Last day'), day) : ''}${f.buyer ? row(t('Buyer'), f.buyer) : ''}</table>
<p style="margin:20px 0 0"><a href="${esc(url)}" style="background:#C2410C;color:#fff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:10px;display:inline-block">${esc(button)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#5B6660;margin:18px 0 0">${esc(t('No password is needed: the page sends a code to {email} and you sign in with it. Please answer on the page, replies to this mail are not read.', { email: m.email }))}</p></div></div>
<p style="font-size:12px;line-height:1.5;color:#4A544F;text-align:center;margin:14px 0 0">${esc(t('You get this mail because {company} added this address to {firm}.', v))}${['invite', 'auction', 'result'].includes(kind) ? '' : ` ${esc(t('You can switch off reminders and message mails on the page of your firm:'))} <a href="${esc(site() + portal('/firm'))}" style="color:#9A3412">${esc(t('My firm'))}</a>`}</p></div></body></html>` };
}

/** Up to 100 in one call. An address the service does not take would hold up all others: the lot is halved until it stands alone. */
async function post(list: { m: FirmMail; subject: string; html: string }[]): Promise<Fate[]> {
  const from = process.env.MAIL_FROM || 'ImeceOS <onboarding@resend.dev>', all = (error: string) => list.map((x) => ({ id: x.m.id, ok: false, error }));
  try {
    const r = await fetch('https://api.resend.com/emails/batch', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `rfq-${list[0].m.id}-${list.length}` },
      body: JSON.stringify(list.map((x) => ({ from, to: [x.m.email], subject: x.subject, html: x.html }))) });
    const a = await r.json().catch(() => null);
    if (r.ok) return list.map((x, i) => (a?.data?.[i]?.id ? { id: x.m.id, ok: true, provider: a.data[i].id } : { id: x.m.id, ok: false, error: 'no answer' }));
    if ((r.status === 400 || r.status === 422) && list.length > 1) { const h = list.length >> 1; return [...(await post(list.slice(0, h))), ...(await post(list.slice(h)))]; }
    return all(String(a?.message ?? r.status));
  } catch { return all('no connection'); }
}

/** Sends the mails and records their fate. Without a mail service nothing goes out and the board says so. `report` is another function name for jobs without a signed-in person. */
export async function sendFirmMails(s: SupabaseClient, mails: FirmMail[] | null | undefined, kind: MailKind, rfq: string | MailFacts, more: MailMore = {}, report = 'rfq_mail_sent'): Promise<{ sent: number; failed: number }> {
  if (!mails?.length) return { sent: 0, failed: 0 };
  const facts = typeof rfq === 'string' ? ((await s.rpc('rfq_mail_facts', { p_rfq: rfq })).data as MailFacts | null) : rfq;
  let fate: Fate[] = [];
  if (!mailReady() || !facts) fate = mails.map((m) => ({ id: m.id, ok: false, error: 'off' }));
  else {
    const real = mails.filter((m) => !/[.@](invalid|test|example|localhost)$/i.test(m.email)), ready = real.map((m) => ({ m, ...firmMail(m, facts, kind, more) })); // reserved endings have no mailbox
    fate = mails.filter((m) => !real.includes(m)).map((m) => ({ id: m.id, ok: false, error: 'no mailbox' }));
    for (let i = 0; i < ready.length; i += 100) fate.push(...(await post(ready.slice(i, i + 100))));
  }
  await s.rpc(report, { p: fate });
  return { sent: fate.filter((x) => x.ok).length, failed: fate.filter((x) => !x.ok).length };
}

/** News for every firm that takes part. The save behind it stands whatever becomes of the mails. Answer: a sentence for the buyer, or nothing when no firm was invited yet. */
export async function mailAll(s: SupabaseClient, rfq: string, kind: 'round' | 'notice', more: MailMore = {}): Promise<string> {
  const { data } = await s.rpc('rfq_mail_all', { p_rfq: rfq, p_kind: kind, p_at_once: !!more.about && more.about !== 'answer' }), m = await sendFirmMails(s, data as FirmMail[] | null, kind, rfq, more);
  return [m.sent ? tx('{n} e-mails sent.', { n: m.sent }) : '', m.failed && mailReady() ? tx('{n} e-mails could not be sent, the board shows which.', { n: m.failed }) : ''].filter(Boolean).join(' ');
}
