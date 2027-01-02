import Link from 'next/link';
import type { ReactNode } from 'react';
import { Bell, Building2, Eye, LayoutDashboard, List, MessageSquare } from 'lucide-react';
import Answers from '@/components/Answers';
import { news, portal, type Home } from '@/lib/supplier';
import { L, tx, uiLang } from '@/lib/tx';

const TABS = L([
  ['home', 'Home', ''], ['rfqs', 'RFQs', '/rfqs'], ['messages', 'Messages', '/messages'], ['firm', 'My firm', '/firm'],
]);
const ICONS: Record<string, typeof List> = { home: LayoutDashboard, rfqs: List, messages: MessageSquare, firm: Building2 };
const LOGO = 'text-[20px] font-semibold tracking-[-0.03em] text-white';
export const Name = () => <>İmece<span className="text-[#ff7033]">OS</span></>;
export function Languages() {
  const lang = uiLang();
  return <span className="flex gap-1.5 text-[12px] text-muted">{(['tr', 'en'] as const).map((l) => <a key={l} href={`/api/lang?l=${l}`} hrefLang={l} className={`rounded px-1 py-2 uppercase hover:text-ink ${l === lang ? 'font-semibold text-ink' : ''}`}>{l}</a>)}</span>;
}

/** The page of a firm: black bar on top, on the phone the same four doors at the bottom (`bar`; not over a running auction). */
export default function Frame({ home, active, as, bar = true, children }: { home: Home; active: string; as?: string; bar?: boolean; children: ReactNode }) {
  const unread = home.rfqs.reduce((n, r) => n + r.unread, 0), bell = news(home, Date.parse(home.now)), companies = [...new Set(home.firms.map((f) => f.company))], firm = home.firms[0];
  const count = (k: string) => k === 'messages' && unread > 0 && <b className="min-w-[18px] rounded-full bg-[#ff7033] px-1.5 text-center text-[11px] font-semibold leading-[18px] text-[#1c1008]">{unread}</b>;
  return (
    <div className="mx-auto max-w-[1640px] px-3 pb-24 pt-3 text-[14px] sm:px-5 lg:pb-10">
      {home.looking && (
        <p className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-warn/15 px-4 py-2.5"><Eye size={16} aria-hidden />{tx('This is what {name} sees. Nothing can be sent from here.', { name: firm.name })}
          <Link href="/app/rfq" className="ms-auto underline">{tx('Back to the RFQs')}</Link></p>)}
      <header className="side-rail relative z-30 flex min-h-[54px] items-center gap-3 rounded-3xl py-1.5 pe-3 ps-4">
        <Link href={portal('', as)} className={LOGO}><Name /></Link>
        <span className="hidden min-w-0 truncate border-s border-border ps-3 text-muted xl:block">{companies.length === 1 ? tx('Supplier pages of {company}', { company: companies[0] }) : tx('Supplier pages')}</span>
        <nav aria-label={tx('Pages')} className="ms-auto hidden gap-1 sm:flex">
          {TABS.map(([k, label, path]) => { const Icon = ICONS[k]; return (
            <Link key={k} href={portal(path, as)} aria-current={k === active ? 'page' : undefined} className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 ${k === active ? 'rail-on font-medium' : 'text-muted hover:bg-white/10 hover:text-ink'}`}><Icon size={16} aria-hidden />{label}{count(k)}</Link>); })}
        </nav>
        <div className="ms-auto flex items-center gap-1.5 sm:ms-0 sm:border-s sm:border-border sm:ps-3">
          <Languages />
          <details className="group relative">
            <summary aria-label={bell.length ? tx('{n} things are waiting for you', { n: bell.length }) : tx('Nothing is waiting for you')} className="relative grid h-9 w-9 cursor-pointer list-none place-items-center rounded-lg hover:bg-white/10 [&::-webkit-details-marker]:hidden">
              <Bell size={18} aria-hidden />{bell.length > 0 && <i className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#ff7033]" />}
            </summary>
            <div className="absolute right-0 top-11 z-40 w-[min(340px,86vw)] rounded-xl bg-[#1d2022] p-1.5 shadow-2xl">
              {bell.length ? <ul className="max-h-[60vh] overflow-auto">{bell.slice(0, 20).map((b, i) => <li key={i}><Link href={portal(`/rfq/${b.id}`, as) + (b.tab === 'talk' ? '#talk' : '')} className="block rounded-lg px-3 py-2 hover:bg-white/10"><b className="block truncate font-medium">{b.title}</b><span className="text-[12px] text-muted">{b.text}</span></Link></li>)}</ul>
                : <p className="px-3 py-4 text-center text-muted">{tx('Nothing is waiting for you')}</p>}
            </div>
          </details>
          <Link href={portal('/firm', as)} className="hidden max-w-[180px] truncate rounded-lg px-2 py-2 font-medium hover:bg-white/10 sm:block">{firm.name}</Link>
        </div>
      </header>
      <div className="mt-3 overflow-hidden rounded-lg empty:hidden"><Answers /></div>
      <main className="pt-4">{children}</main>
      {bar && <nav aria-label={tx('Pages')} className="ink fixed inset-x-3 bottom-[max(8px,env(safe-area-inset-bottom))] z-30 flex rounded-2xl bg-side p-1.5 shadow-2xl sm:hidden">
        {TABS.map(([k, label, path]) => { const Icon = ICONS[k]; return (
          <Link key={k} href={portal(path, as)} aria-current={k === active ? 'page' : undefined} className={`relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] ${k === active ? 'font-semibold text-[#ff8b54]' : 'text-muted'}`}><Icon size={18} aria-hidden />{label}<span className="absolute right-[22%] top-0.5">{count(k)}</span></Link>); })}
      </nav>}
    </div>
  );
}
