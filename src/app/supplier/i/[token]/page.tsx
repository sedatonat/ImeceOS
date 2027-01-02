import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { portal } from '@/lib/supplier';
import { lastDay } from '@/lib/supplier-dates';
import { tx } from '@/lib/tx';
import Door from '../../Door';
import SignIn from '../../SignIn';

type Invitation = { rfq: string; number: string; title: string; org: string; firm: string; email: string; kind: string; open: boolean; closes_at: string | null; by_hour: boolean };

/** The link of an invitation mail: what it is about, and the sign-in with the address the mail went to. */
export default async function InvitationPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params, supabase = createClient(), [{ data }, { data: { user } }] = await Promise.all([supabase.rpc('sp_link', { p_token: token }), supabase.auth.getUser()]), m = data as Invitation | null;
  if (!m) return <Door title={tx('This link does not work any more')} text={tx('It may be incomplete, or your address was removed. Sign in with your e-mail address instead.')}><Link href={portal()} className="btn-gold w-full">{tx('To the sign-in')}</Link></Door>;
  const to = portal(`/rfq/${m.rfq}`);
  if (user?.email?.toLowerCase() === m.email) redirect(to);
  return (
    <Door title={m.title} text={<><p>{m.kind === 'auction' ? tx('{company} invites {firm} to an auction.', { company: m.org, firm: m.firm }) : tx('{company} asks {firm} for a quote.', { company: m.org, firm: m.firm })}</p>
      <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5"><dt>{tx('Number')}</dt><dd className="text-ink">{m.number}</dd>{m.closes_at && <><dt>{tx('Closing')}</dt><dd className="text-ink">{m.open ? lastDay(m) : tx('Closed')}</dd></>}</dl></>}>
      <h2 className="mb-4 text-[18px]">{tx('Open the RFQ')}</h2><SignIn email={m.email} next={to} />
    </Door>);
}
