import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Pill } from '@/components/ui';
import { ago } from '@/lib/format';
import { cardNote, portal } from '@/lib/supplier';
import { tx } from '@/lib/tx';
import { inside } from '../data';
import Frame from '../Frame';
import Talk from '../Talk';
import { oneRfq } from '../one';

/** Every talk with a buyer, one per RFQ. On the phone the list comes first. */
export default async function SupplierMessages(props: { searchParams: Promise<{ as?: string; rfq?: string }> }) {
  const { as, rfq } = await props.searchParams, { home, supabase } = await inside(as, '/supplier/messages'), now = Date.parse(home.now);
  const all = home.rfqs.filter((r) => r.talk || r.id === rfq).sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0) || Date.parse(b.talk?.at ?? '1970-01-01') - Date.parse(a.talk?.at ?? '1970-01-01') || a.number.localeCompare(b.number));
  const id = all.find((r) => r.id === rfq)?.id ?? all[0]?.id, one = id ? await oneRfq(supabase, id, as) : null;
  return (
    <Frame home={home} active="messages" as={as}>
      <h1 className={`mb-4 text-[22px] sm:text-[25px] ${rfq ? 'hidden lg:block' : ''}`}>{tx('Messages')}</h1>
      {all.length === 0 ? <section className="card px-6 py-12 text-center text-muted">{tx('No messages yet. You write to the buyer inside an RFQ.')}</section> : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[350px_minmax(0,1fr)]">
          <ul className={`card self-start overflow-hidden ${rfq ? 'hidden lg:block' : ''}`}>{all.map((r) => (
            <li key={r.id + r.vendor} className="border-b border-border/60 last:border-0"><Link href={portal('/messages', as, { rfq: r.id })} aria-current={r.id === id ? 'true' : undefined} className={`flex items-start gap-3 px-4 py-3 ${r.id === id ? 'lg:bg-surface-2' : 'hover:bg-surface-2/60'}`}>
              <i aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${r.unread ? 'bg-gold' : 'bg-border'}`} /><span className="min-w-0 flex-1"><b className="block truncate font-medium">{r.title}</b><span className="block truncate text-muted">{r.talk ? `${r.talk.mine ? `${tx('You')}: ` : ''}${r.talk.body}` : tx('No message yet')}</span></span>
              {r.talk && <span className="shrink-0 text-[12px] text-muted">{ago(r.talk.at)}</span>}</Link></li>))}</ul>
          <div className={rfq ? '' : 'hidden lg:block'}>
            {one && <>
              <Link href={portal('/messages', as)} className="mb-3 inline-flex items-center gap-1.5 lg:hidden"><ArrowLeft size={16} aria-hidden />{tx('All messages')}</Link>
              <div className="mb-3 flex flex-wrap items-center gap-3"><h2 className="min-w-0 flex-1 text-[18px]">{one.title}</h2><Pill tone={cardNote(all.find((r) => r.id === id)!, now).tone} dot={false}>{cardNote(all.find((r) => r.id === id)!, now).text}</Pill><Link href={portal(`/rfq/${one.id}`, as)} className="btn-ghost">{tx('Open the RFQ')}</Link></div>
              <Talk key={one.id} rfq={one} tall />
            </>}
          </div>
        </div>)}
    </Frame>
  );
}
