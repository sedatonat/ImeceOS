import { ownPath } from '@/lib/own-path';
import { redirect } from 'next/navigation';
import AutoRefresh from '@/components/AutoRefresh';
import { tx } from '@/lib/tx';
import Board from './Board';
import { visitor } from './data';
import Door from './Door';
import Frame from './Frame';
import SignIn from './SignIn';

/** Front page of the firms: the sign-in, and behind it the board with their RFQs. */
export default async function SupplierHome(props: { searchParams: Promise<{ as?: string; next?: string }> }) {
  const { as, next } = await props.searchParams, v = await visitor(as), back = ownPath(next)?.startsWith('/supplier/') ? next : undefined;
  if (v.home) { if (back && !as) redirect(back); return <Frame home={v.home} active="home" as={as}><Board home={v.home} as={as} /><AutoRefresh seconds={60} /></Frame>; }
  if (v.state === 'staff') redirect('/app');
  if (v.state === 'none' || v.state === 'closed') return (
    <Door title={v.state === 'none' ? tx('This address does not belong to a firm yet') : tx('This account is closed')}
      text={v.state === 'none' ? tx('Your address has to be entered by the buyer, or by a colleague of your firm who already has an account. Afterwards open this page again.') : tx('Write to your contact person at the company if you think this is a mistake.')}>
      <p>{tx('Signed in as {email}', { email: v.email ?? '' })}</p>
      <form action="/auth/signout?to=supplier" method="post" className="mt-4"><button className="btn-ghost w-full">{tx('Use another address')}</button></form>
    </Door>);
  return (
    <Door title={tx('RFQs and auctions, all in one place')} text={<p>{tx('See the RFQs you are invited to, send your prices, talk to the buyer and take part in auctions.')}</p>}>
      <h2 className="mb-4 text-[18px]">{tx('Sign in for suppliers')}</h2><SignIn next={back} />
    </Door>);
}
