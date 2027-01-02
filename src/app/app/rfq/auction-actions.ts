'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, humanError, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { mailReady, sendFirmMails, type FirmMail, type MailMore } from '@/lib/supplier-mail';
import { zonedToUtc } from '@/lib/tz';
import { tx } from '@/lib/tx';

// The auction of an RFQ: what has to send mails or opens another view. The buttons of the running auction talk to the database directly (AuctionConsole.tsx); who may do what is decided there (0190).
const tab = (rfq: string) => `/app/rfq/${rfq}?sekme=ihale`;
type Asked = { state: string; again?: boolean; mails: FirmMail[] };
type Client = Awaited<ReturnType<typeof requireActive>>['supabase'];

/** The mails of an auction, and what became of them in words. */
async function tell(supabase: Client, rfq: string, mails: FirmMail[] | undefined, more: MailMore): Promise<string> {
  const m = await sendFirmMails(supabase, mails, 'auction', rfq, more);
  return [m.sent ? tx('{n} e-mails sent.', { n: m.sent }) : '', m.failed ? (mailReady() ? tx('{n} e-mails could not be sent, the board shows which.', { n: m.failed }) : tx('E-mail is switched off on this site, so nothing was sent. The firms see it when they sign in.')) : ''].filter(Boolean).join(' ');
}
const startOf = async (supabase: Client, id: string) => (await supabase.from('rfq_auctions').select('starts_at').eq('id', id).maybeSingle()).data?.starts_at as string | undefined;

/** Keeps the plan; with `ask` it also goes on the calendar, or to somebody who may let it start. A refusal comes back to the form, which keeps what was typed. */
export async function saveAuction(rfq: string, plan: Record<string, unknown> & { day?: string; time?: string }, ask: boolean): Promise<{ error: string }> {
  const { supabase } = await requireActive(), { day, time, ...p } = plan;
  const { data: r } = await supabase.from('rfq').select('time_zone').eq('id', rfq).maybeSingle();
  const starts_at = day && time ? zonedToUtc(`${day}T${time}`, r?.time_zone ?? 'Europe/Istanbul') : null;
  if (ask && !starts_at) return { error: tx('Enter when the auction starts') };
  const { data: id, error } = await supabase.rpc('rfq_auction_save', { p_rfq: rfq, p: { ...p, starts_at: starts_at ?? '' } });
  if (error) return { error: humanError(error) };
  if (!ask) { revalidatePath(`/app/rfq/${rfq}`); ok(tx('The plan is kept. No firm knows of it yet.'), tab(rfq)); }
  const { data, error: no } = await supabase.rpc('rfq_auction_ask', { p_id: id });
  if (no) { revalidatePath(`/app/rfq/${rfq}`); return { error: humanError(no) }; }
  const a = data as Asked, said = await tell(supabase, rfq, a.mails, { starts: starts_at, auction: a.again ? 'changed' : undefined });
  revalidatePath(`/app/rfq/${rfq}`);
  ok(a.state === 'waiting' ? tx('The plan waits for the permission to start. The firms hear of it after that.') : [tx('The auction is on the calendar.'), said].filter(Boolean).join(' '), tab(rfq));
}

/** The permission to start: yes, or back to the buyer with a reason. */
export async function approveAuction(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id')!, rfq = str(f, 'rfq_id')!, yes = str(f, 'yes') === '1';
  const { data, error } = await supabase.rpc('rfq_auction_approve', { p_id: id, p_yes: yes, p_note: str(f, 'note') });
  if (error) fail(error);
  const a = data as Asked, said = yes ? await tell(supabase, rfq, a.mails, { starts: await startOf(supabase, id), auction: a.again ? 'changed' : undefined }) : '';
  revalidatePath(`/app/rfq/${rfq}`);
  ok(yes ? [tx('The auction is on the calendar.'), said].filter(Boolean).join(' ') : tx('The plan went back to the buyer.'), tab(rfq));
}

/** What the firms have to hear of although they may not be on the page: a cancellation and the next closed round. */
export async function actWithMails(rfq: string, id: string, act: 'cancel' | 'next_round', p: Record<string, unknown>): Promise<{ error?: string; said?: string }> {
  const { supabase } = await requireActive(), { data, error } = await supabase.rpc('rfq_auction_act', { p_id: id, p_act: act, p });
  if (error) return { error: humanError(error) };
  const said = await tell(supabase, rfq, (data as Asked).mails, act === 'cancel' ? { auction: 'off', text: typeof p.note === 'string' ? p.note : null } : { auction: 'round' });
  revalidatePath(`/app/rfq/${rfq}`);
  return { said };
}

/** Firms that have not accepted the rules yet. */
export async function remindAuction(rfq: string, id: string): Promise<{ error?: string; said?: string }> {
  const { supabase } = await requireActive(), { data, error } = await supabase.rpc('rfq_auction_remind', { p_id: id });
  if (error) return { error: humanError(error) };
  const r = data as { firms: number; starts: string; mails: FirmMail[] }, said = await tell(supabase, rfq, r.mails, { starts: r.starts, auction: 'soon' });
  return { said: [tx('{n} firms reminded.', { n: r.firms }), said].filter(Boolean).join(' ') };
}

/** The award as the auction has decided it, with a reason for every firm. The order is written from the same page. */
export async function awardAuction(f: FormData) {
  const { supabase, user } = await requireActive(), rfq = str(f, 'rfq_id')!, { data: won } = await supabase.rpc('rfq_auction_won', { p_rfq: rfq }), no = [...new Set(((won ?? []) as { number: string }[]).map((w) => w.number))].join(', ');
  const { error } = await supabase.rpc('rfq_award_auction', { p_rfq: rfq, p_text: { won: tx('Won the e-auction {no}', { no }), lost: tx('Another firm was lower in the e-auction {no}', { no }), left: tx('Was not in the e-auction {no}', { no }), rejected: tx('Technically rejected') } });
  if (error) fail(error);
  await audit(supabase, user, 'rfq_award', rfq, { auction: no });
  revalidatePath(`/app/rfq/${rfq}`);
  ok(tx('The award is written as the auction decided. Next comes the order.'), `/app/rfq/${rfq}?sekme=odul`);
}

/** A sales auction orders nothing: its result goes to the register of scrap sales, where the weighing and the payment follow. */
export async function recordSale(f: FormData) {
  const { supabase, user } = await requireActive(), rfq = str(f, 'rfq_id')!, id = str(f, 'id')!, { data, error } = await supabase.rpc('rfq_sale_record', { p_auction: id });
  if (error) fail(error);
  await audit(supabase, user, 'rfq_sale', rfq, { auction: id, rows: data });
  revalidatePath('/app/site/hurda');
  ok(tx('The sale is in the register. Enter the weighing when the truck comes.'), '/app/site/hurda');
}

/** Giving up a binding result: asked by the buyer, decided by somebody who may. The winner hears that its price binds no longer. */
export async function giveUpAuction(rfq: string, id: string, note: string, yes: boolean | null): Promise<{ error?: string; state?: string; said?: string }> {
  const { supabase } = await requireActive(), { data, error } = await supabase.rpc('rfq_auction_give_up', { p_id: id, p_note: note || null, p_yes: yes });
  if (error) return { error: humanError(error) };
  const r = data as { state: string; mails?: FirmMail[] }, said = r.state === 'given_up' ? await tell(supabase, rfq, r.mails, { auction: 'gave_up' }) : '';
  revalidatePath(`/app/rfq/${rfq}`);
  return { state: r.state, said };
}
